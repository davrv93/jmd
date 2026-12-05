---
id: ipt-q01
title: "Quiz · Mide y reduce el consumo de DeepSeek Harness"
lesson: ipt-02
kind: quiz
points: 20
attempts: 3
published: true
due_at: 2026-12-20T23:59:00-05:00
questions:
  - id: q1
    type: multiple
    prompt: "Al terminar una tarea con aula dsh «tarea», el aula imprime un RESUMEN DE USO. ¿Qué incluye? Marca todo lo que corresponda."
    options:
      - "Tokens de entrada, separados en acierto y fallo de caché"
      - "Tokens de salida"
      - "Llamadas al modelo, herramientas y duración"
      - "El uso de CPU y de RAM de tu máquina"
      - "Una nota de calidad de la respuesta"
    answer: [0, 1, 2]
    points: 3
    explain: "El resumen del aula trae la entrada (caché acierto y fallo), la salida, las llamadas al modelo, las herramientas y la duración, ya sumados. No mide CPU ni RAM, y la calidad la calificas tú con los cinco criterios."
  - id: q2
    type: single
    prompt: "En la corrida A de la simulación se factura unas 9 veces más entrada que lo que suman los archivos leídos. ¿Por qué?"
    options:
      - "Porque cada llamada al modelo reenvía todo el contexto acumulado"
      - "Porque DeepSeek cobra 9 veces más el primer archivo que se abre"
      - "Porque el modelo lee cada archivo nueve veces"
      - "Porque la caché duplica la entrada en cada llamada"
    answer: [0]
    points: 2
    explain: "Cada archivo abierto se vuelve a enviar completo en las llamadas siguientes: en el ejemplo, ≈ 69 mil tokens leídos se convierten en ≈ 634 mil facturados al sumar los 16 contextos."
  - id: q3
    type: short
    prompt: "¿Cuántas llamadas al modelo tiene la corrida A de la simulación (sin foto, recorriendo el código archivo por archivo)? Escribe solo el número."
    answer: ["16", "16 llamadas"]
    points: 2
    explain: "La corrida A abre 15 elementos, desde el listado hasta cada archivo de js/, y termina con la llamada de la respuesta final: 16 llamadas."
  - id: q4
    type: single
    prompt: "Una respuesta candidata gasta muchos menos tokens, pero omite uno de los roles del sistema. ¿Qué dice la clase?"
    options:
      - "Es un buen ahorro: menos tokens siempre gana"
      - "Es un ahorro inválido: un ahorro que baja la calidad se rechaza"
      - "Es válido si el precio en dólares baja"
      - "Depende de la hora del día"
    answer: [1]
    points: 2
    explain: "Calidad primero: la respuesta se califica con los cinco criterios y, si omite un rol, el comparador marca «Ahorro inválido» aunque gaste menos."
  - id: q5
    type: open
    prompt: "Al medir una corrida de DeepSeek, ¿por qué conviene comparar tokens y no dólares?"
    points: 5
    grading:
      reference:
        - "Porque el precio cambia: en horario pico el token cuesta el doble y la caché abarata lo repetido, así que los dólares mezclan el precio con el consumo. Los tokens son la medida del consumo y permiten comparar relaciones entre la corrida A y la B."
        - "Los dólares dependen de la hora, del precio vigente y de la caché; los tokens no. Si comparo tokens veo cuánto consumió de verdad cada corrida y la relación entre una y otra se mantiene."
      template: []
      rules:
        - {any: ["pico", "horario", "hora del dia", "de noche", "20:00", "8 a 11"], points: 1.5, msg: "Menciona que el precio cambia según el horario (en pico cuesta el doble)."}
        - {any: ["precio", "tarifa", "dolares", "costo"], points: 1, msg: "Habla del precio o del costo en dólares."}
        - {any: ["relacion", "relaciones", "comparar", "comparable", "se mantiene", "mismo", "igual"], points: 1.5, msg: "Explica que los tokens permiten comparar relaciones entre corridas."}
        - {any: ["cache", "caché"], points: 0.5, msg: "Puedes añadir que la caché también mueve el costo."}
        - {min_words: 15, points: 1, msg: "Explica con al menos 15 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
  - id: q6
    type: open
    prompt: "Explica con tus palabras qué hace la caché de contexto en una corrida del agente y qué es lo que NO cambia."
    points: 6
    grading:
      reference:
        - "La caché de contexto cobra mucho más barato la parte del prefijo que se repite entre llamadas, es decir, los aciertos, así que abarata lo repetido. Pero no cambia que el contexto crezca y se reenvíe completo en cada llamada, y el acierto lo informa el proveedor en el uso: no se supone, se lee."
        - "Reduce el costo de lo que ya se envió antes, porque las llamadas siguientes repiten el mismo inicio. Lo que no cambia es la cantidad de entrada que se reenvía ni el crecimiento del contexto, y cuántos aciertos hubo lo dice el resumen de uso del proveedor."
      template: []
      rules:
        - {any: ["acierto", "aciertos", "hit", "repetido", "repite", "prefijo", "ya enviado"], points: 1.5, msg: "Menciona que la caché actúa sobre lo repetido (aciertos, prefijo)."}
        - {any: ["mas barato", "abarata", "barato", "descuento", "cuesta menos", "menos costo", "reduce el costo"], points: 1.5, msg: "Explica que lo repetido sale más barato."}
        - {any: ["sigue creciendo", "crece", "reenvia", "se reenvia", "no cambia", "igual", "mismos tokens", "mismo contexto", "sigue enviando"], points: 1.5, msg: "Explica qué no cambia: el contexto crece y se reenvía completo."}
        - {any: ["proveedor", "informa", "resumen de uso", "se lee", "usage"], points: 1, msg: "Menciona que el acierto lo informa el proveedor en el uso."}
        - {min_words: 20, points: 1, msg: "Explica con al menos 20 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
---
## Quiz de la sesión 2 · Mide y reduce el consumo

Seis preguntas sobre lo que trabajamos en la sesión 2: de dónde sale cada número de una corrida, por qué el contexto se encarece tan rápido y por qué un ahorro no vale si baja la calidad.

- Para repasar, abre la escena de la [corrida A en el simulador](https://jmd-learn.online/api/v1/live/ipt-02/escenas/03-corrida-a-sin-foto/html) y pulsa «Siguiente llamada» hasta la 16.
- Puedes intentarlo hasta 3 veces y vale tu mejor puntaje.
- Las dos últimas preguntas son abiertas: respóndelas con tus palabras. Se califican por las ideas que contienes y por el sentido, no por la redacción.
