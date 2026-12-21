import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { leerCuerpo } from "./http.js";
import { pesos } from "./negocio.js";
import { ErrorPedido } from "./pedidos.js";

const archivo = (n) => readFileSync(new URL(`../public/${n}`, import.meta.url));
const ESTATICOS = {
  "/panel": ["text/html; charset=utf-8", archivo("panel.html")],
  "/panel/panel.js": ["text/javascript; charset=utf-8", archivo("panel.js")],
};
const hash = (t) => createHash("sha256").update(t).digest();

function aviso(p, estado, motivo) {
  if (estado === "cotizado") return `Tu pedido #${p.id} cuesta *${pesos(p.total)}* y se paga al retirar. ¿Lo confirmas para que empecemos a prepararlo?`;
  if (estado === "aceptado") return `¡Aceptamos tu pedido #${p.id}! Son ${pesos(p.total)}. Retíralo hoy a las ${p.hora_retiro} en ${p.local}. Te avisaremos cuando esté listo.`;
  if (estado === "listo") return `Tu pedido #${p.id} está listo. ¡Te esperamos en ${p.local}!`;
  if (estado === "rechazado") return `Lo sentimos, no podemos preparar tu pedido #${p.id}.${motivo ? ` Motivo: ${motivo}` : ""}`;
  return null;
}

// Usuario: "local". Clave: PANEL_CLAVE.
export function crearPanel({ negocio, pedidos, clave, enviar }) {
  const esperado = hash(`Basic ${Buffer.from(`local:${clave}`).toString("base64")}`);

  return async function panel(req, res, ruta) {
    const fin = (codigo, tipo, cuerpo, extra = {}) => res.writeHead(codigo, {
      "Content-Type": tipo, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      ...extra,
    }).end(cuerpo);
    const json = (codigo, datos) => fin(codigo, "application/json; charset=utf-8", JSON.stringify(datos));

    if (!timingSafeEqual(hash(req.headers.authorization ?? ""), esperado)) {
      return fin(401, "text/plain; charset=utf-8", "Clave requerida", { "WWW-Authenticate": 'Basic realm="Panel", charset="UTF-8"' });
    }
    if (req.method === "GET") {
      if (ESTATICOS[ruta]) return fin(200, ...ESTATICOS[ruta]);
      if (ruta === "/panel/pedidos") return json(200, pedidos.listar());
      if (ruta === "/panel/disponibilidad") return json(200, { ...pedidos.disponibilidad(), locales: negocio.locales.map((l) => l.nombre) });
      return json(404, { error: "No existe" });
    }

    const id = ruta.match(/^\/panel\/pedidos\/(\d{1,12})$/)?.[1];
    if (req.method !== "POST" || (!id && ruta !== "/panel/disponibilidad" && ruta !== "/panel/precio")) return json(404, { error: "No existe" });
    // Otro sitio web no puede enviar este encabezado usando la sesión del local.
    if (req.headers["x-panel"] !== "1") return json(403, { error: "Solicitud no permitida" });

    let pedido, texto;
    try {
      const datos = JSON.parse(await leerCuerpo(req, 10_000)) ?? {};
      if (ruta === "/panel/precio") {
        pedidos.cambiarPrecio(datos.nombre, datos.precio);
        return json(200, { ok: true });
      }
      if (!id) {
        pedidos.cambiarDisponibilidad(datos.tipo, datos.nombre, datos.disponible);
        return json(200, { ok: true });
      }
      const { estado, motivo, total } = datos;
      pedido = pedidos.cambiar(Number(id), estado, total);
      if (!pedido) return json(409, { error: "El pedido ya cambió de estado o falta enviar su precio" });
      texto = aviso(pedido, estado, typeof motivo === "string" ? motivo.trim().slice(0, 200) : "");
    } catch (e) {
      if (e instanceof ErrorPedido || e instanceof SyntaxError) return json(400, { error: "Solicitud inválida" });
      throw e;
    }
    if (texto) {
      let ok = true;
      try {
        await enviar(pedido.cliente, {
          texto,
          ...(pedido.estado === "cotizado" && {
            botones: [{ id: `precio_si:${pedido.id}`, titulo: "Confirmar" }, { id: `precio_no:${pedido.id}`, titulo: "Cancelar" }],
          }),
        });
      } catch (e) {
        ok = false;
        console.error(`No se pudo avisar el pedido #${id}:`, e.message);
      }
      pedidos.marcarAviso(pedido.id, ok);
    }
    return json(200, { ok: true });
  };
}
