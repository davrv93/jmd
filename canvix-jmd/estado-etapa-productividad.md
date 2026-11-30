# Estado de la etapa 3 «Productividad e interactivos» (agente productividad)

Rama **`etapa-productividad`** del fork, en el worktree `~/Documents/jmd/canvix-jmd/wt-productividad/` (sale de `jmd` @ 9987bd7). Sin push, sin tocar `jmd` ni el servidor de producción.
App de esta rama: `pruebas/productividad/lab.sh build|start|stop|status|ia` → `http://localhost:3013/canvix`, base **`canvix_prod_local`** en `canvix-local-db`.
- **Puerto 3013, no 3003:** el 3003 lo ocupa desde el 27-11 un `hyperframes preview` ajeno (pid 2793, 127.0.0.1:3003). No se tocó.
- **`node_modules`:** Turbopack no compila a través de un enlace simbólico que sale del worktree («files outside of the workspace root are not compiled»). Se usó un **clon APFS** (`cp -c`) de `fork/node_modules`: mismos paquetes, sin instalar nada y sin gastar disco.
- IA de texto local: **Gemini `gemini-flash-lite-latest`** por su API compatible con OpenAI (la clave se lee de `~/.config/jmd/gemini.env` y va por stdin a `AppConfig`; nunca se imprime ni entra al repo). `gemini-2.5-flash` ya no se ofrece a claves nuevas (404). En producción sigue DeepSeek por el mismo espacio de texto.

Estados: ⬜ pendiente · 🔄 en curso · ✅ hecha · ❌ rechazada · ⏸️ bloqueada

| ID | Actividad | Estado | Fecha | Commit | Verificación (resumen; detalle abajo) |
|---|---|---|---|---|---|
| E3-A1 | «Código mágico»: elemento «Interactivo» en iframe aislado | ✅ | 28-11-2026 | `d3472f7` | 3 interactivos generados (calculadora, quiz, juego de memoria) funcionan en el editor, la vista previa y el enlace compartido. Un diseño malicioso hecho a mano no sale: 12 vectores bloqueados y **0 peticiones al servidor canario**. 0 errores en la consola del editor. 39/39 comprobaciones |
| E3-A2 | Voz con IA (Piper) + micrófono | ✅ con 2 salvedades | 28-11-2026 | `a373b37` | Voz `es_MX-ald-x_low` en el navegador: 23,2 MiB de bajada, WER 6,4 % (whisper, 296 palabras), audio nativo que suena en la vista previa, «Grabar voz en off» funciona. **Salvedades:** en el proxy lento la media es 1,6–1,7 s por frase, pero 2 de 10 frases pasaron de 2 s (2,1 y 2,5 s) con el Mac cargado; y la **naturalidad hay que oírla** (aquí no se reproduce audio) |
| E3-A3 | Tokens del kit de marca (JSON y CSS) | ✅ | 28-11-2026 | `0e9be00` | Ida y vuelta **idéntica byte a byte** por la interfaz (JSON→JSON, CSS→CSS, CSS→JSON) con 2 logos, color editado, paleta y fuente; 7 pruebas unitarias; 12/12 en la interfaz |
| E3-A4 | «PDF imprenta» en CMYK (Ghostscript) | ✅ | 28-11-2026 | `98af192` | Salida sin `/DeviceRGB` ni `rg/RG`; colores en `/DeviceCMYK` (`k/K`); la foto en CMYK (`pdfimages`); texto y fuentes intactos. Sin Ghostscript: mensaje en español y botón apagado. Arreglado de paso un fallo de v0.31 que hacía desaparecer las fotos del PDF |

Pruebas generales sobre la compilación final (las 4 funciones juntas): `interactivo.mjs` 39/39, `marca.mjs` 12/12, `cmyk.mjs` 13/13, `voz.mjs` 11/11 en modo normal; `tsc` limpio; vitest **1698 pasan, 4 fallan** (los mismos 4 fallan en `jmd` sin mis cambios: pruebas de IA que simulan el SDK, rotas por el `makeClient` de `canvix-ajustes.patch`); `pruebas/base.mjs` 13/13 contra el puerto 3013.

---

## E3-A1 · «Código mágico» ✅ (28-11-2026)

**Qué hace.** Apps → «Código mágico»: describes un interactivo en español (≤ 600 caracteres) y la IA de texto escribe un documento HTML/JS/CSS de un solo archivo. Entra al lienzo como el elemento nuevo **`interactive`** («Interactivo»). Si hay un interactivo seleccionado, la misma app lo **cambia** («Cambiar con IA»).

**Aislamiento (dos capas de iframe `srcdoc`, las dos con `sandbox="allow-scripts"`, sin `allow-same-origin`):**
- Origen opaco: no lee cookies ni el `localStorage` del editor, no toca `parent`/`top`, no llama a la API con la sesión.
- CSP dentro: `default-src 'none'`, `connect-src 'none'`, imágenes, fuentes y medios solo `data:`/`blob:`, `form-action 'none'`, `base-uri 'none'`, sin workers ni subframes.
- Sin `allow-top-navigation`, `allow-popups`, `allow-forms` ni `allow-modals`.
- **La capa exterior existe por una razón:** quien decide si un iframe puede navegarse es la CSP de su **padre**. La del editor es solo de informe (Report-Only), así que con una sola capa el interactivo podría hacer `location = 'https://…?datos'`. La capa exterior lleva `frame-src 'none'` y lo impide.
- Hallazgo: un hijo `srcdoc` **hereda** la CSP de su padre. Por eso la capa exterior lleva la misma CSP que la interior: si dijera `script-src 'none'`, el interactivo no correría.
- **Preludio** (antes del código del interactivo):
  - `alert`, `confirm` y `prompt` muestran avisos dentro del cuadro;
  - `localStorage` funciona en memoria (muchos widgets guardan ahí el puntaje);
  - quita WebRTC (la CSP no lo cubre). Comprobado: tampoco se recupera desde un iframe hijo, porque `frame-src 'none'` lo convierte en un documento de otro origen (SecurityError);
  - no deja robar el foco al cargar: `focus()` y `autofocus` sin un gesto del usuario. Si no, el teclado del editor iría al widget y Chrome lo marca como error de política;
  - con Esc devuelve el control al editor.

**Dónde corre.**
- **Editor:** el widget se ve vivo sobre su tarjeta Konva, pero sin capturar el ratón (seleccionar y arrastrar siguen funcionando). Seleccionado, muestra la tarjeta y sus asas. Doble clic o «Usar» lo activan, con el aviso «Estás usando el interactivo · Esc para volver». Esc dentro, «Listo» o un clic fuera lo sueltan.
- **Modo «Ver», vista previa, presentación y enlace compartido:** siempre se puede usar.
- **Miniaturas:** solo la tarjeta. `PreviewStage` lo activa solo para la vista previa y la presentación principal.
- Tope de 8 interactivos vivos por página.

**Exportaciones.**
- El PNG sale de la tarjeta Konva.
- PDF, SVG, PPTX, video y GIF dibujan la misma tarjeta («INTERACTIVO» y el título).
- El código **nunca** va al archivo exportado: comprobado en el PDF.

**Topes y límites de IA.**
- `POST /api/ai/interactivo` pasa por `withProvider`: interruptor nuevo `interactiveCode` en el panel de administración, solo desde el mismo origen, 6 por minuto, y los topes por hora `CANVIX_AI_POR_HORA` y `CANVIX_AI_GLOBAL_POR_HORA` como cualquier función de IA.
- Descripción ≤ 600 caracteres; documento ≤ 60 000 (también al pegar, con su propio tope fuera del `MAX_STRING` de 20 000 del portapapeles); `max_tokens` 8000 (cabe en DeepSeek).
- Hasta 2 reintentos si el proveedor da 5xx: Gemini flash-lite dio varios 503 esta noche. Un 429 de cupo no se reintenta.

**Evidencia** (`pruebas/productividad/interactivo.mjs`: 39/39 en la corrida 4 y en la final; capturas `capturas/interactivo-0*.png`, informe `capturas/interactivo-informe.json`, HTML generados `capturas/interactivo-widget-*.html`):
- **Generación (Gemini flash-lite):** 4,8–8,4 s; una vez 19,4 s, por los reintentos ante un 503 del proveedor. Documentos de 5,7 a 6,5 KB.
- **Editor:** vivo sin activar (`pointer-events: none`); con doble clic se activa y responde (inputs y botones); Esc dentro lo suelta.
- **Vista previa del autor:** los 3 interactivos (uno por página) se usan.
- **Enlace compartido** (otro visitante, sin cookies): lo ve vivo, lo usa con doble clic en el editor y en la vista previa (página 2).
- **PNG:** la tarjeta (píxel `#15171C`). **PDF:** «INTERACTIVO» y los títulos, sin `<script>`.
- **Diseño malicioso creado por la API** (sin pasar por la IA ni por la limpieza), con una cookie `canario_sesion` en el navegador:
  - `document.cookie`, `parent.document`, `top.document` y `top.localStorage` → SecurityError;
  - `fetch` a `/api/auth/me` con credenciales y `DELETE` de su propio diseño → bloqueados por la CSP (el diseño sigue con 200);
  - `fetch`, WebSocket, EventSource, imagen, `import()`, CSS `url()`, `<link prefetch>`, iframe, formulario POST y `sendBeacon` hacia un servidor **canario** local → **el canario recibió 0 peticiones**;
  - `window.open` → null y sin pestañas nuevas; `top.location` → la pestaña no se movió;
  - navegarse a sí mismo y `<meta refresh>` → bloqueados por el `frame-src` de la capa exterior (el iframe queda en página de error);
  - `alert` → aviso dentro del cuadro; `RTCPeerConnection` → `undefined`;
  - en la consola del editor solo aparecen los avisos de esos bloqueos.
- **Consola:** 0 errores en el editor en uso normal (autor y visitante) y 0 dentro de los 3 interactivos. Hay 4 mensajes informativos que ya existían: la CSP Report-Only avisa que el PDF pide la fuente Inter a fonts.gstatic.com.

## E3-A2 · Voz con IA ✅ con 2 salvedades (28-11-2026)

**Qué hace.** Audio → «Voz con IA»: escribes (≤ 1000 caracteres), eliges la velocidad (0,8–1,25×; **0,95 por defecto**) y «Generar voz». El audio entra como **elemento de audio nativo** por el mismo camino que la biblioteca de sonidos (almacén de medios, onda, BPM y crédito), con **autoplay**: es narración y suena sola en la vista previa y al presentar.

**Voz y motor** (investigación completa en `voz-lab/INFORME.md`):
- **`es_MX-ald-x_low`** fp32: español latinoamericano, voz masculina «Aldo», 22 050 Hz, 20,0 MiB. Es la voz Piper más chica que suena bien y la única que cumple el tiempo en el proxy lento. Es **destilada** (entrenada con audio sintético de `ald-medium`).
- onnxruntime-web 1.21.0 (WASM, 1 hilo: Canvix no está aislado entre orígenes) en un Web Worker de módulo (`public/voz/piper-trabajador.mjs`).
- **Sin espeak-ng (GPL-3.0):** los fonemas salen de `public/voz/g2p-es.mjs`, código propio. Coincide con espeak-ng `es-419` en el 99,4 % de las palabras (1292 palabras nuevas) y en el 99,9 % tras 5 reglas.
- `src/lib/voz/voz-cliente.ts`:
  - carga al primer uso (al enfocar el texto, para esconder la carga mientras escribes) y guarda el modelo en la caché del navegador;
  - hace un **calentamiento** al cargar (la 1.ª inferencia tardaba el doble);
  - **termina el Worker tras 60 s sin uso** (`release()` no devuelve la RAM de WASM).
- `scripts/preparar-voz.mjs` (lo llama `build.mjs`, sin red): copia el runtime de ORT a `public/ort/`. `npm run voz:preparar` baja la voz de Hugging Face (revisión fija `613b6e5…`) y verifica el **sha256**. Nada de eso entra a git.

**Micrófono.**
- `next.config.ts`: `Permissions-Policy: microphone=(self)` (antes `microphone=()`). La cámara sigue apagada y los iframes no heredan el micrófono.
- Para que «Grabar voz en off» funcionara hubo que arreglar además dos cosas que ya fallaban:
  1. **La lista exacta de tipos de medios (v0.31) rechazaba `audio/webm;codecs=opus`** del grabador (HTTP 415): ahora se comparan sin parámetros. La voz en off nunca había funcionado.
  2. **El shim de subruta no cubría `new Audio(url)`:** la vista previa, la presentación, el video y los efectos pedían `/api/media/…` sin `/canvix` (404, sin sonido). **Afecta a todo el audio de producción en `/canvix`**, no solo a la voz.

**Medidas** (`pruebas/productividad/voz.mjs`, informes `capturas/voz-informe-*.json`; voz.mjs y voz-inteligibilidad.mjs nunca reproducen audio: `--mute-audio`, `play()` forzado a `muted` y los WAV se analizan desde archivo):

| Medida | Resultado |
|---|---|
| Descarga la 1.ª vez | **23,2 MiB** transferidos (Next comprime el `.wasm` de 12,1 a 3,1 MiB; el modelo no comprime). Sin comprimir: 32,2 MiB. 2.ª visita: el modelo sale de la caché (0 bytes) |
| Carga (núcleos P / proxy lento) | 1,8 s / 6,4 s (con el calentamiento) |
| Síntesis por frase corta, núcleos P | 0,3–0,7 s (media 0,5 s) |
| Síntesis por frase corta, **proxy lento** (`taskpolicy -b`, solo núcleos E, WASM 1 hilo) dentro del editor | 2 corridas: media **1,68 s y 1,60 s**; máximo **2,1 s y 2,5 s** (8 de 10 frases < 2 s). El Mac estaba con carga 10–13 por otros agentes. El mismo Worker en una página vacía del mismo origen: 1,0–1,7 s, todas < 2 s |
| RAM extra pico (proceso de la página) | **196–364 MB** según la corrida (la meta del plan es ≤ ~300 MB; igual que u2netp en E0-A4). Tras 60 s sin uso vuelve a la base (el Worker se termina) |
| Audio | 22 050 Hz, pico 0,9, **0 muestras recortadas**, RMS −14 a −16 dBFS |
| Inteligibilidad (whisper large-v3-turbo q5, es) | **WER 6,4 %** (19/296 palabras, 37 frases, servida por Canvix; `capturas/voz-inteligibilidad.json`). Varios «errores» son grafías válidas (quinua/quinoa, cebiche/ceviche) o nombres raros (Huaraz, lúcuma, emoliente). Muestras de 5 frases en la interfaz: 3,1 %, 15,8 % y 2,6 % (el modelo es estocástico: una muestra chica es ruidosa). La investigación midió 4,1 % |
| Vista previa | El elemento arranca solo y avanza (`currentTime` 2,1 s a los 2,5 s), silenciado en la prueba |
| Micrófono | `featurePolicy`: micrófono sí, cámara no. Con un micrófono falso, «Grabar voz en off» guarda el audio («Voz en off agregada») |

**Prueba A/B descartada:** activar la arena de memoria de ORT (`enableCpuMemArena`/`enableMemPattern`) no mejora de forma clara (de 1,50–1,53 s a 1,32–1,43 s, dentro del ruido) y gasta más RAM. Se mantiene apagada.

**Licencias:**
- Voz: modelo MIT (`rhasspy/piper-voices`); datos de voz Ald, **Unlicense** (dominio público); frases de entrenamiento de Tatoeba, **CC BY 2.0 FR** (hay que atribuirlas).
- onnxruntime-web: MIT. `g2p-es.mjs` y el trabajador: código propio, MIT.
- espeak-ng (GPL-3.0) **no se distribuye**: solo se usó como oráculo de prueba. El crédito va en el panel y en el elemento: «Voz: Piper es_MX-ald (rhasspy/piper-voices, MIT). Datos de voz Ald (Unlicense). Frases de entrenamiento de Tatoeba (CC BY 2.0 FR)».

**Salvedades:**
1. **Naturalidad:** no se juzgó de oído, porque aquí no se reproduce audio. Escucha `pruebas/productividad/capturas/voz-*.wav` y `capturas/voz-37/*.wav`; para comparar, `voz-lab/salidas/` (ald-medium y claude-high).
2. **< 2 s en todas las frases:** se cumple en promedio y en una página vacía, pero no siempre dentro del editor con el Mac cargado. Falta medir en una PC Windows real (riesgo ya anotado en la etapa 5). Si se activa el aislamiento entre orígenes de la rama `etapa-ia` (COOP + COEP credentialless), el Worker usará hilos (`crossOriginIsolated`) y debería sobrar tiempo.

## E3-A3 · Tokens del kit de marca ✅ (28-11-2026)

**Qué hace.**
- **Exportar JSON**, con la forma de los Design Tokens del W3C (DTCG): `color.marca.N`, `color.paleta.N.M`, `fuente.titulo` y `fuente.cuerpo` (`$type: fontFamily`), `logo.N` (`$type: asset`), y un bloque `canvix` con el nombre y la versión del formato.
- **Exportar CSS**, con propiedades personalizadas en `:root`: `--brand-name`, `--brand-color-N`, `--brand-palette-N-M`, `--brand-font-heading/body` y `--brand-logo-N: url("…")`.
- **Importar** un `.json` o `.css`: crea un kit nuevo con el nombre del archivo (si ya hay 10 kits, se aplica solo en este navegador y lo avisa).
- **Logos como referencia:** cada logo es un token con la URL de su imagen (`url()` en CSS). Como Canvix guarda los logos como data URL (la API solo acepta `data:image/…`), la referencia lleva la imagen dentro y el archivo se basta solo. Al importar se aceptan también URLs http(s) o `/api/media/<id>`, que se bajan y se pasan a data URL.
- Los topes son los de `/api/brand-kits`: 1–8 colores, ≤ 8 paletas de ≤ 8, fuentes ≤ 60 caracteres, ≤ 8 logos de ≤ 512 KB. Los logos `javascript:` o `text/html` se descartan con aviso.
- De paso, el **panel Marca se tradujo al español** y el nombre del kit nuevo se pide en un campo dentro del panel, no con `window.prompt`. Ambas cosas estaban anotadas en la matriz.

**Evidencia:**
- `src/lib/brand-tokens.test.ts`: 7/7, con un nombre que lleva «», comillas, punto y coma y barra, un color `#rrggbbaa`, una paleta vacía y logos PNG y SVG.
- `pruebas/productividad/marca.mjs`: **12/12**.
  - Kit armado en la interfaz: 2 logos, color 2 = `#123456`, paleta guardada y fuente de títulos cambiada.
  - Se exporta, se estropea el kit, se importa el JSON y se reexporta: el JSON sale **idéntico byte a byte** (3467 B).
  - Lo mismo con el CSS: **idéntico byte a byte** (1925 B). El CSS importado reexportado como JSON también es **idéntico** al original.
  - Los 3 kits quedan en el servidor con los mismos colores, paletas, fuentes y logos.
  - Un archivo sin tokens da un aviso en español.
  - 0 diálogos nativos y 0 errores de consola.
- Capturas: `capturas/marca-tokens.png`, `capturas/marca-1.json` y `capturas/marca-1.css`.

## E3-A4 · «PDF imprenta» en CMYK ✅ (28-11-2026)

**Qué hace.** En Descargar, la opción **«PDF imprenta» (CMYK para imprimir)**: el navegador arma el PDF vectorial de siempre y el servidor lo convierte con Ghostscript:

`gs -dSAFER -dBATCH -dNOPAUSE -sDEVICE=pdfwrite -dCompatibilityLevel=1.6 -dPDFSETTINGS=/prepress -sColorConversionStrategy=CMYK -dProcessColorModel=/DeviceCMYK -dAutoRotatePages=/None`

- `GET /api/export/pdf-cmyk` devuelve solo `{ disponible, maxMb }`, sin publicar la versión de gs.
- `POST /api/export/pdf-cmyk`:
  - exige un `Origin` de la app (sin Origin: 403) y acepta 6 por minuto por IP;
  - corre **un proceso de gs a la vez** (3 en cola), hasta 40 MB (`CANVIX_PDF_CMYK_MB`) y 120 s;
  - usa un entorno mínimo (gs no hereda variables ni claves) y borra los temporales.
- `CANVIX_GS_PATH` permite otra ruta (en Windows busca `gswin64c`).
- **Sin Ghostscript**, la opción dice: «Este servidor no tiene Ghostscript, que es el programa que convierte a CMYK, así que esta opción no está disponible aquí. Descarga el PDF normal y pide a la imprenta que lo pase a CMYK.» El botón queda apagado.

**Arreglo de base encontrado aquí (v0.31):**
- `src/lib/pdf/image-embed.ts` pasaba `<< … >>` a `addStreamObject`, que ya envuelve el diccionario. El XObject de cada foto salía anidado (`<< << /Type /XObject … >> /Length n >>`).
- Poppler y Ghostscript **descartaban la foto**, y en el PDF normal los lectores estrictos tampoco la muestran.
- Ya está corregido, con una prueba de regresión.

**Evidencia** (`pruebas/productividad/cmyk.mjs` + `analizar_pdf.py`, Ghostscript 10.08.0; informes `capturas/cmyk-informe-*.json`, PDFs `capturas/cmyk-entrada-rgb.pdf` y `capturas/cmyk-salida.pdf`):
- El diseño de prueba tiene un rectángulo `#E63946` con borde `#1D3557`, texto vectorial Inter Bold `#02C0CC`, una foto PNG y fondo `#FFF3C4`.
- **Entrada RGB:** `/DeviceRGB` en la foto. **Salida:**
  - **0** `/DeviceRGB`, **0** `/CalRGB`, **0** operadores `rg/RG`;
  - `/DeviceCMYK`, con 3 operadores `k` y 1 `K`;
  - el rojo `#E63946` quedó en C 2,7 %, M 92,9 %, Y 72,9 %, K 0 %;
  - `pdfimages -list`: la foto en **`cmyk`** (antes `rgb`);
  - `pdftotext` lee «Imprenta CMYK»; `pdffonts`: Inter Bold incrustada (subconjunto);
  - la página sigue en 1080 × 1080 pt;
  - `gs -sDEVICE=inkcov`: `CMYK OK`.
- **Sin Ghostscript** (el servidor arrancado con `CANVIX_GS_PATH=/no/existe/gs`): el mensaje en español y el botón apagado (`capturas/cmyk-dialogo-sin-gs.png`).
- API: algo que no es PDF da 400 («El archivo no es un PDF.»); sin Origin, 403.
- Tiempo de la conversión en el servidor para este diseño de 1 página: unos 0,2 s (además de armar el PDF en el navegador).
- 0 errores de consola.
- **No verificado:** que una imprenta real lo acepte (criterio del plan). Hay que llevar el PDF a la imprenta.

---

## Decisiones que necesito del usuario

1. **Ghostscript en el paquete de escritorio (E5): es AGPL-3.0.** Tres caminos:
   - **(a) empaquetarlo** como programa aparte, cumpliendo la AGPL: ofrecer su código fuente y avisar de la licencia. No obliga a abrir Canvix, porque no se enlaza;
   - **(b) licencia comercial de Artifex**;
   - **(c) no incluirlo:** la opción muestra el mensaje y el alumno descarga el PDF normal.
   
   En el **servidor** hay que instalarlo en la imagen (`apt-get install ghostscript` en `Dockerfile.runtime`) y mantenerlo actualizado. Ghostscript procesa archivos que sube el usuario y ha tenido fallas que se saltan `-dSAFER`; si se quiere más aislamiento, conviene correrlo en un contenedor aparte sin red.
2. **Perfil CMYK:** se usa el de Ghostscript por defecto. Si las imprentas de Lima piden FOGRA39 / ISO Coated v2 u otro, se agrega `-sOutputICCProfile=…` (hay que conseguir el `.icc` con licencia que permita distribuirlo).
3. **Voz:**
   - ¿te suena natural? Escucha los WAV (salvedad 1);
   - ¿se ofrece también `es_MX-ald-medium` (63 MB, misma licencia, más calidad, 2,1–2,3 s en el proxy lento) como «calidad alta» para PCs rápidas?
   - Una voz femenina: `es_MX-claude-high` no tiene clara la procedencia de su grabación, así que no se distribuye sin verificarla.
4. **Interactivos en producción:** el interruptor `interactiveCode` del panel de administración viene **encendido** (como las demás funciones de IA). Cada generación gasta hasta 8000 tokens de DeepSeek y cuenta en los topes por hora de la clase. ¿Se deja encendido?

## Notas para unir con las otras ramas y desplegar

- **ORT:** esta rama sirve onnxruntime-web **1.21.0** desde `/canvix/ort/`, copiado de `node_modules` al compilar. La rama `etapa-ia` pasó a **1.31.1** como dependencia directa y sirve su runtime desde `public/ia/`. Al unir, conviene una sola copia. Los archivos que usa la voz (`ort.wasm.min.mjs`, `ort-wasm-simd-threaded.{mjs,wasm}`) también existen en 1.31; hay que volver a correr `voz.mjs`.
- **Aislamiento entre orígenes de `etapa-ia`** (COOP + `COEP: credentialless`): le daría hilos a la voz. Hay que volver a probar los interactivos (`interactivo.mjs`) con COEP: los `srcdoc` heredan la política del padre.
- **Despliegue:**
  - correr `npm run voz:preparar` (baja 20 MB y verifica el sha256) antes o después de compilar, para que `public/modelos/voz/` llegue a `.next/standalone/public/`;
  - instalar Ghostscript en la imagen si se quiere «PDF imprenta»;
  - Next ya comprime el `.wasm` (si nginx lo hace en su lugar, que incluya `application/wasm`).
- **`pruebas/matriz.mjs`** (etapa 0) busca el botón inglés «Apply brand style to page». Ahora dice **«Aplicar el estilo de marca a la página»**; hay que actualizar el selector si se corre la matriz contra esta rama.
- El shim de subruta (`src/app/layout.tsx`, `canvix-subpath.patch`) ahora envuelve `window.Audio`. Conviene llevarlo también al parche, porque el audio de la vista previa en producción está mudo por esa causa.
- Las 4 pruebas de vitest que fallan (`probe`, `provider-logging` e `image-guard`) ya fallaban en `jmd`: simulan el SDK de z-ai, pero el `makeClient` de `canvix-ajustes.patch` hace un `fetch` real para los proveedores que no son z.ai.

## Archivos de prueba y evidencia

- `pruebas/productividad/`:
  - `lab.sh` (app en el puerto 3013 y Gemini en la base local);
  - `interactivo.mjs`, `marca.mjs`, `cmyk.mjs` + `analizar_pdf.py`;
  - `voz.mjs` (`MODO=normal|ecore`), `voz-inteligibilidad.mjs`;
  - `logs/` y `capturas/`.
- Investigación de la voz: `voz-lab/` (INFORME.md, modelos, corpus, salidas y herramientas; el oráculo de espeak-ng no se distribuye).

## Historial

- 28-11-2026: rama creada; E3-A1, E3-A3, E3-A4 y E3-A2 hechas y probadas (en ese orden de commit). Servidor del puerto 3013 apagado al terminar (`lab.sh start` lo vuelve a levantar).
