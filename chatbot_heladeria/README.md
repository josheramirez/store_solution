# Sistema de ventas de La Reina

Catálogo web, WhatsApp, chatbot y panel del local en un solo servidor. Los pedidos son para retirar y
pagar en el local el mismo día.

| Dirección | Qué es |
|---|---|
| `/` | Catálogo para los clientes |
| `/webhook` | Donde WhatsApp entrega los mensajes |
| `/panel` | Pedidos, precios y agotados, para el local |

## Flujo de una venta

1. El cliente arma su pedido en el catálogo y lo envía por WhatsApp. También puede pedir conversando.
2. El código (no la IA) valida local, horario, disponibilidad y total. Un pedido completo del catálogo se
   registra de inmediato y sin usar IA. Si falta algo, el chatbot lo pregunta.
3. El pedido aparece en "Nuevos" en el panel:
   - **Con precio:** el local lo acepta o rechaza.
   - **Sin precio:** el local pulsa "Enviar precio" y el cliente lo confirma o cancela por WhatsApp.
4. El local lo marca "listo" y luego "Entregado y pagado" o "No retirado". "Vendido hoy" suma lo entregado.

El cliente recibe un aviso en cada paso. Puede escribir "cancelar" hasta que el local acepte.

## 1. Probar todo en este computador

Requiere Node.js 24 o superior.

    npm install
    npm run demo                    # o: npm run demo -- --hora=15:00, con los locales cerrados

Abre http://localhost:3000. "Enviar por WhatsApp" lleva a un WhatsApp simulado: nada llega al local y nada
se guarda al salir. Panel: usuario `local`, clave `demo`. Las preguntas usan `ANTHROPIC_API_KEY` si está en
`.env`; si no, consumen tu sesión de Claude Code.

Solo el chatbot, en la terminal: `npm run chat` (con API) o `npm run chat:claude-code`.

## 2. Datos del local

Todo está en `catalogo/datos.js`: productos, locales, horarios, feriados y preguntas frecuentes. Reinicia el
servidor después de editarlo. Precios y agotados se cambian en el panel, sin reiniciar, y desde entonces
manda el panel.

## 3. Conectar WhatsApp

1. En https://developers.facebook.com crea una app y agrega WhatsApp. Meta ofrece un número de prueba.
2. Ejecuta `npm run configurar`: crea `.env` y te dice qué falta. Copia ahí el token, el Phone Number ID y el App
   Secret, y ejecútalo de nuevo para revisarlos. El token temporal caduca: en
   producción usa uno permanente de usuario del sistema.
3. Completa `ANTHROPIC_API_KEY`. `WHATSAPP_VERIFY_TOKEN` y `PANEL_CLAVE` ya quedan inventados en `.env`.
4. Ejecuta `npm start` en un servidor con HTTPS público.
5. En Meta, configura el webhook `https://TU-DOMINIO/webhook` con el mismo token y suscríbelo a `messages`.
6. En `datos.js`, `whatsapp` debe ser el número conectado. `contacto_humano` debe ser otro contacto.

### Probar en internet sin servidor: `npm run publico`

Deja el catálogo, el panel y WhatsApp en internet desde este computador con un túnel gratuito de Cloudflare
(requiere `cloudflared`; el QR, `qrencode`). Inicia el servidor, abre el túnel, cambia el webhook de Meta a la
dirección nueva (si `.env` tiene `WHATSAPP_APP_ID`), avisa si el token caducó y guarda un QR del catálogo en
`qr/`. La dirección cambia en cada inicio: no imprimas ese QR. Funciona solo mientras el computador esté
encendido. Ctrl+C lo detiene todo.

Prueba primero con el número de Meta. Antes de conectar el número real, averigua cómo seguir usándolo en la
app WhatsApp Business ("coexistence"): no se debe dar de baja de la app antes.

## 4. Panel

Elige el local arriba para ver solo sus pedidos. Pulsa "Activar sonido" cada vez que lo abras y déjalo a la
vista: si nadie lo mira, los pedidos quedan sin respuesta. Usa siempre HTTPS, porque la clave viaja en cada
solicitud. Agotar un producto no cambia los pedidos ya confirmados.

## Datos y respaldo

- Pedidos, precios y agotados se guardan en `datos/pedidos.db`, con nombre y teléfono de los clientes. Respalda
  ese archivo y borra los pedidos antiguos que ya no necesites.
- Los mensajes que responde la IA se envían a Anthropic, incluido el nombre de quien retira; el teléfono no.
  Infórmalo en el aviso de privacidad.

## Límites actuales

- Solo retiro el mismo día, sin pago en línea, despacho ni boleta.
- No descuenta inventario: lo agotado se marca a mano.
- Las conversaciones se pierden al reiniciar (los pedidos no). Requiere un solo proceso.
- Solo texto. Máximo 30 mensajes por hora por cliente, 15 líneas y 20 unidades por pedido.

## Pruebas

    npm test                  # no usa la red ni gasta créditos
