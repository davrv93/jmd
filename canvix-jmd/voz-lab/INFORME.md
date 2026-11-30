# Voz IA en el navegador (E3-A2) · investigación · 28-11-2026

Texto en español → voz con una voz **Piper** (ONNX) y **onnxruntime-web 1.21.0** (WASM), dentro de un Web Worker.
**Sin espeak-ng** (GPL-3.0): los fonemas salen de `g2p-es.mjs`, código propio. Todo medido sin ventanas.

## 1. Voz elegida

**`es_MX-ald-x_low` fp32** (español de México, voz masculina «Aldo», 22 050 Hz, 20,0 MiB).

- Es la **única** que cumple **< 2 s por frase corta en núcleos de eficiencia** con WASM de 1 hilo: media 1,39 s y 1,43 s, máximo 1,67 s (dos corridas).
- Es la más liviana: 20,0 MiB de modelo + 12,1 MiB del WASM de ORT (3,2 MiB con gzip) ≈ **32 MiB sin comprimir, ~22 MiB con gzip**. Cabe en el presupuesto de ≤ ~50 MB.
- Es una voz **destilada**: se entrenó desde cero con audio sintético de `ald-medium`, como pide la regla de modelos ligeros.
- Inteligibilidad (whisper): 4,1 % de WER, igual que `ald-medium`. Ver §4.
- **Opcional, «calidad alta» para PCs rápidas: `es_MX-ald-medium` fp32.** Es el mismo locutor y la misma licencia, pesa 60,3 MiB y tarda 0,54 s por frase en núcleos P, pero 2,06–2,30 s en núcleos E (no cumple la meta).
- **Descartadas:**
  - `es_MX-claude-high` es la más inteligible (1,7 %), pero pesa 60 MiB, en núcleos E tarda 1,84 s de media con un máximo de 2,07 s, y no está claro de dónde salió su grabación (ver §2).
  - Las int8: la cuantización dinámica baja el tamaño (`ald-medium` de 60 a 18 MiB; `x_low` de 20 a 8,2 MiB), pero en WASM son **1,4–1,9 veces más lentas** (ConvInteger + DynamicQuantizeLinear) y no mejoran la inteligibilidad (5,1 % y 3,0 %).
  - Las demás voces en español son de España (`es_ES`) o de Argentina (`es_AR`, 114 MB). Se prefirió acento latinoamericano.

## 2. Licencias

| Pieza | Licencia | Fuente |
|---|---|---|
| Datos de voz «Ald» (535 audios, 1 h 33 min, locutor «Aldo») | **Unlicense** (dominio público) | https://huggingface.co/datasets/rmcpantoja/Ald_Mexican_Spanish_speech_dataset |
| Modelos `es_MX-ald-medium` / `es_MX-ald-x_low` | **MIT** (licencia del repositorio `rhasspy/piper-voices`; la ficha de cada voz no fija otra) | https://huggingface.co/rhasspy/piper-voices · fichas en `modelos/*.MODEL_CARD` |
| `ald-medium`: modelo base | rdh, nl_BE, CC0 | ficha del modelo |
| `ald-x_low`: datos de entrenamiento | unas 8 h de audio sintético de `ald-medium` leyendo frases de **Tatoeba (CC BY 2.0 FR)** | ficha del modelo |
| onnxruntime-web 1.21.0 | MIT | npm |
| Piper (arquitectura VITS y formato del modelo) | MIT (rhasspy/piper). **No** usamos piper1-gpl ni su código | — |
| `g2p-es.mjs`, `piper-trabajador.mjs` | código original, MIT (JMD) | este directorio |
| espeak-ng | GPL-3.0. **No se distribuye.** Solo sirvió de oráculo de prueba (`piper-phonemize-cross` en un entorno virtual temporal) | — |

- **Recomendación:** en los créditos de Canvix, poner: «Voz: Piper es_MX-ald (rhasspy/piper-voices, MIT). Datos de voz Ald (Unlicense). Frases de entrenamiento de Tatoeba (CC BY 2.0 FR)». Cuesta poco y cubre la atribución de Tatoeba.
- `claude-high` solo apunta a un Space de Hugging Face con licencia Apache-2.0 (la del código del Space). No dice quién grabó la voz ni con qué permiso. **No se distribuye sin verificarlo.**
- **Cómo se hizo `g2p-es.mjs`:** se escribió desde la fonología del español y se ajustó comparando **solo la salida** de espeak-ng (caja negra). No se leyeron sus reglas fuente (`es_rules`/`es_list`, GPL).

## 3. Archivos que se distribuyen

| Archivo | Bytes | sha256 |
|---|---|---|
| `modelos/es_MX-ald-x_low.onnx` | 20 986 952 | `d8aae54aee9eafb37fb85d6da676facafca31c2d84d11acdca1a5b6dd82b1df6` |
| `modelos/es_MX-ald-x_low.onnx.json` | 4 877 | `5b372adf1f8c8d8f0610b9057fc2df001ad3f5f42cd9d6f853a78bef3f8b0644` |
| (opcional) `modelos/es_MX-ald-medium.onnx` | 63 221 984 | `6ca4b9bc22b3fa19792c212822186fa0f34cb73c1bdced6be83e4038aa946e10` |
| (opcional) `modelos/es_MX-ald-medium.onnx.json` | 6 173 | `94bd0137c7736b2b13ec5c04943e4a0a121b2793ad4bf20c64d625365839edc9` |
| `g2p-es.mjs` | ~27 KB | código |
| `piper-trabajador.mjs` | ~9 KB | código |
| ORT: `ort.wasm.min.mjs` (45 KB), `ort-wasm-simd-threaded.mjs` (26 KB), `ort-wasm-simd-threaded.wasm` (12,1 MiB) | — | de `fork/node_modules/onnxruntime-web/dist` |

- Origen de los modelos: `https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_MX/ald/x_low/` (y `/medium/`).
- El modelo casi no comprime (gzip: 18,8 MB). El `.wasm` de ORT sí (gzip: 3,2 MB).

## 4. Medidas

**Montaje:**
- Servidor sin COOP/COEP, así que WASM corre con **1 hilo**, como dentro de Canvix.
- `chrome-headless-shell` sin ventanas.
- «E» = proxy de PC débil: el navegador se lanzó con `taskpolicy -b` (envoltorio `herramientas/shell-ecore.sh`) y además se aplicó `taskpolicy -b -p` a cada PID. Así corre solo en núcleos de eficiencia.
- «P» = Mac normal.
- Frases cortas: 5 frases de 6–9 palabras. Párrafo largo: 92 palabras, unos 36 s de audio.
- Fuentes: `medidas.json` y `medidas-2-ecore.json` (segunda corrida).

| Voz | MiB bajados | Carga en frío E / P | Carga desde caché E | Frase corta E: media (máx) | RTF E | Frase corta P | Párrafo E | RAM pico extra E / P |
|---|---|---|---|---|---|---|---|---|
| **ald-x_low** | **32,2** | 6,4 s / 1,1 s | 5,4 s | **1,39 s (1,64)** · 2.ª: 1,43 (1,67) | 0,42 | 0,33 s | 15,0 s | 256–386 / 482 MB |
| ald-x_low int8 | 20,4 | 8,3 / 1,6 s | 8,8 s | 2,68 s (2,96) | 0,82 | 0,60 s | 25,3 s | 314 / 426 MB |
| ald-medium | 72,5 | 4,6 / 0,9 s | 3,9 s | 2,30 s (2,69) · 2.ª: 2,06 (2,29) | 0,65 | 0,54 s | 23,2 s | 388–567 / 428 MB |
| ald-medium int8 | 30,0 | 7,4 / 2,1 s | 7,8 s | 3,22 s (3,57) | 0,89 | 1,02 s | 31,2 s | 350 / 357 MB |
| claude-high | 72,4 | 4,0 / 0,9 s | 3,7 s | 1,84 s (2,07) | 0,54 | 0,45 s | 18,5 s | 476 / 628 MB |
| claude-high int8 | 30,0 | 4,7 / 1,0 s | 4,4 s | 2,71 s (3,26) | 0,81 | 0,74 s | 30,3 s | 340 / 450 MB |

**RAM de `ald-x_low` en detalle** (`memoria.mjs`, 3 repeticiones por configuración, RSS del proceso de la página sobre una base de 78 MB):
- tras cargar: **+155 a +250 MB**. Es sobre todo el runtime WASM de ORT compilado, un costo fijo.
- pico con frases cortas: **+306 a +382 MB**.
- pico con el párrafo largo: +311 a +476 MB con trozos de 200–320 fonemas, y **+410 MB con trozos de 120** (el valor por defecto que quedó).
- `graphOptimizationLevel` (`all`, `basic` o `disabled`) no cambia nada.
- Al terminar el Worker, la RAM vuelve a +34–57 MB en la mayoría de corridas; a veces el proceso retiene unos 220 MB hasta que macOS la reclama.
- **Queda por encima de la meta de 300 MB**, igual que u2netp en E0-A4. Mitigación: terminar el Worker tras un rato sin uso y no tener cargados a la vez la voz y un modelo de imagen.

**Carga en E (5–6 s):**
- No es la descarga, que es local y se cachea. Es compilar los 12 MiB de WASM y crear la sesión.
- En producción, sirve el `.wasm` con caché HTTP larga: Chrome guarda el código WASM compilado.
- Además, conviene precargar la voz al abrir el panel, no al pulsar «Generar».

**Audio** (`analisis.json`):
- RMS de −13 a −17 dBFS, pico 0,90 (normalizado por frase), **0 muestras recortadas** en todos los archivos.
- Ritmo a velocidad 1,0 en el párrafo: x_low 166–167 palabras por minuto, ald-medium 156–158, claude-high 155.

**Inteligibilidad** (`analisis-inteligibilidad.json`):
- Conjunto: 37 frases (las 5 cortas + 1 de cada 5 del corpus de evaluación), 296 palabras.
- Transcripción con `whisper-cli` large-v3-turbo q5, en español. WER sin tildes ni puntuación.
- Columnas: «Navegador + g2p-es» = `piper-trabajador.mjs` en el navegador; «Python + espeak-ng» = misma voz y mismo texto normalizado, con los fonemas reales de espeak (referencia).

| Voz | Navegador + g2p-es | Python + espeak-ng |
|---|---|---|
| **ald-x_low** | **4,1 %** (12/296) | 5,1 % (15/296) |
| ald-x_low int8 | 5,1 % | — |
| ald-medium | 4,1 % | 3,7 % |
| ald-medium int8 | 3,0 % | — |
| claude-high | 1,7 % | 1,0 % |

- **Conclusión: nuestro G2P no cuesta inteligibilidad.** Las diferencias con espeak están dentro del ruido: VITS muestrea al azar en cada corrida.
- Unos 3 de los errores se repiten en todas las voces y son de grafía: «cebiche/ceviche», «quinua/quinoa», «lúcuma/Lukuma».
- En el párrafo largo, whisper se salta una oración entera cerca del límite de su ventana de 30 s, con nuestra voz y con la de referencia. Por eso la inteligibilidad se midió frase por frase.
- **Naturalidad: no se evaluó de oído** (por regla, no se reproduce audio). Escúchala tú:
  - `salidas/ecore/es_MX-ald-x_low/*.wav`
  - `salidas/intel-navegador/es_MX-ald-x_low/*.wav`
  - para comparar: las carpetas `es_MX-ald-medium` y `es_MX-claude-high`.

## 5. G2P (`g2p-es.mjs`) frente a espeak-ng `es-419`

Medición: a los dos se les pasa el **mismo** texto ya normalizado y se comparan palabra por palabra, con alineación LCS (`herramientas/comparar.mjs`).

| Corpus | Frases | Palabras | Palabras idénticas |
|---|---|---|---|
| Desarrollo (`corpus/desarrollo.txt`, el que se usó para ajustar las reglas) | 74 | 1114 | 100 % |
| **Evaluación** (`corpus/evaluacion.txt`, 156 frases nuevas): **1.ª pasada, sin ajustes** | 156 | 1292 | **99,38 %** |
| Evaluación, tras 5 reglas generales que salieron de esa pasada | 156 | 1292 | 99,92 % |

- Informes: `corpus/informe-evaluacion-1.json` (primera pasada) y `corpus/informe-evaluacion-final.json`.
- Diferencia que queda: «vóley» → espeak `βˈolˌeɪ`, nosotros `βˈoleɪ`.
- **Qué cubre:**
  - acento primario (tilde, llana o aguda) y secundario (a la izquierda, sílaba rodeada de átonas, nunca la última);
  - palabras átonas y semiátonas (las semiátonas llevan `ˌ`); las de función se acentúan al final de una cláusula;
  - adverbios en «-mente» con dos acentos;
  - b, d, g → β, ð, ɣ según el sonido anterior, también entre palabras;
  - casos especiales de coda b/d/g; d final ante vocal → ð;
  - n → m o ŋ (también entre palabras);
  - «ny» → ɲ; «y» después de n entre palabras → dʒ;
  - «ll» → ʝ o jj; ɾ frente a r; seseo (`es-419`) o θ (variante `es`);
  - x → ks o s; diptongos (`aɪ eɪ oɪ aʊ eʊ`), triptongos e hiatos (incluidos los hiatos de i/u tras líquida y de «ü»);
  - e abierta `ɛ` en sílaba tónica antes de n + consonante.
- **`normalizar()` cubre:**
  - cifras, incluido «un» y «veintiún» delante de sustantivo;
  - decimales («coma» o «punto»), miles, porcentajes, S/, $ y €, céntimos;
  - fechas (dd/mm/aaaa), horas (7:30), ordinales (1.º, 3er);
  - DNI, RUC y celulares cifra por cifra; unidades (kg, px, dpi, MB…); siglo + número romano;
  - abreviaturas (Dr., Sra., Jr., Av., N.º, etc., p. m.);
  - siglas: se leen como palabra si se pueden silabear (UNI, ONU, SUNAT); si no, letra por letra (PDF, BCP, IA, DNI);
  - palabras sin vocal se deletrean; camelCase; correos y webs;
  - unos 70 préstamos frecuentes en clase (YouTube → «yutub», WhatsApp, wifi, mockup…);
  - emojis fuera; paréntesis, puntos suspensivos y rayas → pausa.

## 6. Límites conocidos

- Los préstamos y nombres extranjeros que no estén en la tabla `PRESTAMOS` se leen con reglas del español.
- Las siglas ambiguas se deciden por una heurística: si se puede silabear, se lee como palabra.
- «1,500» se lee como miles y «3,5» como decimal (heurística: 3 cifras después del separador = miles).
- La variante `es` (España) solo cambia c/z → θ. **No se midió.** Todas las voces latinoamericanas usan `es-419`.
- Un texto largo se parte en trozos de ≤ 120 fonemas por las comas, para cuidar la RAM. Una cláusula muy larga sin comas se corta entre palabras.
- Tope de 3000 caracteres por pedido.
- Un WAV de 16 bits a 22 050 Hz pesa unos 43 KB por segundo: 1 minuto ≈ 2,6 MB. Cabe en `CANVIX_MAX_MEDIA_MB=20`.

## 7. Cómo integrarlo en Canvix

1. **Dónde va cada archivo:**
   - **Código:** copia `g2p-es.mjs` y `piper-trabajador.mjs` a `fork/public/voz/` → `/canvix/voz/…`. El Worker importa `./g2p-es.mjs`, así que van en la misma carpeta.
   - **ORT:** `ort.wasm.min.mjs`, `ort-wasm-simd-threaded.mjs` y `ort-wasm-simd-threaded.wasm` en una ruta común, por ejemplo `/canvix/ort/`. Conviene compartirla con el quitafondos de E1-A1. Lo mejor es copiarlos desde `node_modules` en `scripts/build.mjs`, sin subirlos a git.
   - **Modelo:** `es_MX-ald-x_low.onnx` y su `.onnx.json` en `/canvix/modelos/voz/`, fuera de git: un script los baja y comprueba el sha256 de §3.
   - **Comprueba con `curl -I` bajo Next** que `.mjs` salga como JavaScript (un Worker de módulo lo exige) y `.wasm` como `application/wasm` (compilación en streaming).
2. **Hilo de la interfaz:**
   - Crea el Worker con `new Worker(\`${basePath}/voz/piper-trabajador.mjs\`, { type: 'module' })`.
   - Precárgalo al abrir el panel con `{ tipo: 'cargar', modeloUrl, configUrl, ortBase, trozo: 120 }`, usando **URL absolutas**.
   - Después envía `{ tipo: 'hablar', id, texto, velocidad }`. Llega `{ tipo: 'audio', wav }`.
   - Con eso arma un `new Blob([wav], { type: 'audio/wav' })`, súbelo igual que un sonido de la biblioteca o un audio subido (`/api/media`) y crea el `AudioElement`: `name` = primeras palabras del texto, `duration` = `segundos`, `peaks` y `bpm` con el análisis que ya existe en la subida, `credit` = `{ provider: 'Voz IA (Piper es_MX-ald)', author: 'JMD', license: 'MIT / Unlicense', url: '' }`.
   - Termina el Worker (`worker.terminate()`) tras ~60 s sin uso: devuelve la RAM de WASM.
3. **Contrato de mensajes** (también en la cabecera de `piper-trabajador.mjs`):
   - **Entra:**
     - `{tipo:'cargar', modeloUrl, configUrl, ortBase, trozo?=120, optimizacion?='all'}`
     - `{tipo:'hablar', id, texto, velocidad?=1}`
     - `{tipo:'liberar'}`
   - **Sale:**
     - `{tipo:'progreso', id?, fase:'descarga'|'preparando'|'voz', pct}`
     - `{tipo:'listo', deCache, hilos, ms:{descarga, sesion}}`
     - `{tipo:'audio', id, wav:ArrayBuffer, segundos, ms, frases, ipa}` (el `wav` se transfiere, no se copia)
     - `{tipo:'error', id?, mensaje}` en español con «tú», por ejemplo «Escribe un texto para convertirlo en voz.» o «El texto es muy largo: el máximo es 3000 caracteres.»
     - `{tipo:'liberado'}`
4. **Velocidad por defecto recomendada:**
   - **0,95 para `ald-x_low`**: a 1,0 va a ~166 palabras por minuto; con 0,95 queda en ~158, más cómodo para instrucciones.
   - 1,0 para `ald-medium`.
   - En la interfaz, un deslizador de 0,8 a 1,25.
5. **CSP:** ya están `worker-src 'self' blob:` y `'wasm-unsafe-eval'` (la CSP es de solo informe). No se piden recursos de terceros: todo sale de `/canvix/`.
6. **Textos de la interfaz** (sugeridos):
   - «Voz con IA»
   - «Escribe lo que quieres que diga»
   - «Generar voz»
   - «Descargando la voz (20 MB, solo la primera vez)…»
   - «Preparando la voz…»
   - «Voz lista: se agregó a tu diseño»

## 8. Herramientas de prueba (no se distribuyen)

- `herramientas/oraculo.py` — fonemas de espeak-ng mediante `piper-phonemize-cross`.
  - La rueda `piper-tts` 1.8.0 para macOS arm64 trae una ruta de datos de espeak fija de su compilación y falla. Por eso se usó `piper-phonemize-cross`, el fork de rhasspy con el que se entrenaron estas voces.
- `herramientas/comparar.mjs` — compara el G2P con el oráculo.
- `herramientas/cuantizar.py` — prueba de int8.
- `herramientas/referencia.py` — audio de referencia en Python.
- `herramientas/lote.mjs` — síntesis por lotes en el navegador.
- `herramientas/analizar.mjs` — duración, RMS, recorte, whisper y WER, todo desde archivo.
- `herramientas/shell-ecore.sh` — lanza el navegador con `taskpolicy -b`.
- Arneses de medida: `medir.mjs`, `memoria.mjs`, `servidor.mjs` (127.0.0.1, puertos 8781–8784), `prueba.html`.
- El entorno virtual de Python está en el scratchpad de la sesión y es desechable.
