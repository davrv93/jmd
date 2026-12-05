---
id: ipt-p01
title: "Práctica · Corrida A en el simulador de DeepSeek Harness"
lesson: ipt-02
kind: practica
points: 20
attempts: 3
published: true
due_at: 2026-12-20T23:59:00-05:00
simulator:
  name: "Simulador de DeepSeek Harness · Corrida A, sin foto"
  url: https://jmd-learn.online/api/v1/live/ipt-02/escenas/03-corrida-a-sin-foto/html
questions:
  - id: q1
    type: short
    prompt: "¿Cuántas llamadas al modelo tiene la corrida A? Escribe solo el número."
    answer: ["16", "16 llamadas"]
    points: 2
    explain: "Son 16 llamadas: una por cada elemento que el agente abre y una última con la respuesta final."
  - id: q2
    type: short
    prompt: "En la llamada 16, ¿cuántos tokens de «Entrada facturada» marca el simulador? Escribe la cifra tal como aparece."
    answer: ["634 276", "634276", "634.276", "634,276", "634 276 tokens", "634276 tokens", "634 mil", "≈ 634 mil", "~634 mil"]
    points: 2
    explain: "Al sumar los 16 contextos, la entrada facturada llega a 634 276 tokens, frente a 68 700 de «Lo leído»."
  - id: q3
    type: open
    prompt: "Compara «Lo leído» con «Entrada facturada» al llegar a la llamada 16 y explica por qué se factura mucho más de lo que se leyó. Escribe dos líneas que empiecen con «Lo leído:» y «Lo facturado:»."
    points: 3
    grading:
      reference:
        - "Lo leído: unos 68 700 tokens, que es lo que suman los archivos que el agente abrió. Lo facturado: unos 634 mil, casi 9 veces más, porque cada llamada al modelo reenvía todo el contexto acumulado y los archivos abiertos se vuelven a facturar en las llamadas siguientes."
        - "Lo leído: ≈ 69 mil tokens de archivos. Lo facturado: ≈ 634 mil, porque cada llamada manda de nuevo todo lo anterior; el contexto crece con cada archivo y se paga una y otra vez."
      template: ["Lo leído:", "Lo facturado:"]
      rules:
        - {any: ["68 700", "68700", "69 mil", "68,7", "68.700"], points: 1, msg: "Cita la cifra de «Lo leído» (≈ 69 mil tokens)."}
        - {any: ["634", "9 veces", "nueve veces"], points: 1, msg: "Cita la entrada facturada (≈ 634 mil) o la relación de ≈ 9 veces."}
        - {any: ["reenvia", "reenvian", "reenvio", "manda de nuevo", "se vuelve a", "otra vez", "cada llamada", "acumulad", "se repite"], points: 2, msg: "Explica la causa: cada llamada reenvía el contexto acumulado."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
  - id: q4
    type: open
    prompt: "Cambia el selector de costo a «caché de prefijo» y compara con «sin caché». Explica qué cambia en el costo y qué no cambia en el contexto. Escribe dos líneas que empiecen con «Con caché:» y «Sin cambio:»."
    points: 3
    grading:
      reference:
        - "Con caché: el costo de ejemplo baja de unos US$ 0,097 a unos US$ 0,014, porque la parte del contexto que se repite se cobra mucho más barata. Sin cambio: el contexto sigue creciendo y se reenvía completo en cada llamada, y los tokens de entrada facturados son los mismos."
        - "Con caché: el costo cae bastante porque lo repetido sale más barato. Sin cambio: la cantidad de tokens que se reenvía y el crecimiento del contexto; la caché abarata, pero no reduce lo leído."
      template: ["Con caché:", "Sin cambio:"]
      rules:
        - {any: ["0,097", "0,014", "0.097", "0.014", "baja", "bajo", "menor", "reduce", "cae"], points: 1, msg: "Di que el costo de ejemplo baja con la caché (de ≈ US$ 0,097 a ≈ US$ 0,014)."}
        - {any: ["repetido", "repite", "prefijo", "acierto", "aciertos", "mas barato", "barata", "abarata"], points: 1, msg: "Explica por qué: lo repetido se cobra más barato."}
        - {any: ["sigue creciendo", "crece", "reenvia", "se reenvia", "no cambia", "los mismos tokens", "mismo contexto", "igual"], points: 2, msg: "Explica qué no cambia: el contexto crece y se reenvía completo."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
evidence:
  photo: required
  prompt: "Captura de la escena en la llamada 16 de 16: se deben leer «Lo leído», «Entrada facturada» y el costo de ejemplo."
  points: 10
  ocr:
    must: ["entrada facturada"]
    any: ["lo leido", "contexto ahora", "llamada", "siguiente llamada"]
    forbid: []
---
## Práctica · La corrida A en el simulador de DeepSeek Harness

Esta escena simula una corrida real del agente: «describe qué puede hacer cada rol de este sistema» sobre una mueblería de práctica, recorriendo el código **archivo por archivo**. Cada llamada al modelo abre un archivo nuevo y reenvía todo lo anterior. Aquí no hace falta tu clave ni tu aula: todo corre en la página y no se guarda nada.

[Abrir el simulador](https://jmd-learn.online/api/v1/live/ipt-02/escenas/03-corrida-a-sin-foto/html) (necesitas tener la sesión iniciada en el LMS en ese mismo navegador).

### Paso a paso

1. Abre la escena y mira los cuatro contadores: **Llamada**, **Lo leído (archivos)**, **Contexto ahora** y **Entrada facturada**.
2. Pulsa **«Siguiente llamada»** hasta llegar a la 16 (o usa «Reproducir»). Mira cómo el gráfico apila lo ya enviado antes y lo nuevo.
3. En la llamada 16, anota «Lo leído» y «Entrada facturada».
4. Cambia el selector de costo de «sin caché» a «caché de prefijo» y anota cómo cambia el costo de ejemplo.
5. Toma la captura con la llamada **16 / 16** en pantalla: tienen que verse «Lo leído», «Entrada facturada» y el costo.

### Si quieres ir más allá (no se califica)

Si ya tienes tu aula de DeepSeek Harness en [jmd-learn.online/deepseek](https://jmd-learn.online/deepseek/), corre `aula dsh "tarea"` sobre tu sistema y compara su RESUMEN DE USO con lo que viste aquí.

### Qué entregas

- Dos respuestas cortas: las llamadas y la entrada facturada (preguntas 1 y 2).
- Dos respuestas abiertas con las líneas pedidas (preguntas 3 y 4).
- **La captura** del paso 5. Adjúntala abajo: puedes arrastrarla, pegarla con Ctrl+V o elegir el archivo. Se acepta JPG, PNG o WebP de hasta 5 MB.

### Cómo se califica

- Las respuestas abiertas se califican con tres criterios: las ideas clave que debe contener tu respuesta, que uses las líneas pedidas y que el sentido se parezca a una respuesta modelo. Verás el desglose.
- La captura vale la mitad por ser una imagen válida y la otra mitad por lo que se lee en ella. Si la lectura automática no está disponible, tu instructor la revisa a mano.
- Las cifras del simulador son una estimación con relaciones de ejemplo (tokens ≈ caracteres ÷ 4), no una promesa de ahorro.
