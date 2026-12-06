---
id: pt2-03
title: "Clase 3 · Caveman y la medición del ahorro"
starts_at: 2026-12-06T11:30:00-05:00
published: true
objectives:
  - {id: pt2-03-o1, title: "Comprimir lo que el agente responde con Caveman"}
  - {id: pt2-03-o2, title: "Armar el flujo completo: RTK + Cortex + Graphify + Caveman"}
  - {id: pt2-03-o3, title: "Medir el antes y el después y dejarlo por escrito"}
recording:
  url: ""
  passcode: ""
materials:
  - id: pt2-03-caveman
    title: "Caveman · repositorio oficial (Julius Brussee)"
    kind: repo
    url: https://github.com/JuliusBrussee/caveman
    objective_ids: [pt2-03-o1]
  - id: pt2-03-jetbrains
    title: "JetBrains · ¿Hablarle al agente como cavernícola ahorra 65 %? La prueba A/B (julio de 2026)"
    kind: link
    url: https://blog.jetbrains.com/ai/2026/07/speak-to-ai-agents-like-cavemen-tosave-tokens/
    objective_ids: [pt2-03-o1, pt2-03-o3]
  - id: pt2-03-cavewoman
    title: "CAVEWOMAN (Adeyemi, Rossi y Dernoncourt, 2026) · comprimir la respuesta o la pregunta"
    kind: link
    url: https://arxiv.org/abs/2606.24083
    objective_ids: [pt2-03-o1]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: "Asiste en vivo el domingo 6 de diciembre de 11:30 a. m. a 12:45 p. m. (hora de Lima) o mira la grabación."
    check: "Viste la clase completa o la grabación"
  - id: caveman
    title: Entender e instalar Caveman
    tool: terminal
    phase: conceptualizacion
    description: "Instala el plugin de Caveman en tu agente y prueba los niveles lite, full y ultra con la misma pregunta."
    check: "Tu agente responde en modo Caveman y vuelve a la normalidad con «stop caveman»"
  - id: medir
    title: Medir la salida con y sin Caveman
    tool: terminal
    phase: experimentacion
    description: "Haz la misma pregunta con Caveman apagado y encendido, cuenta los caracteres de cada respuesta y publica tu antes → después en la escena 5."
    check: "Tu sin → con Caveman quedó publicado, con tu veredicto de calidad"
  - id: flujo
    title: Armar el flujo completo
    tool: lms
    phase: experimentacion
    description: "Recorre el flujo de una tarea real con las cuatro piezas: Cortex recuerda, Graphify ubica, RTK recorta lo que entra y Caveman lo que sale."
    check: "Sabes qué pieza actúa en cada tramo de la tarea"
  - id: entregar
    title: Proyecto final medido
    tool: lms
    phase: experimentacion
    description: "Junta tus cuatro números (RTK, Graphify, Cortex y Caveman), corre una tarea real con todo encendido y publica tu ficha final en la escena 7."
    check: "Tu ficha del proyecto final aparece en el muro de la escena 7"
  - id: observar
    title: Cerrar el curso
    tool: lms
    phase: reflexion
    description: "Escribe qué dejas encendido mañana y genera tu fotito del curso."
    check: "Tu línea aparece en el muro de la escena 8"
---

## Clase 3 · Caveman y la medición del ahorro

**Domingo 6 de diciembre, 11:30 a. m. – 12:45 p. m. (hora de Lima). Última clase del grupo 2.**

En la clase 1 recortamos lo que el agente **lee** (RTK). En la clase 2 le dimos **memoria y mapa**
(Cortex y Graphify). Hoy cerramos el circuito por el otro lado: lo que el agente **escribe**.
Y terminamos como empezamos: con números propios, no con promesas.

- **Caveman:** respuestas comprimidas que conservan el código, los comandos y los errores exactos.
- **El flujo completo:** las cuatro piezas trabajando juntas en una tarea real.
- **Números finales:** tu antes → después de las tres clases, en una ficha que queda publicada.

## Agenda (75 minutos)

| Hora | Escena | Qué pasa |
|---|---|---|
| 11:30 | 1 · Bienvenida | Lo que llevamos de las clases 1 y 2, y una votación rápida |
| 11:34 | 2 · Predice | ¿Cuánto se achica una respuesta con Caveman? Apuestas antes de ver el dato |
| 11:38 | 3 · Teoría | Comprime la respuesta, no la pregunta (CAVEWOMAN y JetBrains) |
| 11:46 | 4 · Activa Caveman | Instalar, probar los niveles y apagarlo |
| 11:54 | 5 · Mide la salida | La misma pregunta con y sin Caveman, y publicas tu antes → después |
| 12:06 | 6 · El flujo completo | Qué pieza actúa en cada tramo de una tarea |
| 12:14 | 7 · Proyecto final | Tus cuatro números y una tarea real con todo encendido |
| 12:32 | 8 · Cierre del curso | Insignia, fotito y qué dejas encendido mañana |
| 12:40 | — | Preguntas y cierre |

## Qué traes

- Tu laptop con tu agente (Claude Code u otro) y el proyecto de las clases anteriores.
- RTK instalado (clase 1) y, si llegaste a hacerlo, Cortex y el grafo de Graphify (clase 2).
- Tus números: el antes → después de RTK (escena 9 de la clase 1) y el proyecto entero → consulta
  (escena 15 de la clase 2). Si no los tienes, los volvemos a medir en la escena 7.

## 1 · Qué es Caveman (Conceptos)

**Caveman** (Julius Brussee, licencia MIT) es un *skill* que hace que el agente responda en estilo
telegráfico: sin saludos, sin relleno, sin repetir la pregunta. Lo que **nunca** toca: el código, los
comandos, las rutas de archivo y los mensajes de error exactos. Ante algo irreversible o una advertencia
de seguridad vuelve a frases completas.

| Nivel | Cómo responde |
|---|---|
| `/caveman lite` | Corto pero con oraciones completas |
| `/caveman` (full, el nivel por defecto) | Fragmentos: «Nueva referencia en cada render = re-render. Usa `useMemo`.» |
| `/caveman ultra` | Lo mínimo |
| `stop caveman` o `/caveman off` | Vuelve a la normalidad |

Además trae `/caveman-commit` (mensajes de commit de una línea), `/caveman-review` (una observación por
línea) y `/caveman-compress CLAUDE.md` (encoge un archivo de memoria y guarda una copia del original).

## 2 · Lo que dicen las mediciones (Conceptos)

- **Comprime la respuesta, no la pregunta.** CAVEWOMAN (Adeyemi, Rossi y Dernoncourt; Adobe Research,
  EMNLP 2026) midió nueve modelos: pedir respuestas comprimidas bajó el costo real **1,7 veces en
  promedio** (hasta 3 veces) sin perder exactitud. Comprimir la **pregunta** subió el costo en tres de
  los cuatro modelos de API (hasta +96 %) y bajó la exactitud en todos los niveles.
- **Pero acertar no es decir lo mismo.** En los seis modelos sin razonamiento, más de la mitad de las
  respuestas comprimidas seguían siendo correctas pero ya no decían lo mismo que la respuesta normal.
  Por eso hoy medimos caracteres **y** calidad.
- **Un agente no es un chat.** JetBrains (Denis Shiryaev, julio de 2026) lo probó en 86 tareas reales
  con Claude Code: el README promete 65 %, la medición dio **8,5 % menos tokens de salida**
  (592 K → 542 K en 82 pares) y **ninguna diferencia de calidad detectable** (64 de 82 tareas con la
  misma nota; prueba de signos p = 0,82). La mayor parte de lo que escribe un agente es código y
  llamadas a herramientas, y eso Caveman no lo toca.
- **No es gratis.** `claude plugin details caveman@caveman` proyecta unos **1 830 tokens fijos por
  sesión** (Mac del instructor, Caveman 2.7.0). En preguntas cortas puede costar más de lo que ahorra.
- **Por qué igual vale la pena medirlo:** en la API de Claude el token que el modelo **escribe** cuesta
  **5 veces** el que lee (por ejemplo, Sonnet 5.5: 2 USD de entrada y 10 USD de salida por millón).

## 3 · Instala Caveman (Experimentación)

| Agente | Instalar |
|---|---|
| Claude Code | `claude plugin marketplace add JuliusBrussee/caveman` y luego `claude plugin install caveman@caveman` |
| Codex, Cursor, Gemini, Cline y otros (Mac, Windows, Linux) | `npx skills add JuliusBrussee/caveman -g` |

Abre una sesión nueva de tu agente y escribe `/caveman`. Para apagarlo: `stop caveman`.

## 4 · Mide la salida (Experimentación)

La misma pregunta, dos veces, en modo no interactivo (`claude -p` imprime la respuesta y termina).
El plugin lee la variable `CAVEMAN_DEFAULT_MODE` al empezar cada sesión:

```bash
# Mac, Linux, WSL o Git Bash
CAVEMAN_DEFAULT_MODE=off  claude -p "Explica en un párrafo por qué un componente de React se vuelve a renderizar si le paso un objeto literal como prop." < /dev/null | wc -c
CAVEMAN_DEFAULT_MODE=full claude -p "Explica en un párrafo por qué un componente de React se vuelve a renderizar si le paso un objeto literal como prop." < /dev/null | wc -c
```

```powershell
# Windows (PowerShell)
$env:CAVEMAN_DEFAULT_MODE="off";  (claude -p "Explica en un párrafo …" | Out-String).Length
$env:CAVEMAN_DEFAULT_MODE="full"; (claude -p "Explica en un párrafo …" | Out-String).Length
```

Si tu agente no es Claude Code, haz la pregunta en una sesión normal y luego con `/caveman`, copia
cada respuesta y cuenta sus caracteres. Lee las dos respuestas: **¿dicen lo mismo?** Publica en la
escena 5 tu **sin → con** y tu veredicto.

### Lo que medimos (Mac del instructor, Claude Code con Haiku, 06-12-2026)

| Modo | Caracteres de la respuesta |
|---|---:|
| `off` (normal) | 884 |
| `full` | 282 (−68 %) |
| `ultra` | 542 (−39 %) |

`ultra` salió **más largo** que `full`: esa vez el modelo agregó un ejemplo de código, y el código Caveman
no lo recorta. Una sola corrida no es una medición: repite dos o tres veces y quédate con la mediana.

## 5 · El flujo completo (Experimentación)

| Tramo de la tarea | Pieza | Lo que ahorra |
|---|---|---|
| Recordar qué se decidió y cómo se corre | **Cortex** (`cortex_brief`) | No re-explicar el proyecto en cada sesión |
| Ubicar qué tocar | **Graphify** (`graphify affected`) | No leer el árbol de archivos |
| Correr comandos y leer su salida | **RTK** (`rtk git …`, hook automático) | Lo que entra al contexto desde la terminal |
| Responderte | **Caveman** (`/caveman`) | Lo que el agente escribe |

## 6 · Proyecto final (entregable)

El proyecto final del curso: **un agente potenciado con RTK + Cortex + Graphify + Caveman que gaste
menos tokens y haga más**, con la medición que lo demuestra. En la escena 7 completas tu ficha:

1. **RTK:** la línea «Tokens saved» de `rtk gain` (o tu antes → después de la clase 1).
2. **Graphify:** proyecto entero → consulta (`graphify affected "<función>" | wc -c`).
3. **Cortex:** ¿tu agente empezó con `cortex_brief`? ¿Cuántas cosas dejaste de re-explicarle?
4. **Caveman:** tu sin → con de la escena 5.
5. **Una tarea real** hecha con las cuatro piezas encendidas, y tu veredicto: ¿la terminó igual de bien?

La ficha se publica como evidencia y queda en el muro del grupo. Si una pieza no te ahorró nada en tu
proyecto, escríbelo: «medí y no ayudó» también es un resultado.

## Para después del curso

Deja encendido lo que tu medición justificó y apaga lo que no. Revisa `rtk gain` y tu factura dentro de
una semana, con la misma tarea: ese número vale más que cualquiera de esta clase.
