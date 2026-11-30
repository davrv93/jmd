# Plan de trabajo: funciones «Pro» propias para nuestro Canvix

**Versión 2 · 27-11-2026.** Instancia: jmd-learn.online/canvix. Es un fork de mir-ashiq/canvix v0.31.0 (SHA `5f39489`), hecho con Next.js 16, Konva, Postgres 17 y Prisma.

## Objetivo y alcance

- **Objetivo:** dar a nuestro Canvix alternativas propias, hechas con tecnología abierta, a las funciones de pago de Canva. Corren **primero en el navegador del alumno** (y, como respaldo, en nuestro servidor), sin licencias por usuario, y con la IA que ya tenemos: DeepSeek para texto y Gemini para la visión.
- **Para alumnos (desde el 27-11-2026):** Canvix se empaqueta para los alumnos. Lo instalan en su PC (sobre todo Windows) o lo usan por la web. El mismo código sirve para las dos formas: los modelos de imagen corren en el navegador con onnxruntime-web (WebGPU si hay; si no, WASM con SIMD e hilos), así que la web no carga nuestro servidor y la versión de escritorio funciona sin internet.
- **Regla de trabajo:** primero en modo local (la Mac M4 Pro, con Canvix y los servicios en Docker). Producción solo cuando la función pase sus pruebas y quepa en el servidor.
- **Fuera de alcance (v1):**
  - el planificador de redes sociales, que necesita las API de Meta y TikTok;
  - la generación de video y de música;
  - FLUX Fill: su licencia [dev] es no comercial y el modelo necesita GPU.
- **Restricciones:**
  - El servidor de producción (3.151.56.55) tiene 2 vCPU, 7,7 GB de RAM (unos 4,3 GB libres), no tiene GPU y comparte espacio con el LMS y unos 100 contenedores.
  - Cada servicio nuevo de IA lleva un límite de memoria y una cola de trabajos, y nunca se ejecuta durante las clases.
  - No se publica nada entre la puesta de sol del viernes y la del sábado.
  - **PC del alumno (meta):** unos 4 GB de RAM y ~1 GB de VRAM, a menudo gráficos integrados, Windows. Manda el rendimiento: solo modelos destilados y cuantizados.
  - **Presupuesto por modelo (en el navegador):** descarga ≤ ~50 MB (tope duro 100 MB); RAM extra pico ≤ ~300 MB; ≤ ~5 s por operación de 1024 px en un portátil débil de 4 núcleos por WASM. Un solo modelo en memoria a la vez: se carga al primer uso del botón, se guarda en caché (HTTP o IndexedDB) y se libera al terminar o tras un rato sin uso. Se trabaja en mosaicos o con un lado máximo de 1024 px, con barra de progreso y degradación elegante (entrada más pequeña y luego WASM) en equipos débiles.
  - **Medición de referencia:** en la Mac, solo WASM con WebGPU apagado (aproxima un equipo modesto) y otra corrida con la CPU frenada 4× (Playwright/CDP). No se puede probar Windows real aquí (ver riesgos de la etapa 5).
  - **App de escritorio (meta):** ≤ ~1,2 GB de RAM entre la app y la vista del navegador; sin Docker en la PC del alumno (WSL2 pesa demasiado).

## Lo que Canvix ya trae (revisado en el código el 27-11 y **probado en local el 27-11**)

Evidencia: `pruebas/matriz.mjs` (sin ventanas) → `pruebas/capturas/matriz-informe.json` y capturas `pruebas/capturas/matriz-*.png`. Canvix local sin claves de IA (como un alumno sin proveedor).

| Función de Canva | En Canvix v0.31 | Resultado en local (27-11) | Evidencia | Acción |
|---|---|---|---|---|
| Quitafondos | Sí, con @imgly en el navegador (licencia **AGPL-3.0**) | **Funciona, pero baja 92,7 MB de staticimgly.com** (29 peticiones a un tercero) y tarda 20–26 s la 1.ª vez en 512 px. El motor «Provider» no tiene proveedor | `matriz-quitafondos-*.png`; red registrada por fase | **Nuestro módulo en el navegador con u2netp (4,4 MB, 0,25 s)** — E0-A4 ya lo prueba; E1-A1 lo conecta |
| Capas mágicas (Magic Layers) | Sí | No se probó en local (sin claves); en producción pasó `prueba-ia.mjs` con Gemini | — | Mantener |
| Escritura y traducción mágicas | Sí | No se probó en local (sin claves); en producción activo con DeepSeek | — | Mantener |
| Redimensionamiento mágico | Sí, local | **Parcial.** «Crear copias» funciona (2 copias: 1080×1920 y 1280×720). «Cambiar este diseño» cambia el lienzo, pero **no se guarda**: el PUT de `Editor.tsx` solo envía `name` y `pages`, sin `width/height`; el servidor sigue en 1080×1080 con los elementos reacomodados | `matriz-redimensionar*.png` | Arreglo pequeño en el fork (enviar y aceptar `width/height`) |
| Kit de marca | Sí | **Funciona.** Kit guardado en el servidor (PUT 200), sigue tras recargar, «Apply brand style to page» aplica. Pide el nombre con `window.prompt` (diálogo nativo) y el panel está en inglés | `matriz-kit-de-marca.png` | Ampliar con tokens JSON/CSS (E3-A3); traducir el panel |
| Animación mágica | Sí | **Funciona.** 3/3 elementos animados («rise», «pan») y transición de página «fade», todo local | `matriz-animacion-magica.png` | Mantener |
| Beat Sync | Sí (análisis de pulsos) | **Funciona.** WAV generado a 120 BPM → detecta **120,2 BPM** y 17 pulsos; el texto queda con pulso 0,6 | `matriz-beat-sync.png` | Mantener |
| Borrador mágico | Por texto: espacio de IA `imageEdit`. Pincel: relleno por difusión en el navegador | **No funciona.** Por texto: necesita proveedor (503, «no disponible»). Pincel: el diálogo se queda en «Decoding image…» (lienzos de 300×150, sin imagen) y «Erase painted area» no hace nada: falla de v0.31 | `matriz-borrador-*.png` | **MI-GAN en el navegador** (E2-A1) |
| Mejorar resolución | «Upscale» (proveedor o Lanczos local) y «Enhance» (proveedor) | **Upscale funciona solo con Lanczos local** (320×240 → 640×480, sin detalle nuevo). «Enhance image» necesita proveedor | `matriz-mejorar-*.png` | **Real-ESRGAN compacto** (`realesr-general-x4v3`, 4,65 MB) |
| Captura mágica | No | No hay | — | **MobileSAM** (EdgeSAM descartado: licencia no comercial) |
| Expansión mágica | No | No hay | — | **MI-GAN** sobre el lienzo ampliado |
| OCR (texto de una imagen) | No | No hay | — | **PP-OCRv5 mobile** (RapidOCR) o tesseract.js |
| Creación masiva (CSV) | Sí: botón «CSV» en las plantillas con campos del inicio + API `templates/[slug]/fill` | **Funciona.** 12 plantillas con campos en el inicio; 50 filas → **50 diseños en 0,2 s** (201). API: `{values}` → 200 con las marcas sustituidas; CSV de 3 filas con `?persist=1` → 201. Tope 100 filas; sin ZIP. Borrar 50 seguidos choca con el límite de peticiones (429) | `matriz-csv-masivo.png` | Añadir descarga en ZIP y CSV en el editor (E1-A2) |
| Fuente propia (subir TTF/OTF) | Sí | **Parcial.** Sube y guarda (201, texto con «Geist-Regular»), pero el lienzo **no la dibuja hasta reabrir el selector de fuentes**, y **otro visitante nunca la ve** (`GET /api/fonts/custom` solo lista las del dueño) | `matriz-fuente-propia*.png`, `matriz-enlace-otro-visitante.png` | Arreglo en el fork: registrar al subir y servir las fuentes del diseño |
| Mockups | No | No hay | — | **Canvas o Three.js** con perspectiva |
| Código interactivo (Canva Code) | No (el embed es solo una tarjeta) | No hay | — | **DeepSeek + iframe aislado** |
| Voz IA | No hay texto a voz (ningún espacio de IA de voz) | **No existe.** Y «Record voiceover» **está bloqueado**: la cabecera `Permissions-Policy: microphone=()` de `next.config.ts` prohíbe el micrófono en toda la app | `matriz-voz-ia.png` + consola | **Piper** (voces «medium»/«low») y permitir `microphone=(self)` |
| Exportar PDF CMYK | No | No hay | — | **Ghostscript** en el servidor |

Otros hallazgos: el editor pide sus fuentes a **Google Fonts** (29 peticiones; no funciona sin internet en el paquete de escritorio) y la interfaz de las herramientas de imagen sigue en inglés (no la cubre `canvix-es.patch`).

## Referencias consultadas

- Lista de funciones de Canva Pro y de las tecnologías candidatas que compartió el usuario el 27-11-2026.
- Código de Canvix v0.31.0 (en el scratchpad, `canvix-src/`):
  - `src/lib/ai/provider.ts` (espacios de IA);
  - `src/components/editor/ImageAI.tsx` (quitafondos y borrador);
  - `src/app/api/templates/[slug]/fill`;
  - `src/lib/assets/sfx-pack.ts`.
- Despliegue actual: `~/Documents/jmd/canvix-jmd/` (`desplegar.sh`, `configurar-ia.sh`, parches).
- Licencias:
  - LaMa (Apache-2.0), SAM 2 (Apache-2.0), BiRefNet (MIT), Real-ESRGAN (BSD-3), PaddleOCR (Apache-2.0), rembg (MIT), Papa Parse (MIT), tesseract.js (Apache-2.0), Piper (MIT);
  - FLUX.1 Fill [dev] es **no comercial**, por eso queda fuera de la v1.
- Servicio de recorte propio ya en producción: `jmd-learn.online/recorte/` (memoria «Recorte con IA»).

## Etapas y actividades

Estados posibles: ⬜ pendiente · 🔄 en curso · ✅ hecha · ❌ rechazada · ⏸️ bloqueada

### Etapa 0: Laboratorio local

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E0-A1 | Levantar Canvix v0.31.0 en la Mac con nuestros parches (subruta, español, ajustes) y Postgres en Docker | `localhost:3000/canvix` | Abre, crea un diseño y guarda, en español | — | ✅ 27-11 | Fork git local en `fork/` (rama `upstream` = v0.31.0 intacto, etiqueta `v0.31.0-upstream`; rama `jmd` = 3 commits, uno por parche, `git apply --check` limpio). Postgres 17 en `canvix-local-db` (127.0.0.1:55432, volumen `canvix-local-pgdata`, 13 migraciones). `next build` + `next start` (standalone, Node 22.23.1, compila en ~15 s); se maneja con `./laboratorio.sh db|build|start|dev|stop|status`. `/canvix/api/health` 200 con 172 plantillas; `base.mjs` crea y guarda en español |
| E0-A2 | Arnés de pruebas sin ventana (headless shell) con la prueba base: crear, subir imagen y compartir | `pruebas/base.mjs` | 0 errores de consola y el diseño se ve desde otro navegador | E0-A1 | ✅ 27-11 | `pruebas/base.mjs` + `pruebas/lib.mjs`: 13/13 OK en ~11 s. Diseño anónimo → título → PNG generado (640×480) → guardar → enlace → contexto nuevo: Konva pinta el texto y la imagen decodificada (píxel central = rojo 230,57,70 del PNG). 0 errores de consola/red. Hallazgo: el editor pide fuentes a **Google Fonts** (29 peticiones a fonts.googleapis/gstatic). Capturas `pruebas/capturas/base-0*.png` |
| E0-A3 | Matriz de funciones verificada, ejecutando cada función existente | Tabla de arriba con «Verificar» resuelto | Cada fila marcada sí/no con evidencia | E0-A2 | ✅ 27-11 | `pruebas/matriz.mjs` ejecuta 13 pasos sin ventanas. **Funcionan:** kit de marca, animación mágica, Beat Sync (120,2 BPM con un WAV de 120), creación masiva CSV (50 diseños en 0,2 s), API de relleno, copias de tamaño, Upscale con Lanczos. **Parciales:** redimensionar en el sitio (no guarda `width/height`), fuente propia (no se dibuja hasta reabrir el selector; el visitante no la recibe). **No funcionan:** borrador por pincel (se queda en «Decoding image…»), borrador por texto y «Enhance» (sin proveedor), grabar voz (bloqueada por `Permissions-Policy`); no hay texto a voz. Quitafondos de @imgly: funciona pero baja 92,7 MB de staticimgly.com. Evidencia en `pruebas/capturas/matriz-*` |
| E0-A4 | Diseñar la IA local: **en el navegador primero** (onnxruntime-web) y un respaldo único en el servidor (Node + onnxruntime-node) con cola, límites y una ruta por modelo | `ia-navegador/` + `ia-local/` + `ia-local/API.md` | Contrato documentado (imagen/máscara → PNG) y quitafondos de punta a punta | E0-A3 | ✅ 27-11 | **Quitafondos de punta a punta en el navegador** (`ia-navegador/`: Worker + caché + un solo modelo + liberación): u2netp 4,4 MB, 16,6 MB de descarga total, 1024 px en ~0,26 s (WASM 4 hilos), ~0,87 s (1 hilo) y ~3,8 s en núcleos de eficiencia con 1 hilo; IoU 0,976/0,993 frente a IS-Net; 2.ª visita sin red. **RAM extra pico 366–466 MB: por encima de la meta de 300 MB** (ver API.md §7). IS-Net int8 descartado para alumnos (1–1,4 GB, 7–37 s). Respaldo Node (`ia-local/nodo/`, mismo núcleo): 21/21 pruebas, u2netp 184 ms a 1024 px, cola 1 por familia + 503 + 504, otras 5 rutas en 501 documentado; Dockerfile linux/amd64 sin construir. Prototipo Python/rembg solo como referencia (comparación de 6 modelos fp32/int8 en `ia-local/pruebas/salidas/`) |

### Etapa 1: Ganancias rápidas (sin modelos pesados)

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E1-A1 | Quitafondos propio **en el navegador**: el motor «This device» de Canvix usa nuestro módulo onnxruntime-web con u2netp (4,4 MB) en vez de @imgly/staticimgly (93 MB de un tercero) | Parche + módulo `ia-navegador/` | Recorte en menos de 3 s (512 px), ninguna petición a staticimgly.com y modelo servido desde `/canvix/modelos/` | E0-A4 | ⬜ | |
| E1-A2 | Creación masiva: subir un CSV y generar N diseños desde una plantilla con `{{variables}}` | Panel «Creación masiva» | 50 filas → 50 diseños en menos de 30 s y descarga en ZIP | E0-A2 | ⬜ | |
| E1-A3 | OCR: «Texto de la imagen → capas de texto» sin IA externa | Botón + servicio | Más del 90 % de los caracteres bien en un cartel de prueba en español | E0-A4 | ⬜ | |
| E1-A4 | Mockups: el diseño sobre una polera, una taza, un celular o una caja | Panel «Mockups» con 4 modelos | Deformación con perspectiva correcta y exportación PNG | E0-A2 | ⬜ | |

### Etapa 2: IA de imagen local

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E2-A1 | Borrador mágico con **MI-GAN 512** (28 MB, MIT; LaMa int8 solo si cabe) **en el navegador**: se pinta una máscara y desaparece el objeto (reemplaza el pincel roto de v0.31) | Módulo en `ia-navegador/` + ruta `/borrar` de respaldo | 512 px en menos de 4 s en WASM, RAM extra ≤ 300 MB y sin bordes visibles en 5 casos | E0-A4 | ⬜ | |
| E2-A2 | Captura mágica con **MobileSAM** (Apache-2.0; EdgeSAM descartado por licencia no comercial) en el navegador: clic en un objeto → queda como capa aparte | Botón «Captura mágica» | Máscara correcta (IoU > 0,85) en 5 casos y menos de 3 s por imagen | E0-A4 | ⬜ | |
| E2-A3 | Expansión mágica: agrandar el lienzo y rellenar con MI-GAN | Botón «Expandir» | Fondos tipo textura sin costuras visibles | E2-A1 | ⬜ | |
| E2-A4 | Mejorar resolución con **Real-ESRGAN compacto `realesr-general-x4v3`** (4,65 MB, BSD-3) en el navegador, por mosaicos | Botón «Mejorar calidad» | x2 de 512 px en menos de 5 s en WASM y nitidez visiblemente mejor | E0-A4 | ⬜ | |

### Etapa 3: Productividad e interactivos

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E3-A1 | «Código mágico»: DeepSeek genera HTML/JS (calculadora, quiz, minijuego) y se incrusta en un iframe aislado | Nuevo elemento «interactivo» | Se ejecuta aislado (sin acceso al editor) y funciona en la vista previa y el enlace compartido | E0-A2 | ⬜ | |
| E3-A2 | Voz IA: texto → audio con Piper (voces «medium»/«low» en español, ONNX) y permitir el micrófono (`microphone=(self)`) | Botón en el panel de Audio | Voz natural, menos de 2 s por frase y el audio queda como elemento | E0-A4 | ⬜ | |
| E3-A3 | Kit de marca ampliado: exportar e importar tokens JSON/CSS | Exportar/Importar | Ida y vuelta sin pérdida | E0-A3 | ⬜ | |
| E3-A4 | Exportar PDF para imprenta en CMYK (Ghostscript) | Opción «PDF imprenta» | El PDF sale en CMYK y la imprenta lo acepta (revisión con `gs`) | E0-A2 | ⬜ | |

### Etapa 4: Paso a producción

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E4-A1 | Presupuesto de recursos: medir RAM y CPU de cada modelo y decidir qué va al servidor y qué al navegador | Tabla de consumo | El total cabe en unos 2 GB extra con la cola activa | E1–E3 | ⬜ | |
| E4-A2 | Desplegar `ia-local` con límites, cola y horario (sin trabajos pesados en clase) | Contenedor + `desplegar.sh` | El LMS no se degrada (latencia /api/health estable) | E4-A1 | ⬜ | |
| E4-A3 | Pruebas en producción y limpieza de datos de prueba | Informe | Todas las funciones pasan sin ventanas y los datos de prueba se borran | E4-A2 | ⬜ | |
| E4-A4 | Material del curso JMCanvix: guía de cada función | Escenas o guía | Cada función con un ejemplo paso a paso | E4-A3 | ⬜ | |

### Etapa 5: Empaquetado para alumnos

| ID | Actividad | Entregable | Criterio de aceptación | Depende de | Estado | Verificación |
|---|---|---|---|---|---|---|
| E5-A1 | Elegir el envoltorio de escritorio para Windows de 4 GB: Tauri 2 (WebView2 del sistema + Node como sidecar) vs Electron vs paquete Node portátil que abre el navegador del sistema | Informe con medidas | Instalador y RAM medidos en las tres opciones; se elige la más liviana que cumpla | E1 | ⬜ | |
| E5-A2 | Base de datos sin Docker: **PGlite** (Postgres embebido en WASM, con adaptador de Prisma) frente a un Postgres pequeño empaquetado; revisar los medios guardados como `bytea` | Prototipo + informe | Crear, guardar y reabrir diseños con imágenes y audio sin Postgres externo | E5-A1 | ⬜ | |
| E5-A3 | Instalador de Windows con tamaño meta (sin modelos: ≤ ~120 MB; los modelos se bajan al primer uso) | `.exe`/`.msi` | Instala sin permisos de administrador y arranca sin internet | E5-A2 | ⬜ | |
| E5-A4 | RAM de toda la app en reposo y en uso (app + vista del navegador, con un modelo activo) | Tabla de consumo | ≤ ~1,2 GB en uso; en reposo lo mínimo posible | E5-A3 | ⬜ | |
| E5-A5 | Modo web en nuestro servidor con los mismos modelos en el navegador (el servidor solo sirve archivos y guarda diseños) | Despliegue | Las funciones de imagen no consumen CPU del servidor; `ia-local` solo atiende a los equipos sin capacidad | E5-A4 | ⬜ | |

**Recomendación inicial para E5-A1 (27-11-2026, sin medir aún en Windows):** un **paquete Node portátil** (Node 22 + el árbol standalone de Next, 136 MB sin comprimir, 45 MB en gzip) que arranca el servidor en `127.0.0.1` y abre **Microsoft Edge en modo app** (`msedge --app=…`, ya viene en Windows 10/11; es Chromium, con WebGPU y WASM con hilos). No suma otro Chromium, así que es lo más liviano en RAM y en instalador. Si hace falta instalador con actualizaciones, bandeja e íconos, se envuelve después en **Tauri 2** (WebView2, que es el mismo motor de Edge, + Node como sidecar). **Electron queda descartado** para 4 GB: trae su propio Chromium (≈ +100 MB de instalador y +250–400 MB de RAM). Base de datos: **PGlite** con un adaptador de Prisma (Canvix ya usa adaptadores: `@prisma/adapter-pg`), guardando los medios en disco y no como `bytea` en memoria; si PGlite no aguanta, un Postgres portátil como proceso hijo. Medido hoy en la Mac (RSS, sin modelo de IA): servidor Next 165–185 MB + vista del editor ≈ 560 MB (navegador 97, página 300–315, GPU 109, red 42) ≈ **0,73 GB**; con u2netp activo, ≈ 1,2 GB, justo en la meta. Hay que quitar la dependencia de Google Fonts (servir las fuentes desde Canvix) para que funcione sin internet.

**Riesgo:** aquí no se puede probar en Windows real. **Mitigación:** el usuario lo prueba en una PC Windows real de 4 GB (o una VM con 4 GB) antes de entregarlo; el arnés de pruebas se ejecuta igual allí (mismo Node y Chrome sin ventana).

## Puntos de control

- **PC0** (fin de la etapa 0): Canvix local funcionando, matriz verificada y API de `ia-local` definida.
- **PC1** (fin de la etapa 1): funciones sin GPU listas en local.
- **PC2** (fin de la etapa 2): modelos de imagen locales medidos.
- **PC3** (fin de la etapa 3): interactivos, voz y exportaciones.
- **PC4:** producción.
- **PC5:** paquete de escritorio y modo web para alumnos.

En cada punto de control se copia este plan a `plan_de_trabajo_vN.md` y se etiqueta la imagen Docker (`canvix:pcN`). Si algo sale mal, se vuelve a la etiqueta anterior: `canvix:anterior` ya existe.

## Cambios y decisiones

- 27-11-2026: FLUX Fill queda fuera de la v1 por licencia no comercial y por necesitar GPU. La Edición mágica por texto se replantea en la v2 (opciones: un proveedor de pago o un modelo con licencia abierta).
- 27-11-2026: el quitafondos deja de depender de staticimgly.com y pasa a nuestro servicio de recorte, por privacidad y para no depender de un tercero. *(Superada el mismo día: ahora corre en el navegador con nuestro propio modelo; ver abajo.)*
- 27-11-2026: **el navegador primero y empaquetado para alumnos** (indicación del usuario). Los modelos de imagen corren en el navegador del alumno con onnxruntime-web; `ia-local` queda solo como respaldo opcional para equipos que no puedan (sin WebGPU y con WASM demasiado lento) y se hará en **Node + onnxruntime-node**, el mismo runtime que Canvix, para que el paquete de escritorio tenga un solo runtime. El prototipo en Python/rembg se conserva solo como referencia de calidad y de medición. Se añade la etapa 5 «Empaquetado» (Windows liviano, PGlite o Postgres pequeño, sin Docker) y un modo web en nuestro servidor con los mismos modelos en el navegador.
- 27-11-2026: **modelos ligeros por regla** (indicación del usuario, como en «H3 UltraLite»). Para cada función pesada se usa la versión destilada, «lite» o cuantizada que corra en CPU: IS-Net/BiRefNet-lite (u2netp de respaldo) para el fondo; MobileSAM, EdgeSAM o EfficientSAM-Ti para segmentar; MI-GAN o LaMa int8 para borrar y expandir (big-lama solo como referencia de calidad); Real-ESRGAN compacto `realesr-general-x4v3` para mejorar; PP-OCR mobile con RapidOCR para el OCR; voces Piper «medium» o «low» para la voz. Donde sea seguro se aplica cuantización int8 dinámica (`quantize_dynamic` de onnxruntime) y el modelo fp32 se conserva solo si el int8 se ve peor en 3 imágenes de prueba comparadas lado a lado. La tabla «Modelos ligeros» de `ia-local/API.md` registra, por endpoint, el modelo, su tamaño, licencia, tiempo en CPU y respaldo.

- 27-11-2026: **modelo de quitar fondo = u2netp fp32 con alfa endurecido (0,4–0,8)**. Pasa la comparación visual con IS-Net en persona y producto (IoU 0,977 y 0,993; con el endurecido el borde queda tan nítido como el de IS-Net) y en el logo es mejor que IS-Net, que borra el círculo verde. Pesa 4,4 MB. El int8 de u2netp rompe el resultado, así que queda en fp32. IS-Net int8 (43 MB, igual de bueno que su fp32) queda como «calidad alta» solo en el servidor o en PCs con ≥ 8 GB, porque en el navegador gasta 1–1,4 GB. BiRefNet-lite queda descartado: es 10 veces más lento y peor en la persona. Evidencia: `ia-local/pruebas/salidas/comparacion-fondo.png`, `zoom-bordes.png`, `zoom-endurecer.png` y `ia-local/API.md` §5.

## Verificación final

Pendiente.

## Historial de versiones

- v1 · 27-11-2026: plan inicial con la matriz de funciones existentes revisada en el código.
- v2 · 27-11-2026: etapa 0 hecha (PC0): laboratorio local, arnés, matriz probada, IA en el navegador primero, modelos ligeros y etapa 5 «Empaquetado» para alumnos.
