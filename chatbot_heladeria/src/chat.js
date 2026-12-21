// Prueba del bot en la terminal, sin WhatsApp. Los pedidos no se guardan.
// --claude-code: usa tu sesión de Claude Code en vez de la API.
// Para ver también el catálogo y el panel: npm run demo.
// --hora=15:00: simula que el chat empieza a esa hora de hoy.
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { crearBot } from "./bot.js";
import { clienteClaudeCode } from "./cliente-claude-code.js";
import { cargarNegocio, desfaseHasta, momentoLocal } from "./negocio.js";
import { crearPedidos } from "./pedidos.js";

const CLIENTE = "56900000000"; // teléfono ficticio

const { values: op } = parseArgs({ options: { "claude-code": { type: "boolean" }, hora: { type: "string" } } });
const negocio = cargarNegocio();
const desfase = desfaseHasta(negocio, op.hora);
const reloj = () => Date.now() + desfase;
const pedidos = crearPedidos({ negocio, reloj });
const bot = crearBot({
  negocio, reloj, pedidos,
  ...(op["claude-code"] && { cliente: clienteClaudeCode }),
});

const rl = createInterface({ input: process.stdin, output: process.stdout });
const m = momentoLocal(negocio, reloj());
console.log(`${negocio.nombre}, ${m.dia} ${m.hora}: escribe tu pregunta (Ctrl+C para salir)`);
let cerrado = false;
rl.on("close", () => { cerrado = true; });
rl.setPrompt("\nTú: ");

rl.prompt();
for await (const linea of rl) {
  if (linea.trim()) {
    try {
      const r = await bot.responder(CLIENTE, linea.trim());
      console.log(`\nBot: ${r.texto}`);
      if (r.botones) console.log('[Aquí WhatsApp muestra botones. Escribe "confirmar" o "cancelar"]');
    } catch (e) {
      console.error(`\nError: ${e.message}`);
    }
  }
  if (!cerrado) rl.prompt();
}
