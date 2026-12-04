# ISSUE-42 · El despacho no respeta FEFO

**Reporta:** Q.F. de turno · **Prioridad:** alta · **Estado:** abierto

Hoy 04/12 despachamos 30 unidades de PARACETAMOL-500 y el sistema sacó
**22 unidades del lote P500-2701** (vence 05/01/2027). En el anaquel quedó
el **P500-2612** (vence 28/12/2026), que va a vencer antes de venderse.

Además, las otras 8 unidades salieron del **P500-2612H, que vence hoy**.
Eso no se puede despachar (ver `docs/REGLAS.md`, regla 2).

Cómo reproducirlo sin tocar los datos:

```
node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular
```

Resultado esperado: 25 u. de P500-2612 y 5 u. de P500-2701.

Nota del almacenero: «Ayer en la tarde el sistema no me dejó despachar un lote
que vencía ese día, pero en la mañana del mismo día sí. ¿Es normal?»
