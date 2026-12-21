import { createHmac, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { CuerpoMuyGrande, leerCuerpo } from "./http.js";

const MAX_CUERPO = 3 * 1024 * 1024;
const MAX_TEXTO = 1500; // alcanza para un pedido grande del catálogo
const MAX_POR_HORA = 30; // por cliente, para limitar abuso y costo
const HORA_MS = 60 * 60 * 1000;

export function firmaValida(cuerpo, firma, secreto) {
  const esperada = Buffer.from("sha256=" + createHmac("sha256", secreto).update(cuerpo).digest("hex"));
  const recibida = Buffer.from(firma ?? "");
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

export function extraerMensajes(evento, phoneId) {
  return (evento?.entry ?? [])
    .flatMap((e) => e.changes ?? [])
    .filter((c) => c.field === "messages" && c.value?.metadata?.phone_number_id === phoneId)
    .flatMap((c) => c.value.messages ?? [])
    // Quien usa nombre de usuario en WhatsApp puede llegar sin teléfono, solo con su BSUID (CL.123...).
    .map((m) => ({ ...m, from: m.from || m.from_user_id }))
    .filter((m) => m.from);
}

export function crearEnvio({ config, fetch = globalThis.fetch }) {
  async function publicar(para, contenido) {
    const r = await fetch(`https://graph.facebook.com/${config.graphVersion}/${config.phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", [/^\d+$/.test(para) ? "to" : "recipient"]: para, ...contenido }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!r.ok) throw new Error(`WhatsApp respondió ${r.status}: ${await r.text()}`);
  }
  const textoSimple = (t) => ({ type: "text", text: { body: t.slice(0, 4096) } });

  return async function enviar(para, { texto, botones }) {
    if (!botones) return publicar(para, textoSimple(texto));
    let cuerpo = texto;
    if (texto.length > 1024) { // máximo de WhatsApp para mensajes con botones
      await publicar(para, textoSimple(texto));
      cuerpo = "¿Confirmas el pedido?";
    }
    return publicar(para, {
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: cuerpo },
        action: { buttons: botones.map((b) => ({ type: "reply", reply: { id: b.id, title: b.titulo } })) },
      },
    });
  };
}

export function crearServidor({ bot, config, enviar, panel, sitio }) {
  const vistos = new Map(); // Meta puede entregar el mismo mensaje más de una vez
  const usos = new Map();
  const colas = new Map(); // un mensaje a la vez por cliente

  async function atender(m) {
    if (m.type === "reaction") return;
    const boton = m.type === "interactive" ? m.interactive?.button_reply : undefined;
    if (m.type !== "text" && !boton) return enviar(m.from, { texto: "Por ahora solo puedo leer mensajes de texto. ¿Me escribes tu pregunta?" });
    const texto = boton ? boton.title : m.text.body;
    if (texto.length > MAX_TEXTO) return enviar(m.from, { texto: "Tu mensaje es muy largo. ¿Me lo resumes, por favor?" });
    let respuesta;
    try {
      respuesta = await bot.responder(m.from, texto, boton?.id);
    } catch (e) {
      console.error("Error al responder:", e.message);
      respuesta = { texto: bot.disculpa };
    }
    await enviar(m.from, respuesta);
  }

  function recibir(m) {
    const ahora = Date.now();
    for (const [id, t] of vistos) if (ahora - t > 24 * HORA_MS) vistos.delete(id);
    for (const [id, u] of usos) if (ahora - u.desde > HORA_MS) usos.delete(id);
    if (vistos.has(m.id)) return;
    vistos.set(m.id, ahora);

    let tarea = () => atender(m);
    if (m.type !== "interactive") { // los botones no consultan al modelo
      const uso = usos.get(m.from) ?? { desde: ahora, n: 0 };
      uso.n++;
      usos.set(m.from, uso);
      if (uso.n > MAX_POR_HORA + 1) return;
      if (uso.n > MAX_POR_HORA) tarea = () => enviar(m.from, { texto: "Recibí muchos mensajes tuyos. Espera un rato antes de seguir, por favor." });
    }

    const turno = (colas.get(m.from) ?? Promise.resolve())
      .then(tarea)
      .catch((e) => console.error(`Error al atender un mensaje de …${String(m.from).slice(-4)}:`, e.message))
      .finally(() => { if (colas.get(m.from) === turno) colas.delete(m.from); });
    colas.set(m.from, turno);
  }

  return createServer(async (req, res) => {
    const fin = (codigo, texto = "") => res.writeHead(codigo, { "Content-Type": "text/plain" }).end(texto);
    try {
      const url = new URL(req.url, "http://local");
      if (url.pathname === "/salud") return fin(200, "ok");
      if (url.pathname === "/panel" || url.pathname.startsWith("/panel/")) return await panel(req, res, url.pathname);
      if (url.pathname !== "/webhook") return sitio ? await sitio(req, res, url.pathname) : fin(404);

      if (req.method === "GET") {
        const q = url.searchParams;
        const ok = q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === config.verifyToken;
        return ok ? fin(200, q.get("hub.challenge") ?? "") : fin(403);
      }
      if (req.method !== "POST") return fin(405);

      const cuerpo = await leerCuerpo(req, MAX_CUERPO);
      if (!firmaValida(cuerpo, req.headers["x-hub-signature-256"], config.appSecret)) {
        console.error("Webhook rechazado: la firma no corresponde a WHATSAPP_APP_SECRET");
        return fin(401);
      }
      const evento = JSON.parse(cuerpo);
      const mensajes = extraerMensajes(evento, config.phoneId);
      const cambios = (evento?.entry ?? []).flatMap((e) => e.changes ?? []).map((c) =>
        `${c.field} número=${c.value?.metadata?.phone_number_id ?? "?"} [${Object.keys(c.value ?? {}).join(",")}]`);
      console.log(`Webhook recibido: ${mensajes.length} mensaje(s) para este número. ${cambios.join("; ")}`);
      fin(200); // se responde de inmediato para que Meta no reintente
      mensajes.forEach(recibir);
    } catch (e) {
      console.error("Error al atender una solicitud:", e.message);
      if (!res.headersSent) fin(e instanceof CuerpoMuyGrande ? 413 : e instanceof SyntaxError ? 400 : 500);
    }
  });
}
