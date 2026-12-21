// ÚNICO archivo de datos: lo usan el catálogo web, el chatbot y el panel. Reinicia el servidor después de editarlo.
//   precio:      en pesos y sin puntos (2500). Con null, el local envía el precio desde el panel en cada pedido.
//   disponible:  valor inicial. Precio y disponibilidad también se cambian en el panel, y ahí manda el panel.
//   foto:        archivo dentro de fotos/. Sin foto se muestra solo el nombre.
//   local:       id del local donde se vende, o null si se puede retirar en cualquiera.
//   max_sabores: solo si el cliente debe elegir sabores (por ejemplo, 2 en un barquillo doble).
window.CATALOGO = {
  nombre: "La Reina",
  ciudad: "Copiapó",
  zona_horaria: "America/Santiago",
  whatsapp: "15556516515", // PRUEBA: antes de publicar, volver a "56964117545". Es el número que atiende el chatbot, con 56 y sin + ni espacios
  // A quién deriva el chatbot. No puede ser el mismo WhatsApp, porque ahí responde el bot.
  contacto_humano: "Instagram @lareina.copiapo",
  minutos_preparacion: 15, // POR CONFIRMAR
  maximo_unidades: 20, // por pedido
  // Reemplaza el horario de ese día en todos los locales: null = cerrado, o ["13:00", "17:00"].
  fechas_especiales: { "2026-12-25": null, "2027-01-01": null }, // POR CONFIRMAR
  // Solo respuestas confirmadas por el local: medios de pago, envíos, tortas por encargo...
  preguntas_frecuentes: [
    { pregunta: "¿Están en PedidosYa?", respuesta: "Sí." },
  ],
  instagram: "https://www.instagram.com/lareina.copiapo/",
  locales: [
    // dias: 0 = domingo, 1 = lunes ... 6 = sábado
    { id: "mayo", nombre: "19 de Mayo 851", dias: [0, 1, 2, 3, 4, 5, 6], textoDias: "Lunes a domingo", abre: "13:00", cierra: "19:00" },
    { id: "atacama", nombre: "Atacama 411, local 3", dias: [1, 2, 3, 4, 5], textoDias: "Lunes a viernes", abre: "11:00", cierra: "18:00" },
  ],
  categorias: [
    {
      id: "helados", nombre: "Helados", bajada: "Sabores de la casa, en 19 de Mayo 851.",
      productos: [
        { id: "pan-de-pascua", nombre: "Pan de Pascua", etiqueta: "Navidad", descripcion: "Helado de crema con frutos secos, berries, pasas y trocitos de pan de pascua.", foto: "pan-de-pascua.jpg", precio: null, local: "mayo", disponible: true },
        { id: "vainilla-oriental", nombre: "Vainilla Oriental", etiqueta: "Nuevo", descripcion: "Vainilla con dátiles, berries, nueces y almendras picadas.", foto: "vainilla-oriental.jpg", precio: null, local: "mayo", disponible: true },
        { id: "lucuma-coco", nombre: "Lúcuma con Coco", etiqueta: "Nuevo", descripcion: "Helado de lúcuma con coco.", foto: "lucuma-coco.jpg", precio: null, local: "mayo", disponible: true },
        { id: "membrillo", nombre: "Membrillo", etiqueta: "Nuevo", descripcion: "Crema y membrillo, con textura suave y cremosa.", foto: "membrillo.jpg", precio: null, local: "mayo", disponible: true },
        { id: "torta-chaja", nombre: "Torta Chajá", descripcion: "Helado sabor chantilly con frutilla y durazno en trozos, dulce de leche y merengue.", foto: "torta-chaja.jpg", precio: null, local: "mayo", disponible: true },
        { id: "chocolate-merken", nombre: "Chocolate al Merkén", etiqueta: "Picante", descripcion: "Chocolate con un toque picante de merkén.", foto: "chocolate-merken.jpg", precio: null, local: "mayo", disponible: true },
        { id: "coca-cola", nombre: "Coca-Cola", descripcion: "El sabor de siempre, pero bajo cero.", foto: "coca-cola.jpg", precio: null, local: "mayo", disponible: true },
        { id: "piscola", nombre: "Piscola", descripcion: "El clásico chileno transformado en helado.", foto: "piscola.jpg", precio: null, local: "mayo", disponible: true },
      ],
    },
    {
      id: "paletas", nombre: "Paletas y más", bajada: "Las paletas están en Atacama 411.",
      productos: [
        { id: "paleta-frutilla", nombre: "Paleta de Frutilla", descripcion: "Paleta artesanal en forma de corazón.", foto: "paleta-frutilla.jpg", precio: null, local: "atacama", disponible: true },
        { id: "paleta-menta", nombre: "Paleta Menta Chips", descripcion: "Paleta artesanal de menta.", foto: "paleta-menta.jpg", precio: null, local: "atacama", disponible: true },
        { id: "paleta-oreo", nombre: "Paleta Oreo", descripcion: "Paleta artesanal con trozos de galleta.", foto: "paleta-oreo.jpg", precio: null, local: "atacama", disponible: true },
        { id: "paleta-chocolate", nombre: "Paleta de Chocolate", descripcion: "Paleta artesanal de chocolate.", foto: "paleta-chocolate.jpg", precio: null, local: "atacama", disponible: true },
        { id: "chirimoya-enamorada", nombre: "Chirimoya Enamorada", descripcion: "Cada vez que la hicimos, se agotó en el día.", foto: "chirimoya-enamorada.jpg", precio: null, local: null, disponible: true },
      ],
    },
    {
      id: "pasteleria", nombre: "Pastelería", bajada: "Pregúntanos qué variedades hay hoy.",
      productos: [
        { id: "alfajores", nombre: "Alfajores", descripcion: "Alfajores artesanales.", precio: null, local: null, disponible: true },
        { id: "galletas", nombre: "Galletas", descripcion: "Galletas artesanales.", precio: null, local: null, disponible: true },
      ],
    },
  ],
};
