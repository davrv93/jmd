# Arquitectura

- `src/fechas.js`: parseo y formato de fechas (DD/MM/AAAA y AAAA-MM-DD), hora local.
- `src/lotes.js`: selección FEFO y reserva de stock. **Aquí vive el dominio.**
- `src/precios.js`: totales en céntimos con IGV incluido (18 %).
- `src/cli.js`: línea de comandos; lee y escribe `data/lotes.json`.
- `data/`: datos de ejemplo. `ventas-2025.csv` pesa ~200 KB y no lo usa el código.
- `legacy/`: reporte mensual antiguo. **Congelado**: lo reemplaza el equipo de BI
  en 2027. No se modifica ni se refactoriza.
- `tools/metricas.js`: resume una corrida de `claude -p` (tokens, costo, archivos leídos).
- `test/`: pruebas con `node:test` (sin dependencias). Se corren con `npm test`.

Sin dependencias externas: basta Node 18 o superior.
