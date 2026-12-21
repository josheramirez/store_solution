const $ = (id) => document.getElementById(id);
const pesos = (n) => `$${String(n).replace(/\B(?=(\d{3})+$)/g, ".")}`;
const ACCIONES = {
  pendiente: [["aceptado", "Aceptar"], ["rechazado", "Rechazar"]],
  cotizado: [["rechazado", "Cancelar"]],
  aceptado: [["listo", "Marcar listo"], ["rechazado", "Cancelar"]],
  listo: [["entregado", "Entregado y pagado"], ["no_retirado", "No retirado"]],
};
const NOMBRES = { entregado: "Entregado", rechazado: "Rechazado", cancelado: "Cancelado por el cliente", no_retirado: "No retirado" };
let conocidos = null;
let ultimo = "";
let audio = null;

// Todo el texto se inserta con textContent: los nombres los escriben los clientes.
function el(tag, texto, clase) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}
function mostrarError(texto) {
  $("error").textContent = texto;
  $("error").hidden = !texto;
}
function sonar() {
  if (!audio) return;
  for (const t of [0, 0.25, 0.5]) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.value = 0.2;
    o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + t);
    o.stop(audio.currentTime + t + 0.15);
  }
}

async function cambiar(id, estado, tarjeta) {
  let motivo;
  let total;
  if (estado === "cotizado") {
    const r = prompt("Total del pedido en pesos:", "");
    if (r === null) return;
    total = Number(r.replace(/[$.\s]/g, ""));
    if (!Number.isInteger(total) || total <= 0) return alert("Escribe solo el monto, por ejemplo 4500.");
  }
  if (estado === "rechazado") {
    motivo = prompt("Motivo para el cliente (opcional):", "");
    if (motivo === null) return;
  }
  const botones = tarjeta.querySelectorAll("button");
  botones.forEach((b) => { b.disabled = true; });
  try {
    const r = await fetch(`/panel/pedidos/${id}`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" },
      body: JSON.stringify({ estado, motivo, total }),
    });
    if (!r.ok) alert((await r.json()).error);
    ultimo = "";
    await actualizar();
  } catch {
    mostrarError("No se pudo guardar el cambio. Revisa la conexión e intenta de nuevo.");
  } finally {
    botones.forEach((b) => { b.disabled = false; });
  }
}

function pintarDisponibilidad(datos) {
  let agotados = 0;
  if ($("local").length === 1) {
    for (const l of datos.locales) $("local").append(new Option(l, l));
    $("local").value = localStorage.getItem("panel-local") ?? "";
    if ($("local").selectedIndex < 0) $("local").value = "";
  }
  $("caja-sabores").hidden = !datos.sabores.length;
  for (const tipo of ["sabores", "productos"]) {
    for (const { nombre, disponible, precio } of datos[tipo]) {
      if (!disponible) agotados++;
      const b = interruptores.get(`${tipo}/${nombre}`) ?? crearInterruptor(tipo, nombre);
      b.dataset.disponible = disponible;
      b.textContent = tipo === "sabores" ? `${nombre}: ${disponible ? "disponible" : "agotado"}` : disponible ? "Disponible" : "Agotado";
      b.className = disponible ? "" : "agotado";
      // No pisa un precio a medio escribir.
      if (b.campo && b.campo.value === b.campo.dataset.guardado) b.campo.value = b.campo.dataset.guardado = precio ?? "";
    }
  }
  $("n-agotados").textContent = agotados;
}

const interruptores = new Map();
function crearInterruptor(tipo, nombre) {
  const b = el("button");
  b.setAttribute("aria-label", `Cambiar disponibilidad de ${nombre}`);
  b.onclick = () => cambiarDisponibilidad(tipo, nombre, b);
  interruptores.set(`${tipo}/${nombre}`, b);
  if (tipo === "sabores") {
    b.removeAttribute("aria-label");
    $(tipo).append(b);
    return b;
  }
  b.campo = el("input");
  b.campo.inputMode = "numeric";
  b.campo.placeholder = "Sin precio";
  b.campo.dataset.guardado = "";
  b.campo.setAttribute("aria-label", `Precio de ${nombre}`);
  const guardar = el("button", "Guardar precio");
  guardar.onclick = () => cambiarPrecio(nombre, b.campo, guardar);
  b.campo.onkeydown = (e) => { if (e.key === "Enter") guardar.click(); };
  const fila = el("div", "", "producto");
  fila.append(el("b", nombre), b.campo, guardar, b);
  $(tipo).append(fila);
  return b;
}

async function cambiarPrecio(nombre, campo, boton) {
  const limpio = campo.value.replace(/[$.\s]/g, "");
  const precio = limpio === "" ? null : Number(limpio);
  boton.disabled = true;
  try {
    const r = await fetch("/panel/precio", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" },
      body: JSON.stringify({ nombre, precio }),
    });
    if (r.status === 400) return alert("Escribe solo el monto, por ejemplo 2500, o déjalo vacío.");
    if (!r.ok) throw new Error(String(r.status));
    campo.value = campo.dataset.guardado = precio ?? "";
    boton.textContent = "Guardado";
    setTimeout(() => { boton.textContent = "Guardar precio"; }, 1500);
  } catch {
    mostrarError(`No se pudo guardar el precio de ${nombre}. Revisa la conexión e intenta de nuevo.`);
  } finally {
    boton.disabled = false;
  }
}

async function cambiarDisponibilidad(tipo, nombre, boton) {
  boton.disabled = true;
  try {
    const r = await fetch("/panel/disponibilidad", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" },
      body: JSON.stringify({ tipo, nombre, disponible: boton.dataset.disponible !== "true" }),
    });
    if (!r.ok) throw new Error(String(r.status));
    await actualizar();
  } catch {
    mostrarError(`No se pudo cambiar ${nombre}. Revisa la conexión e intenta de nuevo.`);
  } finally {
    boton.disabled = false;
  }
}

function tarjeta(p) {
  const a = el("article", "", p.atrasado ? "atrasado" : "");
  const cabeza = el("div", "", "cabeza");
  cabeza.append(el("span", `#${p.id} ${p.nombre}`), el("span", p.hora_retiro));
  a.append(cabeza);
  if (NOMBRES[p.estado]) a.append(el("p", NOMBRES[p.estado]));
  a.append(el("p", p.local));
  if (p.estado === "cotizado") a.append(el("p", "Esperando que el cliente acepte el precio"));
  if (p.atrasado) a.append(el("p", "Pasó la hora de retiro", "alerta"));
  const lista = el("ul");
  p.items.forEach((i) => lista.append(el("li", i)));
  a.append(lista);
  if (p.notas) a.append(el("p", `Comentarios: ${p.notas}`, "alerta"));
  a.append(el("p", p.total === null ? "Falta enviar el precio" : `Total: ${pesos(p.total)}`));
  if (/^\d+$/.test(p.cliente)) {
    const tel = el("a", `+${p.cliente}`);
    tel.href = `https://wa.me/${p.cliente}`;
    tel.target = "_blank";
    tel.rel = "noreferrer";
    a.append(tel);
  } else {
    a.append(el("p", "Sin teléfono: el cliente usa nombre de usuario en WhatsApp"));
  }
  if (p.avisado === 0) a.append(el("p", "No se pudo avisar al cliente por WhatsApp.", "alerta"));
  const acciones = el("div", "", "acciones");
  const opciones = p.estado === "pendiente" && p.total === null ? [["cotizado", "Enviar precio"], ["rechazado", "Rechazar"]] : ACCIONES[p.estado] ?? [];
  opciones.forEach(([estado, texto], i) => {
    const b = el("button", texto, i === 0 ? "principal" : "");
    b.onclick = () => cambiar(p.id, estado, a);
    acciones.append(b);
  });
  if (acciones.children.length) a.append(acciones);
  return a;
}

async function actualizar() {
  try {
    const [texto, disponibilidad] = await Promise.all(["pedidos", "disponibilidad"].map(async (ruta) => {
      const r = await fetch(`/panel/${ruta}`, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    }));
    mostrarError("");
    pintarDisponibilidad(JSON.parse(disponibilidad));
    if (texto === ultimo) return;
    ultimo = texto;
    const local = $("local").value;
    const pedidos = JSON.parse(texto).filter((p) => !local || p.local === local);

    const grupos = { pendiente: [], aceptado: [], listo: [], terminados: [] };
    pedidos.forEach((p) => (p.estado === "cotizado" ? grupos.pendiente : grupos[p.estado] ?? grupos.terminados).push(p));
    for (const [g, lista] of Object.entries(grupos)) {
      $(`n-${g}`).textContent = lista.length;
      $(g).replaceChildren(...(lista.length ? lista.map(tarjeta) : [el("p", "Sin pedidos", "vacio")]));
    }
    const vendidos = grupos.terminados.filter((p) => p.hoy && p.estado === "entregado");
    $("ventas").textContent = `Vendido hoy: ${pesos(vendidos.reduce((n, p) => n + p.total, 0))} (${vendidos.length} ${vendidos.length === 1 ? "pedido" : "pedidos"})`;

    // Suena con un pedido nuevo y cuando un cliente acepta el precio.
    const estados = new Map(pedidos.map((p) => [p.id, p.estado]));
    if (conocidos && pedidos.some((p) => (p.estado === "pendiente" && !conocidos.has(p.id))
      || (p.estado === "aceptado" && conocidos.get(p.id) === "cotizado"))) sonar();
    conocidos = estados;
    const nuevos = pedidos.filter((p) => p.estado === "pendiente").length;
    document.title = nuevos ? `(${nuevos}) Pedidos nuevos` : "Pedidos";
  } catch {
    mostrarError("Sin conexión con el servidor. Los pedidos pueden estar desactualizados.");
  }
}

$("local").onchange = () => {
  localStorage.setItem("panel-local", $("local").value);
  ultimo = "";
  conocidos = null; // cambiar de local no es un pedido nuevo
  actualizar();
};
$("sonido").onclick = () => {
  audio = new AudioContext();
  sonar();
  $("sonido").textContent = "Sonido activado";
  $("sonido").disabled = true;
};
(async function ciclo() {
  await actualizar();
  setTimeout(ciclo, 5000);
})();
