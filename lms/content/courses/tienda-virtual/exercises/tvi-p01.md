---
id: tvi-p01
title: "Práctica · Un pedido de punta a punta, de la tienda a la boleta"
lesson: tvi-01
kind: practica
points: 20
attempts: 3
published: true
due_at: 2026-12-13T23:59:00-05:00
simulator:
  name: "Tienda demo · Kallpa Importaciones"
  url: https://davrv93.github.io/curso-tienda-virtual/tienda/
questions:
  - id: q1
    type: short
    prompt: "Con 1 hervidor eléctrico y 1 lámpara LED de escritorio en el carrito y el cupón HOGAR20 aplicado, ¿cuál es el total en soles, sin envío? Escribe solo el monto."
    answer: ["135.12", "135,12", "s/ 135.12", "s/ 135,12", "s/135.12", "s/135,12"]
    points: 2
    explain: "El hervidor cuesta S/ 89.00 y la lámpara S/ 79.90: subtotal S/ 168.90. HOGAR20 descuenta el 20 % (S/ 33.78) y el total queda en S/ 135.12. El envío se calcula después, en el chat con Kallpi."
  - id: q2
    type: open
    prompt: "Cuenta cómo viajó tu pedido de la tienda al vendedor. Escribe tres líneas que empiecen con «Pedido:», «Cupón:» y «Total:»."
    points: 4
    grading:
      reference:
        - "Pedido: un hervidor eléctrico y una lámpara LED que agregué al carrito y mandé con «Pedir por WhatsApp»; la demo no abre WhatsApp, abre al vendedor simulado Kallpi, que registró el pedido con el número #KI-. Cupón: HOGAR20, que da 20 % solo en productos de Hogar. Total: S/ 135.12."
        - "Pedido: armé el carrito en la tienda con el hervidor y la lámpara y toqué Pedir por WhatsApp; Kallpi me pidió nombre, zona, dirección y forma de pago y me dio mi número #KI-. Cupón: HOGAR20 con 20 % de descuento en Hogar. Total: S/ 135.12 sin envío."
      template: ["Pedido:", "Cupón:", "Total:"]
      rules:
        - {any: ["hervidor", "lampara"], points: 1, msg: "Nombra los productos que pediste: el hervidor y la lámpara."}
        - {any: ["hogar20"], points: 1, msg: "Nombra el cupón HOGAR20."}
        - {any: ["135.12", "135,12"], points: 1, msg: "Escribe el total correcto: S/ 135.12."}
        - {any: ["kallpi", "vendedor", "asistente", "chat"], points: 1, msg: "Menciona al vendedor simulado, Kallpi."}
        - {any: ["ki-"], points: 1, msg: "Menciona el número de pedido #KI- que te dio el vendedor."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
  - id: q3
    type: open
    prompt: "Explica qué comprobante emitiste en el facturador y por qué no tiene valor tributario. Escribe dos líneas que empiecen con «Comprobante:» y «Diferencia:»."
    points: 4
    grading:
      reference:
        - "Comprobante: una boleta de venta con la serie DEMO-B01, con el total de mi pedido y el IGV de 18 % ya incluido en el precio. Diferencia: una boleta real se firma con certificado digital, se arma en XML y se envía a SUNAT; la demo solo es una máscara, por eso lleva la marca de agua DEMO · SIN VALOR TRIBUTARIO."
        - "Comprobante: emití una boleta de demostración, serie DEMO-B01, cargando mi pedido #KI-. Diferencia: no tiene valor tributario porque no se firma, no genera XML y no se conecta a SUNAT ni a un OSE; es solo la interfaz."
      template: ["Comprobante:", "Diferencia:"]
      rules:
        - {any: ["boleta", "demo-b01"], points: 1, msg: "Di que emitiste una boleta (serie DEMO-B01)."}
        - {any: ["igv", "18 %", "18%"], points: 1, msg: "Menciona el IGV de 18 %, que ya viene dentro del precio."}
        - {any: ["sunat", "operador de servicios electronicos"], points: 2, msg: "Menciona a SUNAT (o al OSE): es a donde la demo no envía nada."}
        - {any: ["certificado", "firma", "firmado", "firmar", "xml"], points: 1.5, msg: "Menciona la firma con certificado digital o el XML."}
        - {any: ["mascara", "maqueta", "demostracion", "simulacion", "ficticio", "de muestra"], points: 1, msg: "Di que la demo es solo una máscara o maqueta."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
evidence:
  photo: required
  prompt: "Captura de la vista previa de tu boleta en el facturador: debe verse el pedido «#KI-…» que te dio el vendedor, la serie DEMO-B01 y la marca «DEMO · SIN VALOR TRIBUTARIO»."
  points: 10
  ocr:
    must: ["ki-"]
    any: ["demo-b01", "boleta de venta", "sin valor tributario"]
    forbid: []
---
## Práctica · De la tienda al vendedor y de ahí a la boleta

Vas a recorrer las tres demos de **Kallpa Importaciones** (marca ficticia: nada llega a un negocio real y nada sale de tu navegador) y a dejar evidencia de que el pedido llegó hasta el facturador.

### Paso a paso

1. Abre la [tienda de la demo](https://davrv93.github.io/curso-tienda-virtual/tienda/). Agrega **1 hervidor eléctrico 1,7 L** y **1 lámpara LED de escritorio Lumen**.
2. En el carrito escribe el cupón **HOGAR20** y toca «Aplicar». Anota el total.
3. Toca **«Pedir por WhatsApp»**. No abre WhatsApp: te lleva al vendedor simulado **Kallpi**.
4. Responde lo que te pide Kallpi: confirma los productos, nombre, zona, dirección y forma de pago. Inventa los datos. Al final aparece la tarjeta **«Pedido registrado»** con tu número `#KI-…`.
5. Toca **«Ver comprobante (demo)»**. Se abre el facturador con tu pedido cargado. Deja el tipo en **Boleta** y revisa la vista previa de la derecha.
6. Toma la captura de esa vista previa. Tiene que verse el pedido `#KI-…`, «BOLETA DE VENTA», la serie `DEMO-B01` y la marca de agua «DEMO · SIN VALOR TRIBUTARIO».

### Qué entregas

- Respuesta corta con el total (pregunta 1).
- Dos respuestas con las líneas pedidas (preguntas 2 y 3).
- **La captura** del paso 6. Adjúntala abajo: puedes arrastrarla, pegarla con Ctrl+V o elegir el archivo. Se acepta JPG, PNG o WebP de hasta 5 MB.

### Cómo se califica

- Las preguntas abiertas se califican con tres criterios: las ideas clave que debe contener tu respuesta, que uses las líneas pedidas y que el sentido se parezca a una respuesta modelo. Verás el desglose.
- La captura vale la mitad por ser una imagen válida y la otra mitad por lo que se lee en ella. Si la lectura automática no está disponible, tu instructor la revisa a mano.
- Tapa cualquier dato personal real antes de subirla. Usa datos inventados en el pedido.
