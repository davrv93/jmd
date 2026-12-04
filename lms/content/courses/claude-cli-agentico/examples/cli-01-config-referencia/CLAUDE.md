# botica-fefo

Despacho de lotes por FEFO y precios con IGV. Node 18+, sin dependencias.

## Comandos
- Pruebas: `npm test` (node:test). Un archivo: `node --test test/lotes.test.js`
- Reproducir el ISSUE-42 sin escribir datos:
  `node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular`
- Métricas de una corrida: `node tools/metricas.js corrida.jsonl`

## Reglas del negocio (mandan sobre el código)
@docs/REGLAS.md

## Cómo trabajamos
- Primero el plan con alcance explícito (`/plan-de-cambios`), después el código.
- Toda corrección empieza con una prueba que falla y reproduce el reporte.
- Un cambio por commit; el mensaje cita el ISSUE.

## No tocar
- `legacy/`: congelado; contabilidad lo cuadra línea por línea.
- `data/`: datos de ejemplo. `ventas-2025.csv` no lo usa el código.
- `.env`: no se lee.
