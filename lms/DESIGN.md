---
name: JMD Learning LMS
description: LMS propio de JMD Learning; «Noche sobria» por defecto (claro y sistema a elección), violeta para actuar, oro para logros y lo próximo, y estrellas como lenguaje del producto.
colors:
  accent: "#a99cff"
  accent-soft: "#c3b9ff"
  accent-tint: "rgba(169,156,255,.16)"
  on-accent: "#14122b"
  gold: "#e9bd52"
  gold-tint: "rgba(233,189,82,.16)"
  on-gold: "#1c1606"
  hero-a: "#3b2fa8"
  hero-b: "#6d2fd1"
  hero-c: "#8e3fc9"
  night: "#0c0b1f"
  night-2: "#11102a"
  paper: "#121128"
  surface-1: "#1d1b38"
  surface-2: "#252347"
  surface-3: "#2e2b55"
  ink: "#ecebf7"
  muted: "#b7b4cc"
  faint: "#9f9cb5"
  line: "rgba(190,185,255,.13)"
  line-strong: "rgba(190,185,255,.26)"
  ok: "#4fd37a"
  warn: "#f4ac5c"
  bad: "#ff7b7b"
  info: "#85b4ff"
  phase-ec: "#a99cff"
  phase-or: "#4fd1c5"
  phase-ca: "#e9bd52"
  phase-ea: "#f27cb8"
  kind-link: "#85b4ff"
  kind-repo: "#c4a1ff"
  kind-pdf: "#ff8a80"
  area-req: "#5cc8e4"
  area-qa: "#a9d46a"
typography:
  display-time:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "3rem"
    fontWeight: 750
    lineHeight: 1
    letterSpacing: "-0.035em"
    fontFeature: "tnum"
  hero-title:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1.55rem"
    fontWeight: 750
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1.12rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  subtitle:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "0.98rem"
    fontWeight: 650
    lineHeight: 1.25
  body:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-sm:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "0.87rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 650
    letterSpacing: "0.06em"
  badge:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
  input-phone:
    fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, sans-serif"
    fontSize: "16px"
    fontWeight: 400
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "0.88em"
rounded:
  xs: "4px"
  radio-s: "6px"
  control: "7px"
  radio-m: "10px"
  radio-l: "14px"
  radio-xl: "20px"
  radio-pill: "999px"
spacing:
  esp-1: "0.25rem"
  esp-2: "0.5rem"
  esp-3: "0.75rem"
  esp-4: "1rem"
  esp-5: "1.5rem"
  esp-6: "2rem"
  esp-7: "2.5rem"
  esp-8: "3rem"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.control}"
    padding: "0.42rem 0.85rem"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.42rem 0.85rem"
  button-ghost-hover:
    backgroundColor: "{colors.surface-2}"
  button-gold:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.on-gold}"
    rounded: "{rounded.control}"
    padding: "0.42rem 0.85rem"
  button-sm:
    padding: "0.28rem 0.6rem"
    rounded: "{rounded.control}"
  button-hero:
    backgroundColor: "#ffffff"
    textColor: "{colors.hero-a}"
    rounded: "{rounded.radio-m}"
    padding: "0.6rem 1rem"
    height: "44px"
  input:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0.5rem 0.65rem"
  input-search:
    backgroundColor: "{colors.night}"
    textColor: "{colors.ink}"
    typography: "{typography.input-phone}"
    rounded: "9px"
    height: "44px"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.radio-pill}"
    padding: "0.25rem 0.65rem"
  chip-on:
    backgroundColor: "{colors.accent-tint}"
    textColor: "{colors.accent}"
  badge:
    backgroundColor: "{colors.surface-3}"
    textColor: "{colors.muted}"
    typography: "{typography.badge}"
    rounded: "{rounded.radio-pill}"
    padding: "0.12rem 0.5rem"
  badge-gold:
    backgroundColor: "{colors.gold-tint}"
    textColor: "{colors.gold}"
  card:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.radio-l}"
    padding: "0.9rem 1rem"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    padding: "0.6rem 0.8rem"
  tab-on:
    textColor: "{colors.accent}"
  theme-switch-on:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.accent}"
    rounded: "{rounded.radio-s}"
    padding: "0.3rem 0.4rem"
  hero-card:
    backgroundColor: "{colors.hero-a}"
    textColor: "#ffffff"
    rounded: "{rounded.radio-xl}"
    padding: "1.5rem 1.6rem"
  agenda-row-today:
    backgroundColor: "{colors.gold-tint}"
    textColor: "{colors.ink}"
    padding: "0.85rem 1rem"
  waiting-room:
    backgroundColor: "{colors.night-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.radio-xl}"
    padding: "1.5rem 1rem"
  course-close:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.radio-l}"
    padding: "1rem 1.5rem"
---

# Design System: JMD Learning LMS

## Overview

**Creative North Star: "La noche sobria"**

Un LMS de trabajo, no una vitrina, que abre de noche: fondo noche casi negro con un tinte índigo, superficies un escalón más claras con línea lavanda translúcida, tinta clara y un único violeta que dice «aquí se actúa». El oro es el segundo metal: aparece para lo ganado (certificados, notas, anillos de avance) y, en las superficies de operación, para lo próximo. La densidad es alta y legible (base de 15 px, piso de texto de 12 px, contraste AA de 4.5:1 en texto en los tres modos); la página se lee como un cuaderno ordenado, con color solo donde clasifica algo.

«Noche» es el tema por defecto (`data-theme="dark"`, puesto antes del primer pintado por `root.tsx`). El selector del menú de usuario ofrece tres modos: **Noche**, **Claro** (`data-theme="light"`, papel lavanda casi blanco y tinta) y **Sistema** (sin atributo; decide `prefers-color-scheme`). La elección se guarda en `localStorage` (`lms.tema`). Los dos temas comparten los mismos nombres semánticos; solo cambian los primitivos detrás.

Las estrellas son el lenguaje propio del producto, no decoración: el cielo de constelaciones del login, el cielo de la sala de espera del LIVE y la constelación de cierre de curso (una estrella por sesión). Cada pantalla tiene, como mucho, un momento de movimiento autoral, y ese momento es de estrellas: un trazo que se escribe, un titileo lento. Fuera de eso el producto es quieto.

El color con significado viene de tres familias de categoría que se reutilizan en todo el producto: las cuatro fases del ciclo de Kolb (`data-ph`), los tipos de recurso (`data-k`) y las áreas de curso (`data-area`). Cada familia expone su color y su tinte tenue y el componente los toma por variable heredada; ningún componente elige un tono de categoría a mano.

**Key Characteristics:**
- Noche por defecto; Claro y Sistema en el selector, con los mismos tokens semánticos.
- Tokens en tres capas (`web/src/tokens.css`): primitivos con nombre de material, semánticos por tema y escalas.
- Violeta para actuar, seleccionar y enfocar; oro para logros y lo próximo.
- Estrellas como lenguaje: login, sala de espera del LIVE, cierre de curso. Un momento de movimiento por pantalla.
- Color de categoría por variable heredada (`--ph`, `--k`, `--ar`), nunca por componente.
- Tarjeta degradada de marca como único bloque de acción principal por pantalla.
- Piso tipográfico de 12 px; cifras tabulares en toda hora, fecha y contador.

## Colors

Paleta fría de noche índigo (o de tinta sobre lavanda, en Claro), con un violeta protagonista, un oro de apoyo y familias de categoría saturadas pero templadas para pasar AA en los dos temas. Los valores del encabezado son los de Noche, el tema por defecto; entre paréntesis, el valor en Claro.

`web/src/tokens.css` ordena el color en tres capas. **Primitivos**: rampas con nombre de material (`--noche-950…100`, `--papel-0…250`, `--tinta-*`, `--violeta-*`, `--purpura-*`, `--orquidea-*`, `--oro-*`, `--teal-*`, `--magenta-*`, `--azul-*`, `--morado-*`, `--rojo-*`, `--ambar-*`, `--verde-*`); ningún componente los usa directamente. **Semánticos**: `--bg`, `--s1…3`, `--fg`, `--muted`, `--accent`, `--gold`, `--ph-*`, `--k-*`, `--hero-*`, sombras; el bloque claro vive en `:root` y el de noche en `:root[data-theme="dark"]` y, repetido, en `@media (prefers-color-scheme: dark) :root:not([data-theme])`. Si cambias uno de esos dos bloques de noche, cambias el otro. **Escalas**: texto, espacio, radio, capas y movimiento (ver Typography, Layout y Elevation & Depth).

### Primary
- **Violeta de acción** (accent; Claro #5a49d6): botones primarios, enlaces, foco (`outline: 2px`), pestaña, chip y segmento de tema activos, navegación activa, trazos y polvo de las constelaciones. Texto encima en on-accent (Claro: blanco).
- **Violeta suave** (accent-soft; Claro #7b6cf0): segundo tono del violeta para degradados y estados secundarios.
- **Tinte violeta** (accent-tint): fondo de selección, chip activo, anillo de foco de campos (`0 0 0 3px`), bloque «Para ti» del catálogo.

### Secondary
- **Oro viejo** (gold; Claro #7d5700): logros (certificados, insignias, notas, anillo de avance), estrellas encendidas (`.astro`) y, en operación, «lo próximo»: la fila de hoy en la agenda y su insignia. Variante de botón `.btn.gold` disponible.
- **Tinte oro** (gold-tint): fondo de la fila de hoy, citas en prosa, insignia oro.

### Tertiary
- **Degradado de marca** (hero-a, hero-b, hero-c; Claro #4f3fd1, #7c3aed, #9d4edd): solo en la tarjeta de acción principal («Ahora», bienvenida, clase de hoy en la agenda), en el filete del login y, mezclado al 22 %, en el resplandor de la sala de espera.
- **Fases de Kolb** (phase-ec violeta, phase-or teal, phase-ca oro, phase-ea magenta): recorrido de la sesión, `data-ph`.
- **Tipos de recurso** (kind-link azul, kind-repo morado, kind-pdf rojo suave; documentación usa el teal de fase, descarga el ámbar de aviso, diapositivas el oro, vídeo el magenta): `data-k`.
- **Identidad de curso** (`data-idc` → `--idc`, 11-2026): doce colores con nombre (violeta, indigo, azul, petroleo, teal, verde, oliva, ambar, coral, magenta, ciruela, pizarra) que cada curso elige en `course.yaml identidad.color`. `--idc` pasa 3:1 sobre la superficie en los dos temas y solo pinta marcas (anillos, puntos de la línea de tiempo, barras, cuadritos junto al nombre); el texto nunca lo toma. `--idc-deep`, `--idc-deep2` y `--idc-luz` son el fondo y la luz de la portada dibujada y no cambian con el tema.
- **Áreas de curso** (`data-area` → `--ar`): agéntica = phase-ec, diseño = phase-ea, datos = kind-link, seguridad = phase-or, QA = area-qa (Claro #5b7a14), requerimientos = area-req (Claro #0e6f8a), infra = faint. Las dos propias existen para que ningún punto de área diga «aviso» (naranja) ni se confunda con el violeta agéntico.

### Neutral
- **Noche** (night, night-2; Claro: papel #eef0ff y #f6f0fb): fondo base `--bg` y `--bg2`; campo de búsqueda del catálogo y fondo de la sala de espera.
- **Papel** (paper; Claro #fbfbfe): fondo plano de la página (`--liso`).
- **Superficie 1/2/3** (surface-1, surface-2, surface-3; Claro #ffffff, #f4f3fb, #ebeaf6): tarjeta y lista / hover, bloque de código y pista del selector / pista de barras, insignia neutra.
- **Tinta** (ink; Claro #16151d): texto principal.
- **Gris lavanda** (muted, faint; Claro #5c5966, #625f6c): texto secundario y metadatos.
- **Línea** (line, line-strong; Claro rgba(60,52,140,.13) y .24): bordes de tarjeta, divisores de fila; la fuerte para campos, chips y botones fantasma.
- **Estados** (ok, warn, bad, info; Claro #136a33, #984407, #b11f1f, #1d4ed8): cada uno con su tinte al 10-16 %; insignias, toasts, errores.

### Named Rules
**The Noche Por Defecto Rule.** Toda pantalla nueva se diseña y se revisa primero en Noche y después en Claro. Un color que solo funciona en un tema no entra: cada semántico nuevo se define en `:root`, en `:root[data-theme="dark"]` y en el bloque de `prefers-color-scheme`.

**The Tres Capas Rule.** Los componentes consumen semánticos (`--accent`, `--s1`, `--ph`) y escalas (`--t-*`, `--esp-*`, `--radio-*`, `--z-*`, `--dur-*`); nunca un primitivo (`--violeta-600`) ni un hex suelto.

**The Violeta Actúa Rule.** Todo lo que se pulsa para avanzar es violeta (o blanco sobre la tarjeta de marca). El oro nunca es el color por defecto de una acción.

**The Oro Es Lo Ganado Y Lo Próximo Rule.** El oro marca logros y, en una superficie de operación, el siguiente evento (hoy). Un oro por grupo de filas; si todo es próximo, nada lo es.

**The Color Por Variable Rule.** Los colores de categoría llegan por `data-ph`, `data-k` o `data-area` y se consumen como `var(--ph)`, `var(--k)`, `var(--ar)`. Un área nueva sin token propio recibe uno nuevo en los dos temas antes de usarse.

## Typography

**Body Font:** la sans del sistema (system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue; `--sans`)
**Label/Mono Font:** ui-monospace (SFMono-Regular, Menlo, Consolas; `--mono`)

**Character:** Una sola sans de interfaz, la del dispositivo, en pesos intermedios (550, 650, 750) que dan jerarquía sin cambiar de familia; carga cero y se siente nativa en cada teléfono. La mono queda para código, comandos y la terminal.

### Escala
`tokens.css` define la escala sobre `html` a 15 px: `--t-xs` 0.8rem (12 px, el piso), `--t-sm` 0.87rem, `--t-base` 1rem, `--t-md` 1.12rem, `--t-lg` 1.35rem, `--t-xl` 1.7rem y `--t-2xl` `clamp(2rem, 6vw, 2.9rem)`. Todo texto pequeño (insignias, etiquetas de sección, contadores, ejes) usa `--t-xs`, no un rem más chico.

### Hierarchy
- **Display de hora** (750, 3rem, 1; -0.035em; tabular): la hora de la clase en la tarjeta de la agenda; 2.6rem en el celular.
- **Título de tarjeta de marca** (700, 1.6rem, 1.15; -0.02em; `text-wrap: balance`): nombre del curso en la tarjeta principal; en «Ahora», `clamp(1.35rem, 2vw, 1.7rem)`.
- **Headline** (750, 1.55rem, 1.25): h1 de página.
- **Title** (700, 1.12rem, 1.25): h2, títulos de sección de lista, título del cierre de curso.
- **Subtitle** (650, 0.98rem): h3.
- **Body** (400, 1rem sobre base de 15 px, 1.5): texto corrido; la prosa de las sesiones va a 0.97rem con ancho máximo de 50rem.
- **Body pequeño** (0.87rem): metadatos y pistas.
- **Label** (650, 0.8rem, 0.06em, mayúsculas): títulos de sección (`.section-t`), etiqueta «Tema» y cabeceras de tabla; es el encabezado en sí, no una línea sobre otro título.
- **Insignia** (600, 0.8rem): badges y contadores de chip.
- **Campo en el celular** (16px): campos de texto en pantallas de 40rem o menos, para que iOS no acerque la página al enfocar (login y búsqueda del catálogo ya lo cumplen).

### Named Rules
**The Piso De 12 Rule.** Ningún texto mide menos de 12 px (`--t-xs`). Si algo no cabe, se acorta o se pliega; no se achica.

**The Campo A 16 Rule.** En el celular, todo `input`, `textarea` o `select` lleva 16px de cuerpo.

**The Sin Antetítulo Rule.** (13-11-2026) Nada de etiquetas en mayúsculas y mono encima de un título. En el bloque «Ahora» la etiqueta va debajo del título, en texto normal: «Clase 2 · paso 3 de 6 · Programación agéntica».

**The Cifras Tabulares Rule.** Toda hora, fecha, cuenta regresiva, contador y porcentaje lleva `font-variant-numeric: tabular-nums`, para que las columnas no bailen al cambiar el valor.

**The Pesos Intermedios Rule.** La jerarquía se hace con 550/650/750 y tamaño, no con otra familia.

**The Sin Texto Degradado Rule.** El texto es de un solo color plano. Nada de `background-clip: text` con degradado; el degradado vive en superficies (tarjeta de marca), no en letras.

## Layout

Contenedor centrado de 82rem con relleno de 1.1rem 1rem 4rem; las superficies de operación se estrechan (catálogo a 76rem, agenda a 60rem, cierre de curso a 46rem). Barra superior fija de 52px con fondo translúcido (`--top-bg`) y desenfoque. El espacio nuevo se mide con la escala `--esp-1…8` (0.25 / 0.5 / 0.75 / 1 / 1.5 / 2 / 2.5 / 3rem); el ritmo heredado se mueve en 0.25 / 0.5 / 0.75 / 1 / 1.4rem. Las rejillas de tarjetas usan `auto-fill` con mínimos de 15-18rem y separación de 0.75-0.85rem.

Responsivo por cortes en rem: 40rem (celular), 48rem, 60-62rem (dos columnas con lateral de 19rem o temario de 17.5rem). Por debajo de 40rem la navegación principal pasa a una barra inferior fija con icono y etiqueta (50px de alto, con `safe-area-inset-bottom`) y la página reserva 5rem abajo.

**The Toque De 44 Rule.** En el celular, toda acción de una superficie de operación mide al menos 44px de alto; las acciones de una fila se reparten en una sola línea de anchos iguales.

**The Hoy Primero Rule.** En las superficies de operación, la acción inmediata (la tarjeta de marca) ocupa la primera pantalla del celular, y lo que ya muestra no se repite debajo.

**The Catálogo Es Un Horario Rule.** El catálogo se ordena por cuándo empieza, no por vitrina: «Para ti» arriba, luego «En los próximos 7 días» y «Más adelante» por fecha de inicio, y lo que ya está en curso plegado al final. El área es un filtro (chips con contador), no una sección; la búsqueda por nombre aparta «Para ti» y abre lo en curso. En el celular, las filas son compactas: sin portada ni frase, solo qué empieza y cuándo.

## Elevation & Depth

Sistema casi plano: las tarjetas descansan con una sombra de un píxel y la profundidad la dan la línea y el escalón de superficies (s1 → s2 → s3). La sombra grande solo aparece como respuesta (hover de tarjeta enlazada, menús, cajones, toasts) o bajo la tarjeta de marca, teñida de su propio color. El cielo de estrellas es el plano más hondo.

### Shadow Vocabulary
- **Reposo** (`--shadow-xs`: Noche `0 1px 2px rgba(0,0,0,.3)`; Claro `0 1px 2px rgba(60,52,140,.06)`): tarjetas, listas, datos clave, segmento activo.
- **Tarjeta con tinte** (`--card-shadow`: Noche `0 1px 2px rgba(0,0,0,.3), 0 8px 22px -10px rgba(0,0,0,.6)`; Claro con violeta al 18 %): barra de filtros y listas.
- **Flotante** (`--shadow`: Noche `0 14px 38px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.3)`; Claro en violeta): menú de usuario, cajón, toast, hover de tarjeta enlazada, texto de la sala de espera.
- **Halo de marca** (`0 18px 44px -18px` con hero-b al 60 %): bajo la tarjeta degradada.

### Capas
`--z-cielo` 0 (constelaciones), `--z-page` 1, `--z-barra` 10, `--z-top` 20, `--z-menu` 40, `--z-toast` 50, `--z-tip` 60, `--z-modal` 70. Un `z-index` nuevo toma uno de estos nombres.

### Named Rules
**The Sin Franjas Rule.** (13-11-2026) Nada de bordes laterales de color en tarjetas, pasos, avisos ni filas: el contenedor lleva borde de 1px parejo. La categoría se dice con texto, con un punto o con una insignia, no con una franja.

**The Plano Por Defecto Rule.** En reposo, una tarjeta no flota; sube 2px con la sombra flotante solo al pasar el cursor si es un enlace.

## Shapes

Esquinas suaves y escalonadas (`--radio-*`): 4px para código y teclas, 6px (`--radio-s`) para elementos de navegación y segmentos del selector, 7px para botones y campos, 10px (`--radio-m`) para tarjetas pequeñas y botones grandes de la tarjeta de marca, 14px (`--radio-l`) para tarjetas, listas y el cierre de curso, 20px (`--radio-xl`) para la tarjeta de marca, la sala de espera y vacíos destacados, y píldora (`--radio-pill`) para chips, insignias y barras. Bordes de 1px con la línea translúcida, iguales en los cuatro lados. Puntos de 9px y barras segmentadas de 5px llevan el color de área en la agenda; en el catálogo, cuadritos de 0.55rem con esquina de 2px.

La forma propia del producto es la estrella: círculos pequeños (polvo de 0.7-1.1, estrellas mayores, astros de 4.2) unidos por trazos de 1-1.3px con punta redonda. Encendida es un disco oro lleno; pendiente es un anillo violeta sin relleno.

## Components

### Buttons
- **Shape:** esquina suave (7px); 10px dentro de la tarjeta de marca.
- **Primary:** violeta con on-accent encima (Noche: lavanda con tinta oscura; Claro: violeta con blanco), 650, 0.9rem, relleno 0.42rem 0.85rem; icono SVG en línea con separación de 0.4rem.
- **Hover / Focus:** `filter: brightness(1.08)`; foco global de 2px violeta con separación de 2px; deshabilitado al 45 %.
- **Ghost:** transparente con línea fuerte y tinta; hover a surface-2. Es la acción secundaria por defecto en filas.
- **Gold:** oro con on-gold, reservado a acciones de logro.
- **Small:** 0.28rem 0.6rem, 0.83rem; en el celular de una superficie de operación crece a 44px de alto.
- **Hero:** blanco con texto hero-a, 750, mínimo 44px, 10px de esquina, ancho completo en el celular; el fantasma de la tarjeta es blanco al 12 % con línea al 35 %.

### Chips
- **Style:** píldora, línea fuerte, texto gris lavanda, 0.82rem; en el catálogo, 32px de alto con cuadrito de área y contador `--t-xs` tabular.
- **State:** activo con tinte violeta, borde y texto violeta, 600; dentro de `data-k` toma el color del tipo. En el celular, la fila de chips de área se desliza en horizontal con desvanecido al final.

### Badges
- **Style:** píldora `--t-xs`/600 sobre surface-3; variantes por estado (ok, warn, bad, info), acento, oro, fase (`.ph`) y tipo (`.k`).
- **Honestidad de estado:** «propuesto» va en acento y «por confirmar» en aviso, para que lo no confirmado se vea distinto.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** surface-1 con línea fina en los cuatro lados.
- **Shadow Strategy:** reposo; flotante en hover si es enlace (ver Elevation & Depth).
- **Internal Padding:** 0.9rem 1rem.
- **Listas:** mismo contenedor con filas divididas por línea; fila de 0.65rem 0.9rem.

### Inputs / Fields
- **Style:** surface-1, línea fuerte, 7px, 0.92rem en escritorio y 16px en el celular, relleno 0.5rem 0.65rem; etiqueta de 0.83rem/550 en gris lavanda encima.
- **Focus:** borde violeta y anillo de tinte violeta de 3px; sin contorno nativo.
- **Búsqueda del catálogo:** caja de 9px sobre `--bg` con icono dentro, 36px (44px en el celular), el anillo de foco en `:focus-within`; el botón nativo de borrar se redibuja como una X en gris lavanda.

### Navigation
- **Escritorio:** barra superior fija de 52px, marca con estrella SVG dorada, enlaces de 0.9rem en gris lavanda con icono de color de categoría; activo en tinte violeta y 600.
- **Celular:** barra inferior fija de iconos de 20px con etiqueta de `--t-xs`.
- **Tabs:** subrayado de 2px; activa en violeta con contador en tinte violeta.
- **Selector de tema:** dentro del menú de usuario, etiqueta «Tema» y un segmento de tres botones de igual ancho (Noche con luna, Claro con sol, Sistema con monitor) sobre pista surface-2 de 8px; el activo (`aria-pressed`) en surface-1, texto violeta y sombra de reposo. El mismo patrón de segmento sirve para «Tarjetas / Línea de tiempo» en el catálogo.

### Empty / Loading / Error
- **Vacío:** caja de línea discontinua, 14px, icono en círculo de 42px sobre surface-2, título en tinta y texto de 0.9rem.
- **Error:** la misma caja con icono en tinte de error y botón fantasma pequeño «Reintentar».
- **Cargando:** barras de esqueleto con brillo deslizante (1.3s).
- **Avisos y confirmaciones:** `toast()` para lo que no pide respuesta; `useDialog()` (alert, confirm, prompt sobre el `Modal` del sistema) para lo que sí.

### Movimiento
Una sola gramática para todo el producto, con los tokens `--dur-1` 120ms, `--dur-2` 220ms, `--dur-3` 480ms, `--dur-astro` 2400ms, `--ease-sale` `cubic-bezier(.16, 1, .3, 1)` (salida exponencial; `expo.out` en GSAP) y `--ease-suave` `cubic-bezier(.45, 0, .55, 1)`.
- **CSS** para estados (color, fondo, borde, sombra, elevación de 2px en ~150ms), toasts, esqueletos y el latido del punto «En vivo» (1.6s).
- **GSAP** (`web/src/lib/movimiento.ts`) solo para los momentos de estrellas. No va en el arranque de ninguna página: `cargarGsap()` lo importa con `import()` dinámico cuando el navegador queda libre (`requestIdleCallback`, tope de 600ms) y no lo carga nunca con `prefers-reduced-motion: reduce`. `dibujarConstelacion()` reescribe los trazos `.traza` uno tras otro y hace aparecer las estrellas con escala desde 0.4; `titilar()` baja y sube la opacidad de estrellas sueltas en ciclos de 2-4.4s.

**The Visible Sin Movimiento Rule.** Todo lo que se anima parte de un estado ya visible y completo: el SVG se sirve dibujado y GSAP solo lo «escribe de nuevo». Si GSAP no llega, o la persona pidió menos movimiento, la pantalla está entera igual.

**The Un Momento Por Pantalla Rule.** Cada pantalla tiene como mucho un movimiento autoral, y es de estrellas (cielo del login, constelaciones de la sala de espera, constelación de cierre). Nada de efectos sueltos de entrada en tarjetas, listas o botones.

### Sala de espera del LIVE
El momento en que el alumno espera a que empiece la clase (`components/sala-espera.tsx`). Un cielo propio en SVG en línea (`cielo()` de `lib/constelacion.ts`, semilla fija: 70 estrellas, 3 constelaciones, 720×420) llena una caja de esquina 20px y mínimo `min(70vh, 34rem)` sobre `--bg2` con un resplandor radial de hero-a al 22 % desde arriba. El texto va encima en una tarjeta translúcida (surface-1 al 82 %, desenfoque de 6px, sombra flotante). Con movimiento permitido, GSAP dibuja las constelaciones y hace titilar despacio las estrellas mayores; sin JS el cielo ya se ve.

### Cierre de curso
Sustituye al anillo de avance cuando las clases de un curso ya pasaron, para que un curso terminado no se lea como deuda («0 % · Sin empezar») (`components/cierre-curso.tsx`). Una constelación de 280×72 en arco suave: **una estrella por sesión**, encendida (disco oro, 4.2) si el alumno completó sus pasos, anillo violeta sin relleno (3.4) si está pendiente; un trazo une todas, porque el curso sí ocurrió, y un polvo fijo de 14 puntos evita que una o dos sesiones queden como un punto suelto. El SVG lleva `role="img"` con «N de M sesiones completadas». Al lado, título «Completaste el curso» o «El curso terminó», la fecha de la última clase y las acciones «Ver certificado» y «Repasar» (fantasma si hay certificado). Contenedor surface-1, 14px, máximo 46rem; en el celular apila y las acciones crecen a 44px.

### Cielo del login
El login es la única pantalla con el cielo de fondo a pantalla completa (`.cielo`, fijo en `--z-cielo`, opacidad `--cielo-op`: 1 en Noche, 0.55 en Claro). Estrellas en violeta, oro y teal; trazos de constelación de 1px. En el resto del producto el mismo nodo se queda montado con opacidad 0 y la página va sobre papel liso.

### Tarjeta de marca (hero card)
La acción principal de la pantalla: degradado hero-a → hero-b (la agenda a 135°, dos paradas; «Ahora» y la bienvenida a 118° con hero-c), radio de 20px, texto blanco con secundarios al 82-88 %, halo de marca. En la agenda reparte una columna de hora (display tabular, «hasta» y duración) y otra de qué (título, grupo · sesión, cuenta regresiva), con el botón blanco «Entrar a la mesa» y fantasmas blancos. En vivo, un punto blanco con latido (1.6s, `--ease-sale`) que se apaga con `prefers-reduced-motion`. La selección de texto dentro va en blanco al 30 %.

### Catálogo
`routes/catalogo/`: cabecera, una barra de filtros (búsqueda, segmento «Tarjetas / Línea de tiempo», chips de área con contador) y grupos por fecha de inicio con título 1.08rem/700 y subtítulo gris. «Para ti» va sobre tinte violeta; «En curso» es un `details` plegado con «Ver / Ocultar» en violeta. La vista de línea de tiempo usa la cinta de 8 semanas de los gráficos. En el celular, tarjetas sin portada ni frase y separación de 0.5rem.

### Portada de curso y tarjeta de la próxima clase (11-2026)
Cada curso tiene una portada dibujada en el navegador (`components/portada.tsx`): fondo `--idc-deep`, un motivo por área (red de agentes, círculos y trazo de diseño, barras de datos, panal de seguridad, lista con escaneo de QA, notas de Event Storming, contenedores de infraestructura) y el glifo del curso en una moneda clara a la derecha; la semilla es el nombre del curso. Es arte: igual en los dos temas, sin texto salvo el número de la sesión en las miniaturas. En Inicio, la tarjeta de acción («Tu próxima clase») toma el color y la portada del curso en lugar del degradado de marca, con botón blanco «Entrar»; sigue siendo una sola por pantalla.

### Gráficos del portal del alumno
`components/graficos.tsx`, con el método del skill dataviz: anillos dobles por curso (sesiones en `--idc`, tareas en oro) en múltiplos pequeños con su leyenda en texto; cinta de 8 semanas tipo Gantt (un punto por sesión, hoy en oro, puntos huecos = ya pasó) con tooltip por foco y por toque y su lista de fechas; escalera de cursos terminados (sólida hasta hoy, discontinua lo inscrito que termina después). Rejilla de 1 px, cifras tabulares solo en ejes y listas.

### Habilidad (hexágono de insignia)
Lo que el alumno va ganando tiene una sola forma en todo el producto: un hexágono (`components/habilidad.tsx`, `<Hex>`). Cada clase es una habilidad con su insignia Open Badges; el curso completo da el certificado (el mismo hexágono con el icono de premio). Tres estados y nada más:
- **Ganada:** oro lleno con visto (o la imagen real de la insignia en Logros y en la clase).
- **En camino:** violeta, la primera clase sin insignia; muestra su número.
- **Por ganar:** contorno punteado en línea fuerte, número en gris.

Se usa en la ruta del inicio («2 de 3 habilidades · certificado al completar las 3»), en la tarjeta «La habilidad que ganas en esta clase» y en Logros (una ruta por curso: clases → certificado, con lo que te falta y «Compartir» plegado).

### Fila de grupo (agenda)
Columna fija de fecha (día en 1.15rem/750 en minúsculas, hora en 0.84rem gris, tabular; 5.6rem, 4.6rem en el celular), nombre con punto de área, línea de sesión, barra segmentada de avance (sesión hecha en color de área, siguiente al 40 %, resto surface-3) y acciones fantasma pequeñas. La fila de hoy lleva tinte oro con anillo interior de 1px en oro y la fecha en oro.

## Do's and Don'ts

### Do:
- **Do** diseñar y revisar primero en Noche y luego en Claro; definir todo semántico nuevo en los tres bloques de `tokens.css`.
- **Do** consumir solo semánticos y escalas (`--accent`, `--s1`, `--t-xs`, `--esp-3`, `--radio-l`, `--z-menu`, `--dur-2`), nunca primitivos ni hex sueltos.
- **Do** usar violeta para cada acción que avanza y reservar el oro para logros y para lo próximo (una fila de hoy, una insignia, una estrella encendida).
- **Do** usar las estrellas como el lenguaje del producto: cielo del login, sala de espera del LIVE, una estrella por sesión en el cierre de curso.
- **Do** limitar cada pantalla a un momento de movimiento autoral, cargado con `conGsap()` y partiendo de un estado visible.
- **Do** mantener el texto en 12 px o más (`--t-xs`) y los campos a 16px en el celular.
- **Do** ordenar el catálogo como un horario: por fecha de inicio, con el área como filtro y búsqueda por nombre.
- **Do** teñir por `data-ph`, `data-k` o `data-area` y consumir `var(--ph)`, `var(--k)`, `var(--ar)`.
- **Do** escribir horas, fechas y contadores con cifras tabulares y en formato de 12 h («7:30 p. m.»).
- **Do** dar 44px de alto a las acciones táctiles de una superficie de operación en el celular.
- **Do** usar la tarjeta de marca una sola vez por pantalla, para la acción principal, con botón blanco y texto hero-a.
- **Do** usar los componentes compartidos (Tabs, Empty, ErrorState, Loading, Chip, Status, Copy) y los iconos SVG en línea de trazo 1.75.
- **Do** usar `useDialog()` y `toast()` en lugar de diálogos nativos.
- **Do** mostrar lo ganado con el hexágono de habilidad y sus tres estados; el oro es lo ganado, el violeta la clase en la que estás.
- **Do** escribir los pasos de una clase como una sola lista numerada; la fase del ciclo no parte la lista en secciones de color.

### Don't:
- **Don't** poner bordes laterales de color (`border-left` de 2px o más en color) en tarjetas, pasos, avisos ni filas.
- **Don't** usar texto degradado (`background-clip: text`).
- **Don't** usar `window.alert`, `window.confirm` ni `window.prompt`.
- **Don't** meter GSAP en el arranque de una página ni animar con él si `prefers-reduced-motion: reduce`.
- **Don't** sumar efectos de entrada sueltos (tarjetas que suben, listas en cascada); el movimiento autoral es uno por pantalla y es de estrellas.
- **Don't** poner texto por debajo de 12 px, ni siquiera en ejes, contadores o insignias.
- **Don't** pintar acciones primarias en oro ni usar el naranja de aviso como color de área.
- **Don't** reutilizar el violeta de acento como color de un área que no sea agéntica.
- **Don't** apilar sombras flotantes en tarjetas en reposo.
- **Don't** poner el cielo de fondo a pantalla completa fuera del login; las demás estrellas viven dentro de su componente (sala de espera, cierre).
- **Don't** mostrar más de un botón de compartir por insignia: LinkedIn, PDF, imagen y Open Badges van plegados en «Compartir».
- **Don't** usar verde para lo ganado: el verde es «hecho» (pasos), el oro es «ganado» (insignias y certificados).
