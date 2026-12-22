import { readFile } from "node:fs/promises";

const CARPETA = new URL("../catalogo/", import.meta.url);
const TIPOS = {
  html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml", jpg: "image/jpeg", png: "image/png", ttf: "font/ttf",
};
// Solo esta forma de ruta: sin puntos en las carpetas no se puede salir de catalogo/.
const ARCHIVO = /^(?:[\w-]+\/)*[\w-]+\.(html|js|svg|jpg|png|ttf)$/;

// Sirve el catálogo web con los precios y la disponibilidad del panel.
export function crearCatalogo({ negocio, extra = {} }) {
  return async function catalogo(req, res, ruta) {
    const fin = (codigo, tipo, cuerpo, cache = "no-cache") => res.writeHead(codigo, {
      "Content-Type": tipo, "Cache-Control": cache, "X-Content-Type-Options": "nosniff",
    }).end(req.method === "HEAD" ? undefined : cuerpo);
    const nombre = ruta === "/" ? "index.html" : ruta.slice(1);
    const tipo = TIPOS[nombre.match(ARCHIVO)?.[1]];
    if (!tipo || nombre.startsWith("logo/propuestas/")) return fin(404, "text/plain; charset=utf-8", "No existe");
    if (req.method !== "GET" && req.method !== "HEAD") return fin(405, "text/plain; charset=utf-8", "");
    if (nombre === "datos.js") return fin(200, tipo, `window.CATALOGO = ${JSON.stringify({ ...negocio, ...extra })};`);
    try {
      const cuerpo = await readFile(new URL(nombre, CARPETA));
      return fin(200, tipo, cuerpo, /html|js$/.test(nombre) ? "no-cache" : "public, max-age=86400");
    } catch (e) {
      if (e.code !== "ENOENT" && e.code !== "EISDIR") throw e;
      return fin(404, "text/plain; charset=utf-8", "No existe");
    }
  };
}

// Lee el mensaje de catalogo/mensaje.js. Devuelve null si falta algo o si el cliente lo modificó.
export function leerPedidoWeb(texto, negocio) {
  const lineas = texto.normalize("NFC").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!/^Hola .+, quiero hacer este pedido:$/.test(lineas.shift() ?? "")) return null;
  const items = [];
  const d = {};
  for (const l of lineas) {
    const item = l.match(/^• (\d{1,3}) x (.+?)(?: \[([^\]]+)\])?(?: \(\$[\d.]+\))?$/);
    const campo = l.match(/^(Total|Retiro en|Hora|Nombre|Comentarios):? (.+)$/);
    if (item) {
      items.push({ producto: item[2], cantidad: Number(item[1]), sabores: item[3]?.split(", ") ?? [] });
    } else if (campo && !(campo[1] in d)) {
      d[campo[1]] = campo[2];
    } else if (l !== "¿Me confirman precio y disponibilidad?") {
      return null;
    }
  }
  const local = negocio.locales.find((x) => x.nombre === d["Retiro en"]);
  if (!items.length || !local || !d.Hora || !d.Nombre) return null;
  return {
    pedido: { items, local: local.nombre, nombre: d.Nombre, hora_retiro: d.Hora, notas: d.Comentarios ?? "" },
    total: d.Total ? Number(d.Total.replace(/\D/g, "")) : null,
  };
}
