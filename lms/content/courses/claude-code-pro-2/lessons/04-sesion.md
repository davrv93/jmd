---
id: ccp2-04
title: "Sesión 4 · Pruebas medidas y despliegue"
published: true
starts_at: 2026-12-06T14:00:00-05:00
duration: 60
objectives:
  - id: ccp2-04-o1
    title: "Probar las cifras de tu tablero contra una fuente independiente (tu Excel): cinco pruebas con respuesta conocida"
  - id: ccp2-04-o2
    title: "Reconocer «un 200 que miente» y usar preguntas fijas (evals) para comprobar el chat después de cada cambio"
  - id: ccp2-04-o3
    title: "Publicar el tablero en una URL, verificarlo desde fuera de tu cuenta y presentar el reporte de mediciones del curso"
recording:
  url: ""
  passcode: ""
materials:
  - id: ccp2-04-ventas
    title: "ventas-ejemplo.csv · los datos de las 4 boticas (ene–oct 2026), la fuente para tus pruebas"
    kind: file
    file: materials/web/ventas-ejemplo.csv
    objective_ids: [ccp2-04-o1]
  - id: ccp2-04-excel
    title: "ventas-boticas-2026.xlsx · los mismos datos en Excel, para calcular el oráculo con tus fórmulas"
    kind: file
    file: materials/web/ventas-boticas-2026.xlsx
    objective_ids: [ccp2-04-o1]
  - id: ccp2-04-compartir
    title: "Ayuda oficial de Claude · Compartir artefactos («Compartir», «Cualquiera con el enlace» y «Publicar»)"
    kind: doc
    url: https://support.claude.com/es/articles/9547008
    objective_ids: [ccp2-04-o3]
  - id: ccp2-04-uso
    title: "Ayuda oficial de Claude · dónde ver tu consumo (Configuración › Uso), en inglés"
    kind: doc
    url: https://support.claude.com/en/articles/9797557-usage-limit-best-practices
    objective_ids: [ccp2-04-o3]
  - id: ccp2-04-evals
    title: "Anthropic · Define success criteria and build evaluations (cómo armar evals con respuesta conocida)"
    kind: doc
    url: https://platform.claude.com/docs/en/test-and-evaluate/develop-tests
    objective_ids: [ccp2-04-o2]
  - id: ccp2-04-hap
    title: "Herndon, Ash y Pollin (2013) · la crítica a Reinhart y Rogoff: la hoja que dejó fuera cinco países"
    kind: doc
    url: https://peri.umass.edu/publication/does-high-public-debt-consistently-stifle-economic-growth-a-critique-of-reinhart-and-rogoff
    objective_ids: [ccp2-04-o2]
  - id: ccp2-04-oraculo
    title: "Barr et al. (2015) · The Oracle Problem in Software Testing: A Survey (acceso abierto, en inglés)"
    kind: doc
    url: https://discovery.ucl.ac.uk/1471263
    objective_ids: [ccp2-04-o1]
  - id: ccp2-04-playwright
    title: "Opcional (si programas) · Playwright: primeros pasos para pruebas E2E del tablero"
    kind: doc
    url: https://playwright.dev/docs/intro
    objective_ids: [ccp2-04-o1]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: Asiste en vivo el domingo de 2:00 a 3:00 p.m. (hora de Lima) o mira la grabación.
    check: Has visto la clase completa (o la grabación)
  - id: preguntar
    title: Preguntar o responder
    tool: lms
    phase: reflexion
    description: Publica una pregunta sobre la sesión en el hilo o responde la de un compañero.
    check: Tu pregunta aparece en el hilo de la sesión
  - id: entregar
    title: Entregar el entregable 4
    tool: lms
    phase: experimentacion
    description: "El enlace de tu tablero, tu hoja de pruebas (cifras y preguntas fijas, antes y después), la captura del enlace abierto fuera de tu cuenta y tu reporte de mediciones del curso."
    check: La entrega aparece en «Mis notas»
---

## Objetivo

Que tu tablero salga a una URL **con pruebas que digan la verdad**. Un tablero que abre y se ve bien todavía puede mostrar una cifra falsa: hoy lo comprobamos contra una fuente que no es el tablero, publicamos el enlace, lo abrimos desde fuera de tu cuenta y cerramos el curso con tus números.

Regla de todo el curso: **cada sesión empieza con una línea base y termina con una medición.** Hoy la línea base es cuántas cifras de tu tablero has comprobado; la medición, cuántas pasan sus pruebas al final.

## Qué vas a necesitar

- Tu cuenta **Claude Pro** en claude.ai, con **Google Chrome**.
- El **chat donde hiciste tu tablero** en la sesión 2 (o tu tablero publicado).
- Tu **Excel** con los datos: `ventas-boticas-2026.xlsx` o el de tu negocio.
- Tu **celular**, para abrir el enlace desde fuera de tu cuenta.
- Opcional: tu página «Cerebro · …» de Notion (sesión 3), para guardar ahí tus pruebas.

## Cómo va la clase

| Escena | Qué hacemos | Min |
|---|---|---|
| 1 | Bienvenida | 4 |
| 2 | Línea base: ¿cuántas cifras de tu tablero has comprobado? | 5 |
| 3 | Teoría: un tablero que abre no es un tablero que dice la verdad | 7 |
| 4 | Tus cinco pruebas: el tablero contra tu Excel | 12 |
| 5 | Preguntas fijas (evals) para el chat | 7 |
| 6 | Publica y verifica desde fuera de tu cuenta | 8 |
| 7 | Tu reporte del curso, demos y cierre | 17 |

## Las cifras de referencia de los datos de ejemplo

Si tu tablero usa `ventas-ejemplo.csv` (6 080 filas, del 1 de enero al 31 de octubre de 2026), estas son las respuestas correctas, calculadas directamente sobre el archivo:

| Prueba | Respuesta esperada |
|---|---|
| Venta total ene–oct | S/ 5 562 110,68 |
| Venta de Lima Centro | S/ 1 707 820,77 |
| Mes con más venta | Enero · S/ 667 863,89 |
| Categoría que más vende | Medicamentos · S/ 2 259 853,52 |
| Margen ponderado por venta | 34,74 % |

Ojo con el margen: el **promedio simple** de la columna `margen` da **35,99 %**. Es una cifra que «carga bien» y no es la del negocio, porque trata igual una venta de S/ 50 que una de S/ 2 000. Si tu tablero dice 36 %, encontraste tu primer 200 que miente.

En Excel (hoja «Ventas»; si tu Excel usa coma como separador, cambia `;` por `,`):

```text
Lima Centro       =SUMAR.SI(B:B;"Lima Centro";E:E)
Margen ponderado  =SUMAPRODUCTO(E2:E6081;F2:F6081)/SUMA(E2:E6081)
Margen simple     =PROMEDIO(F2:F6081)
```

## Entregable 4

Súbelo aquí, en la sesión 4. Aparece en «Mis notas».

1. El **enlace** de tu tablero.
2. Tu **hoja de pruebas**: las 5 cifras (tablero, Excel, ✓ o ✗) y las 3 preguntas fijas, antes y después de corregir.
3. La **captura** del enlace abierto fuera de tu cuenta (ventana de incógnito o celular).
4. Tu **reporte del curso**: una medición por sesión (tokens, nota del tablero, mensajes con cerebro, pruebas que pasan).

## Si ya programas

Las mismas cinco cifras se vuelven una prueba automática. En Claude Code, dentro de la carpeta de tu tablero:

```text
Escribe una prueba de Playwright que abra mi tablero y compruebe estas 5 cifras exactas: [pega tu hoja de pruebas]. Si una no coincide, la prueba falla y dice cuál.
```

Luego `npx playwright test` en la terminal (guía en [playwright.dev](https://playwright.dev/docs/intro)). Para repetir las preguntas fijas sin abrir el chat, `claude -p "tu pregunta"` imprime la respuesta y termina. El multiagente con subagentes y hooks sigue disponible en `materials/multiagente/`.
