# Catálogo web de La Reina

La sirve el sistema de ventas (ver `../README.md`). También funciona sola: abre `index.html` o súbela a cualquier
hosting, pero así no recibe los precios ni los agotados que se cambian en el panel.

- **Precios, productos y horarios:** están en `datos.js`, que también usa el chatbot.
- **Sabores:** la lista `sabores` de `datos.js` se ofrece en los productos con `max_sabores`; los marcados `frutal`, en
  las promos con `frutales`. Se marcan agotados en el panel, aparte del producto del mismo sabor.
- **Fotos:** van en `fotos/`, de 800 × 600 px. Las actuales son recortes de publicaciones del Instagram de
  la tienda: pide su autorización antes de publicar.
- **Pedidos:** la página arma el mensaje (`mensaje.js`) y abre WhatsApp. El chatbot lo lee y lo registra.

## Logo (`logo/`)

| Archivo | Uso |
|---|---|
| `logo.svg`, `logo.png` | Principal, sobre fondos claros |
| `logo-completo.svg`, `logo-completo.png` | Con "Heladería y Pastelería" |
| `perfil-instagram.png` | Foto de perfil, 1080 × 1080 |
| `logo-magenta.svg`, `logo-blanco.svg` | Una tinta: timbres, stickers, bolsas o fondos de color |

Magenta de la marca: `#DF1872`. Tipografías: Lilita One y Nunito (licencia OFL).
