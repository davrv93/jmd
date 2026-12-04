---
paths:
  - "src/lotes.js"
  - "src/fechas.js"
  - "test/**/*.test.js"
---
# Dominio de lotes

- Las fechas de vencimiento llegan como texto `DD/MM/AAAA`. Para ordenar o
  comparar, conviértelas con `parseFecha` y compara fechas, no cadenas.
- «Hoy» es un día de calendario, no un instante: normaliza a medianoche local
  antes de comparar (regla 2 de docs/REGLAS.md).
- Las pruebas fijan `hoy` con `new Date(2026, 11, 4)`: nunca dependen del reloj.
