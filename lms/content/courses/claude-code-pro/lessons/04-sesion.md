---
id: ccp-04
title: "Sesión 4 · Tu video con IA dentro de Claude, sin programar"
published: true
starts_at: 2026-11-28T19:30:00-05:00
objectives:
  - id: ccp-04-o1
    title: "Hacer un video corto conversando con Claude: pedir el guion con gancho, mensaje y llamada a la acción, y aprobarlo antes de crear el video"
  - id: ccp-04-o2
    title: "Editarlo en el estudio dentro del chat: tus fotos, quitar el fondo con IA, voz con IA, música y un estilo que ayude al mensaje"
  - id: ccp-04-o3
    title: "Revisarlo con «Revisión antes de publicar» hasta verlo en verde, y descargarlo para WhatsApp"
  - id: ccp-04-o4
    title: "Medir el pedido vago contra el pedido conducido: nota, revisión en verde, minutos y mensajes"
recording:
  url: "https://us06web.zoom.us/rec/share/SwLStZ2KvIdcST5UsHT80i7xK0fXA2LMaaP-WREnuJSPU8xviIPopCELgwpB2tOr.Lr-WwLx5qFQzRz_S?pwd=DNlv8jYbWOxygoGiCAAAIAAAAO0o8R_TsGd4CJ6-E3Pm3oljtK13xLbyEaNIYhxaerhqpUemIsaM6ueJKZhol7CI0TAwMDAwNA"
  passcode: "h9mU!4T."
materials:
  - id: ccp-04-conector
    title: "Estudio de Video JMD · la dirección del conector para claude.ai: https://jmd-learn.online/estudio-video/mcp (cópiala en Personalizar → Conectores → Agregar → Agregar conector personalizado)"
    kind: link
    url: https://jmd-learn.online/estudio-video/
    objective_ids: [ccp-04-o1, ccp-04-o2, ccp-04-o3]
  - id: ccp-04-guia
    title: "Guía paso a paso · conectar el estudio, hacer tu video, revisarlo y descargarlo (una página)"
    kind: doc
    file: materials/estudio-video/guia-paso-a-paso.md
    objective_ids: [ccp-04-o1, ccp-04-o2, ccp-04-o3, ccp-04-o4]
  - id: ccp-04-plan-b
    title: "Plan B · el Estudio de Video en una pestaña, por si el conector no aparece en tu cuenta"
    kind: link
    url: https://jmd-learn.online/estudio-video/
    objective_ids: [ccp-04-o2, ccp-04-o3]
  - id: ccp-04-kit
    title: "Fotos y música de ejemplo · editor-video.zip (3 paisajes y una música suave, libres de uso) por si aún no tienes fotos de tu negocio"
    kind: zip
    file: materials/editor-video/editor-video.zip
    objective_ids: [ccp-04-o2]
  - id: ccp-04-microimage
    title: "Opcional · MicroImage: crea una cara de presentador sintética y súbela al estudio como una foto más"
    kind: link
    url: https://jmd-learn.online/microimage/
    objective_ids: [ccp-04-o2]
  - id: ccp-04-ayuda-conectores
    title: "Ayuda oficial de Claude · cómo agregar un conector personalizado (en inglés)"
    kind: doc
    url: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
    objective_ids: [ccp-04-o1]
  - id: ccp-04-abcd
    title: "Google · los ABCD de los anuncios de video: atención, marca, conexión y dirección (en inglés)"
    kind: doc
    url: https://support.google.com/google-ads/answer/14783551
    objective_ids: [ccp-04-o1, ccp-04-o4]
  - id: ccp-04-ruta-tecnica
    title: "Opcional, si ya programas · la ruta técnica: tu propio editor de video con Claude Code, HyperFrames, QA y pruebas"
    kind: doc
    file: materials/editor-video/ruta-tecnica.md
    objective_ids: [ccp-04-o2, ccp-04-o3]
  - id: ccp-04-hyperframes
    title: "Opcional, si ya programas · HyperFrames, guía de inicio (documentación oficial)"
    kind: doc
    url: https://hyperframes.heygen.com/quickstart
    objective_ids: [ccp-04-o2]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: Asiste en vivo el sábado de 7:30 a 9:30 p.m. (hora de Lima) o mira la grabación.
    check: Has visto la clase completa (o la grabación)
  - id: preguntar
    title: Preguntar o responder
    tool: lms
    phase: reflexion
    description: Publica una pregunta sobre la sesión en el hilo o responde la de un compañero.
    check: Tu pregunta aparece en el hilo de la sesión
  - id: entregar
    title: Entregar el entregable 4
    tool: lms
    phase: experimentacion
    description: "Sube aquí tu video de 15 a 30 segundos (el MP4 que descargaste) y la captura de la «Revisión antes de publicar» con todo en verde. Si quieres, añade tus dos mediciones: pedido vago y pedido conducido."
    check: La entrega aparece en «Mis notas»
---

## Objetivo

Hacer un video corto para tu negocio o tu trabajo **conversando con Claude, sin programar y sin instalar nada**. Claude arma el guion contigo, el video aparece dentro del chat en el Estudio de Video JMD, y ahí lo haces tuyo: tus fotos, el fondo quitado con IA, una voz con IA y música. Antes de publicarlo, lo revisas hasta verlo en verde y lo descargas para WhatsApp.

Regla de todo el curso: **cada sesión empieza con una línea base y termina con una medición.** Hoy la línea base es el video pedido en una sola frase; la medición es el mismo video pedido con gancho, mensaje y llamada a la acción. Comparamos la nota, lo que sale en verde, los minutos y los mensajes.

## Qué vas a necesitar

- Tu cuenta **Claude Pro** en claude.ai.
- **Google Chrome** en la computadora.
- De 3 a 5 fotos de tu negocio o tu producto (si no tienes, usa las del kit), una oferta real y tu número de WhatsApp o tu dirección.

Nada más: ni Node, ni FFmpeg, ni terminal.

## Cómo va la clase

| Escena | Qué hacemos | Min |
|---|---|---|
| 0–1 | Juego de apertura y bienvenida | 13 |
| 2 | Conectas el Estudio de Video en Claude | 12 |
| 3 | Línea base: el video pedido en una sola frase | 10 |
| 4 | Teoría: un video corto se gana al inicio y se cobra al final | 7 |
| 5 | Eliges un estilo que ayude a tu mensaje | 6 |
| 6 | Claude te arma el guion y tú lo apruebas | 12 |
| 7 | El estudio: tus fotos, quitar fondo, voz con IA y música | 18 |
| 8 | Teoría: un video puede verse bien y fallar | 7 |
| 9 | Revisión antes de publicar, mientras esperas tu turno | 12 |
| 10 | Descargas tu video y lo pruebas en el celular | 7 |
| 11 | Antes y después, con los números del grupo | 7 |
| 12 | Entregable 4 | 5 |

El video final se arma en nuestro servidor, uno por uno. Cuando pulses «Descargar video» verás tu lugar en la fila: aprovecha la espera para revisar lo que la máquina no ve.

## Entregable 4

Súbelo aquí, en la sesión 4. Aparece en «Mis notas».

1. Tu video de 15 a 30 segundos (el MP4 que descargaste).
2. La captura de la «Revisión antes de publicar» con todo en verde.
3. Opcional: tus dos mediciones, pedido vago y pedido conducido (nota, verdes, mensajes y minutos).

## Si ya programas

Esta sesión antes se hacía en la terminal: programabas con Claude Code tu propio editor de video, lo renderizabas con HyperFrames y lo probabas con casos de QA y pruebas automáticas. Ese camino sigue disponible como opcional en Materiales («la ruta técnica»), con el mismo kit. El estudio de hoy usa por dentro el mismo motor de video.
