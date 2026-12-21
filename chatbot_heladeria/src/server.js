import { fileURLToPath } from "node:url";
import { crearBot } from "./bot.js";
import { crearCatalogo } from "./catalogo.js";
import { cargarNegocio } from "./negocio.js";
import { crearPanel } from "./panel.js";
import { crearPedidos } from "./pedidos.js";
import { crearEnvio, crearServidor } from "./whatsapp.js";

const env = process.env;
const salir = (mensaje) => { console.error(mensaje); process.exit(1); };

const requeridas = ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN", "PANEL_CLAVE"];
const faltan = requeridas.filter((v) => !env[v]);
if (faltan.length) salir(`Faltan variables en .env: ${faltan.join(", ")}`);
if (env.PANEL_CLAVE.length < 16) salir("PANEL_CLAVE debe tener al menos 16 caracteres.");
const negocio = cargarNegocio();

const config = {
  token: env.WHATSAPP_TOKEN,
  phoneId: env.WHATSAPP_PHONE_ID,
  appSecret: env.WHATSAPP_APP_SECRET,
  verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  graphVersion: env.GRAPH_VERSION || "v26.0",
};
const pedidos = crearPedidos({
  negocio, ruta: env.DB_RUTA || fileURLToPath(new URL("../datos/pedidos.db", import.meta.url)),
});
const enviar = crearEnvio({ config });
const puerto = Number(env.PORT || 3000);
crearServidor({
  bot: crearBot({ negocio, pedidos }), config, enviar,
  panel: crearPanel({ negocio, pedidos, clave: env.PANEL_CLAVE, enviar }),
  sitio: crearCatalogo({ negocio }),
}).listen(puerto, () => console.log(`Bot de ${negocio.nombre} en el puerto ${puerto}. Catálogo en / y panel en /panel`));
