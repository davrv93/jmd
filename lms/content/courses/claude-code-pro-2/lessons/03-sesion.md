---
id: ccp2-03
title: "Sesión 3 · Tu cerebro externo: Claude con memoria, sin programar"
published: true
starts_at: 2026-11-29T14:00:00-05:00
duration: 60
objectives:
  - id: ccp2-03-o1
    title: "Medir cuánto cuesta explicarle tu proyecto a un chat nuevo: mensajes y minutos"
  - id: ccp2-03-o2
    title: "Conectar Notion a Claude por MCP, gratis, y entender qué es un MCP"
  - id: ccp2-03-o3
    title: "Escribir con Claude una página corta de contexto (tu cerebro) y usarla para empezar y cerrar cada chat"
  - id: ccp2-03-o4
    title: "Conocer otros conectores gratis (Supermemory, Mem0, DeepWiki) y usarlos también en Claude Code"
recording:
  url: ""
  passcode: ""
materials:
  - id: ccp2-03-conector
    title: "Notion · la dirección del conector para claude.ai: https://mcp.notion.com/mcp (Personalizar → Conectores → Agregar → Agregar conector personalizado)"
    kind: link
    url: https://developers.notion.com/docs/get-started-with-mcp
    objective_ids: [ccp2-03-o2]
  - id: ccp2-03-ayuda-conectores
    title: "Ayuda oficial de Claude · cómo agregar un conector personalizado (en inglés)"
    kind: doc
    url: https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
    objective_ids: [ccp2-03-o2]
  - id: ccp2-03-supermemory
    title: "Supermemory · memoria con grafo por MCP (https://mcp.supermemory.ai/mcp), plan gratis con crédito mensual"
    kind: link
    url: https://supermemory.ai/docs/supermemory-mcp/claude-desktop
    objective_ids: [ccp2-03-o4]
  - id: ccp2-03-mem0
    title: "Mem0 · memoria por MCP en claude.ai (https://mcp.mem0.ai/mcp/), plan gratis"
    kind: link
    url: https://docs.mem0.ai/integrations/claude-ai
    objective_ids: [ccp2-03-o4]
  - id: ccp2-03-deepwiki
    title: "DeepWiki · pregunta sobre cualquier repositorio público (https://mcp.deepwiki.com/mcp), sin cuenta"
    kind: link
    url: https://docs.devin.ai/work-with-devin/deepwiki-mcp
    objective_ids: [ccp2-03-o4]
  - id: ccp2-03-mcp
    title: "Model Context Protocol · qué es MCP (documentación oficial, en inglés)"
    kind: doc
    url: https://modelcontextprotocol.io/introduction
    objective_ids: [ccp2-03-o2]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: Asiste en vivo el domingo de 2:00 a 3:00 p.m. (hora de Lima) o mira la grabación.
    check: Has visto la clase completa (o la grabación)
  - id: preguntar
    title: Preguntar o responder
    tool: lms
    phase: reflexion
    description: Publica una pregunta sobre la sesión en el hilo o responde la de un compañero.
    check: Tu pregunta aparece en el hilo de la sesión
  - id: entregar
    title: Entregar el entregable 3
    tool: lms
    phase: experimentacion
    description: "Sube la captura de tu página «Cerebro · …» en Notion y tus dos mediciones: línea base y con cerebro (mensajes y minutos)."
    check: La entrega aparece en «Mis notas»
---

## Objetivo

Darle a Claude **un cerebro externo**: una página corta en Notion con lo esencial de tu proyecto, que Claude lee al empezar cada chat y actualiza al terminar. Gratis, sin programar y sin instalar nada.

Regla de todo el curso: **cada sesión empieza con una línea base y termina con una medición.** Hoy la línea base es cuánto te cuesta explicarle tu proyecto a un chat nuevo; la medición es el mismo pedido con el cerebro conectado. Comparamos mensajes y minutos.

## Qué vas a necesitar

- Tu cuenta **Claude Pro** en claude.ai, con **Google Chrome**.
- Una cuenta **gratis** en [notion.com](https://www.notion.com/signup) (la puedes crear en clase con tu correo).
- Tu proyecto: el dashboard de las sesiones 1 y 2, o tu negocio.

## Cómo va la clase

| Escena | Qué hacemos | Min |
|---|---|---|
| 1 | Bienvenida | 4 |
| 2 | Línea base: explicas tu proyecto a un chat en blanco | 7 |
| 3 | Teoría: qué es un MCP, el enchufe de Claude | 5 |
| 4 | Conectas Notion en Claude | 10 |
| 5 | Llenas tu cerebro: Claude escribe la página, tú corriges | 10 |
| 6 | La medición: chat nuevo que lee tu cerebro y sigue | 8 |
| 7 | Más conectores gratis (Supermemory, Mem0, DeepWiki) y Claude Code | 8 |
| 8 | Entregable 3 | 4 |

## Entregable 3

Súbelo aquí, en la sesión 3. Aparece en «Mis notas».

1. La captura de tu página «Cerebro · …» en Notion.
2. Tus dos mediciones: línea base y con cerebro (mensajes y minutos).
3. Una frase: qué guardarías en tu cerebro la próxima semana.

## Si ya programas

El mismo cerebro sirve en Claude Code:

```bash
claude mcp add --transport http --scope user notion https://mcp.notion.com/mcp
```

Luego, dentro de `claude`, escribe `/mcp`, elige `notion` y pulsa *Authenticate*. El multiagente con worktrees, que estaba previsto para hoy, queda como material opcional en `materials/multiagente/`.
