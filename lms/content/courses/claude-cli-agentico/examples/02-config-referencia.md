---
id: cli-01-ej-config-referencia
title: "La configuración de la demo: CLAUDE.md, permisos, subagente, skill y hooks"
summary: Los archivos que se muestran en la demo de la sesión 1, uno por uno, con el motivo de cada línea. Probados con Claude Code 2.1.267.
tags: [claude-code, settings, permisos, hooks, skills, subagentes]
level: avanzado
lesson: cli-01
phase: conceptualizacion
order: 2
---
Viene armada dentro de `botica-fefo-referencia.zip` (en «Materiales» de la sesión). Úsala para comparar con la tuya, no para copiarla sin leerla.

## Los archivos

| Archivo | Qué hace |
|---|---|
| `CLAUDE.md` | Comandos, `@docs/REGLAS.md` importado, cómo se trabaja y qué no se toca. 22 líneas. |
| `.claude/rules/dominio-lotes.md` | Se carga solo cuando Claude trabaja con `src/lotes.js`, `src/fechas.js` o las pruebas (`paths:`). |
| `.claude/settings.json` | Permisos allow, ask y deny, y dos hooks. |
| `.claude/agents/lector-dependencias.md` | Subagente de solo lectura (`tools: Read, Grep, Glob`) en Haiku. |
| `.claude/skills/plan-de-cambios/` | `SKILL.md` y `plantilla.md`: el formato de `PLAN.md`. Solo la invocas tú (`disable-model-invocation: true`). |
| `.claude/hooks/guardia.js` | PreToolUse: sin `PLAN.md`, bloquea ediciones en `src/` y `test/`; con plan, solo deja los archivos listados. |
| `.claude/hooks/lecturas.js` | PostToolUse: anota cada Read, Grep y Glob en `.claude/metricas/lecturas.log`. |
| `.claude/hooks/pruebas-en-verde.js` | Stop, opcional: no deja terminar con pruebas en rojo. Se activa copiando `settings.local.json.ejemplo` a `settings.local.json`. |

## Decisiones que conviene discutir

- **No hay `"defaultMode": "plan"`.** El modo plan bloquea las ediciones y la skill necesita escribir `PLAN.md`.
- **No hay un ask para `node src/cli.js despachar *`.** Taparía al allow de `despachar * --simular`, porque ask se evalúa antes que allow.
- **Los hooks van en forma exec** (`"command": "node"` con `"args"`): no pasan por una shell y funcionan igual en Windows, macOS y Linux.
- **Las reglas de ruta empiezan con `/`.** En un settings de proyecto, `/` es la raíz del proyecto. `//` sería la raíz del disco.
- **`allowed-tools` de la skill no restringe nada.** Preaprueba `Read Grep Glob Edit(./PLAN.md)` mientras la skill está activa; lo que restringe son los deny y la guardia.

## Antes de usarla con `claude -p`

Abre `claude` una vez en la carpeta y acepta el diálogo de confianza. Hasta entonces, las reglas allow del proyecto se ignoran, pero los hooks sí se ejecutan.
