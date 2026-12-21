// npm run publico: deja el sistema en internet con un túnel temporal de Cloudflare, para probar.
//   1. Inicia el servidor (catálogo, panel y WhatsApp).
//   2. Abre el túnel y espera a que su dirección responda.
//   3. Si .env tiene WHATSAPP_APP_ID, cambia el webhook de Meta a la dirección nueva.
//   4. Guarda un QR del catálogo en qr/ y lo muestra en la terminal.
// La dirección cambia cada vez: no imprimas el QR. Ctrl+C lo detiene todo.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";

const env = process.env;
const raiz = fileURLToPath(new URL("..", import.meta.url));
const puerto = Number(env.PORT || 3000);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hijos = [];
let saliendo = false;

function salir(codigo, mensaje) {
  if (saliendo) return;
  saliendo = true;
  if (mensaje) console.error(`\n${mensaje}`);
  for (const h of hijos) h.kill("SIGTERM");
  setTimeout(() => process.exit(codigo), 500);
}
process.on("SIGINT", () => salir(0, "Deteniendo el servidor y el túnel..."));
process.on("SIGTERM", () => salir(0));

function iniciar(nombre, comando, args, alSalir) {
  const h = spawn(comando, args, { cwd: raiz, stdio: ["ignore", "pipe", "pipe"] });
  hijos.push(h);
  h.on("error", (e) => salir(1, e.code === "ENOENT" ? `No encontré ${comando}.` : `${nombre}: ${e.message}`));
  h.on("exit", (c) => salir(c || 1, `${nombre} se detuvo${c ? ` (código ${c})` : ""}.`));
  alSalir?.(h);
  return h;
}

// 1. Servidor: sus mensajes se muestran tal cual.
const servidor = iniciar("El servidor", process.execPath, ["--env-file-if-exists=.env", "src/server.js"]);
servidor.stdout.pipe(process.stdout);
servidor.stderr.pipe(process.stderr);

// 2. Túnel
const cloudflared = [`${homedir()}/.local/bin/cloudflared`, "/usr/local/bin/cloudflared", "/usr/bin/cloudflared"].find(existsSync) ?? "cloudflared";
const tunel = iniciar("El túnel", cloudflared, ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${puerto}`]);
tunel.stdout.resume(); // se descarta, pero hay que leerlo para que el túnel no se bloquee
const url = await new Promise((resolver) => {
  let texto = "";
  const plazo = setTimeout(() => salir(1, "El túnel no entregó una dirección en 60 segundos. ¿Hay internet?"), 60_000);
  tunel.stderr.on("data", (d) => {
    if (texto === null) return; // ya tenemos la dirección
    texto += d;
    const m = texto.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m) { texto = null; clearTimeout(plazo); resolver(m[0]); }
  });
});

console.log("\nEsperando que la dirección pública responda...");
let responde = false;
for (let i = 0; i < 45 && !responde; i++) {
  try { responde = (await (await fetch(`${url}/salud`, { signal: AbortSignal.timeout(5000) })).text()) === "ok"; } catch { /* aún no */ }
  if (!responde) await espera(2000);
}
if (!responde) salir(1, "La dirección pública no respondió en 90 segundos.");

// 3. Webhook de Meta
const graph = `https://graph.facebook.com/${env.GRAPH_VERSION || "v26.0"}`;
let webhook = "no cambiado: falta WHATSAPP_APP_ID en .env. Cámbialo a mano en Meta.";
if (env.WHATSAPP_APP_ID && env.WHATSAPP_APP_SECRET && env.WHATSAPP_VERIFY_TOKEN) {
  try {
    const r = await fetch(`${graph}/${encodeURIComponent(env.WHATSAPP_APP_ID)}/subscriptions`, {
      method: "POST",
      body: new URLSearchParams({
        object: "whatsapp_business_account", callback_url: `${url}/webhook`, fields: "messages",
        verify_token: env.WHATSAPP_VERIFY_TOKEN, access_token: `${env.WHATSAPP_APP_ID}|${env.WHATSAPP_APP_SECRET}`,
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const d = await r.json();
    webhook = d.success ? "✔ actualizado a esta dirección" : `✖ Meta respondió: ${d.error?.message ?? r.status}`;
  } catch (e) {
    webhook = `✖ no se pudo cambiar: ${e.message}`;
  }
}

// El token de prueba de WhatsApp caduca en pocas horas: avisar si ya no sirve.
let token = "falta WHATSAPP_TOKEN en .env";
if (env.WHATSAPP_TOKEN) {
  try {
    const t = env.WHATSAPP_TOKEN;
    const d = (await (await fetch(`${graph}/debug_token?input_token=${encodeURIComponent(t)}`, {
      headers: { Authorization: `Bearer ${t}` }, signal: AbortSignal.timeout(15_000),
    })).json()).data;
    const hasta = d?.expires_at ? new Date(d.expires_at * 1000).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit" }) : null;
    token = d?.is_valid ? `✔ válido${hasta ? ` hasta las ${hasta}` : ""}` : "✖ caducado: genera otro en Meta, pégalo en .env y vuelve a ejecutar";
  } catch {
    token = "✖ caducado o inválido: genera otro en Meta, pégalo en .env y vuelve a ejecutar";
  }
}

// 4. QR
let qr = "no creado: instala qrencode (sudo apt install qrencode)";
const hayQr = spawnSync("qrencode", ["--version"]).status === 0;
if (hayQr) {
  mkdirSync(`${raiz}qr`, { recursive: true });
  const comun = ["-m", "4", "-l", "M", "--foreground=43142A", `${url}/`];
  spawnSync("qrencode", ["-s", "16", "-o", `${raiz}qr/catalogo.png`, ...comun]);
  spawnSync("qrencode", ["-t", "SVG", "-o", `${raiz}qr/catalogo.svg`, ...comun]);
  qr = `${raiz}qr/catalogo.png (y .svg)`;
}

console.log(`
──────────────────────────────────────────────
 En internet (temporal, cambia en cada inicio)
──────────────────────────────────────────────
 Catálogo:  ${url}/
 Panel:     ${url}/panel   (usuario: local, clave: PANEL_CLAVE de .env)
 Webhook:   ${url}/webhook ${webhook}
 Token:     ${token}
 QR:        ${qr}
──────────────────────────────────────────────`);
if (hayQr) process.stdout.write(spawnSync("qrencode", ["-t", "ANSIUTF8", "-m", "2", `${url}/`]).stdout);
console.log("Ctrl+C para detener todo.\n");
