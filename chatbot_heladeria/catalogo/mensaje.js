// Texto que el catálogo envía por WhatsApp. El chatbot lo lee en src/catalogo.js: si cambias uno, cambia el otro.
window.armarMensaje = ({ tienda, lineas, total, local, hora, nombre, notas }) => {
  const pesos = (n) => "$" + String(n).replace(/\B(?=(\d{3})+$)/g, ".");
  const limpio = (t) => (t || "").replace(/\s+/g, " ").trim();
  return [
    `Hola ${tienda}, quiero hacer este pedido:`, "",
    ...lineas.map((l) => `• ${l.cantidad} x ${l.nombre}${l.sabores?.length ? ` [${l.sabores.join(", ")}]` : ""}${l.precio ? ` (${pesos(l.precio * l.cantidad)})` : ""}`), "",
    total ? `Total: ${pesos(total)}` : "¿Me confirman precio y disponibilidad?",
    local ? `Retiro en ${local}` : "Quiero consultar por envío",
    local && hora && `Hora: ${hora}`,
    limpio(nombre) && `Nombre: ${limpio(nombre)}`,
    limpio(notas) && `Comentarios: ${limpio(notas)}`,
  ].filter((l) => typeof l === "string").join("\n").trim();
};
