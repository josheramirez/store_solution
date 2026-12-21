// Solo para pruebas en la terminal: responde con tu sesión de Claude Code en vez de la API.
// Imita cliente.beta.messages.create y emula la herramienta de pedidos con salida estructurada.
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";

const ROLES = { user: "cliente", assistant: "asistente", system: "sistema" };
const aTexto = (c) =>
  typeof c === "string" ? c : c.map((b) => b.text ?? b.content ?? JSON.stringify(b.input)).join("\n");

function ejecutar({ modelo, esfuerzo, system, prompt, esquema }) {
  return new Promise((resolver, rechazar) => {
    const proceso = spawn("claude", [
      "-p", "--model", modelo, "--effort", esfuerzo, "--tools", "", "--restricted", "--strict-mcp-config",
      "--disable-slash-commands", "--no-session-persistence", "--output-format", "json",
      "--system-prompt", system, "--json-schema", JSON.stringify(esquema),
    ], { cwd: tmpdir(), timeout: 120_000 }); // fuera del proyecto, para no cargar sus archivos
    let salida = "";
    let errores = "";
    proceso.stdout.on("data", (x) => { salida += x; });
    proceso.stderr.on("data", (x) => { errores += x; });
    proceso.stdin.on("error", () => {}); // el motivo real llega por "error" o "close"
    proceso.on("error", (e) => rechazar(e.code === "ENOENT" ? new Error("No encontré el comando claude.") : e));
    proceso.on("close", (codigo) => {
      let r;
      try { r = JSON.parse(salida); } catch { /* se informa abajo */ }
      if (r?.structured_output) return resolver(r.structured_output);
      rechazar(new Error(`Claude Code no respondió bien (código ${codigo}): ${(r?.result || errores || salida).slice(0, 300)}`));
    });
    proceso.stdin.end(prompt);
  });
}

async function create({ model, system, messages, tools, output_config }) {
  const [h] = tools;
  const r = await ejecutar({
    modelo: model,
    esfuerzo: output_config.effort,
    system: `${system[0].text}\n\nLa herramienta ${h.name} (${h.description}) se usa respondiendo con tipo "pedido" y el campo pedido completo. Para cualquier otro mensaje al cliente usa tipo "respuesta" y el campo texto.`,
    prompt: `Conversación hasta ahora. Responde al último mensaje del cliente.\n\n${messages.map((m) => `[${ROLES[m.role]}] ${aTexto(m.content)}`).join("\n")}`,
    esquema: {
      type: "object", additionalProperties: false, required: ["tipo"],
      properties: { tipo: { type: "string", enum: ["respuesta", "pedido"] }, texto: { type: "string" }, pedido: h.input_schema },
    },
  });
  return r.tipo === "pedido"
    ? { stop_reason: "tool_use", content: [{ type: "tool_use", id: "prueba", name: h.name, input: r.pedido ?? {} }] }
    : { stop_reason: "end_turn", content: [{ type: "text", text: r.texto ?? "" }] };
}

export const clienteClaudeCode = { beta: { messages: { create } } };
