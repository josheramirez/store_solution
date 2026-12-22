// ÚNICO archivo de datos: lo usan el catálogo web, el chatbot y el panel. Reinicia el servidor después de editarlo.
//   precio:      en pesos y sin puntos (2500). Con null, el local envía el precio desde el panel en cada pedido.
//   disponible:  valor inicial. Precio y disponibilidad también se cambian en el panel, y ahí manda el panel.
//   foto:        archivo dentro de fotos/. Sin foto se muestra solo el nombre.
//   local:       id del local donde se vende, o null si se puede retirar en cualquiera.
//   max_sabores: solo si el cliente debe elegir sabores (por ejemplo, 2 en un barquillo doble).
//   frutales:    solo en promos: cuántos frutales debe elegir. Se pueden repetir.
window.CATALOGO = {
  nombre: "La Reina",
  ciudad: "Copiapó",
  zona_horaria: "America/Santiago",
  whatsapp: "15556516515", // PRUEBA: antes de publicar, volver a "56964117545". Es el número que atiende el chatbot, con 56 y sin + ni espacios
  // A quién deriva el chatbot. No puede ser el mismo WhatsApp, porque ahí responde el bot.
  contacto_humano: "Instagram @lareina.copiapo",
  minutos_preparacion: 15,
  maximo_unidades: 20, // por pedido
  // Reemplaza el horario de ese día en todos los locales: null = cerrado, o ["13:00", "17:00"].
  fechas_especiales: { "2026-12-25": null, "2027-01-01": null }, // Confirmado: ambos locales cierran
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
  // Sabores que el cliente elige en los productos con max_sabores. Lo agotado se marca en el panel.
  // Lista armada con los productos del catálogo: todos se venden en pote (confirmado).
  sabores: [
    // De los helados de la casa
    { nombre: "Pan de Pascua", disponible: true },
    { nombre: "Vainilla Oriental", disponible: true },
    { nombre: "Lúcuma con Coco", disponible: true },
    { nombre: "Membrillo", disponible: true },
    { nombre: "Torta Chajá", disponible: true },
    { nombre: "Chocolate al Merkén", disponible: true },
    { nombre: "Coca-Cola", disponible: true },
    { nombre: "Piscola", disponible: true },
    // De las bolsitas de crema
    { nombre: "Lúcuma manjar", disponible: true },
    { nombre: "Plátano manjar", disponible: true },
    { nombre: "Chocolate Dubai", disponible: true },
    { nombre: "Oreo", disponible: true },
    { nombre: "Stracciatella", disponible: true },
    { nombre: "Chocolate", disponible: true },
    { nombre: "Coco", disponible: true },
    { nombre: "Manjar", disponible: true },
    { nombre: "Frutilla crema", disponible: true },
    { nombre: "Yogur de frambuesa", disponible: true },
    // De las paletas y la chirimoya
    { nombre: "Menta Chips", disponible: true },
    { nombre: "Chirimoya Enamorada", disponible: true },
    // De las bolsitas frutales. Maracuyá también entra en las promos, sin recargo.
    { nombre: "Frutal Piña", frutal: true, disponible: true },
    { nombre: "Frutal Melón", frutal: true, disponible: true },
    { nombre: "Frutal Flipy", frutal: true, disponible: true },
    { nombre: "Frutal Mango", frutal: true, disponible: true },
    { nombre: "Frutal Frambuesa", frutal: true, disponible: true },
    { nombre: "Frutal Frutilla", frutal: true, disponible: true },
    { nombre: "Frutal Maracuyá", frutal: true, disponible: true },
  ],
  // Precios de PedidosYa (21-12-2026) en potes, bolsitas y pan de pascua 1 kilo. El resto se estimó a partir de esos y quedó aprobado.
  // Potes, bolsitas y pan de pascua 1 kilo se venden en ambos locales (local: null).
  categorias: [
    {
      id: "helados", nombre: "Helados", bajada: "Sabores de la casa, en 19 de Mayo 851.",
      productos: [
        { id: "pan-de-pascua", nombre: "Pan de Pascua", etiqueta: "Navidad", descripcion: "Helado de crema con frutos secos, berries, pasas y trocitos de pan de pascua. Pote de 500 cc.", foto: "pan-de-pascua.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "vainilla-oriental", nombre: "Vainilla Oriental", etiqueta: "Nuevo", descripcion: "Vainilla con dátiles, berries, nueces y almendras picadas. Pote de 500 cc.", foto: "vainilla-oriental.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "lucuma-coco", nombre: "Lúcuma con Coco", etiqueta: "Nuevo", descripcion: "Helado de lúcuma con coco. Pote de 500 cc.", foto: "lucuma-coco.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "membrillo", nombre: "Membrillo", etiqueta: "Nuevo", descripcion: "Crema y membrillo, con textura suave y cremosa. Pote de 500 cc.", foto: "membrillo.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "torta-chaja", nombre: "Torta Chajá", descripcion: "Helado sabor chantilly con frutilla y durazno en trozos, dulce de leche y merengue. Pote de 500 cc.", foto: "torta-chaja.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "chocolate-merken", nombre: "Chocolate al Merkén", etiqueta: "Picante", descripcion: "Chocolate con un toque picante de merkén. Pote de 500 cc.", foto: "chocolate-merken.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "coca-cola", nombre: "Coca-Cola", descripcion: "El sabor de siempre, pero bajo cero. Pote de 500 cc.", foto: "coca-cola.jpg", precio: 7000, local: "mayo", disponible: true },
        { id: "piscola", nombre: "Piscola", descripcion: "El clásico chileno transformado en helado. Pote de 500 cc.", foto: "piscola.jpg", precio: 7000, local: "mayo", disponible: true },
      ],
    },
    {
      id: "potes", nombre: "Potes y promos", bajada: "Helado para llevar. Elige tus sabores al agregarlos al pedido.",
      productos: [
        { id: "medio-litro", nombre: "Medio litro de helado", descripcion: "Pote de 500cc de helado artesanal. La medida perfecta para disfrutar de una pausa dulce. Elige hasta 3 sabores.", max_sabores: 3, precio: 7000, local: null, disponible: true },
        { id: "promo-medio-litro-4-frutales", nombre: "Promo medio litro helado + 4 frutales a elección", descripcion: "Lleva un pote de 500cc de helado artesanal (elige hasta 3 sabores) y 4 frutales a elección.", max_sabores: 3, frutales: 4, precio: 10000, local: null, disponible: true },
        { id: "promo-1-litro-5-frutales", nombre: "Promo 1 litro de helado + 5 frutales a elección", descripcion: "Lleva un pote de 1 litro de helado artesanal (elige hasta 3 sabores) y 5 frutales a elección.", max_sabores: 3, frutales: 5, precio: 14000, local: null, disponible: true },
        { id: "pote-familiar-1-litro", nombre: "Pote familiar 1 litro", descripcion: "Un litro de helado artesanal. Ideal para compartir momentos especiales. Elige hasta 4 sabores.", max_sabores: 4, precio: 15000, local: null, disponible: true },
      ],
    },
    {
      id: "bolsitas", nombre: "Bolsitas", bajada: "Helados en bolsita: frutales al agua y de crema.",
      productos: [
        { id: "crema-premium-lucuma-manjar", nombre: "Bolsita Lúcuma manjar", descripcion: "Bolsita de 150g con base de crema premium e ingredientes exclusivos.", precio: 1600, local: null, disponible: true },
        { id: "crema-premium-platano-manjar", nombre: "Bolsita Plátano manjar", descripcion: "Bolsita de 150g con base de crema premium e ingredientes exclusivos.", precio: 1600, local: null, disponible: true },
        { id: "crema-premium-chocolate-dubai", nombre: "Bolsita Chocolate Dubai (pistacho con chocolate)", descripcion: "Bolsita de 150g con base de crema premium e ingredientes exclusivos.", precio: 1600, local: null, disponible: true },
        { id: "crema-premium-oreo", nombre: "Bolsita Oreo", descripcion: "Bolsita de 150g con base de crema premium e ingredientes exclusivos.", precio: 1600, local: null, disponible: true },
        { id: "crema-premium-stracciatella", nombre: "Bolsita Stracciatella (vainilla con Nutella)", descripcion: "Bolsita de 150g con base de crema premium e ingredientes exclusivos.", precio: 1600, local: null, disponible: true },
        { id: "frutal-pina", nombre: "Bolsita Piña", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-melon", nombre: "Bolsita Melón", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-flipy", nombre: "Bolsita Flipy", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-mango", nombre: "Bolsita Mango", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-frambuesa", nombre: "Bolsita Frambuesa", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-frutilla", nombre: "Bolsita Frutilla", descripcion: "Bolsita de 160g. 100% refrescante, ideal para el calor.", precio: 1300, local: null, disponible: true },
        { id: "frutal-premium-maracuya", nombre: "Bolsita Maracuyá", descripcion: "Refrescante bolsita de 160g al agua con mezclas de frutas especiales y únicas.", precio: 1500, local: null, disponible: true },
        { id: "crema-clasica-chocolate", nombre: "Bolsita Chocolate", descripcion: "La clásica bolsita de 150g elegida por los chilenos. Cremosa y deliciosa.", precio: 1500, local: null, disponible: true },
        { id: "crema-clasica-coco", nombre: "Bolsita Coco", descripcion: "La clásica bolsita de 150g elegida por los chilenos. Cremosa y deliciosa.", precio: 1500, local: null, disponible: true },
        { id: "crema-clasica-manjar", nombre: "Bolsita Manjar", descripcion: "La clásica bolsita de 150g elegida por los chilenos. Cremosa y deliciosa.", precio: 1500, local: null, disponible: true },
        { id: "crema-clasica-frutilla", nombre: "Bolsita Frutilla crema", descripcion: "La clásica bolsita de 150g elegida por los chilenos. Cremosa y deliciosa.", precio: 1500, local: null, disponible: true },
        { id: "crema-clasica-yogur-frambuesa", nombre: "Bolsita Yogur de frambuesa", descripcion: "La clásica bolsita de 150g elegida por los chilenos. Cremosa y deliciosa.", precio: 1500, local: null, disponible: true },
      ],
    },
    {
      id: "paletas", nombre: "Paletas y más", bajada: "Las paletas están en Atacama 411.",
      productos: [
        { id: "paleta-frutilla", nombre: "Paleta de Frutilla", descripcion: "Paleta artesanal en forma de corazón.", foto: "paleta-frutilla.jpg", precio: 1500, local: "atacama", disponible: true },
        { id: "paleta-menta", nombre: "Paleta Menta Chips", descripcion: "Paleta artesanal de menta.", foto: "paleta-menta.jpg", precio: 1500, local: "atacama", disponible: true },
        { id: "paleta-oreo", nombre: "Paleta Oreo", descripcion: "Paleta artesanal con trozos de galleta.", foto: "paleta-oreo.jpg", precio: 1600, local: "atacama", disponible: true },
        { id: "paleta-chocolate", nombre: "Paleta de Chocolate", descripcion: "Paleta artesanal de chocolate.", foto: "paleta-chocolate.jpg", precio: 1500, local: "atacama", disponible: true },
        { id: "chirimoya-enamorada", nombre: "Chirimoya Enamorada", descripcion: "Cada vez que la hicimos, se agotó en el día.", foto: "chirimoya-enamorada.jpg", precio: 1600, local: null, disponible: true },
      ],
    },
    {
      id: "pasteleria", nombre: "Pastelería", bajada: "Pregúntanos qué variedades hay hoy.",
      productos: [
        { id: "pan-de-pascua-kilo", nombre: "Pan de pascua 1 kilo", descripcion: "Exquisito pan de pascua casero con nueces, pasas y fruta confitada.", precio: 10000, local: null, disponible: true },
        { id: "alfajores", nombre: "Alfajores", descripcion: "Alfajores artesanales. Precio por unidad.", precio: 1500, local: null, disponible: true },
        { id: "galletas", nombre: "Galletas", descripcion: "Galletas artesanales. Precio por unidad.", precio: 1500, local: null, disponible: true },
      ],
    },
  ],
};
