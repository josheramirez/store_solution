// npm run configurar: crea .env con las claves propias ya inventadas y revisa las de Meta y Anthropic.
// No muestra las claves ni envía mensajes. Se puede ejecutar las veces que haga falta.
import { createHmac, randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { cargarNegocio } from "./negocio.js";

const ruta = fileURLToPath(new URL("../.env", import.meta.url));
let texto = readFileSync(existsSync(ruta) ? ruta : new URL("../.env.example", import.meta.url), "utf8");
for (const clave of ["WHATSAPP_VERIFY_TOKEN", "PANEL_CLAVE"]) {
  texto = texto.replace(new RegExp(`^${clave}=[ \\t]*$`, "m"), () => `${clave}=${randomBytes(18).toString("base64url")}`);
}
writeFileSync(ruta, texto, { mode: 0o600 });
chmodSync(ruta, 0o600);

const env = parseEnv(texto);
let listo = true;
const ok = (m) => console.log(`✔ ${m}`);
const mal = (m) => { listo = false; console.log(`✖ ${m}`); };

async function pedir(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error?.message ?? `respondió ${r.status}`);
  return datos;
}
const revisar = async (nombre, tarea) => { try { await tarea(); } catch (e) { mal(`${nombre}: ${e.message}`); } };

const FALTA = {
  ANTHROPIC_API_KEY: "créala en https://platform.claude.com",
  WHATSAPP_TOKEN: "en Meta, WhatsApp > API Setup > Generate access token",
  WHATSAPP_PHONE_ID: "en Meta, WhatsApp > API Setup > Phone number ID",
  WHATSAPP_APP_SECRET: "en Meta, App settings > Basic > App secret",
};
for (const [clave, donde] of Object.entries(FALTA)) if (!env[clave]) mal(`Falta ${clave}: ${donde}`);
ok("WHATSAPP_VERIFY_TOKEN y PANEL_CLAVE están en .env");

const graph = `https://graph.facebook.com/${env.GRAPH_VERSION || "v26.0"}`;
await Promise.all([
  env.ANTHROPIC_API_KEY && revisar("Anthropic", async () => {
    const modelo = env.MODEL || "claude-haiku-5-5";
    await pedir(`https://api.anthropic.com/v1/models/${encodeURIComponent(modelo)}`, { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" });
    ok(`Anthropic acepta la clave y el modelo ${modelo}`);
  }),
  env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID && revisar("WhatsApp", async () => {
    const n = await pedir(`${graph}/${encodeURIComponent(env.WHATSAPP_PHONE_ID)}?fields=display_phone_number,verified_name`, { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` });
    ok(`WhatsApp conectado a ${n.display_phone_number} (${n.verified_name})`);
    const numero = String(n.display_phone_number).replace(/\D/g, "");
    if (numero !== cargarNegocio().whatsapp) {
      mal(`El catálogo envía los pedidos a otro número. Para usar este, pon whatsapp: "${numero}" en catalogo/datos.js`);
    }
  }),
  env.WHATSAPP_TOKEN && env.WHATSAPP_APP_SECRET && revisar("App secret", async () => {
    // Meta solo acepta esta firma si el secreto pertenece a la app del token.
    const firma = createHmac("sha256", env.WHATSAPP_APP_SECRET).update(env.WHATSAPP_TOKEN).digest("hex");
    await pedir(`${graph}/me?appsecret_proof=${firma}`, { Authorization: `Bearer ${env.WHATSAPP_TOKEN}` });
    ok("El App secret corresponde al token");
  }),
]);
console.log(listo ? "\nTodo listo: npm start" : "\nCompleta lo marcado con ✖ en .env y ejecuta de nuevo: npm run configurar");
process.exitCode = listo ? 0 : 1;
