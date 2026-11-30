# IA local de Canvix JMD: contrato y modelos ligeros

**Versión 0.3 · 28-11-2026.** Etapa 0 del plan (`../plan_de_trabajo.md`, E0-A4) y la IA de imagen en el navegador de las etapas 1 y 2 (E1-A1, E1-A3, E2-A1, E2-A2, E2-A3, E2-A4), hecha en la rama `etapa-ia` del fork (worktree `../wt-ia/`). Estado y evidencias: `../estado-etapa-ia.md`.

## 1. Arquitectura: el navegador primero

Canvix se empaqueta para alumnos con PCs de unos 4 GB de RAM (sobre todo Windows) y también se usa por la web. Por eso:

1. **Los modelos de imagen corren en el navegador del alumno** con onnxruntime-web 1.31.1, dentro de un Web Worker. Se usa WebGPU si hay adaptador y, si no, WASM con SIMD (y con hilos cuando la página está aislada con COOP/COEP). El mismo código sirve para la web y para el paquete de escritorio, y funciona sin internet una vez bajados los modelos.
   - **Desde el 28-11-2026 el módulo vive en el fork**: `public/ia/` (servido en `/canvix/ia`) y los modelos en `public/modelos/` (servidos en `/canvix/modelos`, fuera de git; `scripts/ia-preparar.mjs` copia el runtime y verifica cada modelo por sha256). `../ia-navegador/` conserva el prototipo de la etapa 0 y el arnés de medidas.
2. **`ia-local` es solo un respaldo opcional en el servidor**, para los equipos que no pueden correr un modelo (sin WebGPU y con un WASM demasiado lento). Se hace en **Node con onnxruntime-node** (`nodo/`), el mismo runtime que Canvix. Las tareas del navegador (`public/ia/tareas/*.mjs`) son JS puro y corren tal cual con onnxruntime-node (`../ia-navegador/nodo-tarea.mjs` lo hace en las pruebas), así que implementar las rutas 501 del §3 es solo cablearlas.
3. **El prototipo en Python** (`app/`, FastAPI + rembg) se conserva **solo como referencia** de calidad y de medición. No va al paquete de los alumnos: PyInstaller añadiría cientos de MB.

```
 editor (src/lib/ia-navegador.ts) ──► public/ia/cliente.mjs ──► Worker public/ia/trabajador.mjs ──► onnxruntime-web (WebGPU | WASM)
        │                                                          └─ public/ia/tareas/{fondo,ocr,borrar,segmentar,mejorar}.mjs + imagen.mjs
        │ (si el equipo no puede)                                     ▲ las mismas tareas
        └────────────► POST /quitar-fondo … ──► ia-local/nodo (onnxruntime-node + sharp)
```

### Reglas comunes

- **Un solo modelo en memoria.** Se carga la primera vez que se pulsa su botón, queda en la caché del navegador (Cache Storage `canvix-ia-v1`) y el Worker se cierra tras 60 s sin uso. Cerrar el Worker devuelve la memoria de WASM; `session.release()` no basta, porque la memoria de WASM nunca se encoge (medido: ver §5).
- **Lado máximo 1024 px** para el modelo. La máscara vuelve al tamaño original (navegador: hasta 2048 px de salida; servidor: hasta 4096 px). Para `/mejorar` se trabaja en mosaicos.
- **Progreso y degradación.** El módulo informa `descarga → preparando → recortando` con porcentaje. Si WebGPU falla se repite en WASM; si el modelo «alta» se queda sin memoria se usa u2netp; si el equipo no puede, se llama al respaldo del servidor.
- **En el servidor:** una cola única, **concurrencia 1 por familia** de modelos (fondo, inpainting, segmentar, mejorar, ocr), como mucho 6 trabajos pendientes en total (los demás reciben 503 al instante) y un plazo de 60 s por petición (504). Un hilo de onnxruntime no se puede matar: tras un 504 el turno se libera cuando el cálculo termina de verdad.

## 2. API en el navegador (JavaScript)

Un solo cliente para todas las funciones (`public/ia/cliente.mjs`; en el editor, `iaNavegador()` de `src/lib/ia-navegador.ts`):

```js
import { IANavegador } from '/canvix/ia/cliente.mjs'
const ia = new IANavegador({ base: '/canvix/ia', modelos: '/canvix/modelos', ep: 'auto', hilos: 'auto', inactivoMs: 15000, ladoEntrada: 2048 })
const { salida, info } = await ia.ejecutar('fondo', { imagen: blob }, { alProgreso: (fase, pct) => barra(fase, pct) })
// fases: 'descarga' (solo la 1.ª vez) → 'preparando' → 'procesando'
// info = { ep: 'webgpu'|'wasm', hilos, ms: { descarga, sesion, deCache, pre, inferencia, post, decodificar, codificar, total } }
ia.liberar()   // cierra el Worker ya (también ocurre solo tras inactivoMs)
```

- Una tarea a la vez (cola) y **un solo modelo o familia en memoria**: al pedir la sesión de otra tarea se liberan las anteriores. La memoria de WASM nunca se encoge, así que el cliente **cierra el trabajador** tras `inactivoMs` (15 s en el editor; con hilos, el navegador la devuelve 1–3 s después de cerrarlo). `mantener: true` lo deja vivo (la Captura mágica, entre clics).
- Los `Blob` de la entrada se decodifican en el trabajador con el lado mayor ≤ `ladoEntrada` (para borrar y expandir se pasa el tamaño natural, hasta 4096 px). Las imágenes de la salida vuelven como `Blob` PNG.
- `ep: 'auto'` usa WebGPU si hay adaptador; si una tarea falla en WebGPU se repite en WASM y no se vuelve a intentar WebGPU en la sesión.
- Hilos: `min(4, núcleos − 1)` si la página está aislada (`crossOriginIsolated`); si no, 1.

| Tarea | Entrada | Salida | Modelo(s) |
|---|---|---|---|
| `fondo` | `{ imagen }` | `{ imagen: PNG RGBA sin fondo }` | u2netp |
| `ocr` | `{ imagen, ladoDet?: 960, umbralTexto?: 0.5 }` | `{ texto, cajas: [{ texto, confianza, puntos[4], centro, ancho, alto, angulo, tamanoLetra, color, renglon }], ancho, alto }` | PP-OCRv5 det + rec latino |
| `borrar` (modo `borrar`) | `{ imagen, mascara (lo pintado = borrar; blanco sobre negro o trazo sobre transparente, de cualquier tamaño), modelo?: 'migan'\|'migan256', ampliar?, detalle? }` | `{ imagen (mismo tamaño; fuera del hueco ampliado no cambia ni un byte), recortes, detalle }` | MI-GAN 512 |
| `borrar` (modo `expandir`) | `{ imagen, ancho, alto, x, y, estrategia?: 'espejo'\|'franjas' }` | `{ imagen de ancho×alto (tope 2048 por lado; `escala` < 1 si se redujo), ventanas }` | MI-GAN 512 |
| `segmentar` | `{ imagen, puntos: [{x, y, etiqueta}], caja?, claveImagen?, indice?, precision? (fp32 con WebGPU, int8 con WASM), soloCodificar? }` | `{ mascara (PNG blanco = objeto), puntaje, caja, indice, candidatos }`; con `soloCodificar`, solo guarda el embedding: `{ preparado: true }` | MobileSAM cod. + dec. SAM |
| `mejorar` | `{ imagen (≤ 1024 px), escala: 2\|4, modelo?, mosaico?: 192, solape?: 16 }` | `{ imagen de w·e × h·e (tope 4096), escala, mosaicos }` | realesr-general-x4v3 (dni 0,5) |

Las entradas y salidas siguen a las de las rutas HTTP de abajo (mismos nombres de campo donde coinciden).

## 3. API HTTP del respaldo (`ia-local/nodo`, puerto 8770)

Todas aceptan **multipart/form-data** (campo `imagen` y los demás campos) o, cuando solo hay imagen, el **cuerpo crudo** con `Content-Type: image/png | image/jpeg | image/webp`. Las imágenes van hasta 10 MB y 4096 px de lado. Los errores salen en JSON y en español: `{"error": "…"}`.

| Código | Cuándo |
|---|---|
| 400 | Imagen dañada o vacía, falta un campo, parámetro inválido |
| 413 | Más de 10 MB o un lado mayor de 4096 px |
| 415 | No es PNG, JPEG ni WebP |
| 501 | Ruta documentada pero aún no implementada (trae `actividad` y `modelo_previsto`) |
| 503 | Cola llena (`reintentar_s`) o modelo no instalado |
| 504 | Pasó el plazo de 60 s |

### `GET /salud`
Devuelve `ok`, modelos cargados y configurados (archivo, MB, licencia), `ram_mb`, `ram_pico_mb`, la cola por familia (atendidos, errores, agotados, rechazados, en curso, esperando, último ms) y los límites.

### `POST /quitar-fondo[?calidad=normal|alta]` ✅
- **Entrada:** `imagen`.
- **Salida:** `image/png` RGBA del mismo tamaño (hasta 4096 px), con el fondo transparente. Cabeceras `X-IA-Modelo`, `X-IA-Ms`, `X-IA-Tamano`.
- `normal` = u2netp con alfa endurecido (0,4–0,8); `alta` = IS-Net int8.

### `POST /borrar` (E2-A1) · 501
- **Entrada:** `imagen` y `mascara` (PNG del mismo tamaño; **blanco = borrar**, negro = conservar).
- **Salida:** `image/png` del mismo tamaño con la zona rellenada. El modelo trabaja en un recorte de 512 px alrededor de la máscara y pega el resultado; fuera de la máscara no cambia ningún píxel.

### `POST /expandir` (E2-A3) · 501
- **Entrada:** `imagen` + `ancho`, `alto` (lienzo nuevo, hasta 4096) + `x`, `y` (posición de la imagen original dentro del lienzo nuevo, en px).
- **Salida:** `image/png` de `ancho×alto`. Es `/borrar` con la máscara = todo lo que no cubre la imagen original, por franjas de 512 px.

### `POST /segmentar` (E2-A2) · 501
- **Entrada:** `imagen` + `puntos` (JSON `[{"x":120,"y":80,"etiqueta":1}]`, 1 = objeto, 0 = fondo) y opcional `caja` (`[x0,y0,x1,y1]`).
- **Salida:** `image/png` en escala de grises (máscara 0/255) del tamaño de la imagen. Cabecera `X-IA-Puntaje` (confianza 0–1). El codificador corre una vez por imagen; los clics siguientes solo usan el decodificador.

### `POST /mejorar` (E2-A4) · 501
- **Entrada:** `imagen` (hasta 1024 px de lado) + `escala` = `2` o `4`.
- **Salida:** `image/png` de `ancho×escala` por `alto×escala` (como mucho 4096 px). Mosaicos de 256 px con 16 px de solape; el modelo es x4 y para x2 se reduce con Lanczos.

### `POST /ocr` (E1-A3) · 501
- **Entrada:** `imagen` + opcional `idioma` (`es` por defecto: reconocedor latino).
- **Salida:** `application/json`
  `{"texto": "…", "cajas": [{"texto": "FERIA", "confianza": 0.98, "puntos": [[x,y],[x,y],[x,y],[x,y]]}], "ancho": 1080, "alto": 1080, "ms": 640}`.
  Las cajas vienen en orden de lectura, listas para convertirse en capas de texto.

## 4. Modelos ligeros (destilados o cuantizados)

Regla del 27-11-2026: solo modelos destilados, «lite» o cuantizados que quepan en el presupuesto del alumno (descarga ≤ ~50 MB, tope 100 MB; RAM extra ≤ ~300 MB; ≤ ~5 s por operación de 1024 px en un portátil débil). El int8 dinámico (`quantize_dynamic`) se usa solo si no empeora el resultado a la vista en 3 imágenes (persona, producto, logo).

Archivos en uso desde el 28-11-2026 (`public/modelos/` del fork; sha256 completos en el `MODELOS` de cada tarea y verificados por `scripts/ia-preparar.mjs`). Licencias comprobadas en el LICENSE de cada repositorio. Avisos para redistribuir: `public/ia/AVISOS-DE-TERCEROS.txt`.

| Ruta / tarea | Modelo elegido (archivo) | Tamaño | Licencia | Cuantización probada | Respaldo |
|---|---|---|---|---|---|
| `/quitar-fondo` · `fondo` | **u2netp** fp32 + alfa endurecido (`u2netp.onnx`, sha256 `309c8469…`) | 4,4 MB | Apache-2.0 (U²-Net); .onnx de rembg v0.0.0 (MIT) | int8 rompe el resultado (deja el fondo): fp32 | IS-Net int8 (43 MB) solo en servidor o PCs con ≥ 8 GB |
| `/ocr` · `ocr` | **PP-OCRv5 mobile** det (`ppocrv5-det-mobile.onnx`, `4d97c44a…`) + rec latino (`ppocrv5-rec-latin-mobile.onnx`, `b20bd37c…`), ONNX de RapidOCR v3.10.0; diccionario de 502 caracteres dentro del módulo | 4,6 + 7,5 = 12,1 MB | Apache-2.0 (PaddleOCR y RapidOCR) | int8: det se rompe (2–3× cajas, 83 % en el cartel difícil); rec int8 baja a 93 % y es más lento: fp32 | tesseract.js (Apache-2.0), no hizo falta |
| `/borrar`, `/expandir` · `borrar` | **MI-GAN 512**: solo el generador, sacado de `migan_pipeline_v2.onnx` (HF andraniksargsyan/migan @ 406830d), forma fija, **pesos en fp16 y cálculo en fp32** (`migan-512-f16.onnx`, `a5cc968d…`) | 13,5 MB (28,1 MB el original) | MIT (código y pesos). Entrenado con Places2 (investigación) y destilado de Co-Mod-GAN (NVIDIA, no comercial): **decisión del usuario pendiente para producción** | fp16 de almacenamiento: igual que fp32 (~60 dB); int8: 18–23 dB, manchas de color y más lento: rechazado | `migan256` (MI-GAN 256, 11,9 MB, `9be6ffda…`, misma licencia; la mitad de RAM, menos detalle) y `difusion` (sin modelo) por `NEXT_PUBLIC_CANVIX_BORRADOR`. **LaMa int8 no cabe**: 59 MB, ~1,5 GB de RSS, 1,5 s a 512 px (4 hilos) y 10,5 dB frente a su fp32 |
| `/segmentar` · `segmentar` | **MobileSAM**: codificador TinyViT con el preprocesado dentro (`mobile_sam_image_encoder-int8.onnx`, `70a5c8b8…`) + decodificador oficial de SAM con 4 máscaras (`sam_mask_decoder_multi-int8.onnx`, `b4eb6bd0…`); ONNX de HF Acly/MobileSAM @ 0d3b403 | 13,4 + 8,3 = 21,7 MB (fp32: 26,9 + 15,7) | Apache-2.0 (MobileSAM y SAM); export MIT | codificador int8 **solo en MatMul** (por canal): misma IoU; con las Conv, IoU 0,05–0,36. Decodificador int8: misma IoU | fp32 (`precision: 'fp32'`). EdgeSAM descartado (S-Lab, no comercial) |
| `/mejorar` · `mejorar` | **realesr-general-x4v3** mezclado 50/50 con wdn-x4v3 («dni 0,5», como `inference_realesrgan.py`), armado sin torch desde los .pth de v0.2.5.0 (`realesr-general-x4v3-dni05.onnx`, `bfa5bb0e…`; verificado contra numpy a 2,8e-6) | 4,6 MB | BSD-3-Clause | int8 (1,2 MB): más artefactos (SSIM 0,928 → 0,893) y no más rápido; fp16 de almacenamiento: idéntico (68,8 dB) pero el fp32 ya pesa 4,6 MB | x4v3 solo (`realesr-x4v3-fuerte`); Lanczos-3 de Canvix («Rápida») |
| Voz (etapa 3) | **Piper** voces «medium»: `es_MX-ald-medium`, `es_ES-davefx-medium` (~63 MB, ~15 M parámetros) | 63 MB | Motor y voces: MIT/CC0 según su MODEL_CARD (davefx: datos CC0) | — | Voces «low»/«x_low» (~20–28 MB) en PCs débiles |

**Runtime** (se baja una vez y lo comparten todas las tareas): onnxruntime-web 1.31.1 (MIT). WASM de CPU: `ort-wasm-simd-threaded.wasm` 14,2 MB (3,8 MB en gzip). WebGPU: variante JSPI 17,1 MB (si el navegador tiene JSPI) o asyncify 27,4 MB. Next sirve los `.wasm` y `.onnx` con gzip: la 1.ª vez del quitafondos baja 9,1 MB en total.

**Notas de licencias.**
- **u2netp e IS-Net** (DIS): Apache-2.0, de xuebinqin; los .onnx salen del release v0.0.0 de rembg (MIT) con su md5 verificado (`modelos/preparar.sh`).
- **BiRefNet-lite**: MIT, pero queda **descartado**: es unas 10 veces más lento que IS-Net en CPU, gasta 6,5 GB de RAM pico en Python y corta mal la persona de prueba.
- **MI-GAN:** los autores publican código y pesos con licencia MIT. Hay dos matices que se dejan anotados: se entrenó con Places2 (cuyos términos son de investigación) y se destiló de Co-Mod-GAN (licencia NVIDIA no comercial). Antes de producción, el usuario decide si basta la licencia MIT de los pesos.
- **Piper:** el paquete `piper-tts` actual es GPL; se usará el ONNX directo (MIT) con espeak-ng como proceso aparte.
- **@imgly/background-removal** (lo que trae Canvix) es AGPL o comercial y baja 93 MB de staticimgly.com. **Sustituido el 28-11-2026** (E1-A1): ya no está en `package.json` ni en el CSP.
- **MobileSAM:** pesos Apache-2.0 (ChaoningZhang/MobileSAM); el decodificador es el de Segment Anything (Apache-2.0, Meta); la exportación ONNX de Acly/MobileSAM es MIT.
- **PP-OCRv5:** modelos de PaddleOCR (Apache-2.0) en las exportaciones ONNX de RapidOCR (Apache-2.0); los sha256 coinciden con su `default_models.yaml`.
- **Real-ESRGAN:** BSD-3-Clause (Xintao Wang). Al redistribuir los binarios hay que acompañar el aviso: va en `public/ia/AVISOS-DE-TERCEROS.txt`.

## 5. Presupuesto medido (27-11-2026, Mac M4 Pro, chrome-headless-shell 158, onnxruntime-web 1.21, WebGPU apagado)

Medidas con `../ia-navegador/medir.mjs` (navegador nuevo por medida) y `../ia-navegador/memoria.mjs` (RAM por etapas). La RAM es la del proceso de la página: RSS de macOS, pico menos reposo. Calidad: IoU del alfa > 0,5 frente a IS-Net fp32 de Python (persona / producto / logo).

| Modelo | Descarga (sin comprimir) | RAM extra pico | 1024 px · WASM 4 hilos (1.ª / caliente) | 1024 px · WASM 1 hilo | 1024 px · núcleos de eficiencia, 4 hilos | 1024 px · núcleos de eficiencia, 1 hilo | 512 px (4 h / 1 h / eficiencia 1 h) | IoU vs IS-Net (persona / producto / logo) | Presupuesto |
|---|---|---|---|---|---|---|---|---|---|
| **u2netp** fp32 + endurecido | **16,6 MB** (modelo 4,4 + runtime WASM 12,1 + JS 0,1); 2.ª visita: 0 MB, sale de la caché | **448–466 MB** en el flujo completo; **366 MB** aislado (crear sesión +182, 1.ª inferencia +160); al cerrar el Worker baja a +115–175 MB | 464 / ~260 ms | 1090 / ~870 ms | 2788 / ~1660 ms | **4677 / ~3770 ms** | 232 / 855 / 3591 ms | 0,976 / 0,993 / 0,136 (*) | Descarga ✅ · tiempo ✅ (≤ 5 s incluso en núcleos de eficiencia con 1 hilo) · **RAM ❌** (≈ 1,5× la meta) |
| IS-Net int8 | 55,4 MB (43,2 + 12,1 + 0,1) | 970–1401 MB | 2282 / ~1840 ms | 6962 / ~6500 ms | 12 582 / ~11 060 ms | 28 558 / ~36 700 ms | 1819 / 6479 / 36 597 ms | 1,000 / 0,999 / 0,884 | ❌ RAM y tiempo: solo servidor o PCs con ≥ 8 GB |

(*) En el logo, quien se equivoca es IS-Net: deja solo la serpiente naranja y borra el círculo verde, mientras que u2netp conserva el logo completo (`pruebas/salidas/comparacion-fondo.png`).

- **Freno de CPU 4× de Chrome (CDP):** las cifras salieron idénticas a las de sin freno (u2netp 4 hilos: 463 frente a 464 ms; 1 hilo: 1098 frente a 1090 ms), porque el freno no alcanza a los Web Workers. Por eso el «equipo débil» se midió con la prioridad de fondo de macOS (`taskpolicy -b`: solo núcleos de eficiencia y a baja frecuencia): 3,5–4,3× más lento que los núcleos de rendimiento, cerca del 4× pedido.
- **Calidad igual que en Python:** u2netp en el navegador da IoU 0,976 / 0,993 frente a IS-Net, lo mismo que en Python (0,977 / 0,993).
- **Hilos:** sin aislamiento de origen (página normal) el modelo corre con 1 hilo, unas 3,3 veces más lento que con 4.

## 5 bis. Medidas de las seis funciones en el navegador (28-11-2026, onnxruntime-web 1.31.1)

Con `../ia-navegador/medir-tareas.mjs`: el MISMO cliente y trabajador de Canvix, un navegador nuevo (chrome-headless-shell 158) por medida, la tarea dos veces (frío = bajada + sesión + cálculo; caliente = otra vez con todo cargado). RAM extra pico del proceso de la página: **RSS** de `ps` y **huella** (`phys_footprint` de `footprint`, lo que muestra el Monitor de Actividad; el RSS cuenta además páginas compartidas). Modos: WASM con 4 hilos (página aislada), WASM con 1 hilo (sin aislar), los dos en el **proxy de PC débil** (`taskpolicy -b`: solo núcleos de eficiencia a baja frecuencia) y WebGPU (Metal; la RAM de la GPU va aparte, entre paréntesis el RSS extra del proceso GPU). Datos: `../ia-navegador/medidas/tareas-2026-11-280607.json` (campaña), `tareas-2026-11-28061139.json` (MI-GAN fp32) y las corridas de MobileSAM fp32 del 28-11. **La Mac estaba cargada por otros agentes (carga 5,7–10,7): los tiempos son cotas altas.**

| Caso | Descarga 1.ª vez (MB sin gzip) | RAM extra pico, RSS / huella: WASM 4 h · WASM 1 h · WebGPU (GPU) | Tiempo s (frío / caliente): WASM 4 h · WASM 1 h | Proxy lento 4 h · 1 h | WebGPU |
|---|---|---|---|---|---|
| Quitar fondo, 1024 px | 4,4 + 14,2 | +420/+332 · +404/+320 · +363/**+240** (+41) | 0,52/0,28 · 1,12/0,91 | 3,01/1,98 · 5,31/4,04 | 0,42/0,10 |
| Quitar fondo, 512 px | 4,4 + 14,2 | +391/+311 · +381/+300 · +324/**+228** (+26) | 0,44/0,24 · 1,08/0,87 | 2,53/1,48 · 4,88/3,79 | 0,48/0,07 |
| OCR, cartel 1080×1350 | 12,1 + 14,2 | +395/**+296** · +408/+356 · +338/**+242** (+38) | 0,66/0,37 · 1,23/0,83 | 3,58/2,38 · 5,94/4,88 | 0,56/0,18 |
| Borrar, 1024×768, 1 trazo (MI-GAN 512 fp32) | 26,7 + 14,2 | +652/+596 · +715/+589 · +377/**+223** (+37) | 0,89/0,41 · 1,35/1,11 | 4,35/2,54 · 6,43/4,77 (*) | 0,80/0,25 |
| Borrar con MI-GAN 256 | 11,9 + 14,2 | +613/+426 · +575/+408 · +327/**+211** (+32) | 0,66/0,28 · 1,09/0,87 | 3,37/1,68 · 4,50/3,07 | 0,62/0,18 |
| Expandir 512² → 1024×768 (MI-GAN 512 fp32) | 26,7 + 14,2 | +865/+741 · +783/+655 · +383/**+275** (+36) | 3,20/2,90 · 9,08/8,86 | 25,2/24,2 · 41,0/39,9 (*) | 1,69/1,15 |
| Captura, 1024×768: 1.er clic / 2.º clic | WASM int8 21,8 + 14,2 · WebGPU fp32 42,6 + 17,1 | +586/+471 · +587/+506 · +488/+318 (+93) | 1,01/0,07 · 2,63/0,19 | 6,07/0,56 · 11,48/0,66 | 0,80/0,06 |
| Mejorar ×2, 512 → 1024 | 4,6 + 14,2 | +315/**+237** · +282/**+218** · +333/**+233** (+39) | 5,27/5,18 · 18,5/18,9 | 30,5/30,9 · 77,8/79,3 | 1,36/0,78 |
| Mejorar ×4, 256 → 1024 | 4,6 + 14,2 | +266/**+183** · +251/**+173** · +328/**+234** (+39) | 1,62/1,46 · 5,15/4,95 | 8,67/7,72 · 21,1/21,9 | 0,60/0,21 |

(*) Proxy lento medido con los pesos fp16 de la campaña (el fp32 tarda lo mismo con 4 y 1 hilo en núcleos rápidos).
En negrita, la huella dentro de la meta de 300 MB. La descarga del runtime (14,2 MB de WASM; 17,1 MB la variante WebGPU/JSPI) se paga una sola vez para todas las funciones; Next la sirve con gzip (3,8 MB). Tras cerrar el trabajador quedan +30–250 MB que el navegador va devolviendo.

**Lectura contra el presupuesto** (descarga ≤ 50 MB, RAM ≤ 300 MB, ≤ 5 s por operación de 1024 px en el proxy):
- **Con WebGPU todo cabe en tiempo** (≤ 1,7 s en frío) **y en RAM** salvo la Captura (+318 MB, un 6 % de más); con int8 en WebGPU eran +491 MB y 2,2 s porque los MatMulInteger caen a la CPU, por eso la Captura usa fp32 con WebGPU.
- **Solo con WASM:** quitar fondo y OCR rondan la meta (+296–356 MB) y Mejorar cabe (+173–237 MB); **Borrar, Expandir y Captura la doblan** (+471–741 MB): son activaciones de 64 canales a 512² (MI-GAN) y de TinyViT a 1024 px, más los ~130 MB fijos del runtime.
- **Tiempo en el proxy de PC débil (solo WASM):** quitar fondo, OCR y borrar quedan en 2,5–6,4 s; **Mejorar ×2 (30 s) y Expandir (25 s) no caben**, ni preparar la imagen de la Captura (6,1 s con 4 hilos, 11,5 con 1). La Captura prepara la imagen al abrir el diálogo, en segundo plano, y cada clic tarda 0,56–0,66 s.
- Palancas probadas y descartadas: Mejorar ×2 corriendo ×4 sobre la entrada reducida (4× más rápido, pero casi sin ganancia de nitidez frente a Lanczos en la taza: 0,10 frente a 0,11) y Expandir a 640 px de trabajo (1,4–1,7× más rápido, pierde el grano: detalle 5,6 frente a 14,3, y la costura del cielo sube a 1,43). Ninguna cambia la RAM.
- Palancas aplicadas: MI-GAN 512 en fp32 (−67 MB de huella al borrar), MobileSAM fp32 en WebGPU (−173 MB y 2,7× más rápido), remuestreo sin copias Float32, trabajador que se cierra a los 15 s.
- **Recomendación:** en PCs sin WebGPU y con 4 GB, ofrecer Borrar, Expandir, Captura y Mejorar ×2 por el respaldo del servidor (`ia-local`, mismas tareas en onnxruntime-node) o con aviso de espera; el resto corre bien en WASM.

### Calidad (pruebas dentro del editor, `../pruebas/ia-editor.mjs`, 28-11)

| Función | Casos | Resultado |
|---|---|---|
| Quitar fondo | persona 512 px | Recorte en 1,3 s la 1.ª vez (con 9,1 MB de bajada en gzip) y 0,24 s después; 0 peticiones a terceros. IoU frente a IS-Net: 0,980 / 0,992 (persona / producto) |
| OCR | 2 carteles en español | **99,5 %** y **98,7 %** de caracteres bien; 8 y 12 capas de texto; tamaño de letra estimado a 0,86–1,13 del real |
| Borrar | 5 casos a 1024 px | Razón de costura 0,98–1,20 (1 = sin costura) y 0 píxeles cambiados fuera de la zona. Pasto, transbordador y cable: limpios. Taza: limpia (sin el «fantasma» que dejaba copiar detalle de un vecino). Ladrillo: sin costura, pero el patrón de ladrillos no se rehace dentro del hueco |
| Captura | 5 casos con máscara verdadera | IoU **0,990 / 0,980 (2 clics) / 0,975 / 0,940 / 0,973**; con 1 clic la astronauta da 0,755 (el casco que sostiene no entra). La máscara se elige con la regla oficial de SAM (mayor IoU predicha) entre las candidatas estables (≥ 0,8); multiplicar por la estabilidad fallaba en fp32 (caballo 0,26). La imagen se prepara al abrir el diálogo: cada clic tarda 0,16–0,33 s en el editor |
| Expandir | arena, pasto, cielo, madera | Costura 0,99–1,14 en las texturas; la foto no se mueve en el diseño. De cerca, el pasto muestra una banda suave en el eje del reflejo; en una foto con estructura (madera) se nota el reflejo |
| Mejorar | astronauta nativa de 512 px reducida y vuelta a agrandar | Nitidez (varianza del laplaciano, 1 = la nativa): ×2 **1,11** frente a 0,18 de Lanczos; ×4 **0,57** frente a 0,03. PSNR algo menor que Lanczos (27,7 frente a 31,0 dB), lo normal en un modelo generativo que suaviza la piel |

### Respaldo de servidor y referencia en Python (2 hilos, Mac M4 Pro)

| Implementación | Modelo | ms 512 px | ms 1024 px | RAM |
|---|---|---|---|---|
| Python (rembg, referencia) | u2netp | 115 | 174 | 890 MB el proceso (190 MB son Python y rembg) |
| Python (rembg, referencia) | IS-Net int8 | 1187 | 1240 | 1,35 GB con los dos modelos; pico 1,75 GB |
| Python, sin servicio | IS-Net fp32 | 597 | 598 | pico 2,2 GB (por eso murió por OOM el `recorte-ia` con 1,4 GB) |
| Python, sin servicio | BiRefNet-lite fp32 / int8 | 6256 / 6019 | 5718 / 6205 | pico 6,5 GB: descartado |
| Node (`nodo/`, respaldo) | u2netp | 127 | 184 | 79 MB en reposo; 695 MB con u2netp cargado (RSS de macOS) |
| Node (`nodo/`, respaldo) | IS-Net int8 | 1216 | 1272 | 1,37 GB con los dos modelos; pico 1,6 GB |

En el M4 Pro, el int8 dinámico de IS-Net **es más lento** que su fp32 (1,2 s frente a 0,6 s), porque ConvInteger no está tan optimizado como la convolución fp32. Aun así, baja la RAM pico (1,4 frente a 2,2 GB) y el archivo a la cuarta parte. En u2netp, el int8 **rompe el resultado** (deja el fondo), así que se queda en fp32 (4,4 MB).

## 6. Cómo se prueba

```bash
cd ~/Documents/jmd/canvix-jmd
./laboratorio-ia.sh build && ./laboratorio-ia.sh start   # rama etapa-ia en http://localhost:3001/canvix (base canvix_ia)
BASE=http://localhost:3001/canvix node pruebas/ia-editor.mjs   # las 6 funciones dentro del editor, sin ventanas
node ia-navegador/medir-tareas.mjs                   # tabla del §5 bis → ia-navegador/medidas/tareas-*.json (CASOS=… MODOS=…)
node ia-navegador/memoria-ort.mjs                    # RAM de onnxruntime-web 1.31 por etapas
node ia-navegador/nodo-tarea.mjs fondo entrada.png salida.png   # una tarea en Node (onnxruntime-node), mismo código
node ia-navegador/servidor.mjs                       # demo de la etapa 0 en http://127.0.0.1:8771/ (sin ventanas: usar el arnés)
node ia-navegador/medir.mjs                          # tabla del §5 → ia-navegador/medidas.json
node ia-navegador/memoria.mjs                        # RAM por etapas → ia-navegador/memoria.json
(cd ia-local/nodo && MODELOS_DIR=../modelos/models node servidor.mjs)   # respaldo Node en :8770
(cd ia-local && uv run python pruebas/prueba_servicio.py)                # misma prueba para Python o Node (URL=…)
(cd ia-local && uv run python pruebas/comparar_fondo.py)                 # comparación de modelos → pruebas/salidas/
```

## 7. Riesgos y pendientes

- **RAM en WASM por encima de la meta en algunas tareas** (ver §5 bis). De dónde sale (u2netp, `../ia-navegador/memoria-ort.mjs`, 28-11): **solo instanciar el runtime de ORT con un modelo de un nodo suma ~130 MB de RSS** (~90 MB «sucios» del asignador según `footprint`; el código compilado del wasm son solo ~17 MB), la sesión de u2netp +75 MB y su 1.ª inferencia +155 MB (activaciones de 320² × 64 canales). Sin efecto: `graphOptimizationLevel` basic/disabled, sin arena ni patrón de memoria, 1 o 4 hilos (±15 MB). Hecho: trabajador que se cierra a los 15 s (devuelve todo salvo ~120 MB), remuestreo sin copias en Float32 y **WebGPU**, que saca las activaciones de la memoria de WASM. Pendiente: onnxruntime-web compilado con solo nuestros operadores (emscripten, ~1 h).
- **Con hilos, cerrar el trabajador libera la memoria 1–3 s después** (no al instante): las medidas «tras liberar» esperan 4 s.
- **El freno de CPU de Chrome (CDP) no alcanza a los Web Workers**: con 4× las cifras salieron idénticas. El «equipo débil» se aproximó con la prioridad de fondo de macOS (`taskpolicy -b`, núcleos de eficiencia).
- **Hilos de WASM en Canvix (decidido el 28-11):** `COOP: same-origin` + **`COEP: credentialless`** en todas las páginas (`next.config.ts`). Con `require-corp` se bloquearían las fuentes de Google y las fotos de stock; con `credentialless` se piden sin cookies y siguen funcionando. Va en todas las páginas porque el inicio abre el editor con navegación del cliente. Safari no tiene `credentialless`: allí corre con 1 hilo (cifras «1 hilo»).
- **La memoria de WebGPU no se ve entera en el RSS**: en la Mac la GPU es memoria unificada y los búferes de Metal no cuentan en el RSS del proceso GPU (+25–40 MB). En una PC con gráficos integrados esa memoria sale de la misma RAM.
- **Las medidas de tiempo se tomaron con la Mac cargada por otros agentes** (carga 5–7): son cotas altas.
- **No se probó en Windows real.** Mitigación: correr `../ia-navegador/medir-tareas.mjs` en una PC Windows de 4 GB (o en una VM) antes de entregar.
