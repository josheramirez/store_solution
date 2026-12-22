import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const pesos = (n) => `$${String(n).replace(/\B(?=(\d{3})+$)/g, ".")}`;
export const precioValido = (p) => p === null || (Number.isInteger(p) && p > 0 && p <= 10_000_000);

// El catálogo web, el bot y el panel usan el mismo archivo: catalogo/datos.js.
export function cargarNegocio(ruta = new URL("../catalogo/datos.js", import.meta.url)) {
  const contexto = { window: {} };
  runInNewContext(readFileSync(ruta, "utf8"), contexto);
  const n = { sabores: [], fechas_especiales: {}, preguntas_frecuentes: [], ...JSON.parse(JSON.stringify(contexto.window.CATALOGO)) };
  // Las mismas fichas que n.categorias, en una lista. No enumerable, para no publicarlas dos veces.
  Object.defineProperty(n, "productos", { value: n.categorias.flatMap((c) => c.productos) });

  const exigir = (ok, mensaje) => { if (!ok) throw new Error(`datos.js: ${mensaje}`); };
  for (const campo of ["nombre", "ciudad", "zona_horaria", "contacto_humano"]) exigir(n[campo], `falta ${campo}`);
  exigir(/^\d{8,15}$/.test(n.whatsapp), "whatsapp debe llevar solo números, con código de país");
  for (const p of n.productos) {
    p.max_sabores ??= 0;
    p.frutales ??= 0;
    exigir(p.nombre && precioValido(p.precio), `precio inválido en "${p.nombre}" (null si falta confirmarlo)`);
    exigir(Number.isInteger(p.max_sabores) && p.max_sabores >= 0, `max_sabores inválido en "${p.nombre}"`);
    exigir(Number.isInteger(p.frutales) && p.frutales >= 0, `frutales inválido en "${p.nombre}"`);
    exigir(p.local === null || n.locales.some((l) => l.id === p.local), `local desconocido en "${p.nombre}"`);
  }
  for (const lista of [n.productos, n.sabores, n.locales]) {
    exigir(new Set(lista.map((x) => x.nombre)).size === lista.length, "hay nombres repetidos");
  }
  exigir([...n.productos, ...n.sabores].every((x) => typeof x.disponible === "boolean"), '"disponible" debe ser true o false');
  exigir(n.sabores.every((s) => !/[,[\]]/.test(s.nombre)), "los sabores no pueden llevar comas ni corchetes");
  const rango = (a, b) => HORA.test(a) && HORA.test(b) && a < b;
  for (const l of n.locales) {
    exigir(rango(l.abre, l.cierra) && l.dias.every((d) => d in DIAS), `horario inválido en ${l.nombre}`);
  }
  for (const [fecha, h] of Object.entries(n.fechas_especiales)) exigir(h === null || rango(...h), `horario inválido en ${fecha}`);
  exigir(Number.isInteger(n.minutos_preparacion) && n.minutos_preparacion >= 0, "minutos_preparacion inválido");
  exigir(Number.isInteger(n.maximo_unidades) && n.maximo_unidades > 0, "maximo_unidades inválido");
  return n;
}

// Fecha, día y hora en la ciudad del negocio.
export function momentoLocal(negocio, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: negocio.zona_horaria, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(ms).map((x) => [x.type, x.value]));
  const fecha = `${p.year}-${p.month}-${p.day}`;
  return { fecha, dia: DIAS[new Date(`${fecha}T12:00Z`).getUTCDay()], hora: `${p.hour}:${p.minute}` };
}

// [abre, cierra] de un local en ese momento, o null si no abre ese día.
export function horarioDe(negocio, local, { fecha, dia }) {
  if (fecha in negocio.fechas_especiales) return negocio.fechas_especiales[fecha];
  return local.dias.includes(DIAS.indexOf(dia)) ? [local.abre, local.cierra] : null;
}

export const aMinutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));

// Para pruebas: milisegundos que hay que sumar para simular esa hora de hoy.
export function desfaseHasta(negocio, hora) {
  if (hora === undefined) return 0;
  if (!HORA.test(hora)) throw new Error("Usa el formato --hora=15:00");
  return (aMinutos(hora) - aMinutos(momentoLocal(negocio, Date.now()).hora)) * 60_000;
}
