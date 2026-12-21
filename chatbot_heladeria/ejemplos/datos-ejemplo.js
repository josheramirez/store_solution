// Datos ficticios para las pruebas.
window.CATALOGO = {
  "nombre": "Heladería Ejemplo",
  "ciudad": "Copiapó",
  "zona_horaria": "America/Santiago",
  "whatsapp": "56900000000",
  "contacto_humano": "+56 9 0000 0000",
  "minutos_preparacion": 15,
  "maximo_unidades": 20,
  "fechas_especiales": {
    "2026-12-25": null,
    "2027-01-01": null
  },
  "preguntas_frecuentes": [
    {
      "pregunta": "¿Qué medios de pago aceptan?",
      "respuesta": "Efectivo, débito, crédito y transferencia. Los pedidos se pagan al retirar."
    },
    {
      "pregunta": "¿Hacen despacho?",
      "respuesta": "Por ahora solo retiro en el local."
    },
    {
      "pregunta": "¿Hacen pedidos para cumpleaños?",
      "respuesta": "Sí, con 48 horas de anticipación. Se coordinan directamente con el local."
    }
  ],
  "locales": [
    {
      "id": "centro",
      "nombre": "Calle Ejemplo 123",
      "dias": [
        0,
        1,
        2,
        3,
        4,
        5,
        6
      ],
      "textoDias": "Todos los días",
      "abre": "12:00",
      "cierra": "21:00"
    },
    {
      "id": "norte",
      "nombre": "Avenida Norte 45",
      "dias": [
        1,
        2,
        3,
        4,
        5
      ],
      "textoDias": "Lunes a viernes",
      "abre": "11:00",
      "cierra": "18:00"
    }
  ],
  "sabores": [
    {
      "nombre": "Chocolate",
      "disponible": true
    },
    {
      "nombre": "Frutilla",
      "disponible": true
    },
    {
      "nombre": "Lúcuma",
      "disponible": true
    },
    {
      "nombre": "Manjar",
      "disponible": true
    },
    {
      "nombre": "Pistacho",
      "disponible": false
    }
  ],
  "categorias": [
    {
      "id": "todo",
      "nombre": "Todo",
      "bajada": "",
      "productos": [
        {
          "nombre": "Barquillo simple",
          "descripcion": "1 sabor",
          "precio": 2000,
          "max_sabores": 1,
          "local": null,
          "disponible": true
        },
        {
          "nombre": "Barquillo doble",
          "descripcion": "2 sabores",
          "precio": 3000,
          "max_sabores": 2,
          "local": null,
          "disponible": true
        },
        {
          "nombre": "Copa familiar",
          "descripcion": "Hasta 4 sabores, salsa y crema",
          "precio": 6500,
          "max_sabores": 4,
          "local": null,
          "disponible": true
        },
        {
          "nombre": "Helado 1 litro",
          "descripcion": "Hasta 3 sabores, para llevar",
          "precio": 8000,
          "max_sabores": 3,
          "local": null,
          "disponible": true
        },
        {
          "nombre": "Milkshake",
          "descripcion": "400 ml, 1 sabor",
          "precio": 3800,
          "max_sabores": 1,
          "local": null,
          "disponible": false
        },
        {
          "nombre": "Paleta",
          "descripcion": "Solo en Norte",
          "precio": 1500,
          "local": "norte",
          "disponible": true
        },
        {
          "nombre": "Torta",
          "descripcion": "Sin precio",
          "precio": null,
          "local": null,
          "disponible": true
        }
      ]
    }
  ]
};
