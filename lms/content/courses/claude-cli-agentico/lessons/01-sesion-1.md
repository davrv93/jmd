---
id: cli-01
title: "Sesión 1 · Configuración avanzada, agentes, skills, hooks y MCP"
starts_at: 2026-12-04T14:00:00-05:00
published: true
objectives:
  - {id: cli-01-o1, title: "Explicar qué entra al contexto y cuándo: memoria, skills, subagentes, hooks y MCP"}
  - {id: cli-01-o2, title: "Configurar permisos mínimos con allow, ask y deny, y evitar las trampas de evaluación"}
  - {id: cli-01-o3, title: "Explorar un repositorio con búsqueda selectiva y un subagente de solo lectura"}
  - {id: cli-01-o4, title: "Producir un plan de cambios con alcance explícito y pruebas de aceptación"}
  - {id: cli-01-o5, title: "Medir una corrida: tokens, archivos leídos, costo y permisos denegados"}
materials:
  - {id: cli-01-resumen-1min, title: "Resumen en 1 minuto", kind: video, url: https://github.com/davrv93/jmd-resumenes/releases/download/semana-2026-11-30/cli-01-resumen-1min.mp4}
  - {id: cli-01-resumen-5min, title: "Resumen en 5 minutos", kind: video, url: https://github.com/davrv93/jmd-resumenes/releases/download/semana-2026-11-30/cli-01-resumen-5min.mp4}
  - {id: cli-01-pasoapaso, title: "Paso a paso de la clase", kind: video, url: https://github.com/davrv93/jmd-resumenes/releases/download/semana-2026-11-30/cli-01-pasoapaso.mp4}
  - {id: cli-01-repo, title: "botica-fefo.zip · repositorio de práctica (Node 18+, sin dependencias)", kind: zip, file: materials/cli-01-botica-fefo.zip, objective_ids: [cli-01-o3, cli-01-o4, cli-01-o5]}
  - {id: cli-01-referencia, title: "botica-fefo-referencia.zip · el mismo repositorio con la configuración de la demo", kind: zip, file: materials/cli-01-botica-fefo-referencia.zip, objective_ids: [cli-01-o1, cli-01-o2]}
  - {id: cli-01-docs, title: "Documentación oficial de Claude Code", kind: link, url: "https://code.claude.com/docs"}
  - {id: cli-01-sim, title: "Simulador de Claude CLI · permisos, hooks, skills, subagentes y MCP (sin instalar nada)", kind: link, url: "https://jmd-learn.online/claude-sim/"}
cycle:
  - id: contexto
    title: Contexto y equipo listo
    tool: zoom
    phase: experiencia
    description: Entregable, criterios de aceptación y las cinco métricas. Comprueba claude, node y git.
    check: Tienes Claude Code, Node 18+ y Git funcionando
  - id: fundamentos
    title: Tres láminas de fundamentos
    tool: lms
    phase: conceptualizacion
    description: El contexto como presupuesto, las cuatro puertas de una llamada a herramienta y quién carga qué.
    check: Puedes explicar en qué orden se evalúan deny, ask y allow
  - id: demo
    title: Demo medida
    tool: claude-code
    phase: experiencia
    description: Misma tarea sin configuración y con CLAUDE.md, permisos, subagente, skill y hooks. Se comparan tokens, lecturas y costo.
    check: Sabes de dónde sale cada número de tools/metricas.js
  - id: laboratorio
    title: Plan de cambios y configuración
    tool: claude-code
    phase: experimentacion
    description: Analiza botica-fefo y entrega PLAN.md y .claude/ con alcance delimitado, permisos mínimos y pruebas de aceptación definidas.
    check: Tu PLAN.md cumple los nueve criterios del laboratorio
  - id: cierre
    title: Verificación y cierre
    tool: lms
    phase: reflexion
    description: Verifica que no cambiaste código, que la guardia respeta el plan, revisa el plan de otra persona y responde las ocho preguntas.
    check: git diff de src y test vacío y la guardia bloqueó una edición fuera del plan
---
## Sesión 1 · Configuración avanzada, agentes, skills, hooks y MCP

**Viernes 4 de diciembre, 2:00 p. m. – 4:00 p. m. (hora de Lima).** En vivo por Zoom.

Tema de hoy: **exploración y planificación reproducible**. Claude Code no escribe el arreglo: escribe un plan que otra persona puede revisar, con una configuración que lo limita y lo mide.

### Agenda (120 minutos)

| Bloque | Minutos | Qué pasa |
|---|---|---|
| Contexto | 10 | Entregable, métricas y equipo listo |
| Fundamentos | 30 | Tres láminas: el contexto es el presupuesto, la vida de una llamada, quién carga qué |
| Demo | 25 | De cero a una configuración medida, con números reales |
| Pausa | 5 | |
| Laboratorio | 35 | Tu plan de cambios y tu configuración sobre `botica-fefo` |
| Verificación y cierre | 15 | Verificación, revisión cruzada y ocho preguntas |

### Antes de la clase

- Claude Code instalado y con sesión iniciada (`claude --version`).
- Node.js 18 o superior (`node --version`) y Git (`git --version`).
- Windows, macOS o Linux. El repositorio de práctica no tiene dependencias: no hay `npm install`.

### El laboratorio

**Analizar un repositorio y producir un plan de modificación con alcance explícito.**

El repositorio `botica-fefo` despacha lotes de medicamentos por FEFO (sale primero lo que vence antes). Su `docs/ISSUE-42.md` reporta un despacho que sale de un lote que vence hoy y deja en el anaquel otro que vence antes. Tiene además una parte sin pruebas, un CSV de 222 KB que no hace falta leer, código congelado en `legacy/` y un `.env` de práctica.

Entregable: **Plan de cambios y configuración**.

- `PLAN.md` con objetivo, evidencia, archivos que se tocan, fuera de alcance, dependencias leídas, pruebas de aceptación, permisos, riesgos, orden de commits y métricas.
- `CLAUDE.md` y `.claude/` con permisos, una regla por ruta, un subagente, una skill y un hook que exige el plan antes de editar.

Criterios de aceptación:

1. **Alcance delimitado**: qué archivos se tocan y qué queda fuera, con motivo.
2. **Permisos mínimos**: allow solo para lo que el plan usa, deny para lo que no debe entrar al contexto.
3. **Pruebas de aceptación definidas**: Dado, Cuando, Entonces, con el nombre de la prueba; al menos una falla hoy.

### Las cinco métricas

| Métrica | De dónde sale |
|---|---|
| Tokens por tarea | `usage` y `modelUsage` de `--output-format json` (los subagentes solo aparecen en `modelUsage`) |
| Archivos leídos | Las llamadas `Read` de `stream-json`, los comandos Bash que leen y el hook de lecturas |
| Tiempo hasta pruebas en verde | `duration_ms` de cada corrida; se mide al ejecutar el plan en la sesión 2 |
| Regresiones | Pruebas que pasaban antes del cambio y fallan después |
| Costo | `total_cost_usd` |

`node tools/metricas.js corrida.jsonl` las resume. Viene dentro del repositorio.

### Lo que medimos en la preparación

Dos corridas del instructor con Claude Code 2.1.267 sobre el mismo issue:

- **Sin configuración**, en modo plan: US$ 1,13. El subagente integrado Explore ejecutó `cat .env` y `head` sobre el CSV de ventas: no había reglas deny.
- **Con la configuración de la demo**: US$ 0,89, con 37 % más tokens de entrada (más caché leída y un subagente en Haiku). Ningún archivo sensible. Entregó un `PLAN.md` de 159 líneas con tres pruebas de aceptación.

Es una corrida por lado: sirve para ver el orden de magnitud, no para concluir.

### Fuentes

- Documentación oficial de Claude Code: memoria, settings, permisos, modos de permiso, subagentes, skills, hooks, MCP, modo sin pantalla y costos ([code.claude.com/docs](https://code.claude.com/docs)).
- Anthropic (2025). *Effective context engineering for AI agents*.
- Liu, N. F. et al. (2024). Lost in the Middle: How Language Models Use Long Contexts. *TACL*, 12, 157–173.
- Nx (GHSA-cxm3-wv7p-598c, 2025). Aviso de seguridad del paquete malicioso «s1ngularity».

### Sesión 2

**Viernes 11 de diciembre, 2:00 p. m. – 4:00 p. m. (hora de Lima).** Ejecutamos tu plan. Trae tu carpeta `botica-fefo` con `PLAN.md`, `CLAUDE.md` y `.claude/`, y las dos corridas guardadas.
