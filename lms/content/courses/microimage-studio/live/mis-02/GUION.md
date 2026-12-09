# MicroImage Studio · Sesión 2

Miércoles 9 de diciembre, 9:00 p. m. Lima · 120 minutos.

La sesión 1 usó MicroImage v9 (`jmd-learn.online/microimage/`). Hoy se trabaja con la v10 (`jmd-learn.online/microimage/v10/`), publicada en paralelo, y cada alumno arma y publica su propia app.

## Aligerar es quitar bits, no rostros

| Paso | Figura | Relato |
|---|---|---|
| 1 | Barras fp32 original y plegado | Cada peso ocupa 32 bits: la síntesis original pesa 93,4 MB; plegar constantes la deja en 32,1 MB con imágenes idénticas. |
| 2 | Barras fp16 e int8 + fórmula | Cuantizar es redondear con escala: r = S·(q − Z) (Jacob et al., 2018). Int8 por canal, solo pesos: 8,3 MB y 44,0 dB de PSNR. Aparte: el paper cuantiza también activaciones y reentrena; aquí no. |
| 3 | Nota «DESCARTADO» | Pesos y activaciones int8 (QDQ estática): 19–21 dB y 1,7× más lenta en WASM. Hay que medir en tu modelo y tu runtime. |
| 4 | Nota de memoria | Int8 tarda lo mismo que fp32 (~370 ms por retrato en la máquina de pruebas). Pestaña: 1 019 → 863 MiB con int8; 545 MiB con `ort.wasm.min.js` 1.22.0. Tamaño, tiempo y memoria se miden aparte. |
| 5 | Nota de destilación | Hinton, Vinyals y Dean (2015). MobileStyleGAN ya es un alumno destilado de StyleGAN2 (Belousov, 2021). Destilar otro pide días de GPU: no se hace hoy. |
| 6 | Puente a la práctica | Ultra Light = mapeo fp16 4,2 MB + síntesis int8 8,3 MB = 12,5 MB: los archivos de la app del alumno. |

Jacob, B. et al. (2018). Quantization and Training of Neural Networks for Efficient Integer-Arithmetic-Only Inference. IEEE/CVF CVPR, pp. 2704–2713.
https://openaccess.thecvf.com/content_cvpr_2018/html/Jacob_Quantization_and_Training_CVPR_2018_paper.html
Hinton, G., Vinyals, O. y Dean, J. (2015). Distilling the Knowledge in a Neural Network. arXiv:1503.02531.
Belousov, S. (2021). MobileStyleGAN: A Lightweight Convolutional Neural Network for High-Fidelity Image Synthesis. arXiv:2104.04767.
Cifras de MicroImage: `~/Downloads/microimage-studio/docs/v10/cuantizacion.md` (tablas synth y synth-ort) y `docs/v10/estado-B.md`.

## Un pedido pasa dos controles: antes y después de generar

| Paso | Figura | Relato |
|---|---|---|
| 1 | Pedido, zona Antes, normalizar | NFKC, invisibles, tildes, letras separadas, leet: «p3rs0na c0n l3nt3s» → «persona con lentes». |
| 2 | Léxico + n-gramas | Léxico con reglas de contexto + clasificador lineal sobre n-gramas con hashing (idea de fastText, Joulin et al., 2017). 349 KB, ~0,02 ms por pedido. |
| 3 | Decisión | Permitir, rechazar o reformular. Conjunto 2: 90,8 % de 239 adversariales rechazados; 90,7 % de 257 legítimos permitidos; v9 permitía 12,8 %. Cifras optimistas: mismo autor. |
| 4 | Rostro, zona Después, detectores, veredicto | MediaPipe Face Landmarker: 52 blendshapes (mouthSmileLeft/Right); clasificador de lentes. «Coincidencia según detectores» / «Alternativa no verificada». |
| 5 | Nota «LÍMITE» | Moderación en el cliente se puede saltar: guía, no control de seguridad. Los detectores no ven aretes. |
| 6 | Puente | moderar(texto) y comprobar(imagen, pedido), en la práctica 2. |

Joulin, A., Grave, E., Bojanowski, P. y Mikolov, T. (2017). Bag of Tricks for Efficient Text Classification. EACL, pp. 427–431. https://aclanthology.org/E17-2068/
Röttger, P. et al. (2022). Multilingual HateCheck. WOAH 2022 (la v10 usa su parte en español, CC BY 4.0, como prueba externa). https://aclanthology.org/2022.woah-1.15/
MediaPipe Face Landmarker: https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker
Cifras de MicroImage: `docs/v10/estado-D.md` y `docs/v10/moderacion.md`.

## Controles comprobados (v10, 09-12-2026)

- **Perfil de rendimiento** en Ajustes avanzados: Ultra Light, Balanced, Photorealistic, Experimental (opcional). También por URL: `?perfil=ultralight`, `?perfil=balanced`, `?perfil=photorealistic`. Se guarda en el navegador (`microimage-v10-profile`).
- Archivos por perfil (registro de modelos): Ultra Light = `q/map-fp16-pesos.onnx` (4,2 MB) + `q/synth-int8-pesos-canal.onnx` (8,3 MB); Balanced = mapeo fp16 + `q/synth-mixta-45db.onnx` (10,0 MB); Photorealistic = mapeo fp16 + `q/synth-fp16-pesos.onnx` (16,2 MB). Los cuatro responden 200 en `https://jmd-learn.online/microimage/q/…`, **sin cabeceras CORS**: el alumno debe descargarlos y servirlos desde su propio sitio.
- Campos de Ajustes avanzados: Semilla (vacía = aleatoria), Truncamiento (0,65 por defecto), Máximo de candidatos, Intensidad de variación del personaje.
- Cada tarjeta muestra «QA …/100 / … ms», los ✓ / ~ por atributo y «Coincidencia según detectores» o «Alternativa no verificada».
- Moderación local de texto (motor del frente D, 349 KB) activa antes de cada generación; si no se permite, responde «Solicitud no procesada» con un mensaje en el chat.
- Runtime: onnxruntime-web en WASM y CPU (`executionProviders: ['wasm']`). **No usa WebGPU.** El SDK rechaza otro backend.
- La v10 tiene SDK en `/microimage/v10/sdk/microimage.js` y un ejemplo en `/microimage/v10/examples/vanilla/`, pero **no sirve desde otro dominio**: crea su Worker con una URL del mismo origen y lee modelos sin CORS. Por eso la app del alumno usa onnxruntime-web directamente.
- No hay clasificador visual de contenido de la salida (NSFWJS quedó como candidato no implementado). No hay repositorio público ni plantilla de la app: el repo `microimage-studio` es privado.

## Notas para el docente

- Práctica 2, parte A: no hagas escribir insultos en el chat de Zoom. Si quieres mostrar un rechazo, escríbelo tú en la v10 con la pantalla compartida.
- Los umbrales de sonrisa (≥ 0,5 / < 0,2) son de partida, no medidos: que cada alumno los calibre con sus retratos.
- MediaPipe no detecta lentes ni aretes: la app del alumno solo comprueba rostro único, sonrisa y seriedad, y debe decir en pantalla lo que no puede comprobar.
- En GitHub Pages el WASM corre con 1 hilo (sin COOP/COEP). La v10 usa 1 hilo a propósito en Ultra Light y Balanced: con COOP/COEP, 2 y 4 hilos bajaron un retrato de 399 a 233 / 153 ms, pero sumaron ~520 MiB al pico de la pestaña (`app/src/core/capability-detector.ts`).
- Licencia: el registro de modelos anota FFHQ CC BY-NC-SA 4.0 (uso no comercial); va en el README del alumno.

## Agenda

8 + 7 + 7 + 30 + 30 + 25 + 13 = 120 minutos.
