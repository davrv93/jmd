# Estado de la etapa «IA de imagen en el navegador» (agente IA)

Rama **`etapa-ia`** del fork, en el worktree `~/Documents/jmd/canvix-jmd/wt-ia/` (sale de `jmd` @ 9987bd7). Sin push.
App de esta rama: `./laboratorio-ia.sh build|start|stop|status` → `http://localhost:3001/canvix`, base `canvix_ia` en `canvix-local-db`.

Estados: ⬜ pendiente · 🔄 en curso · ✅ hecha · ❌ rechazada · ⏸️ bloqueada

| ID | Actividad | Estado | Fecha | Verificación (resumen; detalle abajo) |
|---|---|---|---|---|
| E1-A1 | Quitafondos propio en el navegador (u2netp) | ✅ | 28-11-2026 | Sin @imgly ni staticimgly.com (0 peticiones a terceros); 512 px en 1,3 s la 1.ª vez (con 9,1 MB de bajada en gzip) y 0,24 s después. RAM: ver la tabla; **con WebGPU cumple los 300 MB (+228–240 de huella); con WASM queda entre +300 y +332 (0–11 % por encima)** |
| E1-A3 | OCR → capas de texto (PP-OCRv5 mobile) | ✅ | 28-11-2026 | 99,5 % y 98,7 % de caracteres bien en dos carteles en español con tildes, ñ, ¿ ¡ (meta > 90 %) |
| E2-A1 | Borrador mágico (pincel arreglado + MI-GAN) | ✅ | 28-11-2026 | Pincel de v0.31 arreglado; 5 casos sin costuras (razón 0,98–1,20) y 0 px tocados fuera de la zona; 0,9 s en WASM. Ojo: en el ladrillo el patrón no se reproduce dentro del hueco, y la RAM ≤ 300 MB del plan solo se cumple con WebGPU (+223; WASM +589) |
| E2-A2 | Captura mágica (MobileSAM) | 🔄 | 28-11-2026 | Hecha y en el editor: IoU 0,990 / 0,980 (2 clics) / 0,975 / 0,940 / 0,973. La imagen se prepara al abrir el diálogo y **cada clic tarda 0,56 s en el proxy lento** (0,16–0,33 s en el editor); pero **preparar la imagen tarda 5,5 s (4 hilos) / 11 s (1 hilo) en el proxy** (meta «< 3 s por imagen»), aunque va en segundo plano. Con WASM en núcleos normales, 1,0 / 2,6 s; con WebGPU, 0,8 s |
| E2-A3 | Expansión mágica (MI-GAN por ventanas) | ✅ | 28-11-2026 | Arena, pasto y cielo sin costuras (0,99–1,14); la foto no se mueve. En el pasto se ve, de cerca, una banda suave en el eje del reflejo; una foto con estructura (madera) muestra el reflejo |
| E2-A4 | Mejorar calidad (realesr-general-x4v3) | ✅ | 28-11-2026 | Nitidez 1,11 frente a 0,18 de Lanczos (×2) y 0,57 frente a 0,03 (×4), visiblemente más nítida. Tiempos medidos; el «×2 de 512 px < 5 s en WASM» del plan solo se cumple con WebGPU (1,4 s; WASM 5,3 s con 4 hilos) |

## Decisiones

- 27-11-2026 · **Borrador y expansión mágicos con MI-GAN** (decisión del usuario: «usa el borrador mágico»). MI-GAN 512 es el modelo por defecto. LaMa int8 queda solo como alternativa opcional y documentada detrás del mismo interruptor, y solo si cabe en el presupuesto (no se le dedica mucho tiempo).
  - 28-11-2026: **LaMa int8 no cabe** (59 MB, ~1,5 GB de RSS extra en Node, 1,5 s a 512 px con 4 hilos y solo 10,5 dB frente a su propio fp32: las capas FFT se rompen en int8). Se borró y no está en el interruptor.
  - El interruptor es `NEXT_PUBLIC_CANVIX_BORRADOR` (`src/lib/ia-navegador.ts`): `migan` (por defecto) · `migan256` (la mitad de RAM, menos detalle) · `difusion` (el relleno sin modelo que ya traía Canvix; oculta «Expandir»). **Falta la decisión del usuario sobre la licencia de MI-GAN para producción** (ver «Decisiones abiertas»).
- 28-11-2026 · **Aislamiento de origen con `COEP: credentialless`** (no `require-corp`) en todas las páginas, más `COOP: same-origin`. Da hilos de WASM (3–4× más rápido que 1 hilo) sin romper Google Fonts ni las fotos de stock (se piden sin cookies). Va en todas las páginas y no solo en `/design` porque el inicio abre el editor con navegación del cliente: cuenta el documento cargado primero. Nada en la app usa ventanas de otro origen (sin OAuth en ventana; los enlaces abren con `noopener`) ni iframes de otro origen en el editor (los plugins están apagados en esta compilación). Safari no tiene `credentialless`: allí corre con 1 hilo. Cuando el agente «editor» sirva las fuentes desde Canvix, se podrá pasar a `require-corp` si se quiere.
- 28-11-2026 · **onnxruntime-web 1.31.1** como dependencia directa (antes llegaba 1.21.0 colgado de @imgly). WebGPU con la variante JSPI (wasm de 17 MB) cuando el navegador la tiene; si no, asyncify (27 MB).
- 28-11-2026 · **Motor «Este equipo» por defecto** solo si se compila con `NEXT_PUBLIC_CANVIX_MOTOR_IMAGEN=device` (el laboratorio de esta rama lo hace). Sin la variable se mantiene el comportamiento de Canvix (proveedor).
- 28-11-2026 · El módulo canónico vive ahora en el fork: `public/ia/` (cliente, trabajador, `imagen.mjs` y una tarea por función). `ia-navegador/` conserva el prototipo de la etapa 0 y el arnés de medidas (`servidor-tareas.mjs`, `medir-tareas.mjs`, `memoria-ort.mjs`, `nodo-tarea.mjs`, `pruebas/`).

## Decisiones abiertas

1. **Licencia de MI-GAN para producción.** Código y pesos MIT (verificado en `LICENSE-WEIGHTS`), pero entrenado con Places2 (términos de investigación) y destilado de Co-Mod-GAN (licencia NVIDIA no comercial); el autor no se pronunció. Si no se acepta: `NEXT_PUBLIC_CANVIX_BORRADOR=difusion` (borrador sin modelo, sin expansión). No hay otra alternativa ligera con licencia limpia probada: LaMa (Apache-2.0) no cabe ni en int8.
2. **RAM de WASM.** Con WebGPU caben todas menos la Captura, que queda en +318 MB (un 6 % de más); con solo WASM, el runtime de ORT ya suma unos 90–130 MB antes de cargar ningún modelo. Palanca pendiente: compilar onnxruntime-web con solo los operadores de nuestros modelos (emscripten, ~1 h). Ver la tabla.

## Veredicto por actividad (criterios del encargo y del plan v2)

| ID | Criterio | Resultado | Veredicto |
|---|---|---|---|
| E1-A1 | Sin @imgly ni staticimgly.com; motor local con u2netp desde `/canvix/modelos`; < 3 s a 512 px; RAM hacia ≤ 300 MB | 0 peticiones a terceros; 1,3 s la 1.ª vez y 0,24 s después en el editor. RAM: WebGPU +228–240 MB de huella; WASM +300–332 (antes 366–466 de RSS; hoy RSS +381–420) | **Cumple** (RAM: cumple con WebGPU; con solo WASM queda un 0–11 % por encima) |
| E1-A3 | > 90 % de caracteres en un cartel en español | 99,5 % y 98,7 % (tildes, ñ, ¿ ¡, precio «S/ 49,90») | **Cumple** |
| E2-A1 | Pincel arreglado; 5 casos sin costuras visibles; (plan) 512 px < 4 s en WASM y RAM ≤ 300 MB | Pincel arreglado; costura 0,98–1,20 y 0 px tocados fuera; 0,9 s (4 h) y 1,35 s (1 h) en WASM. RAM: WebGPU +223 MB; WASM +589–596 | **Cumple** en calidad y tiempo; **RAM solo con WebGPU** (con WASM, el doble). En el ladrillo el patrón no se rehace dentro del hueco |
| E2-A2 | IoU > 0,85 en 5 casos; < 3 s por imagen en el proxy | IoU 0,940–0,990 (la astronauta con 2 clics: con 1, 0,755, porque el casco que sostiene no entra). Preparación de la imagen al abrir: 5,5 s (4 h) y 11 s (1 h) en el proxy; cada clic después, 0,56 / 0,66 s; WebGPU 0,8 s en total | **No cumple** el tiempo por imagen en el proxy (sí por clic, y sí con WASM en núcleos normales: 1,0 / 2,6 s, o con WebGPU) |
| E2-A3 | Fondos tipo textura sin costuras | Arena, pasto y cielo: costura 0,99–1,14, la foto no se mueve. Banda suave en el eje del reflejo del pasto, visible de cerca | **Cumple** (lento sin WebGPU: 9 s con 1 hilo, 25–41 s en el proxy; 1,7 s con WebGPU) |
| E2-A4 | Visiblemente más nítido; tiempos (plan: ×2 de 512 px < 5 s en WASM) | Nitidez 1,11 frente a 0,18 (×2) y 0,57 frente a 0,03 (×4). ×2 de 512 px: 5,3 s (4 h), 18,5 s (1 h), 30 s en el proxy; 1,4 s con WebGPU | **Cumple** nitidez; **no cumple** los 5 s del plan en WASM (sí con WebGPU) |

## Medidas (resumen; la tabla completa está en `ia-local/API.md` §5 bis)

Huella = `phys_footprint` de macOS (lo que muestra el Monitor de Actividad); entre paréntesis el RSS. Proxy = navegador con `taskpolicy -b`. Mac cargada por otros agentes (carga 5,7–10,7): tiempos como cota alta.

| Función | Descarga (modelo + runtime) | RAM extra pico WASM 4 h / 1 h | RAM WebGPU | s WASM 4 h / 1 h (frío) | s proxy 4 h / 1 h (frío) | s WebGPU |
|---|---|---|---|---|---|---|
| Quitar fondo 1024 px | 4,4 + 14,2 MB | +332 / +320 (+420 / +404) | +240 (+363) | 0,52 / 1,12 | 3,0 / 5,3 | 0,42 |
| OCR cartel | 12,1 + 14,2 | +296 / +356 | +242 | 0,66 / 1,23 | 3,6 / 5,9 | 0,56 |
| Borrar 1024×768 | 26,7 + 14,2 | +596 / +589 (+652 / +715) | +223 | 0,89 / 1,35 | 4,4 / 6,4 | 0,80 |
| Expandir → 1024×768 | 26,7 + 14,2 | +741 / +655 | +275 | 3,2 / 9,1 | 25 / 41 | 1,7 |
| Captura (imagen / cada clic) | 21,8 + 14,2 (WebGPU: 42,6 + 17,1) | +471 / +506 | +318 | 1,0 / 2,6 (clic: 0,07 / 0,19) | 6,1 / 11,5 (clic: 0,56 / 0,66) | 0,80 |
| Mejorar ×2 512 → 1024 | 4,6 + 14,2 | +237 / +218 | +233 | 5,3 / 18,5 | 30 / 78 | 1,4 |
| Mejorar ×4 256 → 1024 | 4,6 + 14,2 | +183 / +173 | +234 | 1,6 / 5,2 | 8,7 / 21 | 0,60 |

De dónde sale la RAM (u2netp, `ia-navegador/memoria-ort.mjs`): instanciar el runtime de ORT con un modelo de un nodo ya suma ~130 MB de RSS; la sesión de u2netp +75 MB y su 1.ª inferencia +155 MB. MI-GAN 512: runtime +145, sesión +214 con pesos fp16 (+145 en fp32) y 1.ª inferencia +400. Arena, patrón de memoria y nivel de optimización no cambian nada.

## Rama y commits (`etapa-ia`, sobre `jmd` 9987bd7; sin push)

| Commit | Qué |
|---|---|
| 87b3b0f | E1-A1 · quitafondos propio con u2netp, sin @imgly; módulo `public/ia`, COOP/COEP, `scripts/ia-preparar.mjs` |
| c17f755 | E1-A3 · «Texto de la imagen → capas de texto» (PP-OCRv5 mobile) |
| b9466fa | E2-A1 · borrador mágico con MI-GAN y arreglo del pincel de v0.31; interruptor `NEXT_PUBLIC_CANVIX_BORRADOR` |
| 26bd34e | arreglo: el diálogo del borrador se salía de la pantalla (fallo de v0.31) |
| eeed057 | E2-A2 · «Captura mágica» (MobileSAM) |
| 8984f57 | E2-A3 · «Expansión mágica» (MI-GAN por ventanas) |
| 715556c | E2-A4 · «Mejorar calidad» (Real-ESRGAN compacto) |
| 6690eeb | remuestreo sin copia Float32 (menos RAM pico) |
| 9fa62f6 | avisos de terceros (`public/ia/AVISOS-DE-TERCEROS.txt`) |
| 5b73ef7 | Captura en fp32 con WebGPU e int8 con WASM |
| 0cb0fe8 | MI-GAN 512 con pesos fp32 (menos RAM pico) |
| f17f569 | Captura: prepara la imagen al abrir el diálogo y elige la máscara con la regla de SAM entre las estables (arregla el caballo en fp32) |
| 350a604 | Diálogos sin errores de lint de React (tsc y eslint limpios; vitest igual que `jmd`: 4 fallos previos de las pruebas del proveedor de IA) |

Los modelos (`public/modelos/`: 71 MB los que usa por defecto con WASM; 114 MB si además se baja MobileSAM fp32 para WebGPU; cada función baja solo los suyos al primer uso) y el runtime (`public/ia/ort/`) no van a git; `scripts/ia-preparar.mjs` los verifica por sha256 en `prebuild`/`predev` (con `IA_MODELOS_ORIGEN=<carpeta o URL>` los trae de un espejo). Los derivados propios (MI-GAN fp32/256, MobileSAM int8, Real-ESRGAN ONNX) se regeneran con `ia-local/herramientas/`.

## Evidencia

- Prueba del editor: `pruebas/ia-editor.mjs` (20 pasos, 20 cumplen; registro en `pruebas/logs/ia-editor-final.log`) → `pruebas/capturas/ia-editor-informe.json` y `pruebas/capturas/ia-*.png` (capturas, resultados y comparaciones lado a lado: `ia-borrar-*-comparacion.png`, `ia-expandir-comparacion.png`, `ia-mejorar-x2-comparacion.png`).
- Medidas: `ia-navegador/medidas/tareas-*.json`, `campana-28-11.log`, `memoria-ort-*.json`.
- Pruebas de cada modelo en Node (mismo código): `ia-navegador/pruebas/{ocr,borrar,segmentar,mejorar}/`.

## Pendiente / siguiente

- Decisión del usuario sobre la licencia de MI-GAN (arriba).
- onnxruntime-web con solo nuestros operadores (para bajar los ~130 MB fijos del runtime en WASM).
- Respaldo en el servidor (`ia-local/nodo`) para Borrar, Expandir, Captura y Mejorar ×2 en PCs sin WebGPU: las tareas ya corren en onnxruntime-node, falta cablear las rutas 501.
- Probar en Windows real de 4 GB (WebView2/Edge) con `ia-navegador/medir-tareas.mjs`.
- `bun.lock` sigue nombrando @imgly (el proyecto compila con npm; no se regeneró).
- Idea: que «Texto de la imagen» pueda borrar el texto original con el borrador mágico (como el «Grab text» de Canva).
