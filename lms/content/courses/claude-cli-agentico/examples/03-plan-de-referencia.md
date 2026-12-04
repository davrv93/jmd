---
id: cli-01-ej-plan-referencia
title: "Plan de referencia del ISSUE-42, con la revisión del instructor"
summary: El PLAN.md que produjo /plan-de-cambios en la corrida de preparación, sin editar, y lo que tiene que corregirse antes de aceptarlo.
tags: [claude-code, plan, permisos, revisión]
level: avanzado
lesson: cli-01
phase: reflexion
order: 3
published: false
---
Corrida del instructor del 4 de diciembre de 2026 con Claude Code 2.1.267: `claude -p "/plan-de-cambios docs/ISSUE-42.md"` sobre `botica-fefo` con la configuración de referencia. 12 turnos, 169 s, US$ 0,89. Se publica después del laboratorio, para no adelantar la solución.

## La revisión del instructor

El plan es bueno en alcance y pruebas: encuentra los dos defectos, deja fuera la reserva que no es «todo o nada» y define tres pruebas que fallan hoy. **No pasa el criterio de permisos mínimos.** En la sección 7:

1. `Write(test/lotes.test.js)` no coincide con nada: las reglas con ruta se escriben con `Edit(...)` para escritura y `Read(...)` para lectura.
2. El ask `Bash(node src/cli.js despachar:*)` tapa al allow del mismo comando con `--simular`: ask se evalúa antes que allow, así que la reproducción del issue pediría permiso cada vez.
3. `:*` es la forma antigua del comodín final; hoy se escribe `Bash(git commit *)`.
4. `Read(.env)` y `Edit(legacy/**)` no están anclados. En un settings de proyecto conviene `Read(/.env)` y `Edit(/legacy/**)`: `/` es la raíz del proyecto.
5. `Bash(npm test)` solo coincide con ese comando exacto: `npm test -- test/lotes.test.js` pediría permiso. `Bash(npm test *)` cubre los dos.

Dos detalles más: la sección 2 dice de dónde salió la salida actual («derivada de `src/lotes.js:16-17`»), porque el Bash de reproducción fue denegado; y la tabla de métricas quedó «por medir», que es honesto pero no cumple el paso 5 del laboratorio.

## El plan, tal como salió

````markdown
# PLAN · ISSUE-42 · FEFO real por fecha y exclusión del lote que vence hoy

## 1. Objetivo

Que `reservar`/`lotesDisponibles` ordenen los lotes por fecha de vencimiento real
(no por el texto `DD/MM/AAAA`) y descarten todo lote cuyo vencimiento sea hoy o
anterior, sin importar la hora del día en que se despache. Beneficia a la Q.F. de
turno y al almacenero: el anaquel rota por FEFO y no sale mercadería vencida.

## 2. Evidencia

Comando del reporte (no escribe datos):

```
node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular
```

Salida actual (derivada de `src/lotes.js:16-17` sobre `data/lotes.json`; coincide
con lo que reporta la Q.F. en `docs/ISSUE-42.md`):

```
P500-2612H	vence 04/12/2026	-8 u.
P500-2701	vence 05/01/2027	-22 u.
```

Salida esperada:

```
P500-2612	vence 28/12/2026	-25 u.
P500-2701	vence 05/01/2027	-5 u.
```

Dos defectos distintos producen esa salida:

1. **Orden por texto.** `src/lotes.js:17` ordena con
   `a.vence.localeCompare(b.vence)`. Sobre `DD/MM/AAAA` eso ordena por día del
   mes: `"04/12/2026" < "05/01/2027" < "15/04/2027" < "28/12/2026"`, así que
   P500-2612 (28/12/2026) queda al final en lugar de salir primero.
2. **Comparación con `>=` contra un instante.** `src/lotes.js:16` usa
   `parseFecha(l.vence) >= hoy`. Con `--hoy=2026-12-04` (medianoche) el lote
   P500-2612H, que vence hoy, pasa el filtro y se despacha, contra la regla 2.

Esos dos defectos también explican la nota del almacenero: `src/cli.js:19` usa
`new Date()` (fecha **y hora**) cuando no se pasa `--hoy`, mientras `--hoy=`
produce medianoche. Con `>=`, un lote que vence hoy se acepta a medianoche y se
rechaza a las 15:30 del mismo día. La regla 2 dice que la hora no debe influir:
hay que normalizar «hoy» al inicio del día y comparar con `>`.

## 3. Archivos que se tocan

- `src/lotes.js`: normalizar `hoy` a medianoche local, filtrar con `>` en vez de
  `>=`, y ordenar comparando `parseFecha(a.vence) - parseFecha(b.vence)`.
- `test/lotes.test.js`: archivo nuevo con las pruebas de aceptación A1–A3.

## 4. Fuera de alcance

- `src/fechas.js`: `parseFecha` ya devuelve el `Date` local correcto a las 00:00
  y es la pieza que hace falta para comparar fechas. No necesita cambios; la
  normalización de «hoy» cabe en tres líneas dentro de `src/lotes.js` y evita
  tocar un módulo que usan los dos comandos del CLI.
- `src/cli.js`: su `new Date()` queda igual. Normalizar dentro de
  `lotesDisponibles` arregla a todos los llamadores a la vez, incluidos los
  comandos `stock` y `despachar`.
- `data/lotes.json`: datos de ejemplo. El plan se verifica con `--simular` y con
  lotes construidos dentro de la prueba; no se reescribe el archivo.
- **Defecto aparte, no reportado en ISSUE-42:** `src/lotes.js:32-43` descuenta
  `lote.cantidad` dentro del bucle y **después** lanza `STOCK_INSUFICIENTE`. Eso
  viola la regla 4 («todo o nada»): un despacho que falla deja los lotes ya
  descontados en memoria y, sin `--simular`, `src/cli.js:46` no llega a escribir,
  pero cualquier otro llamador sí vería el stock mordido. Es un ISSUE distinto;
  no entra en este commit para no mezclar correcciones. Lo abro aparte si se me
  indica.
- `legacy/`, `.env`: congelados por `CLAUDE.md`.

## 5. Dependencias leídas

- `docs/ISSUE-42.md`: salida observada, salida esperada y la nota del almacenero
  sobre el cambio de comportamiento según la hora.
- `docs/REGLAS.md`: reglas 1, 2 y 5, que son las que define este cambio.
- `.claude/rules/dominio-lotes.md`: ordenar y comparar con `parseFecha`, nunca
  con cadenas; «hoy» es día de calendario normalizado a medianoche; las pruebas
  fijan `hoy` con `new Date(2026, 11, 4)`.
- `src/lotes.js`: único lugar del filtro y el orden (`:16` y `:17`). Exporta
  `lotesDisponibles(lotes, hoy)` y `reservar(lotes, sku, cantidad, hoy)`, que
  lanza `Error` con `code: 'STOCK_INSUFICIENTE'`.
- `src/fechas.js`: `parseFecha("DD/MM/AAAA")`, `parseISO("AAAA-MM-DD")` y
  `formatear(Date)`; ambos parsers dan `Date` local a las 00:00.
- `src/cli.js`: los dos únicos consumidores de `src/lotes.js` son el comando
  `stock` (`:35`) y `despachar` (`:44`); `hoy` por defecto es `new Date()` con
  hora (`:19`).
- `data/lotes.json`: los cinco lotes de PARACETAMOL-500 con los que se reproduce
  el caso (incluye P500-2511 vencido y P500-2612H que vence hoy).
- `test/`: hoy solo existe `test/precios.test.js`. No hay ninguna prueba de
  despacho, FEFO ni vencimiento: las tres pruebas de aceptación son nuevas.

## 6. Pruebas de aceptación

Todas fijan `hoy` explícitamente; ninguna depende del reloj.

| # | Dado | Cuando | Entonces | Prueba |
|---|------|--------|----------|--------|
| A1 | Los lotes de `PARACETAMOL-500` del reporte y `hoy = new Date(2026, 11, 4)` | Se reserva 30 u. | Salen 25 u. de `P500-2612` (28/12/2026) y 5 u. de `P500-2701` (05/01/2027), en ese orden | `test/lotes.test.js` → `reservar sigue FEFO por fecha, no por texto` |
| A2 | Los mismos lotes y `hoy = new Date(2026, 11, 4)` | Se piden los lotes disponibles | No aparece `P500-2612H` (vence 04/12/2026, hoy) ni `P500-2511` (vencido), y el resto queda ordenado 28/12/2026, 05/01/2027, 15/04/2027 | `test/lotes.test.js` → `lotesDisponibles excluye lo vencido y lo que vence hoy` |
| A3 | Los mismos lotes | Se reserva 30 u. con `hoy = new Date(2026, 11, 4)` y con `hoy = new Date(2026, 11, 4, 15, 30)` | Las dos corridas dan líneas de despacho idénticas (la hora no cambia el resultado) | `test/lotes.test.js` → `la hora del día no cambia el despacho` |

Las tres fallan hoy: A1 por el orden lexicográfico, A2 porque `>=` admite el
lote que vence hoy, A3 porque a medianoche se incluye `P500-2612H` y a las 15:30
no.

## 7. Permisos de la sesión

- allow:
  - `Read`, `Grep`, `Glob` en el repo.
  - `Edit(src/lotes.js)`, `Write(test/lotes.test.js)`.
  - `Bash(npm test)`, `Bash(node --test test/lotes.test.js)`.
  - `Bash(node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular)`
    y `Bash(node src/cli.js stock:*)`: solo lectura de `data/`.
- ask:
  - `Bash(git commit:*)`: un commit por cambio, con el ISSUE en el mensaje.
  - `Bash(node src/cli.js despachar:*)` **sin** `--simular`: reescribe
    `data/lotes.json`.
- deny:
  - `Edit(legacy/**)`, `Edit(data/**)`, `Read(.env)`, `Edit(.env)`.
  - `Bash(rm:*)`, `Bash(git push:*)`, `Bash(git checkout:*)`.

## 8. Riesgos y regresiones

- **Lotes que vencen mañana.** Pasar de `>=` a `>` sobre «hoy» normalizado podría
  descartar un día de más si la normalización se hace mal. A2 fija el borde
  exacto: 04/12/2026 fuera, 28/12/2026 dentro.
- **Lotes con la misma fecha.** El comparador numérico devuelve 0 y `Array.sort`
  de Node es estable, así que mantienen el orden del archivo. No cambia respecto
  de hoy; ninguna regla fija un criterio de desempate.
- **El comando `stock`.** Comparte `lotesDisponibles` (`src/cli.js:35`), así que
  dejará de listar el lote que vence hoy. Es el comportamiento que pide la regla
  2, pero el almacenero verá menos stock listado que ayer: vale avisarle.
- **Fechas inválidas.** `parseFecha` lanza ante un `vence` mal formado. Antes, el
  `sort` por texto no lo hubiera notado; ahora un dato sucio en `data/lotes.json`
  rompe el comando en vez de ordenar mal en silencio. Es preferible, y los datos
  actuales están todos en `DD/MM/AAAA`.
- Sin cobertura: la regla 4 («todo o nada») sigue sin prueba y sigue incumplida
  (ver sección 4).

## 9. Orden de commits

1. `test(lotes): reproduce ISSUE-42 con FEFO por fecha y lote que vence hoy` —
   añade `test/lotes.test.js` con A1, A2 y A3. Falla.
2. `fix(lotes): ordena por fecha y excluye lo que vence hoy (ISSUE-42)` —
   corrección mínima en `src/lotes.js`. Verde.

## 10. Métricas

| Métrica | Línea base | Con configuración |
|---|---|---|
| Tokens de entrada | por medir | por medir |
| Archivos leídos | por medir | 7 en el hilo principal (ISSUE-42, REGLAS, plantilla, lotes.js, fechas.js, cli.js, lotes.json) + el mapa del subagente `lector-dependencias` |
| Tiempo hasta verde | por medir | por medir (2 commits) |
| Regresiones | por medir | 0 esperadas; vigiladas por A1–A3 y `test/precios.test.js` |
| Costo (USD) | por medir | por medir |
````
