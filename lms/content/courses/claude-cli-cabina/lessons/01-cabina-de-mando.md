---
id: cab-01
title: "Sesión única · Siete misiones con Claude CLI"
published: true
objectives:
  - {id: cab-01-o1, title: "Diagnosticar una configuración rota y comprobar el arreglo sin gastar tokens"}
  - {id: cab-01-o2, title: "Dirigir sesiones en segundo plano con worktrees y unir su trabajo"}
  - {id: cab-01-o3, title: "Bifurcar una conversación para comparar dos soluciones"}
  - {id: cab-01-o4, title: "Combinar hooks, un subagente y un servidor MCP en una sesión"}
  - {id: cab-01-o5, title: "Usar claude -p en scripts, con salida estructurada y tope de gasto"}
  - {id: cab-01-o6, title: "Crear, validar y medir un plugin propio"}
repo:
  url: https://github.com/davrv93/claude-cli-cabina
  ref: main
materials:
  - {id: cab-01-repo, title: "Proyecto de práctica en GitHub", kind: link, url: "https://github.com/davrv93/claude-cli-cabina"}
  - {id: cab-01-guia, title: "Guía del alumno: siete misiones paso a paso", kind: link, url: "https://github.com/davrv93/claude-cli-cabina/blob/main/docs/guia-alumno.md"}
  - {id: cab-01-docs, title: "Documentación oficial de Claude Code", kind: link, url: "https://code.claude.com/docs"}
---
## Siete misiones con Claude CLI

Vas a dirigir varias sesiones de Claude desde tu terminal. El proyecto es un tablero de ventas pequeño: lo importante es cómo lo trabajas.

**Fecha por anunciar.** En vivo por Zoom, 3 horas.

### Agenda

| Minutos | Misión | Herramientas |
|---|---|---|
| 0–15 | Mapa y configuración rota | `--safe-mode`, `--debug` |
| 15–45 | Dos sesiones en segundo plano | `--bg`, `-w`, `agents`, `logs`, `attach` |
| 45–75 | Dos futuros desde una conversación | `--resume`, `--fork-session` |
| 75–105 | Datos, reglas y revisor | Hooks, subagente, MCP |
| 105–115 | Pausa | |
| 115–145 | Claude como comando | `-p`, `--json-schema`, `stream-json` |
| 145–165 | Trabajo recurrente | `/loop`, `/schedule`, `--remote-control` |
| 165–180 | Tu plugin y reto final | `claude plugin` |

### Antes de la clase

```bash
claude --version
git clone https://github.com/davrv93/claude-cli-cabina.git
cd claude-cli-cabina
npm test
```

Deben pasar 7 pruebas. Abre `claude` una vez en esa carpeta y acepta confiar en ella.

El material se probó con Claude Code 2.1.267. Si tu versión es anterior, corre `claude update`.

### Cuida tu cuota

Dos sesiones en paralelo gastan el doble de rápido. Los comandos de la guía usan Haiku, y puedes hacer la misión 2 con una sola sesión.

### Reto final

En un video de 20 minutos como máximo: lanza dos mejoras en segundo plano, bifurca una conversación, genera notas de versión e instala el plugin de un compañero.

| Criterio | Puntos |
|---|---|
| Las dos mejoras funcionan y las pruebas pasan | 40 |
| Elegiste la herramienta adecuada para cada tarea | 30 |
| Tu plugin le sirve a otra persona | 20 |
| Cuidaste el gasto de tokens | 10 |
