---
id: cab-q01
title: "Quiz · Elige la herramienta de Claude CLI"
lesson: cab-01
kind: quiz
points: 20
attempts: 3
published: true
questions:
  - id: q1
    type: single
    prompt: "Quieres que las pruebas corran siempre antes de que Claude termine, aunque nadie se lo pida. ¿Qué usas?"
    options:
      - "Una skill"
      - "Un hook"
      - "Un servidor MCP"
      - "Una línea en CLAUDE.md"
    answer: [1]
    points: 4
    explain: "El hook lo ejecuta Claude Code, no el modelo, así que ocurre siempre. Una skill o CLAUDE.md orientan a Claude, pero no lo obligan."
  - id: q2
    type: single
    prompt: "Lanzas dos sesiones con --bg que modifican el mismo proyecto. ¿Qué opción evita que se pisen los archivos?"
    options:
      - "-n, porque les pone nombres distintos"
      - "--model haiku"
      - "-w, porque cada una trabaja en su propio worktree"
      - "--verbose"
    answer: [2]
    points: 4
    explain: "-w crea un worktree por sesión: otra carpeta y otra rama del mismo repositorio. -n solo les pone nombre."
  - id: q3
    type: single
    prompt: "¿Qué copia --fork-session al retomar una conversación?"
    options:
      - "La conversación, pero no los archivos"
      - "Los archivos, pero no la conversación"
      - "La conversación y los archivos"
      - "Solo el CLAUDE.md"
    answer: [0]
    points: 4
    explain: "Copia la conversación con un identificador nuevo. Para separar también los archivos, úsalo junto con -w."
  - id: q4
    type: short
    prompt: "Un hook PreToolUse debe bloquear una edición. ¿Con qué código de salida termina? Escribe solo el número."
    answer: ["2", "exit 2", "codigo 2", "código 2"]
    points: 4
    explain: "Con 2 bloquea y el mensaje de stderr le llega a Claude. Con 1 la acción continúa."
  - id: q5
    type: single
    prompt: "claude -p con --json-schema devolvió un objeto válido. ¿Qué te garantiza eso?"
    options:
      - "Que los datos son verdaderos"
      - "Que las pruebas pasaron"
      - "Que no usó herramientas"
      - "Que la respuesta tiene la forma pedida"
    answer: [3]
    points: 4
    explain: "El esquema valida la forma. El contenido se comprueba aparte, por ejemplo comparando las notas con git log."
---
Cinco preguntas sobre las misiones de la clase. Puedes intentarlo hasta 3 veces y vale tu mejor puntaje.
