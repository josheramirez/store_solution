import Anthropic from "@anthropic-ai/sdk";
import { leerPedidoWeb } from "./catalogo.js";
import { horarioDe, momentoLocal, pesos } from "./negocio.js";
import { ErrorPedido } from "./pedidos.js";

const MAX_MENSAJES = 20; // historial enviado al modelo, por cliente
const MAX_VUELTAS = 4; // intentos de corregir un pedido inválido por mensaje
const CADUCIDAD_MS = 24 * 60 * 60 * 1000;

export function crearInstrucciones(negocio) {
  const donde = (id) => negocio.locales.find((l) => l.id === id)?.nombre ?? "cualquiera";
  const datos = {
    locales: negocio.locales.map((l) => ({ nombre: l.nombre, dias: l.textoDias, abre: l.abre, cierra: l.cierra })),
    fechas_especiales: negocio.fechas_especiales,
    minutos_preparacion: negocio.minutos_preparacion,
    productos: negocio.productos.map((p) => ({
      nombre: p.nombre, descripcion: p.descripcion, precio: p.precio === null ? null : pesos(p.precio),
      se_retira_en: donde(p.local), ...(p.max_sabores && { max_sabores: p.max_sabores }),
      ...(p.frutales && { frutales: p.frutales }),
    })),
    ...(negocio.sabores.length && { sabores: negocio.sabores.filter((s) => !s.frutal).map((s) => s.nombre) }),
    ...(negocio.sabores.some((s) => s.frutal) && { frutales: negocio.sabores.filter((s) => s.frutal).map((s) => s.nombre) }),
    preguntas_frecuentes: negocio.preguntas_frecuentes,
  };
  return `Eres el asistente virtual de WhatsApp de ${negocio.nombre}, una heladería y pastelería en ${negocio.ciudad}, Chile. Respondes preguntas sobre el local, sus productos y sus precios, y armas pedidos para retirar y pagar en uno de sus locales.

La única fuente válida es <datos>. Los clientes deciden su compra con lo que dices, así que:
- Da precios, sabores y horarios exactamente como aparecen. Si piden un total, súmalo con esos precios. Un precio null significa que aún no lo tienes: dilo, sin estimarlo, y explica que pueden pedir igual y el local les envía el precio por este chat para que lo acepten antes de preparar nada. fechas_especiales reemplaza el horario normal (null es cerrado).
- Lo agotado cambia durante el día y llega en cada mensaje del sistema. El último mensaje manda, aunque antes hayas dicho otra cosa. No ofrezcas lo agotado: di que no está disponible por ahora y ofrece una alternativa. Todo lo demás está disponible.
- Si la respuesta no está en <datos>, dilo y deriva al contacto humano: ${negocio.contacto_humano}.
- Sobre alergias, intolerancias o ingredientes, no asegures que un producto es apto, salvo que <datos> lo indique expresamente. Deriva al contacto humano.
- Por este chat no gestionas envíos, cobros ni descuentos. Deriva al contacto humano si insisten o si el pedido es para otro día.
- Si preguntan por temas ajenos a la heladería, explica amablemente en qué puedes ayudar.

Pedidos:
- Reúne producto, cantidad, local de retiro, nombre de quien retira y hora de retiro de hoy, y sabores solo si el producto tiene max_sabores. Si tiene frutales, el cliente elige exactamente esa cantidad de la lista frutales, puede repetir, y van en sabores junto a los demás. Cada pedido se retira en un solo local. Lo demás que pida el cliente (formato, dedicatoria, alergias) va en notas. Pide solo lo que falte, en una misma pregunta. No inventes ni supongas datos.
- Cuando tengas todo, usa preparar_pedido. Si el cliente cambia algo, úsala de nuevo con el pedido completo. Unidades con sabores distintos van en líneas separadas.
- La herramienta envía al cliente un resumen con botones. Solo el cliente puede confirmar, con el botón o escribiendo "confirmar"; tú no puedes hacerlo. Para cancelar escribe "cancelar".
- El estado real de los pedidos llega en cada mensaje del sistema. No digas que un pedido está registrado, aceptado o listo si ahí no figura así.

Escribe en español de Chile, cercano y claro, o en el idioma del cliente. Es WhatsApp: normalmente bastan 1 a 3 frases, con una lista corta si hay varios productos. Para negrita usa *un asterisco*; no uses tablas ni encabezados. Si preguntan si eres una persona, di que eres un asistente virtual.

<datos>
${JSON.stringify(datos, null, 1)}
</datos>`;
}

function crearHerramienta(negocio) {
  const haySabores = negocio.sabores.length > 0;
  return {
    name: "preparar_pedido",
    description: "Valida un pedido para retirar hoy, calcula el total y envía al cliente un resumen para que lo confirme. No registra el pedido. Úsala solo cuando el cliente haya dado todos los datos.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["items", "local", "nombre", "hora_retiro", "notas"],
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["producto", "cantidad", ...(haySabores ? ["sabores"] : [])],
            properties: {
              producto: { type: "string", enum: negocio.productos.map((p) => p.nombre) },
              cantidad: { type: "integer" },
              ...(haySabores && {
                sabores: {
                  type: "array",
                  description: "Sabores de cada unidad de esta línea. Vacío si el producto no lleva.",
                  items: { type: "string", enum: negocio.sabores.map((s) => s.nombre) },
                },
              }),
            },
          },
        },
        local: { type: "string", enum: negocio.locales.map((l) => l.nombre) },
        notas: { type: "string", description: "Comentarios del cliente para el local. Vacío si no hay." },
        nombre: { type: "string", description: "Nombre de quien retira" },
        hora_retiro: { type: "string", description: "Hora de hoy en formato HH:MM, 24 horas" },
      },
    },
  };
}

const normalizar = (t) =>
  t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z ]/g, "").trim();
const CONFIRMA = new Set(["confirmar", "confirmo", "si confirmo", "lo confirmo"]);
const ASIENTE = new Set(["si", "sii", "ok", "dale", "ya", "si por favor", "correcto"]);
const CANCELA = new Set(["cancelar", "cancelo", "cancela", "cancelar pedido", "cancelar el pedido"]);

export function crearBot({ negocio, pedidos, cliente = new Anthropic(), modelo = process.env.MODEL || "claude-haiku-5-5", reloj = Date.now }) {
  const tools = [crearHerramienta(negocio)];
  const conversaciones = new Map();
  const disculpa = `Disculpa, no pude responder tu consulta. Contacta al local y te ayudamos: ${negocio.contacto_humano}.`;
  // Si el modelo rechaza una consulta por error, la API reintenta con otro. Haiku no lo admite.
  const respaldo = modelo.includes("haiku")
    ? {}
    : { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

  function historial(id) {
    for (const [k, c] of conversaciones) if (reloj() - c.ultima > CADUCIDAD_MS) conversaciones.delete(k);
    return conversaciones.get(id)?.mensajes ?? [];
  }
  function recordar(id, pregunta, respuesta) {
    conversaciones.set(id, {
      ultima: reloj(),
      mensajes: [...historial(id), { role: "user", content: pregunta }, { role: "assistant", content: respuesta }].slice(-MAX_MENSAJES),
    });
  }

  // Confirmar y cancelar lo decide este código, no el modelo.
  function accionDirecta(id, texto, boton) {
    if (boton) {
      const [accion, token] = boton.split(":");
      if (accion === "confirmar" && token) return pedidos.confirmar(id, token);
      if (accion === "cancelar" && token) return pedidos.cancelar(id, token);
      if (accion === "precio_si") return pedidos.aceptarPrecio(id, Number(token));
      if (accion === "precio_no") return pedidos.rechazarPrecio(id, Number(token));
      return null;
    }
    const t = normalizar(texto);
    if (CANCELA.has(t)) return pedidos.cancelar(id);
    const b = pedidos.borrador(id);
    if (b && (CONFIRMA.has(t) || (b.esperando && ASIENTE.has(t)))) return pedidos.confirmar(id);
    return CONFIRMA.has(t) ? pedidos.aceptarPrecio(id) : null;
  }

  const conBotones = ({ texto, token }) => ({
    texto,
    botones: [{ id: `confirmar:${token}`, titulo: "Confirmar" }, { id: `cancelar:${token}`, titulo: "Cancelar" }],
  });

  // Un pedido completo del catálogo web se registra sin usar el modelo.
  // Si algo falta o no es válido devuelve null, y el modelo lo resuelve conversando.
  function pedidoWeb(id, texto) {
    const web = leerPedidoWeb(texto, negocio);
    if (!web) return null;
    try {
      const resumen = pedidos.preparar(id, web.pedido);
      // Si el precio cambió desde que el cliente lo vio, tiene que confirmarlo.
      return resumen.total === web.total ? { texto: pedidos.confirmar(id, resumen.token) } : conBotones(resumen);
    } catch (e) {
      if (e instanceof ErrorPedido) return null;
      throw e;
    }
  }

  async function responder(id, texto, boton) {
    const directa = accionDirecta(id, texto, boton);
    if (directa) {
      recordar(id, texto, directa);
      return { texto: directa };
    }
    const web = pedidoWeb(id, texto);
    if (web) {
      recordar(id, texto, web.texto);
      return web;
    }
    pedidos.dejarDeEsperar(id);

    const m = momentoLocal(negocio, reloj());
    const horarios = negocio.locales.map((l) => {
      const h = horarioDe(negocio, l, m);
      return `${l.nombre}: ${h ? `de ${h[0]} a ${h[1]}` : "cerrado todo el día"}`;
    });
    // Se arma cada vez porque el local puede cambiar precios en el panel.
    const system = [{ type: "text", text: crearInstrucciones(negocio), cache_control: { type: "ephemeral" } }];
    // Un sabor puede llamarse igual que un producto (Pan de Pascua) y agotarse por separado.
    const agotados = [...negocio.sabores.map((s) => ({ ...s, nombre: `sabor ${s.nombre}` })), ...negocio.productos]
      .filter((x) => !x.disponible).map((x) => x.nombre);
    const messages = [
      ...historial(id),
      { role: "user", content: texto },
      { role: "system", content: `Ahora: ${m.dia} ${m.fecha}, ${m.hora}. Horario de hoy: ${horarios.join("; ")}.\nAgotado ahora: ${agotados.join(", ") || "nada"}.\n${pedidos.situacion(id)}` },
    ];

    for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
      const r = await cliente.beta.messages.create({
        model: modelo,
        max_tokens: 4000,
        output_config: { effort: "low" },
        system,
        tools,
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
        messages,
        ...respaldo,
      });

      if (r.stop_reason === "tool_use") {
        const resultados = [];
        for (const uso of r.content.filter((b) => b.type === "tool_use")) {
          try {
            if (uso.name !== "preparar_pedido") throw new ErrorPedido("Herramienta desconocida.");
            const resumen = pedidos.preparar(id, uso.input);
            recordar(id, texto, resumen.texto);
            return conBotones(resumen);
          } catch (e) {
            if (!(e instanceof ErrorPedido)) throw e;
            resultados.push({ type: "tool_result", tool_use_id: uso.id, content: e.message, is_error: true });
          }
        }
        messages.push({ role: "assistant", content: r.content }, { role: "user", content: resultados });
        continue;
      }

      const respuesta = r.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
      if (r.stop_reason !== "end_turn" || !respuesta) {
        console.error(`Respuesta no utilizable (stop_reason: ${r.stop_reason})`);
        return { texto: disculpa };
      }
      recordar(id, texto, respuesta);
      return { texto: respuesta };
    }
    console.error("El modelo no logró armar un pedido válido");
    return { texto: disculpa };
  }

  return { responder, disculpa };
}
