---
id: tvi-q01
title: "Quiz · Las piezas de una tienda virtual y la demo de Kallpa"
lesson: tvi-01
kind: quiz
points: 25
attempts: 3
published: false # no abrir hasta que la sesión publicada traiga el video y las láminas con estas cifras (S/ 600, S/ 19.90)
due_at: 2026-12-13T23:59:00-05:00
questions:
  - id: q1
    type: single
    prompt: "Según la clase, ¿qué pasa con la facturación electrónica cuando armas tu tienda en Shopify y vendes en Perú?"
    options:
      - "Viene incluida y se envía sola a SUNAT"
      - "Va aparte: los comprobantes con SUNAT hay que resolverlos por otro lado"
      - "No hace falta mientras vendas solo por internet"
      - "Shopify la reemplaza con un recibo interno que ya es válido"
    answer: [1]
    points: 2
    explain: "Shopify es una buena puerta de entrada, pero tiene límites de diseño e idioma, depende de plugins y suscripciones que se van sumando, y en Perú la facturación electrónica con SUNAT va aparte."
  - id: q2
    type: multiple
    prompt: "¿Cuáles son las tres piezas de una tienda virtual de verdad, según la clase? Marca todas las que correspondan."
    options:
      - "Un sitio con un catálogo bien estructurado: jerarquías, filtros y fichas estandarizadas"
      - "Un canal de venta: la propia web o un asesor de WhatsApp con IA"
      - "Un punto de venta con caja, reportes y comprobantes a SUNAT"
      - "Una aplicación móvil propia publicada en las tiendas de apps"
      - "Un servidor dedicado para cada cliente"
    answer: [0, 1, 2]
    points: 3
    explain: "Las tres piezas son el sitio con catálogo, el canal de venta (web o asesor de WhatsApp con IA que recuerda la conversación y entiende fotos) y el punto de venta con caja, reportes y comprobantes."
  - id: q3
    type: single
    prompt: "¿Cuánto suma al mes armar la solución por piezas, según la clase, y cuánto cuesta una solución propia en un servidor compartido?"
    options:
      - "Unos S/ 600 al mes por piezas frente a unos S/ 19.90 al mes la solución propia"
      - "Unos S/ 19.90 al mes por piezas frente a unos S/ 600 al mes la solución propia"
      - "Unos S/ 60 al mes por piezas frente a unos S/ 199 al mes la solución propia"
      - "Cuestan lo mismo; solo cambia el diseño"
    answer: [0]
    points: 2
    explain: "Por piezas, las suscripciones suman unos S/ 600 al mes. Una solución propia corre en un servidor compartido de unos S/ 19.90 al mes."
  - id: q4
    type: short
    prompt: "¿Qué cupón de la demo descuenta S/ 15 en compras desde S/ 120? Escribe solo el código."
    answer: ["BIENVENIDA15"]
    points: 2
    explain: "BIENVENIDA15 resta S/ 15 desde S/ 120 de compra. KALLPA10 da 10 % en todo y HOGAR20 da 20 % solo en productos de Hogar."
  - id: q5
    type: short
    prompt: "Un producto cuesta S/ 59.00 con el IGV incluido. Con el IGV de 18 %, ¿cuántos soles son de IGV? Escribe solo el número."
    answer: ["9", "9.00", "9,00", "s/ 9", "s/ 9.00", "s/ 9,00", "s/9", "s/9.00", "s/9,00"]
    points: 2
    explain: "El precio ya incluye el IGV: 59 ÷ 1.18 = 50.00 de valor y 59 − 50 = 9.00 de IGV."
  - id: q6
    type: single
    prompt: "En el facturador de muestra, ¿qué serie lleva una factura de demostración?"
    options:
      - "F001"
      - "DEMO-B01"
      - "DEMO-F01"
      - "KI-F01"
    answer: [2]
    points: 2
    explain: "La factura de la demo lleva la serie DEMO-F01 y la boleta DEMO-B01. En la vida real las series empiezan con F (factura) y B (boleta)."
  - id: q7
    type: open
    prompt: "¿Por qué la boleta que emite el facturador de la demo no tiene valor tributario? Explícalo con tus palabras."
    points: 6
    grading:
      reference:
        - "Porque es solo una máscara: no se firma con un certificado digital, no genera el XML y no se envía a SUNAT ni a un OSE, que son quienes aceptan o rechazan el comprobante. Por eso lleva la marca de agua DEMO · SIN VALOR TRIBUTARIO."
        - "La demo no firma, no arma el XML y no se conecta a SUNAT. Solo muestra la pantalla de una boleta con el IGV, como maqueta, sin ninguna validez legal."
      template: []
      rules:
        - {any: ["sunat", "operador de servicios electronicos"], points: 2, msg: "Menciona a SUNAT (o al OSE): es quien acepta o rechaza el comprobante."}
        - {any: ["certificado", "firma", "firmado", "firmar", "firman"], points: 1.5, msg: "Menciona que un comprobante válido se firma con certificado digital."}
        - {any: ["xml"], points: 1, msg: "Menciona que la demo no genera el XML del comprobante."}
        - {any: ["mascara", "maqueta", "demostracion", "simulacion", "simulador", "ficticio", "de muestra"], points: 1, msg: "Di que la demo es solo una máscara o maqueta."}
        - {min_words: 15, points: 1, msg: "Explica con al menos 15 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
  - id: q8
    type: open
    prompt: "Un amigo dice que para vender por internet le basta con una página web bonita. Explica por qué una tienda virtual de verdad necesita más piezas y cuáles son."
    points: 6
    grading:
      reference:
        - "Una página bonita solo muestra productos. Una tienda de verdad necesita tres piezas: un catálogo bien estructurado con filtros y fichas, un canal de venta como la web o un asesor de WhatsApp con IA que recuerda la conversación, y un punto de venta con caja, reportes y comprobantes enviados a SUNAT."
        - "No basta con la web: hace falta el catálogo ordenado, un canal para vender (la web o WhatsApp con un asesor con IA) y un punto de venta que cobre, lleve los reportes y emita la factura o la boleta a SUNAT."
      template: []
      rules:
        - {any: ["catalogo", "fichas", "filtros", "productos ordenados"], points: 1.5, msg: "Menciona el catálogo bien estructurado: filtros y fichas."}
        - {any: ["whatsapp", "asesor", "canal de venta", "canal"], points: 1.5, msg: "Menciona el canal de venta: la web o un asesor de WhatsApp con IA."}
        - {any: ["punto de venta", "caja", "reportes"], points: 1.5, msg: "Menciona el punto de venta con caja y reportes."}
        - {any: ["sunat", "comprobante", "comprobantes", "factura", "boleta"], points: 1.5, msg: "Menciona los comprobantes que se envían a SUNAT."}
        - {min_words: 20, points: 1, msg: "Desarrolla la respuesta con al menos 20 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
---
Ocho preguntas sobre la clase del viernes 4 de diciembre y sobre la demo de **Kallpa Importaciones** (una marca ficticia): las piezas de una tienda virtual de verdad, Shopify y sus límites, los costos, los cupones, el IGV y los comprobantes de muestra.

- Si quieres repasar antes, abre la [demo en línea](https://davrv93.github.io/curso-tienda-virtual/) o mira la grabación de la clase en la pestaña «Materiales» de la sesión.
- Puedes intentarlo hasta 3 veces y vale tu mejor puntaje.
- Las dos últimas preguntas son abiertas: respóndelas con tus palabras, en una o dos frases completas. Se califican por lo que dices, no por cómo lo escribes.
