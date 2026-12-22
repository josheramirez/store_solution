import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HORA, aMinutos, horarioDe, momentoLocal, pesos, precioValido } from "./negocio.js";

const BORRADOR_MS = 30 * 60 * 1000;
const MAX_LINEAS = 15;
const ALERGIAS = /al[eé]rg|cel[ií]ac|intoleran|gluten|lactosa/i;

// Estado nuevo -> estados desde los que el local puede llegar a él.
const TRANSICIONES = {
  cotizado: ["pendiente"], // el local envió el precio y falta que el cliente lo acepte
  aceptado: ["pendiente"],
  rechazado: ["pendiente", "cotizado", "aceptado"],
  listo: ["aceptado"],
  entregado: ["listo"],
  no_retirado: ["listo"],
};

export class ErrorPedido extends Error {}

const linea = (i) => `${i.cantidad} × ${i.producto}${i.sabores.length ? ` (${i.sabores.join(", ")})` : ""}`;

export function crearPedidos({ negocio, ruta = ":memory:", reloj = Date.now }) {
  if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true });
  const db = new DatabaseSync(ruta);
  db.exec(`
    CREATE TABLE IF NOT EXISTS borradores (
      cliente TEXT PRIMARY KEY, token TEXT NOT NULL, datos TEXT NOT NULL,
      esperando INTEGER NOT NULL, creado INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, cliente TEXT NOT NULL, nombre TEXT NOT NULL,
      local TEXT NOT NULL, notas TEXT NOT NULL,
      items TEXT NOT NULL, total INTEGER, fecha_retiro TEXT NOT NULL, hora_retiro TEXT NOT NULL,
      estado TEXT NOT NULL, avisado INTEGER, creado INTEGER NOT NULL, actualizado INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS disponibilidad (
      tipo TEXT NOT NULL, nombre TEXT NOT NULL, disponible INTEGER NOT NULL, PRIMARY KEY (tipo, nombre)
    );
    CREATE TABLE IF NOT EXISTS precios (producto TEXT PRIMARY KEY, precio INTEGER);
    CREATE INDEX IF NOT EXISTS pedidos_estado ON pedidos (estado, actualizado);
  `);
  const sql = (texto) => db.prepare(texto);

  // Lo marcado en el panel reemplaza los valores iniciales de datos.js.
  const catalogo = { sabores: negocio.sabores, productos: negocio.productos };
  for (const f of sql("SELECT * FROM disponibilidad").all()) {
    const x = catalogo[f.tipo].find((y) => y.nombre === f.nombre);
    if (x) x.disponible = f.disponible === 1;
  }
  for (const f of sql("SELECT * FROM precios").all()) {
    const x = negocio.productos.find((y) => y.nombre === f.producto);
    if (x) x.precio = f.precio;
  }

  // Precios y disponibilidad salen del catálogo, nunca lo que diga el modelo.
  function validar(datos, anticipacion) {
    const { items, nombre, hora_retiro: hora } = datos;
    const notas = typeof datos.notas === "string" ? datos.notas.replace(/\s+/g, " ").trim() : "";
    const error = (m) => { throw new ErrorPedido(m); };
    if (!Array.isArray(items) || !items.length) error("El pedido no tiene productos.");
    if (items.length > MAX_LINEAS) error(`Máximo ${MAX_LINEAS} líneas por pedido. Para más, derivar al contacto humano.`);
    if (notas.length > 300) error("Las notas no pueden superar las 300 letras.");
    const local = negocio.locales.find((l) => l.nombre === datos.local);
    if (!local) error("Falta elegir el local de retiro.");

    const detalle = items.map(({ producto, cantidad, sabores = [] }) => {
      const p = negocio.productos.find((x) => x.nombre === producto);
      if (!p) error(`No existe el producto "${producto}".`);
      if (!p.disponible) error(`${p.nombre} no está disponible.`);
      if (p.local && p.local !== local.id) {
        error(`${p.nombre} solo se retira en ${negocio.locales.find((l) => l.id === p.local).nombre}. Cada pedido se retira en un solo local.`);
      }
      if (!Number.isInteger(cantidad) || cantidad < 1) error(`Cantidad inválida de ${p.nombre}.`);
      if (!Array.isArray(sabores)) error(`Sabores inválidos de ${p.nombre}.`);
      const frutales = sabores.filter((s) => negocio.sabores.find((x) => x.nombre === s)?.frutal).length;
      const cremas = sabores.length - frutales;
      if (cremas > p.max_sabores) error(`${p.nombre} admite máximo ${p.max_sabores} sabores.`);
      if (p.max_sabores > 0 && !cremas) error(`Falta elegir los sabores de ${p.nombre}.`);
      if (frutales !== p.frutales) error(p.frutales ? `${p.nombre} lleva ${p.frutales} frutales y hay ${frutales}. Se pueden repetir.` : `${p.nombre} no lleva frutales.`);
      for (const s of sabores) {
        const sabor = negocio.sabores.find((x) => x.nombre === s);
        if (!sabor) error(`No existe el sabor "${s}".`);
        if (!sabor.disponible) error(`El sabor ${s} no está disponible.`);
      }
      return { producto, cantidad, sabores, subtotal: p.precio === null ? null : cantidad * p.precio };
    });
    if (detalle.reduce((n, i) => n + i.cantidad, 0) > negocio.maximo_unidades) {
      error(`Máximo ${negocio.maximo_unidades} unidades por pedido. Para más, derivar al contacto humano.`);
    }

    const cliente = typeof nombre === "string" ? nombre.replace(/\s+/g, " ").trim() : "";
    if (!cliente || cliente.length > 60) error("Falta el nombre de quien retira (máximo 60 letras).");

    const ahora = momentoLocal(negocio, reloj());
    const horario = horarioDe(negocio, local, ahora);
    if (!horario) error(`Hoy ${local.nombre} está cerrado y solo se toman pedidos para el mismo día.`);
    const [abre, cierra] = horario;
    if (!HORA.test(hora ?? "")) error("La hora de retiro debe tener formato HH:MM.");
    if (hora < abre || hora > cierra) error(`Hoy se puede retirar entre ${abre} y ${cierra}.`);
    if (aMinutos(hora) < aMinutos(ahora.hora) + anticipacion) {
      error(`Son las ${ahora.hora}. El retiro debe ser al menos ${anticipacion} minutos después, y antes de las ${cierra}.`);
    }
    return {
      items: detalle, nombre: cliente, local: local.nombre, notas, hora_retiro: hora, fecha_retiro: ahora.fecha,
      // Sin todos los precios no hay total: lo envía el local desde el panel.
      total: detalle.some((i) => i.subtotal === null) ? null : detalle.reduce((n, i) => n + i.subtotal, 0),
    };
  }
  const avisoAlergias = (notas) => ALERGIAS.test(notas)
    ? `\n\n⚠️ Este chat no puede asegurar que un producto sea apto para alergias o intolerancias. Confírmalo con el local antes de consumirlo: ${negocio.contacto_humano}.`
    : "";

  function borrador(cliente) {
    sql("DELETE FROM borradores WHERE creado < ?").run(reloj() - BORRADOR_MS);
    const b = sql("SELECT * FROM borradores WHERE cliente = ?").get(cliente);
    return b && { ...b, datos: JSON.parse(b.datos) };
  }
  const pendiente = (cliente) =>
    sql("SELECT * FROM pedidos WHERE cliente = ? AND estado IN ('pendiente', 'cotizado')").get(cliente);

  return {
    cerrar: () => db.close(),

    disponibilidad: () => ({
      sabores: negocio.sabores.map(({ nombre, disponible }) => ({ nombre, disponible })),
      productos: negocio.productos.map(({ nombre, disponible, precio }) => ({ nombre, disponible, precio })),
    }),

    cambiarPrecio(nombre, precio) {
      const x = negocio.productos.find((y) => y.nombre === nombre);
      if (!x || !precioValido(precio)) throw new ErrorPedido("Precio inválido.");
      sql("INSERT OR REPLACE INTO precios VALUES (?, ?)").run(nombre, precio);
      x.precio = precio;
    },

    cambiarDisponibilidad(tipo, nombre, disponible) {
      const x = Object.hasOwn(catalogo, tipo) && catalogo[tipo].find((y) => y.nombre === nombre);
      if (!x || typeof disponible !== "boolean") throw new ErrorPedido("Disponibilidad inválida.");
      sql("INSERT OR REPLACE INTO disponibilidad VALUES (?, ?, ?)").run(tipo, nombre, disponible ? 1 : 0);
      x.disponible = disponible;
    },

    preparar(cliente, entrada) {
      const previo = pendiente(cliente);
      if (previo) {
        throw new ErrorPedido(`El pedido #${previo.id} aún está en curso. Para cambiarlo, el cliente debe escribir "cancelar" y pedir de nuevo.`);
      }
      const d = validar(entrada, negocio.minutos_preparacion);
      const token = randomUUID();
      sql("INSERT OR REPLACE INTO borradores VALUES (?, ?, ?, 1, ?)").run(
        cliente, token, JSON.stringify({ ...entrada, total: d.total, fecha_retiro: d.fecha_retiro }), reloj());
      const lineas = d.items.map((i) => `• ${linea(i)}${i.subtotal === null ? "" : `: ${pesos(i.subtotal)}`}`).join("\n");
      return {
        token,
        total: d.total,
        texto: `*Resumen de tu pedido*\n${lineas}\n\n${d.total === null ? "El local te enviará el precio para que lo aceptes." : `*Total: ${pesos(d.total)}*`}\nRetira: ${d.nombre}, hoy a las ${d.hora_retiro}\nEn: ${d.local}${d.notas ? `\nComentarios: ${d.notas}` : ""}\nPagas al retirar.${avisoAlergias(d.notas)}\n\n¿Lo confirmas?`,
      };
    },

    borrador,

    // El cliente siguió conversando: un "sí" suelto ya no se refiere al resumen.
    dejarDeEsperar: (cliente) => { sql("UPDATE borradores SET esperando = 0 WHERE cliente = ?").run(cliente); },

    confirmar(cliente, token) {
      const b = borrador(cliente);
      if (!b || (token && token !== b.token)) {
        const p = pendiente(cliente);
        if (p) return `Tu pedido #${p.id} ya está registrado.${p.estado === "cotizado" ? " Falta que aceptes el precio." : " Espera respuesta del local."}`;
        return "Ese resumen ya no está vigente. Dime qué quieres pedir y lo armamos de nuevo.";
      }
      let d;
      try {
        d = validar(b.datos, 0);
        if (d.total !== b.datos.total || d.fecha_retiro !== b.datos.fecha_retiro) {
          throw new ErrorPedido("Cambiaron los datos del pedido.");
        }
      } catch (e) {
        if (!(e instanceof ErrorPedido)) throw e;
        sql("DELETE FROM borradores WHERE cliente = ?").run(cliente);
        return `No pude registrar el pedido: ${e.message} Dime cómo lo ajustamos y te preparo otro resumen.`;
      }
      const t = reloj();
      db.exec("BEGIN IMMEDIATE");
      try {
        const { lastInsertRowid: id } = sql(`INSERT INTO pedidos
          (cliente, nombre, local, notas, items, total, fecha_retiro, hora_retiro, estado, creado, actualizado)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`).run(
          cliente, d.nombre, d.local, d.notas, JSON.stringify(d.items), d.total, d.fecha_retiro, d.hora_retiro, t, t);
        sql("DELETE FROM borradores WHERE cliente = ?").run(cliente);
        db.exec("COMMIT");
        return `Recibimos tu pedido #${id}. ${d.total === null ? "El local te enviará el precio por aquí para que lo aceptes." : "El local debe aceptarlo y te avisaremos por aquí."} Si te arrepientes antes, escribe "cancelar".${avisoAlergias(d.notas)}`;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },

    // El cliente acepta el precio que envió el local. Devuelve null si no hay ninguno por aceptar.
    aceptarPrecio(cliente, id) {
      const p = sql("SELECT * FROM pedidos WHERE cliente = ? AND estado = 'cotizado'").get(cliente);
      if (!p || (id && p.id !== id)) return id ? "Ese precio ya no está vigente." : null;
      const { fecha, hora } = momentoLocal(negocio, reloj());
      const aTiempo = `${p.fecha_retiro} ${p.hora_retiro}` >= `${fecha} ${hora}`;
      sql("UPDATE pedidos SET estado = ?, actualizado = ? WHERE id = ?").run(aTiempo ? "aceptado" : "cancelado", reloj(), p.id);
      return aTiempo
        ? `¡Listo! Tu pedido #${p.id} por ${pesos(p.total)} está en preparación. Retíralo hoy a las ${p.hora_retiro} en ${p.local}. Te avisaremos cuando esté listo.`
        : `Ya pasó la hora de retiro del pedido #${p.id}, así que lo cancelé. Si todavía lo quieres, dime a qué hora lo retiras.`;
    },

    rechazarPrecio(cliente, id) {
      const r = sql("UPDATE pedidos SET estado = 'cancelado', actualizado = ? WHERE id = ? AND cliente = ? AND estado = 'cotizado'").run(reloj(), id, cliente);
      return r.changes ? `Tu pedido #${id} quedó cancelado.` : "Ese precio ya no está vigente.";
    },

    cancelar(cliente, token) {
      const b = borrador(cliente);
      if (b && (!token || token === b.token)) {
        sql("DELETE FROM borradores WHERE cliente = ?").run(cliente);
        return "Listo, descarté el pedido. Si quieres algo más, escríbeme.";
      }
      if (token) return "Ese resumen ya no está vigente.";
      const p = pendiente(cliente);
      if (p && sql("UPDATE pedidos SET estado = 'cancelado', actualizado = ? WHERE id = ? AND estado IN ('pendiente', 'cotizado')")
        .run(reloj(), p.id).changes) return `Tu pedido #${p.id} quedó cancelado.`;
      const activo = sql("SELECT id FROM pedidos WHERE cliente = ? AND estado IN ('aceptado', 'listo') ORDER BY id DESC").get(cliente);
      if (activo) return `El local ya aceptó tu pedido #${activo.id}. Para cancelarlo, contacta al local: ${negocio.contacto_humano}.`;
      return null; // nada que cancelar: que responda el asistente
    },

    situacion(cliente) {
      const b = borrador(cliente);
      const ps = sql(`SELECT * FROM pedidos WHERE cliente = ? AND (estado IN ('pendiente', 'cotizado', 'aceptado', 'listo') OR actualizado > ?)
        ORDER BY id DESC LIMIT 3`).all(cliente, reloj() - 24 * 60 * 60 * 1000);
      return [
        b && `Resumen sin confirmar: ${JSON.stringify(b.datos)}.`,
        ...ps.map((p) => `Pedido #${p.id}: ${p.estado === "cotizado" ? 'falta que el cliente acepte el precio (escribiendo "confirmar" o "cancelar")' : p.estado.replace("_", " ")}, ${JSON.parse(p.items).map(linea).join("; ")}, ${p.total === null ? "precio aún no informado por el local" : `total ${pesos(p.total)}`}, retiro ${p.fecha_retiro} ${p.hora_retiro} en ${p.local}.`),
      ].filter(Boolean).join("\n") || "El cliente no tiene pedidos.";
    },

    listar() {
      const filas = sql(`SELECT * FROM pedidos WHERE estado IN ('pendiente', 'cotizado', 'aceptado', 'listo') OR actualizado > ?
        ORDER BY fecha_retiro, hora_retiro, id`).all(reloj() - 24 * 60 * 60 * 1000);
      const ahora = momentoLocal(negocio, reloj());
      return filas.map((p) => ({
        ...p,
        items: JSON.parse(p.items).map(linea),
        hoy: p.fecha_retiro === ahora.fecha,
        atrasado: ["pendiente", "cotizado", "aceptado"].includes(p.estado)
          && `${p.fecha_retiro} ${p.hora_retiro}` < `${ahora.fecha} ${ahora.hora}`,
      }));
    },

    // Devuelve el pedido actualizado, o null si otro ya cambió su estado.
    cambiar(id, estado, total) {
      const desde = Object.hasOwn(TRANSICIONES, estado) ? TRANSICIONES[estado] : null;
      if (!desde) throw new ErrorPedido("Estado inválido.");
      const cotiza = estado === "cotizado";
      if (cotiza && (total === null || !precioValido(total))) throw new ErrorPedido("Precio inválido.");
      // Un pedido sin precio no se puede aceptar: primero hay que enviarlo al cliente.
      const condicion = { cotizado: "AND total IS NULL", aceptado: "AND total IS NOT NULL" }[estado] ?? "";
      const r = sql(`UPDATE pedidos SET estado = ?, total = coalesce(?, total), avisado = NULL, actualizado = ?
        WHERE id = ? AND estado IN (${desde.map(() => "?").join(", ")}) ${condicion}`).run(estado, cotiza ? total : null, reloj(), id, ...desde);
      return r.changes ? sql("SELECT * FROM pedidos WHERE id = ?").get(id) : null;
    },

    marcarAviso: (id, ok) => { sql("UPDATE pedidos SET avisado = ? WHERE id = ?").run(ok ? 1 : 0, id); },
  };
}
