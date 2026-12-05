---
id: cli-p01
title: "Práctica · Modo plan, PLAN.md y subagente en el simulador de Claude CLI"
lesson: cli-01
kind: practica
points: 20
attempts: 3
published: true
due_at: 2026-12-13T23:59:00-05:00
simulator:
  name: "Simulador de Claude CLI · botica-fefo"
  url: https://jmd-learn.online/claude-sim/
questions:
  - id: q1
    type: short
    prompt: "Cuando usas @explorador, el simulador dice cuántos tokens de contexto gastó el subagente. ¿Cuántos fueron? Escribe solo el número."
    answer: ["240", "240 tokens"]
    points: 2
    explain: "El subagente de solo lectura gastó 240 tokens de contexto; leer los seis archivos tú mismo habría costado unos 3.100."
  - id: q2
    type: open
    prompt: "Pediste /plan-de-cambios con el modo plan activo y luego otra vez fuera de ese modo. Cuenta qué pasó con PLAN.md en cada caso. Escribe dos líneas que empiecen con «Primero:» y «Luego:»."
    points: 4
    grading:
      reference:
        - "Primero: con el modo plan activo el simulador no dejó escribir PLAN.md y avisó «modo plan activo: no se escribe ni se ejecuta nada»; el contador de permisos denegados subió. Luego: salí del modo plan con /plan, repetí la skill, acepté el permiso con la tecla s y PLAN.md se creó y cumplió los nueve criterios."
        - "Primero: en modo plan la edición fue bloqueada, no se escribió el archivo. Luego: al volver al modo normal y repetir /plan-de-cambios me preguntó si permitía editar PLAN.md, respondí que sí y el plan quedó creado con los nueve criterios."
      template: ["Primero:", "Luego:"]
      rules:
        - {any: ["modo plan", "plan activo"], points: 1, msg: "Nombra el modo plan."}
        - {any: ["no se escribe", "no escribe", "no dejo", "bloque", "denegad", "no pudo", "no ejecuta", "no se creo", "no se pudo"], points: 1.5, msg: "Explica que en modo plan la escritura de PLAN.md fue bloqueada."}
        - {any: ["salir", "sali", "/plan", "volvi", "desactive", "fuera del modo", "modo normal", "modo default"], points: 1, msg: "Cuenta que saliste del modo plan con /plan."}
        - {any: ["nueve criterios", "9 criterios", "se creo", "se escribio", "creado", "permiso", "permitir"], points: 1.5, msg: "Cuenta que después PLAN.md se creó (y cumplió los nueve criterios)."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
  - id: q3
    type: open
    prompt: "Compara lo que gastó el subagente @explorador con leer tú los archivos y di cuándo conviene delegar. Escribe dos líneas que empiecen con «Subagente:» y «Cuándo conviene:»."
    points: 4
    grading:
      reference:
        - "Subagente: el explorador, de solo lectura, gastó unos 240 tokens de contexto, frente a unos 3.100 que habría costado leer yo mismo los seis archivos. Cuándo conviene: cuando hay que revisar muchos archivos y solo me interesa un resumen, para que mi ventana de contexto siga limpia."
        - "Subagente: leyó en su propia ventana y me devolvió solo el resumen: 240 tokens contra unos 3.100. Cuándo conviene: en exploraciones de código con muchas lecturas, porque no ensucia mi conversación principal."
      template: ["Subagente:", "Cuándo conviene:"]
      rules:
        - {any: ["240"], points: 1, msg: "Cita los 240 tokens que gastó el subagente."}
        - {any: ["3.100", "3100", "3 100"], points: 1, msg: "Cita los unos 3.100 tokens de leer los archivos tú mismo."}
        - {any: ["ventana", "contexto"], points: 1.5, msg: "Menciona la ventana de contexto."}
        - {any: ["resumen", "solo lectura", "aislad", "devuelve"], points: 1, msg: "Menciona que devuelve un resumen y es de solo lectura."}
        - {any: ["muchos archivos", "varios archivos", "muchas lecturas", "exploracion", "explorar", "buscar", "revisar", "leer mucho"], points: 1, msg: "Explica cuándo conviene: tareas que leen muchos archivos."}
        - {min_words: 25, points: 1, msg: "Desarrolla cada línea: al menos 25 palabras en total."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.4, template: 0.2, embedding: 0.4}
evidence:
  photo: required
  prompt: "Captura del simulador con la terminal y el panel de la derecha a la vez: se deben leer «botica-fefo», tus mensajes «reto cumplido» y la lista «Retos de la sesión»."
  points: 10
  ocr:
    must: ["botica-fefo"]
    any: ["reto cumplido", "cumple los nueve criterios", "modo plan activo", "240 tokens", "retos de la sesion"]
    forbid: []
---
## Práctica · Cuatro acciones en el simulador de Claude CLI

El [simulador](https://jmd-learn.online/claude-sim/) es una terminal falsa sobre el repositorio de práctica `botica-fefo`: no toca tu computadora ni envía nada. Su configuración trae reglas deny, ask y allow, un hook de guardia, la skill `/plan-de-cambios` y un subagente `explorador` de solo lectura.

El estado vive en la memoria de la página: **si la recargas, empiezas de cero**. Haz todo seguido y toma la captura antes de cerrar la pestaña.

### Paso a paso

1. Abre el simulador y escribe `claude` para entrar a la sesión.
2. Escribe `/plan` para activar el **modo plan**. Debe decir «modo de permiso: plan (no escribe ni ejecuta)».
3. Escribe `/plan-de-cambios docs/ISSUE-42.md`. Como estás en modo plan, el simulador **no te dejará escribir `PLAN.md`** y verás «modo plan activo: no se escribe ni se ejecuta nada». Mira cómo sube «Permisos denegados» en el panel.
4. Escribe `/plan` otra vez para salir del modo plan y repite `/plan-de-cambios docs/ISSUE-42.md`. Cuando pregunte si permites `Edit(PLAN.md)`, pulsa **s**. Debe aparecer «✓ PLAN.md cumple los nueve criterios».
5. Escribe `@explorador busca dónde se valida el stock`. Fíjate en cuántos tokens de contexto gastó el subagente y cuántos habría costado leer los archivos tú.
6. Con todo eso en pantalla, toma la captura. Tienen que verse **la terminal y el panel de la derecha juntos**: «botica-fefo», los mensajes «reto cumplido» y la lista «Retos de la sesión».

### Qué entregas

- Una respuesta corta con los tokens del subagente (pregunta 1).
- Dos respuestas abiertas con las líneas pedidas (preguntas 2 y 3).
- **La captura** del paso 6. Adjúntala abajo: puedes arrastrarla, pegarla con Ctrl+V o elegir el archivo. Se acepta JPG, PNG o WebP de hasta 5 MB.

### Cómo se califica

- Las respuestas abiertas se califican con tres criterios: las ideas clave que debe contener tu respuesta, que uses las líneas pedidas y que el sentido se parezca a una respuesta modelo. Verás el desglose.
- La captura vale la mitad por ser una imagen válida y la otra mitad por lo que se lee en ella. Si la lectura automática no está disponible, tu instructor la revisa a mano.
