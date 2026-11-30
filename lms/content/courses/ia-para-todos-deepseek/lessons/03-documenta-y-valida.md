---
id: ipt-03
title: "Sesión 3 · Escribe con IA y que suene a ti"
published: true
starts_at: 2026-11-29T19:30:00-05:00
objectives:
  - id: ipt-03-o1
    title: Reconocer las cinco señales que hacen sonar a máquina un texto (definición al inicio, comodines, grupos de tres, cautela pareja y ejemplos sin dato)
  - id: ipt-03-o2
    title: Medir esas señales en un texto propio con un contador que escribe y ejecuta DeepSeek Harness
  - id: ipt-03-o3
    title: Reescribir el texto con datos reales propios, sin que la IA invente cifras, nombres ni citas
  - id: ipt-03-o4
    title: Declarar con honestidad el uso de IA y explicar por qué un detector no prueba la autoría
recording:
  url: ""
  passcode: ""
materials:
  - id: ipt-03-video-senales
    title: "Video (1:28): por qué tu texto suena a máquina y cómo se corrige"
    kind: video
    file: materials/grabaciones/ipt-03-suena-a-maquina.mp4
    objective_ids: [ipt-03-o1]
  - id: ipt-03-video-tus-datos
    title: "Video (1:37): reescribe con lo que solo tú sabes y declara el uso de IA"
    kind: video
    file: materials/grabaciones/ipt-03-reescribe-con-tus-datos.mp4
    objective_ids: [ipt-03-o2, ipt-03-o3, ipt-03-o4]
  - id: ipt-03-m-liang
    title: "Liang y otros (2023) · los detectores de GPT discriminan a quien escribe en su segunda lengua"
    kind: doc
    url: https://doi.org/10.1016/j.patter.2023.100779
    objective_ids: [ipt-03-o4]
  - id: ipt-03-m-krishna
    title: "Krishna y otros (2023) · parafrasear evade a los detectores de texto de IA"
    kind: doc
    url: https://arxiv.org/abs/2303.13408
    objective_ids: [ipt-03-o4]
cycle:
  - id: ver
    title: Ver la clase y el plan del día
    tool: zoom
    phase: experiencia
    description: "Asiste en vivo (domingo 29 de noviembre, 7:30 pm) o mira la grabación y los dos videos de la sesión."
    check: Puedes nombrar las cinco señales de un texto de máquina
  - id: senales
    title: Reconocer las señales
    tool: lms
    phase: conceptualizacion
    description: "En la escena 2 marca las señales en un párrafo típico de IA."
    check: Señalas las cuatro marcas del párrafo de ejemplo y dices qué tiene cada una
  - id: comparar
    title: Comparar tres versiones del mismo párrafo
    tool: lms
    phase: reflexion
    description: "En la escena 3 lees las versiones A, B y C, eliges la que suena más a persona y explicas por qué."
    check: Nombras dos operaciones que separan la versión A de la C
  - id: medir
    title: Medir tu texto
    tool: terminal
    phase: experimentacion
    description: "En la escena 4 DeepSeek Harness escribe medir.mjs y lo corre sobre tu texto."
    check: Tienes la tabla de señales de texto-A.txt
  - id: reescribir
    title: Reescribir con tus datos
    tool: terminal
    phase: experimentacion
    description: "En la escena 5 respondes las cuatro preguntas y obtienes texto-B.txt con la tabla antes y después."
    check: texto-B.txt solo tiene datos que diste tú y su variación del largo sube
  - id: declarar
    title: Declarar el uso de IA
    tool: terminal
    phase: reflexion
    description: "En la escena 6 escribes tus tres líneas de declaración."
    check: declaracion.txt dice qué hizo la IA, qué pusiste tú y qué verificaste
  - id: entregar
    title: Entregar el paquete
    tool: lms
    phase: experimentacion
    description: "Entrega desde el LMS entrega-s3.zip con texto-A, texto-B, la tabla y tu declaración."
    check: La entrega aparece en «Mis notas» con estado en cola
---

## Escribe con IA y que suene a ti

Un texto hecho por IA suele sonar a plantilla: empieza con una definición, no toma posición y no trae ni un dato
propio. Hoy aprendes a notarlo, a medirlo y a reescribirlo con lo que solo tú sabes. La regla de toda la clase:
**la IA redacta, tú pones los datos y decides**.

| Bloque | Qué haces | Comprobación |
|---|---|---|
| 1 · Bienvenida | Ves el plan | Nombras las cinco señales |
| 2 · Señales | Marcas un párrafo típico de IA | Cuatro marcas |
| 3 · Tres versiones | Eliges la que suena a persona | Dos operaciones |
| 4 · Medir | DeepSeek Harness cuenta las señales | Tabla de texto-A |
| 5 · Reescribir | Respondes cuatro preguntas | texto-B sin datos inventados |
| 6 · Declarar | Escribes tres líneas | declaracion.txt |
| 7 · Entrega | Cierras el paquete | Entrega en «Mis notas» |

## Antes de la clase

- [ ] Tu clave de DeepSeek guardada (en el aula: `aula dsh clave`).
- [ ] Opcional: un texto tuyo de 100 a 250 palabras (un correo, una publicación, un informe).

## Lo que la reescritura no puede hacer

Cambia el estilo, no añade evidencia. Un detector da un parecido, no una prueba de autoría, y falla con la
escritura formal y con quien escribe en su segunda lengua. El objetivo no es «pasar» un detector: es que el texto
diga algo tuyo y que lo puedas defender. Si es un trabajo académico, revisa las reglas de tu institución y declara
siempre cómo usaste la IA.
