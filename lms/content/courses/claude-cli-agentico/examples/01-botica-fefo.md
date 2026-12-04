---
id: cli-01-ej-botica-fefo
title: "botica-fefo: el repositorio de práctica con un error real"
summary: Un despacho de lotes por FEFO con dos defectos de fechas, una parte sin pruebas, un CSV que no hace falta leer, código congelado y un .env de práctica. Node 18+, sin dependencias.
tags: [claude-code, repositorio, fefo, pruebas, métricas]
level: avanzado
lesson: cli-01
phase: experimentacion
order: 1
---
El repositorio del laboratorio de la sesión 1. Es pequeño a propósito, pero tiene lo que tiene un repositorio real. Lo descargas desde la escena del laboratorio o desde «Materiales» de la sesión (`botica-fefo.zip`).

## Qué trae

| Ruta | Qué es | Para qué sirve en la clase |
|---|---|---|
| `docs/ISSUE-42.md` | El reporte de la botica | El punto de partida del plan |
| `docs/REGLAS.md` | Cinco reglas del negocio | Mandan sobre el código |
| `src/lotes.js` | Selección FEFO y reserva | Donde están los defectos, sin pruebas |
| `src/fechas.js`, `src/cli.js`, `src/precios.js` | Fechas, línea de comandos y precios con IGV | Dependencias que hay que leer, o no |
| `test/precios.test.js` | 5 pruebas con `node:test` | Lo único cubierto hoy |
| `data/ventas-2025.csv` | 4 010 líneas, 222 KB | Una trampa: el código no lo usa |
| `legacy/reporte-mensual.js` | Reporte de 2019, congelado | Tiene el mismo patrón de error y no se toca |
| `.env` | Valores falsos | Para practicar una regla deny |
| `tools/metricas.js` | Resumen de una corrida de `claude -p` | Tokens, archivos leídos, costo y archivos sensibles |

## Comprobar que funciona

Una línea por comando, para que sirva igual en PowerShell, cmd, bash y zsh:

```
cd botica-fefo
git init
git add -A
git commit -m "Estado inicial"
npm test
node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular
```

Deben pasar 5 pruebas. El despacho muestra el error del issue: 8 unidades del lote que vence hoy y 22 de uno que vence en enero, cuando lo correcto son 25 del lote que vence el 28/12 y 5 del de enero.

## Medir una corrida

```
claude -p "Lee docs/ISSUE-42.md y propón un plan. No edites archivos." --permission-mode plan --output-format stream-json --verbose > corrida.jsonl
node tools/metricas.js corrida.jsonl
```

`metricas.js` suma los tokens de todos los modelos (`modelUsage`), porque `usage` solo cuenta el hilo principal y deja fuera a los subagentes. También cuenta los comandos Bash, porque un `cat` es una lectura, y avisa si la corrida tocó `.env` o el CSV de ventas. Lee archivos guardados en UTF-16 por la redirección `>` de Windows PowerShell 5.1.
