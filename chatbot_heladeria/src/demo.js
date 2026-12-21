// Demostración completa en este computador: catálogo, WhatsApp simulado, chatbot y panel. Nada se guarda ni se envía.
// Los pedidos del catálogo no usan IA. Las preguntas usan la API si hay ANTHROPIC_API_KEY, o tu sesión de Claude Code.
// --hora=15:00: simula esa hora, útil con los locales cerrados.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { crearBot } from "./bot.js";
import { crearCatalogo } from "./catalogo.js";
import { clienteClaudeCode } from "./cliente-claude-code.js";
import { leerCuerpo } from "./http.js";
import { cargarNegocio, desfaseHasta } from "./negocio.js";
import { crearPanel } from "./panel.js";
import { crearPedidos } from "./pedidos.js";
import { crearServidor } from "./whatsapp.js";

const CLIENTE = "56900000000"; // teléfono ficticio
const { values: op } = parseArgs({ options: { hora: { type: "string" } } });
const negocio = cargarNegocio();
const desfase = desfaseHasta(negocio, op.hora);
const reloj = () => Date.now() + desfase;
const pedidos = crearPedidos({ negocio, reloj });
const bot = crearBot({ negocio, pedidos, reloj, ...(!process.env.ANTHROPIC_API_KEY && { cliente: clienteClaudeCode }) });

const mensajes = [];
const enviar = async (_para, m) => { mensajes.push({ de: "local", ...m }); };
const pagina = readFileSync(new URL("../public/demo.html", import.meta.url));
const catalogo = crearCatalogo({ negocio, extra: { chat: "/demo", desfase } });
const puerto = Number(process.env.PORT || 3000);

async function sitio(req, res, ruta) {
  const json = (codigo, datos) => res.writeHead(codigo, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(datos));
  if (ruta === "/demo") return res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(pagina);
  if (ruta !== "/demo/mensajes") return catalogo(req, res, ruta);
  if (req.method === "POST") {
    if (req.headers["x-panel"] !== "1") return json(403, {});
    const { texto, boton } = JSON.parse(await leerCuerpo(req, 10_000));
    mensajes.push({ de: "cliente", texto });
    try {
      await enviar(CLIENTE, await bot.responder(CLIENTE, texto, boton));
    } catch (e) {
      console.error("Error al responder:", e.message);
      await enviar(CLIENTE, { texto: bot.disculpa });
    }
  }
  return json(200, mensajes);
}

const servidor = crearServidor({ bot, config: {}, enviar, sitio, panel: crearPanel({ negocio, pedidos, clave: "demo", enviar }) });
servidor.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `El puerto ${puerto} está ocupado. Usa otro, por ejemplo: PORT=3001 npm run demo` : e.message);
  process.exit(1);
});
// Solo accesible desde este computador.
servidor.listen(puerto, "127.0.0.1", () => console.log(`Catálogo: http://localhost:${puerto}/
WhatsApp simulado: http://localhost:${puerto}/demo
Panel: http://localhost:${puerto}/panel (usuario: local, clave: demo)`));
