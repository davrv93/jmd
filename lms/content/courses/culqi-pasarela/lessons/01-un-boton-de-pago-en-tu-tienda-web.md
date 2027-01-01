---
id: cq-01
title: "Sesión 1 · Un botón de pago en tu tienda web"
starts_at: 2026-12-17T21:00:00-05:00
published: true
objectives:
  - id: cq-01-o1
    title: Crear la cuenta de prueba de Culqi y ubicar sus llaves
  - id: cq-01-o2
    title: Poner un botón de pago en una tienda web
  - id: cq-01-o3
    title: Pagar con tarjetas de prueba, sin dinero real
materials:
  - id: cq-01-tienda
    title: "Tienda con botón de pago (ZIP) · página, servidor y cobro para Windows, macOS y Linux"
    kind: zip
    file: materials/cq-01-tienda-culqi.zip
    objective_ids: [cq-01-o2, cq-01-o3]
  - id: cq-01-tarjetas
    title: "Tarjetas de prueba · documentación oficial de Culqi"
    kind: link
    url: https://docs.culqi.com/es/documentacion/pagos-online/tarjetas-de-prueba
    objective_ids: [cq-01-o3]
---
## Sesión 1 · Un botón de pago en tu tienda web

**Jueves 17 de diciembre de 2026, 9:00 p. m. – 10:30 p. m. (hora de Lima).** En vivo por Zoom.

- Cómo funciona una pasarela de pagos.
- El botón de pago en tu tienda y las tarjetas de prueba.

### Arma tu página de pago

En los materiales está la tienda completa: la página abre el formulario de Culqi, recibe el token y lo envía a `/cobrar`; el servidor pone el precio y crea el cargo.

1. Descarga y descomprime la tienda. Abre la terminal dentro de la carpeta.
2. Sigue `LEEME.md`: instala `requests`, guarda tus llaves `pk_test` y `sk_test` y abre `servidor.py`.
3. Entra a `http://127.0.0.1:8030` y paga con la tarjeta aprobada. Después, con la que no tiene fondos.

Usa solo llaves y tarjetas de prueba: así no se mueve dinero.
