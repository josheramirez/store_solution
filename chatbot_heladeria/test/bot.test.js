import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import Anthropic from "@anthropic-ai/sdk";
import { crearBot, crearInstrucciones } from "../src/bot.js";
import { crearCatalogo, leerPedidoWeb } from "../src/catalogo.js";
import { cargarNegocio, horarioDe, momentoLocal } from "../src/negocio.js";
import { crearPanel } from "../src/panel.js";
import { crearPedidos } from "../src/pedidos.js";
import { crearEnvio, crearServidor } from "../src/whatsapp.js";

const LUNES_15H = Date.parse("2026-12-21T15:00:00-03:00");
const negocioNuevo = () => cargarNegocio(new URL("../ejemplos/datos-ejemplo.js", import.meta.url));
const entrada = (cambios = {}) => ({
  items: [
    { producto: "Barquillo doble", cantidad: 2, sabores: ["Chocolate", "Lúcuma"] },
    { producto: "Copa familiar", cantidad: 1, sabores: ["Manjar"] },
  ],
  nombre: "Ana", local: "Calle Ejemplo 123", notas: "", hora_retiro: "18:30", ...cambios,
});
const texto = (t) => ({ stop_reason: "end_turn", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "text", text: t }] });
const uso = (input) => ({ stop_reason: "tool_use", content: [{ type: "thinking", thinking: "", signature: "x" }, { type: "tool_use", id: "tu_1", name: "preparar_pedido", input }] });

// SDK real con la red simulada: no gasta créditos.
function armar(guion = [], negocio = negocioNuevo()) {
  const solicitudes = [];
  const reloj = { ms: LUNES_15H };
  const pedidos = crearPedidos({ negocio, reloj: () => reloj.ms });
  const cliente = new Anthropic({
    apiKey: "prueba", maxRetries: 0,
    fetch: async (_url, init) => {
      solicitudes.push(JSON.parse(init.body));
      return Response.json({
        id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5",
        usage: { input_tokens: 1, output_tokens: 1 }, ...(guion.shift() ?? texto("ok")),
      });
    },
  });
  const bot = crearBot({ negocio, pedidos, cliente, modelo: "claude-opus-5-5", reloj: () => reloj.ms });
  return { bot, pedidos, solicitudes, reloj, negocio };
}

test("instrucciones y horario local", () => {
  const n = negocioNuevo();
  assert.match(crearInstrucciones(n), /"precio": "\$6\.500"/);
  assert.match(crearInstrucciones(n), /"precio": null/);
  assert.deepEqual(momentoLocal(n, LUNES_15H), { fecha: "2026-12-21", dia: "lunes", hora: "15:00" });
  const horario = (local, fecha) => horarioDe(n, n.locales[local], momentoLocal(n, Date.parse(`${fecha}T15:00:00-03:00`)));
  assert.deepEqual(horario(0, "2026-12-21"), ["12:00", "21:00"]);
  assert.equal(horario(1, "2026-12-20"), null); // domingo
  assert.equal(horario(0, "2026-12-25"), null);
  assert.equal(momentoLocal(n, Date.parse("2026-12-23T00:05:00-03:00")).hora, "00:05");
});

test("historial separado por cliente y acotado", async () => {
  const { bot, solicitudes } = armar();
  await bot.responder("a", "hola");
  await bot.responder("a", "¿precio?");
  await bot.responder("b", "hola");
  assert.deepEqual(solicitudes[1].messages.map((m) => m.role), ["user", "assistant", "user", "system"]);
  assert.equal(solicitudes[2].messages.length, 2);
  for (let i = 0; i < 15; i++) await bot.responder("a", "x");
  assert.equal(solicitudes.at(-1).messages.length, 22);
  assert.equal(solicitudes.at(-1).messages[0].role, "user");
});

test("un rechazo del modelo deriva a una persona", async () => {
  const { bot } = armar([{ ...texto("x"), stop_reason: "refusal" }]);
  assert.equal((await bot.responder("a", "hola")).texto, bot.disculpa);
});

test("pedido completo: el código calcula el total y solo el cliente confirma", async () => {
  const { bot, pedidos, solicitudes } = armar([uso(entrada())]);
  const r = await bot.responder("569", "quiero 2 dobles y una copa");
  assert.match(r.texto, /Total: \$12\.500/);
  assert.equal(pedidos.listar().length, 0);
  assert.match((await bot.responder("569", "Confirmar", r.botones[0].id)).texto, /pedido #1/);
  assert.match((await bot.responder("569", "Confirmar", r.botones[0].id)).texto, /ya está registrado/);
  assert.equal(pedidos.listar().length, 1);
  assert.equal(pedidos.listar()[0].total, 12500);
  assert.equal(solicitudes.length, 1);
});

test("corrige con el modelo un pedido inválido", async () => {
  const mala = entrada({ items: [{ producto: "Milkshake", cantidad: 1, sabores: ["Manjar"] }] });
  const { bot, solicitudes, pedidos } = armar([uso(mala), texto("No hay milkshake. ¿Otra cosa?")]);
  assert.match((await bot.responder("a", "un milkshake")).texto, /Otra cosa/);
  const [asistente, resultado] = solicitudes[1].messages.slice(-2);
  assert.equal(asistente.content[0].type, "thinking");
  assert.equal(resultado.content[0].is_error, true);
  assert.match(resultado.content[0].content, /no está disponible/);
  assert.equal(pedidos.borrador("a"), undefined);
});

test('un "sí" confirma solo justo después del resumen', async () => {
  const { bot, pedidos } = armar([uso(entrada()), texto("¡Claro!"), texto("¿Confirmas?")]);
  await bot.responder("a", "pedido");
  await bot.responder("a", "¿aceptan débito?");
  await bot.responder("a", "sí");
  assert.equal(pedidos.listar().length, 0);
  await bot.responder("a", "Confirmo!");
  assert.equal(pedidos.listar().length, 1);

  const otro = armar([uso(entrada())]);
  await otro.bot.responder("a", "pedido");
  await otro.bot.responder("a", "Sí");
  assert.equal(otro.pedidos.listar().length, 1);
});

test("validaciones del pedido", () => {
  const { pedidos, reloj } = armar();
  const falla = (c, patron) => assert.throws(() => pedidos.preparar("a", entrada(c)), patron);
  const item = (c) => ({ items: [{ producto: "Barquillo doble", cantidad: 1, sabores: ["Manjar"], ...c }] });
  falla({ items: [] }, /no tiene productos/);
  falla(item({ producto: "Pizza" }), /No existe/);
  falla(item({ cantidad: -1 }), /Cantidad/);
  falla(item({ cantidad: 1.5 }), /Cantidad/);
  falla(item({ cantidad: 21 }), /Máximo 20/);
  falla(item({ sabores: [] }), /Falta elegir/);
  falla(item({ sabores: ["Pistacho"] }), /no está disponible/);
  falla(item({ sabores: ["Manjar", "Manjar", "Manjar"] }), /máximo 2/);
  falla({ local: "Otro" }, /local de retiro/);
  falla({ ...item({ producto: "Paleta", sabores: [] }) }, /solo se retira en Avenida Norte 45/);
  falla({ ...item(), local: "Avenida Norte 45" }, /entre 11:00 y 18:00/);
  falla({ nombre: "  " }, /nombre/);
  falla({ hora_retiro: "21:30" }, /entre 12:00 y 21:00/);
  falla({ hora_retiro: "15:05" }, /15 minutos/);
  falla({ hora_retiro: "6pm" }, /HH:MM/);
  pedidos.preparar("a", entrada({ hora_retiro: "15:15" }));
  reloj.ms = Date.parse("2026-12-25T15:00:00-03:00");
  falla({}, /cerrado/);
});

test("al confirmar se revisa de nuevo precio, stock y vigencia", () => {
  const { pedidos, negocio, reloj } = armar();
  pedidos.preparar("a", entrada());
  negocio.productos.find((p) => p.nombre === "Copa familiar").precio = 7000;
  assert.match(pedidos.confirmar("a"), /No pude registrar/);
  const viejo = pedidos.preparar("a", entrada()).token;
  pedidos.preparar("a", entrada());
  assert.match(pedidos.confirmar("a", viejo), /ya no está vigente/);
  negocio.sabores.find((s) => s.nombre === "Lúcuma").disponible = false;
  assert.match(pedidos.confirmar("a"), /Lúcuma no está disponible/);
  negocio.sabores.find((s) => s.nombre === "Lúcuma").disponible = true;
  pedidos.preparar("a", entrada());
  reloj.ms += 31 * 60 * 1000;
  assert.match(pedidos.confirmar("a"), /ya no está vigente/);
  assert.equal(pedidos.listar().length, 0);
});

test("cancelar y cambios de estado", () => {
  const { pedidos, reloj } = armar();
  pedidos.preparar("a", entrada());
  pedidos.confirmar("a");
  assert.throws(() => pedidos.preparar("a", entrada()), /aún está en curso/);
  assert.match(pedidos.cancelar("a"), /#1 quedó cancelado/);
  assert.equal(pedidos.cambiar(1, "aceptado"), null);
  pedidos.preparar("a", entrada());
  pedidos.confirmar("a");
  assert.equal(pedidos.cambiar(2, "listo"), null);
  assert.equal(pedidos.cambiar(2, "aceptado").estado, "aceptado");
  assert.match(pedidos.cancelar("a"), /ya aceptó/);
  assert.equal(pedidos.listar().find((p) => p.id === 2).atrasado, false);
  reloj.ms += 4 * 60 * 60 * 1000;
  assert.equal(pedidos.listar().find((p) => p.id === 2).atrasado, true);
  pedidos.cambiar(2, "listo");
  assert.equal(pedidos.cambiar(2, "entregado").estado, "entregado");
  assert.throws(() => pedidos.cambiar(2, "constructor"), /Estado inválido/);
  assert.equal(pedidos.cancelar("nadie"), null);
});

test("los pedidos sobreviven a un reinicio", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "heladeria-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const abrir = () => crearPedidos({ negocio: negocioNuevo(), ruta: join(dir, "datos", "p.db"), reloj: () => LUNES_15H });
  const uno = abrir();
  uno.preparar("a", entrada());
  uno.confirmar("a");
  uno.cerrar();
  const dos = abrir();
  assert.equal(dos.listar()[0].nombre, "Ana");
  dos.cerrar();
});

test("lo agotado en el panel llega al bot y sobrevive a un reinicio", async (t) => {
  const { bot, pedidos, solicitudes } = armar();
  await bot.responder("a", "hola");
  pedidos.preparar("a", entrada());
  pedidos.cambiarDisponibilidad("sabores", "Lúcuma", false);
  pedidos.cambiarDisponibilidad("sabores", "Pistacho", true);
  assert.match(pedidos.confirmar("a"), /Lúcuma no está disponible/);
  await bot.responder("a", "¿tienen lúcuma?");
  assert.match(solicitudes[0].messages.at(-1).content, /Agotado ahora: sabor Pistacho, Milkshake\./);
  assert.match(solicitudes[1].messages.at(-1).content, /Agotado ahora: sabor Lúcuma, Milkshake\./);
  assert.deepEqual(solicitudes[0].system, solicitudes[1].system);
  assert.doesNotMatch(solicitudes[0].system[0].text, /"disponible"/);
  for (const args of [["sabores", "Nada", false], ["constructor", "Lúcuma", false], ["sabores", "Lúcuma", "no"]]) {
    assert.throws(() => pedidos.cambiarDisponibilidad(...args), /inválida/);
  }

  const dir = mkdtempSync(join(tmpdir(), "heladeria-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const abrir = () => crearPedidos({ negocio: negocioNuevo(), ruta: join(dir, "p.db") });
  const uno = abrir();
  uno.cambiarDisponibilidad("productos", "Copa familiar", false);
  uno.cerrar();
  const dos = abrir();
  assert.equal(dos.disponibilidad().productos.find((p) => p.nombre === "Copa familiar").disponible, false);
  dos.cerrar();
});

async function levantar(t, opciones) {
  const s = crearServidor(opciones).listen(0, "127.0.0.1");
  t.after(() => { s.close(); s.closeAllConnections(); });
  await once(s, "listening");
  return `http://127.0.0.1:${s.address().port}`;
}

test("webhook: verificación, firma, duplicados, orden, botones y límite", async (t) => {
  const config = { token: "t", phoneId: "1", appSecret: "s", verifyToken: "v", graphVersion: "v26.0" };
  const enviados = [];
  let avisar;
  const bot = {
    disculpa: "disculpa",
    responder: async (_id, x, boton) => {
      if (x === "falla") throw new Error("simulado");
      if (x === "lento") await new Promise((r) => setTimeout(r, 30));
      if (x === "resumen") return { texto: "¿Confirmas?", botones: [{ id: "confirmar:1", titulo: "Confirmar" }] };
      return { texto: `eco ${boton ?? x}` };
    },
  };
  const enviar = crearEnvio({
    config, fetch: async (_u, i) => { enviados.push(JSON.parse(i.body)); avisar?.(); return new Response("{}"); },
  });
  const url = `${await levantar(t, { bot, config, enviar })}/webhook`;
  const hasta = async (n) => { while (enviados.length < n) await new Promise((r) => { avisar = r; }); };
  const publicar = (mensajes, { secreto = "s", phone = "1" } = {}) => {
    const body = JSON.stringify({ entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: phone }, messages: mensajes } }] }] });
    const firma = "sha256=" + createHmac("sha256", secreto).update(body).digest("hex");
    return fetch(url, { method: "POST", body, headers: { "x-hub-signature-256": firma } });
  };
  const msg = (id, body, from = "56") => ({ id, from, type: "text", text: { body } });

  assert.equal(await (await fetch(`${url}?hub.mode=subscribe&hub.verify_token=v&hub.challenge=123`)).text(), "123");
  assert.equal((await fetch(`${url}?hub.mode=subscribe&hub.verify_token=mal&hub.challenge=1`)).status, 403);
  assert.equal((await publicar([msg("0", "x")], { secreto: "mal" })).status, 401);
  assert.equal((await fetch(url, { method: "POST", body: "{}" })).status, 401);
  assert.equal((await publicar([msg("0", "x")], { phone: "otro" })).status, 200);

  await publicar([msg("1", "lento"), msg("2", "rápido")]);
  await publicar([msg("1", "lento")]);
  await publicar([msg("3", "falla"), { id: "4", from: "56", type: "audio" }, msg("5", "resumen"),
    { id: "6", from: "56", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "confirmar:1", title: "Confirmar" } } }]);
  await hasta(6);
  assert.deepEqual(enviados.slice(0, 3).map((e) => e.text.body), ["eco lento", "eco rápido", "disculpa"]);
  assert.match(enviados[3].text.body, /solo puedo leer/);
  assert.equal(enviados[4].interactive.action.buttons[0].reply.id, "confirmar:1");
  assert.equal(enviados[5].text.body, "eco confirmar:1");

  await publicar(Array.from({ length: 35 }, (_, i) => msg(`m${i}`, "y", "57")));
  await hasta(37);
  await publicar([msg("fin", "lento", "58")]);
  await hasta(38);
  assert.equal(enviados.length, 38); // 6 + 30 + aviso de límite + 1
  assert.match(enviados[36].text.body, /muchos mensajes/);

  await publicar([{ id: "u1", from_user_id: "CL.123abc", type: "text", text: { body: "sin teléfono" } }]);
  await hasta(39);
  assert.equal(enviados[38].recipient, "CL.123abc");
  assert.equal(enviados[38].to, undefined);
  assert.equal(enviados[0].to, "56");
});

test("panel: clave, protección y avisos al cliente", async (t) => {
  const { pedidos, negocio } = armar();
  const avisos = [];
  let cae = false;
  const enviar = async (para, m) => { if (cae) throw new Error("simulado"); avisos.push([para, m.texto]); };
  const base = await levantar(t, { bot: {}, config: {}, enviar, panel: crearPanel({ negocio, pedidos, clave: "clave-larga-de-prueba", enviar }) });
  const auth = { Authorization: `Basic ${btoa("local:clave-larga-de-prueba")}` };
  const cambiar = (id, cuerpo, extra = { "X-Panel": "1" }) =>
    fetch(`${base}/panel/pedidos/${id}`, { method: "POST", headers: { ...auth, ...extra }, body: JSON.stringify(cuerpo) });
  pedidos.preparar("569", entrada({ nombre: "<b>Ana</b>" }));
  pedidos.confirmar("569");

  for (const ruta of ["/panel", "/panel/panel.js", "/panel/pedidos"]) {
    assert.equal((await fetch(base + ruta)).status, 401);
    assert.equal((await fetch(base + ruta, { headers: auth })).status, 200);
  }
  assert.equal((await fetch(`${base}/panel/pedidos`, { headers: { Authorization: `Basic ${btoa("local:mala")}` } })).status, 401);
  assert.equal((await cambiar(1, { estado: "aceptado" }, {})).status, 403);
  assert.equal((await cambiar(1, { estado: "pagado" })).status, 400);
  assert.equal((await cambiar(1, { estado: "aceptado" })).status, 200);
  assert.equal((await cambiar(1, { estado: "aceptado" })).status, 409);
  assert.equal(avisos.length, 1);
  assert.match(avisos[0][1], /Aceptamos tu pedido #1.*18:30/);
  const agotar = (cuerpo, extra = { "X-Panel": "1" }) =>
    fetch(`${base}/panel/disponibilidad`, { method: "POST", headers: { ...auth, ...extra }, body: JSON.stringify(cuerpo) });
  const manjar = { tipo: "sabores", nombre: "Manjar", disponible: false };
  assert.equal((await fetch(`${base}/panel/disponibilidad`)).status, 401);
  assert.equal((await agotar(manjar, {})).status, 403);
  assert.equal((await agotar({ ...manjar, nombre: "Nada" })).status, 400);
  assert.equal((await agotar(null)).status, 400);
  assert.equal((await agotar(manjar)).status, 200);
  const { sabores } = await (await fetch(`${base}/panel/disponibilidad`, { headers: auth })).json();
  assert.equal(sabores.find((s) => s.nombre === "Manjar").disponible, false);
  cae = true;
  assert.equal((await cambiar(1, { estado: "listo" })).status, 200);
  const [p] = await (await fetch(`${base}/panel/pedidos`, { headers: auth })).json();
  assert.equal(p.estado, "listo");
  assert.equal(p.avisado, 0);
});

// El mismo código que usa la página del catálogo.
const contexto = { window: {} };
runInNewContext(readFileSync(new URL("../catalogo/mensaje.js", import.meta.url), "utf8"), contexto);
const mensajeWeb = (cambios = {}) => contexto.window.armarMensaje({
  tienda: "Heladería Ejemplo", lineas: [{ cantidad: 2, nombre: "Paleta", precio: 1500 }], total: 3000,
  local: "Avenida Norte 45", hora: "17:00", nombre: " Ana  Paz ", notas: "con\nservilletas", ...cambios,
});
const TORTA = { lineas: [{ cantidad: 1, nombre: "Torta", precio: null }], total: null };

test("pedido del catálogo: se registra sin usar el modelo", async () => {
  const { bot, pedidos, solicitudes } = armar();
  assert.match((await bot.responder("569", mensajeWeb())).texto, /Recibimos tu pedido #1/);
  const [p] = pedidos.listar();
  assert.deepEqual([p.items, p.total, p.local, p.nombre, p.notas, p.hora_retiro],
    [["2 × Paleta"], 3000, "Avenida Norte 45", "Ana Paz", "con servilletas", "17:00"]);
  assert.equal(solicitudes.length, 0);
});

test("pedido del catálogo: precio cambiado, incompleto, modificado o imposible", async () => {
  const { bot, pedidos, solicitudes, negocio } = armar();
  pedidos.cambiarPrecio("Paleta", 1800);
  const r = await bot.responder("a", mensajeWeb());
  assert.match(r.texto, /Total: \$3\.600/);
  assert.equal(r.botones.length, 2);
  assert.equal(pedidos.listar().length, 0);
  await bot.responder("b", mensajeWeb({ hora: "" }));
  await bot.responder("c", mensajeWeb({ hora: "15:05" }));
  await bot.responder("d", `${mensajeWeb()}\n¿Aceptan débito?`);
  await bot.responder("e", mensajeWeb({ local: null }));
  assert.equal(solicitudes.length, 4); // lo resuelve el modelo conversando
  assert.equal(pedidos.listar().length, 0);
  assert.equal(leerPedidoWeb("hola", negocio), null);
  assert.match((await bot.responder("f", mensajeWeb({ notas: "soy alérgica al maní" }))).texto, /Total: \$3\.600[^]*no puede asegurar/);
});

test("el catálogo real se entiende completo", () => {
  const real = cargarNegocio();
  for (const p of real.productos) {
    const local = real.locales.find((l) => l.id === p.local) ?? real.locales[0];
    const t = mensajeWeb({ tienda: real.nombre, lineas: [{ cantidad: 1, nombre: p.nombre, precio: 1000 }], local: local.nombre });
    assert.deepEqual(leerPedidoWeb(t, real).pedido.items, [{ producto: p.nombre, cantidad: 1, sabores: [] }]);
  }
});

test("pedido del catálogo con sabores y frutales", async () => {
  const { bot, pedidos, solicitudes, negocio } = armar([], cargarNegocio());
  const promo = "Promo medio litro helado + 4 frutales a elección";
  const pedir = (id, sabores, nombre = promo, precio = 10000) => bot.responder(id, mensajeWeb({
    tienda: negocio.nombre, lineas: [{ cantidad: 1, nombre, precio, sabores }], total: precio, local: "19 de Mayo 851",
  }));
  const pina = Array(4).fill("Frutal Piña");
  assert.match((await pedir("a", ["Oreo", "Coco", ...pina])).texto, /Recibimos tu pedido #1/);
  assert.deepEqual(pedidos.listar()[0].items, [`1 × ${promo} (Oreo, Coco, ${pina.join(", ")})`]);
  for (const s of negocio.sabores.filter((x) => !x.frutal)) {
    assert.match((await pedir(s.nombre, [s.nombre], "Pote familiar 1 litro", 15000)).texto, /Recibimos/);
  }
  assert.equal(solicitudes.length, 0);
  await pedir("b", ["Oreo", "Frutal Piña"]); // faltan frutales
  await pedir("c", pina); // falta el sabor
  await pedir("d", ["Oreo", "Frutal Piña"], "Medio litro de helado", 7000); // no lleva frutales
  await pedir("e", ["Oreo", "Coco", "Manjar", "Membrillo"], "Medio litro de helado", 7000);
  pedidos.cambiarDisponibilidad("sabores", "Oreo", false);
  await pedir("f", ["Oreo"], "Medio litro de helado", 7000);
  assert.equal(solicitudes.length, 5); // lo resuelve el modelo conversando
  assert.match(JSON.stringify(solicitudes.at(-1).messages), /Agotado ahora: sabor Oreo/);
});

test("pedido sin precio: el local lo envía y el cliente lo acepta o no", async (t) => {
  const { bot, pedidos, negocio, reloj } = armar();
  const avisos = [];
  const enviar = async (_para, m) => { avisos.push(m); };
  const base = await levantar(t, { bot: {}, config: {}, enviar, panel: crearPanel({ negocio, pedidos, clave: "clave-larga-de-prueba", enviar }) });
  const cambiar = async (id, cuerpo) => (await fetch(`${base}/panel/pedidos/${id}`, {
    method: "POST", headers: { Authorization: `Basic ${btoa("local:clave-larga-de-prueba")}`, "X-Panel": "1" }, body: JSON.stringify(cuerpo),
  })).status;

  assert.match((await bot.responder("a", mensajeWeb(TORTA))).texto, /te enviará el precio/);
  assert.equal(await cambiar(1, { estado: "aceptado" }), 409);
  for (const total of [undefined, null, 0, -5, 1.5, "900"]) assert.equal(await cambiar(1, { estado: "cotizado", total }), 400);
  assert.equal(await cambiar(1, { estado: "cotizado", total: 9000 }), 200);
  assert.match(avisos[0].texto, /\$9\.000/);
  assert.equal(await cambiar(1, { estado: "aceptado" }), 409); // solo el cliente acepta el precio
  assert.match((await bot.responder("b", "Confirmar", avisos[0].botones[0].id)).texto, /ya no está vigente/);
  assert.match((await bot.responder("a", "Confirmar", avisos[0].botones[0].id)).texto, /en preparación/);
  assert.equal(pedidos.listar()[0].estado, "aceptado");
  assert.equal(pedidos.listar()[0].total, 9000);

  await bot.responder("b", mensajeWeb(TORTA));
  await cambiar(2, { estado: "cotizado", total: 9000 });
  assert.match((await bot.responder("b", "Cancelar", avisos[1].botones[1].id)).texto, /#2 quedó cancelado/);
  await bot.responder("c", mensajeWeb(TORTA));
  await cambiar(3, { estado: "cotizado", total: 9000 });
  reloj.ms += 3 * 60 * 60 * 1000;
  assert.match((await bot.responder("c", "confirmar")).texto, /Ya pasó la hora/);
  assert.equal(pedidos.listar().find((p) => p.id === 3).estado, "cancelado");
});

test("sitio: catálogo con precios del panel, sin exponer otros archivos", async (t) => {
  const { pedidos, negocio, bot, solicitudes } = armar();
  const base = await levantar(t, { bot: {}, config: {}, sitio: crearCatalogo({ negocio }), panel: crearPanel({ negocio, pedidos, clave: "clave-larga-de-prueba" }) });
  const precio = (nombre, valor, extra = { "X-Panel": "1" }) => fetch(`${base}/panel/precio`, {
    method: "POST", headers: { Authorization: `Basic ${btoa("local:clave-larga-de-prueba")}`, ...extra }, body: JSON.stringify({ nombre, precio: valor }),
  });
  assert.equal((await precio("Torta", 12000, {})).status, 403);
  assert.equal((await precio("Torta", "12000")).status, 400);
  assert.equal((await precio("Nada", 12000)).status, 400);
  assert.equal((await precio("Torta", 12000)).status, 200);
  pedidos.cambiarDisponibilidad("productos", "Paleta", false);
  const c = { window: {} };
  runInNewContext(await (await fetch(`${base}/datos.js`)).text(), c);
  const producto = (n) => c.window.CATALOGO.categorias[0].productos.find((p) => p.nombre === n);
  assert.equal(producto("Torta").precio, 12000);
  assert.equal(producto("Paleta").disponible, false);
  await bot.responder("a", "¿cuánto vale la torta?");
  assert.match(solicitudes[0].system[0].text, /\$12\.000/);

  for (const ruta of ["/", "/mensaje.js", "/fotos/membrillo.jpg", "/logo/logo.svg"]) assert.equal((await fetch(base + ruta)).status, 200, ruta);
  for (const ruta of ["/README.md", "/..%2fpackage.json", "/%2e%2e/src/bot.js", "/fotos", "/no.js", "/.env", "/logo/propuestas/comparacion.png"]) {
    assert.equal((await fetch(base + ruta)).status, 404, ruta);
  }
});

test("los precios del panel sobreviven a un reinicio", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "heladeria-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const abrir = () => crearPedidos({ negocio: negocioNuevo(), ruta: join(dir, "p.db") });
  const uno = abrir();
  uno.cambiarPrecio("Torta", 12000);
  uno.cambiarPrecio("Paleta", null);
  uno.cerrar();
  const dos = abrir();
  const precio = (n) => dos.disponibilidad().productos.find((p) => p.nombre === n).precio;
  assert.deepEqual([precio("Torta"), precio("Paleta")], [12000, null]);
  dos.cerrar();
});
