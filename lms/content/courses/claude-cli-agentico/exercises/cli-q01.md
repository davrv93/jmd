---
id: cli-q01
title: "Quiz · Permisos, contexto, hooks y subagentes"
lesson: cli-01
kind: quiz
points: 20
attempts: 3
published: true
due_at: 2026-12-13T23:59:00-05:00
questions:
  - id: q1
    type: single
    prompt: "En una llamada a herramienta, ¿en qué orden se evalúan las reglas de permisos y cuál gana?"
    options:
      - "allow, ask y deny; gana la que dice allow"
      - "ask, allow y deny; gana la última que coincide"
      - "deny, ask y allow; gana la primera que coincide"
      - "Gana siempre la regla más específica, sin importar su tipo"
    answer: [2]
    points: 2
    explain: "Se evalúa deny, luego ask, luego allow, y gana la primera que coincide. La especificidad no da prioridad: un allow no salta un deny ni un ask."
  - id: q2
    type: single
    prompt: "Con la regla allow Bash(npm test *), ¿cuál de estos comandos NO coincide?"
    options:
      - "npm test"
      - "npm test -- test/lotes.test.js"
      - "npm testing"
      - "npm test --silent"
    answer: [2]
    points: 2
    explain: "El espacio antes del asterisco exige que la palabra termine ahí, así que npm testing no coincide. El asterisco final también acepta el comando solo, es decir, npm test."
  - id: q3
    type: multiple
    prompt: "Al arrancar una sesión de Claude Code, ¿qué entra de entrada a la ventana de contexto? Marca todo lo que corresponda."
    options:
      - "La description de cada skill"
      - "El CLAUDE.md del proyecto"
      - "El nombre de cada herramienta de los servidores MCP"
      - "El cuerpo completo de cada SKILL.md"
      - "El esquema completo de cada herramienta MCP"
    answer: [0, 1, 2]
    points: 3
    explain: "Entran las descripciones de skills y subagentes, los nombres de las herramientas MCP y la memoria (CLAUDE.md). El cuerpo de la skill y el esquema de cada herramienta entran solo al usarse."
  - id: q4
    type: short
    prompt: "Un hook PreToolUse debe bloquear la llamada a la herramienta. ¿Con qué código de salida debe terminar? Escribe solo el número."
    answer: ["2", "exit 2", "codigo 2", "código 2", "exit code 2"]
    points: 2
    explain: "Con exit 2 la llamada se bloquea y el stderr vuelve a Claude como motivo. Salir con 1 es un error no bloqueante: la llamada sigue."
  - id: q5
    type: open
    prompt: "Un compañero escribe en CLAUDE.md «nunca leas el archivo .env» y cree que ya quedó protegido. ¿Basta? Explica la diferencia con una regla deny en settings.json."
    points: 5
    grading:
      reference:
        - "No basta. Lo que va en CLAUDE.md orienta lo que Claude intenta, pero es un deseo: no cambia los permisos. Una regla deny en settings.json la aplica Claude Code, no el modelo, y bloquea en todos los modos; es una cerradura. Lo que nunca debe entrar al contexto, como el .env, necesita un deny como Read(./.env)."
        - "CLAUDE.md es una sugerencia que el modelo puede ignorar; settings.json con una regla deny es obligatoria porque la hace cumplir el programa. Para proteger el .env hay que escribir el deny, no solo pedirlo."
      template: []
      rules:
        - {any: ["settings", "settings.json"], points: 1, msg: "Nombra settings.json como el lugar de las reglas de permisos."}
        - {any: ["deny"], points: 1.5, msg: "Menciona la regla deny."}
        - {any: ["deseo", "orienta", "orientar", "sugerencia", "no obliga", "no garantiza", "no bloquea", "puede ignorar", "no es suficiente"], points: 1.5, msg: "Explica que CLAUDE.md orienta pero no obliga: es un deseo."}
        - {any: ["cerradura", "obliga", "bloquea", "aplica claude code", "lo aplica el programa", "garantiza", "no el modelo", "determinista"], points: 1.5, msg: "Explica que la regla deny la aplica Claude Code, no el modelo: es una cerradura."}
        - {min_words: 20, points: 1, msg: "Explica con al menos 20 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
  - id: q6
    type: open
    prompt: "Tienes que entender cómo se valida el stock en un repositorio con decenas de archivos. ¿Por qué conviene delegarlo en un subagente de solo lectura en lugar de leer tú los archivos en la conversación principal?"
    points: 6
    grading:
      reference:
        - "Porque el subagente arranca con una ventana de contexto nueva y aislada: lee allí los archivos y devuelve solo un resumen. Mi conversación se queda limpia y gasta muchos menos tokens. Además sus tools se pueden restringir a Read, Grep y Glob, así que al ser de solo lectura no puede editar nada."
        - "Delego para no ensuciar mi ventana: el subagente gasta su propio contexto leyendo, me devuelve las rutas y las líneas, y yo sigo con el contexto libre para decidir. Con herramientas de solo lectura no puede modificar el código."
      template: []
      rules:
        - {any: ["ventana", "contexto"], points: 1.5, msg: "Menciona la ventana de contexto: el subagente tiene la suya."}
        - {any: ["resumen", "devuelve", "regresa", "solo el resultado"], points: 1.5, msg: "Menciona que el subagente devuelve solo un resumen."}
        - {any: ["aislad", "aparte", "separad", "nueva", "limpia", "no ensucia"], points: 1.5, msg: "Explica que su ventana es aislada y la tuya queda limpia."}
        - {any: ["solo lectura", "read", "grep", "glob", "no puede editar", "no edita", "tools"], points: 1.5, msg: "Menciona que sus herramientas son de solo lectura (Read, Grep, Glob)."}
        - {min_words: 25, points: 1, msg: "Desarrolla la respuesta con al menos 25 palabras."}
        - {forbid: ["ni idea"], points: 0, msg: "Respuesta sin contenido."}
      weights: {rules: 0.5, template: 0, embedding: 0.5}
---
## Quiz de la sesión 1 · Claude CLI agéntico

Seis preguntas sobre lo que trabajamos en la sesión del viernes 4 de diciembre: el orden de las reglas de permisos, qué entra al contexto, los hooks y los subagentes.

- Si quieres repasarlo, abre el [simulador de Claude CLI](https://jmd-learn.online/claude-sim/): el panel «Configuración activa» muestra las reglas deny, ask y allow en el orden en que se evalúan.
- Puedes intentarlo hasta 3 veces y vale tu mejor puntaje.
- Las dos últimas preguntas son abiertas: respóndelas con tus palabras. Se califican por las ideas que contienes y por el sentido, no por la redacción.
