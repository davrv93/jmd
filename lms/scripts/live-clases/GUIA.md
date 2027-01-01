# Escenas LIVE que salen de un guion

Cada clase se recorre en nueve escenas, sola o en grupo, con el ciclo de Kolb:

| Escena | Fase | Qué hace el alumno |
|---|---|---|
| 01 Empieza | experiencia | Responde una pregunta sobre su propia vida o trabajo (`pulso`) y ve qué logrará (`llevas`) |
| 02 El caso | experiencia | Recorre el problema real, lámina por lámina (las primeras `corte` láminas del guion) |
| 03 Piénsalo | reflexión | Decide qué haría o qué falla, vota y escribe en el muro (`piensa`) |
| 04 Cómo funciona | conceptualización | Recorre la explicación, con preguntas en medio (`pausas`) |
| 05 Ideas clave | conceptualización | Abre tarjetas y une cada idea con su situación (`ideas`) |
| 06 Juega | experimentación | Ordena, clasifica, caza el error o calcula (`juegos`) |
| 07 Reto | experimentación | Preguntas con respuesta inmediata (`preguntas` + el `reto` del guion) |
| 08 Pruébalo | experimentación | Lo hace de verdad en su equipo, con textos para copiar (`practicas`) |
| 09 Cierre | reflexión | Ve su constelación, comparte en el muro y dice cómo se siente |

- `guiones/<id>.json`: las láminas (tipos y campos en «Láminas», abajo).
- `contenido/<id>.json`: la participación. **El modelo a seguir es `contenido/cq-01.json`.**
- `clase.js` y `clase.css`: el motor. `generar.py` los copia a `live/_comun/` de cada curso.

```sh
python3 generar.py --seco <id> …      # solo revisa
python3 generar.py <id> …             # escribe las escenas
node probar.mjs [--fotos <carpeta>] <id> …
```

## contenido/<id>.json

Dentro de los textos, `*así*` resalta y `` `así` `` es código. No uses HTML.

- `curso`: carpeta del curso. `corte`: cuántas láminas forman «El caso» (de 1 a 4: el problema, antes de explicar la solución).
- `llevas`: 3 logros que empiezan con verbo.
- `pulso`: `{pregunta, opciones: [{t, r}]}`, 3 o 4 opciones **sin respuesta correcta**, sobre la experiencia de quien mira. `r` le contesta a esa persona y la conecta con la clase.
- `piensa`: `{titulo, contexto, pregunta, opciones: [{t, r?}], correcta, explica, muro, ejemplo}`. Una decisión sobre el caso **antes** de ver la explicación, que se pueda razonar sin haberla visto. `r` en cada opción equivocada dice por qué no, con respeto. `muro` es una pregunta abierta que cualquiera puede responder en una línea; `ejemplo` es cómo empezaría la respuesta.
- `pausas`: 2 o 3 de `{tras, pregunta, opciones, correcta, explica}`. `tras` es el número de lámina (desde 0, sin contar portada, reto ni cierre) después de la cual aparece, de `corte` en adelante. Pregunta por lo que se acaba de ver, aplicado a algo distinto.
- `ideas`: 4 a 6 de `{t, d, ej?, caso}`. `t` máx. 44 caracteres. `caso` es una situación reconocible que **no nombra** la idea y solo calza con una.
- `juegos`: 1 o 2, de tipos distintos:
  - `{tipo: "ordena", titulo, instruccion, items, explica, pista?}`: 4 a 7 pasos ya en el orden correcto; solo si hay un único orden defendible.
  - `{tipo: "clasifica", titulo, instruccion, grupos, items: [{t, g, r}], explica}`: 2 o 3 grupos, 5 a 9 cartas; `g` es el grupo desde 0 y `r` el porqué.
  - `{tipo: "caza", titulo, instruccion, codigo?, lineas: [{t, mal?, r?}], explica}`: 4 a 10 líneas de un pedido, una configuración o un código, con 1 a 4 errores (`mal: true` y `r` con el arreglo). `codigo: true` usa letra de código.
  - `{tipo: "calcula", titulo, instruccion, respuesta, tolerancia?, antes?, unidad?, pista, explica}`: una cuenta con un solo resultado.
- `preguntas`: 2 a 4 (el `reto` del guion se agrega solo al final). Situaciones para decidir, no definiciones. Las opciones equivocadas son errores creíbles y llevan `r`. Reparte la posición de la correcta; que no sea siempre la más larga.
- `practicas`: una o más de `{titulo, sub, min, necesitas, pasos: [{t, d, copia?}], listo, paso?}`. 2 a 6 pasos que la persona hace de verdad. `copia`: `{titulo, texto, terminal?, dsh?}` o una lista. `terminal: true` para comandos; `dsh: true` para un pedido que se pega en DeepSeek Harness, la app de la clase. Con comandos, cubre Windows, macOS y Linux.
- `cierre`: `{muro, ejemplo}`; `frase` y `puntos` salen del guion, o los pones tú.
- `marca`: solo en clases con `cycle` en su `.md`. Cada paso del ciclo se marca **una vez**: en una escena de su misma fase (`{"caso": "ver", "piensa": "comparar", "ideas": "conceptos"}`; claves: inicio, caso, piensa, explica, ideas, juega, reto, cierre) o con `"paso": "<id>"` en una práctica que haga lo que pide ese paso. Una práctica con un paso de experiencia sale justo después del caso.
- `igual_a`: `"<id>"` si la clase es la misma que otra; solo repite lo que cambia (`curso` siempre).

## Cómo se escribe

- Español neutro, de tú, como a un colega. Frases cortas. Cada equivocación se explica sin regañar.
- Todo lo que afirmes sale del guion, del material de la clase o de conocimiento técnico estable. **No inventes** funciones, menús, precios, cifras medidas ni resultados. Si un detalle de una herramienta puede haber cambiado, di qué buscar, no el nombre exacto del botón.
- Las preguntas prueban si se entendió, no si se memorizó. Nada de trucos, dobles negaciones ni «todas las anteriores».
- Sin fechas, horarios, precios de cursos, teléfonos, nombres de alumnos o del instructor, ni «en la próxima sesión».
- Nunca: «ya pe», «principiantes», alcohol, cerdo, mariscos, terror, espíritus, brujería, contenido sexual o político, claves o datos reales de personas.
- La clase sirve igual a quien entra a solas: no digas «pregúntale a tu compañero» ni «tu grupo de la sala».

## Simulador (`simula`, opcional)

Escena «Simula», antes de «Pruébalo»: el alumno practica sin instalar nada. Cada paso pide algo, el alumno lo hace y ve la salida. **Las salidas son grabaciones de ejecuciones reales**, recortadas; lo que no se pudo ejecutar se declara en `fuente` («Salida de ejemplo»). Modelos: `contenido/dp-01.json` (terminal) y `contenido/n8n-03.json` (n8n).

Las líneas largas bajan de renglón solas; las tablas (columnas con dos espacios o `│`) se deslizan de lado. Para probar los comandos de cada sistema: `node probar.mjs --so=win <id>` y `--so=linux`.

Común: `tipo`, `titulo` (máx. 90, con `*…*`), `sub`, `fuente` (máx. 260: dónde se grabó), `listo`, `pasos` (3 a 14, mejor 6 a 9). En cada paso: `haz` (qué lograr, sin dictar el comando), `d?` (aclaración), `pista?`, `mira?` (qué notar en la salida, máx. 330) y `predice?: {pregunta, opciones (2-3), correcta, explica?}`, que se contesta antes de ver la salida. Al menos un paso lleva `predice`.

- `tipo: "terminal"`: `cmd` (texto, o `{win, mac, linux}` si cambia por sistema), `acepta?` (expresiones regulares de otras formas válidas), `salida` (texto o por sistema, máx. 32 líneas; una línea que empieza con `++ ` sale verde, `!! ` roja, `~~ ` gris), `prompt?` (por ejemplo `postgres=#`), `v?` (índice de `ventanas: [nombres]`, si hay más de una terminal), `piezas?`. Además `archivos?: [{n, t}]`, los que el alumno puede abrir.
- `tipo: "n8n"`: `nodos: [{id, t, icono, color, x, y, campos?: [{id, k, valor} o {id, k, opciones, inicio}]}]` (x = columna desde 1, y = fila; máx. 5 columnas y 3 filas), `conex: [[de, a, rótulo?]]`. Cada paso hace una sola cosa: `nodo`+`campo`+`valor` (elige un valor), `agrega`+`opciones` (la primera es la correcta; el nodo aparece al elegirlo), `conecta: [de, a]`, `abre: id`, o `corre: [ids en orden]`+`datos: {id: [items] o texto}`+`entrada?`+`falla?: {nodo, msg}`. Íconos: webhook, code, if, http, set, correo, hoja, chat, ia, reloj, responde, base, clic, filtro, archivo.

## Láminas (guiones/<id>.json)

`{"id", "titulo", "pronuncia", "escenas": [...]}`: `portada` (`titulo`, `pregunta`), 7 a 9 láminas, `reto` y `cierre`. Los guiones que ya existen no se tocan. Modelo: `guiones/cq-01.json`.

Cada lámina lleva `tipo`, `titulo` (máx. 52, dice la idea; una parte en `*…*`), `voz` (2 a 4 frases de 8 a 22 palabras: es el texto que acompaña la lámina y se puede escuchar) y, si hace falta, `pie`. `v` dice en qué frase aparece algo: 0 es la primera.

| tipo | datos |
|---|---|
| `mapa3d` | `nodos: [{id, x, y, t, objeto, color?, v?}]` (x de 1 a 11, y de 0.6 a 5.4, máx. 6, separados 3 en x o 2.2 en y, `t` máx. 16), `aristas: [{de, a, t?}]`, `viajes: [{v, ruta: [ids], t, color?}]` (`t` máx. 14), `estados: [{v, nodo, t, color?, hasta?, apaga?}]`. Objetos: tienda, servidor, base, pc, celular, persona, robot, documento, carpeta, candado, moneda, nube, caja, chip, camion, engranaje, microfono |
| `flujo` | Igual, con cajas; el nodo admite `s` (máx. 24) y no lleva `objeto` |
| `capas3d` | `capas: [{t, s?, v?, color?}]` de abajo hacia arriba, 3 a 6 |
| `pilas3d` | `pilas: [{t, color?}]`, `pasos: [{v, valores}]`, `unidad` |
| `nube3d` | `grupos: [{t, palabras}]` (3 a 5), `pregunta: {t, grupo, v}` |
| `terminal` | `donde`, `lineas: [{c: comando} o {s: salida, color?: ok/mal/av} o {n: comentario}]`, máx. 12 de 72 caracteres |
| `codigo` | `archivo`, `codigo` (máx. 14 líneas de 52), `focos: [{v, lineas: [desde, hasta], nota?, color?}]`, `salida?: {v, lineas}`. Debe funcionar |
| `hoja` | `filas: [[…]]` (cabecera + máx. 8), `formulas: [{v, celda, formula, valor, rango?, nota?}]`, `resalta?: [{v, rango, nota?, color?}]`. Las cuentas cuadran |
| `navegador` | `url`, `bloques: [{tipo: titulo/texto/fila/campo/boton/aviso/imagen, t, d?, v?}]` (máx. 7), `acciones: [{v, bloque, escribe?}]` |
| `chat` | `nombre`, `mensajes: [{yo?, t, v}]` (3 a 7) |
| `barras` | `datos: [{t, n, color?, v?}]`, `unidad`, `fuente` («Cifras de ejemplo» si lo son) |
| `formula` | `lineas: [{t, s?, v?}]` (1 a 4) |
| `arbol` | `raiz: {id, t, h: [hijos]}`, `camino: [{v, ids, nota?}]` |
| `comparar` | `a` y `b`: `{t, color, puntos: [{t, v}]}`, `veredicto?: {t, v}` |
| `tabla` | `columnas` (2 a 4), `filas: [{celdas, v}]`, `resalta?: [{fila, col?, v}]` desde 1 |
| `pasos` | `pasos: [{t, s?, v?}]` (3 a 5) |
| `reto` | `pregunta`, `opciones` (3), `correcta`, `respuesta`, `voz` |
| `cierre` | `frase`, `puntos: [{t}]` (3 o 4; el último es la tarea), `voz` |

Colores: violeta, teal, oro, magenta, azul, verde, rojo, ambar. Varía: no repitas un tipo más de dos veces. Las salidas de programa que no salgan del material llevan `"pie": "Salida de ejemplo."`.
