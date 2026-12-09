# Taller de clonación de voz · Sesión 1 · Clona tu voz

Miércoles 9 de diciembre, 7:00 p. m. – 8:00 p. m. Lima · 60 minutos.

## Agenda

| Escena | Qué pasa | Min |
|---|---|---|
| 00-bienvenida | Agenda, lugar callado, enlace a los instaladores | 3 |
| 00a-tu-voz-es-una-huella | Teoría 1: codificador de locutor → vector → sintetizador | 6 |
| 00b-la-ia-continua-tu-grabacion | Teoría 2: fichas de códec, el modelo continúa tu muestra | 6 |
| 00c-tu-voz-con-permiso | Teoría 3: consentimiento; caso FCC 2024 | 5 |
| 01-instala-el-laboratorio | VT2 terminal: instalador por sistema | 12 |
| 02-graba-y-clona-tu-voz | VT2 maqueta: grabar, revisar toma, permiso, generar, descargar | 22 |
| 03-tarea-y-cierre | Qué traer el jueves 10 | 6 |

3 + 6 + 6 + 5 + 12 + 22 + 6 = 60 minutos.

La ética va antes de la práctica a propósito: la casilla de permiso aparece al clonar.

## Unos segundos bastan porque tu voz cabe en un vector

| Paso | Figura | Relato |
|---|---|---|
| 1 | Tu grabación → codificador de locutor | El codificador se entrenó en verificación de hablante, con audios con ruido de miles de personas, sin transcripciones. |
| 2 | Sale el vector | Unos segundos → un vector fijo: cómo suenas, no qué dices. Los números del dibujo son de ejemplo. |
| 3 | Texto → sintetizador + vocodificador → audio | Tres redes entrenadas por separado; el vector condiciona al sintetizador. |
| 4 | Sello VOZ NUEVA | Voces no vistas en el entrenamiento «sin actualizar ningún parámetro»; vectores al azar dan voces que no son de nadie. |
| 5 | Punto que recorre el camino | Tus 10–15 s son la entrada; ruido y eco también entran. Puente a grabar bien. |

Jia, Y., Zhang, Y., Weiss, R. J., Wang, Q., Shen, J., Ren, F., Chen, Z., Nguyen, P., Pang, R., Lopez Moreno, I. y Wu, Y. (2018). Transfer Learning from Speaker Verification to Multispeaker Text-To-Speech Synthesis. Advances in Neural Information Processing Systems 31 (NeurIPS 2018), pp. 4485–4495.
https://arxiv.org/abs/1806.04558

## La IA continúa tu grabación

| Paso | Figura | Relato |
|---|---|---|
| 1 | Fichas de tu muestra | Un códec neuronal convierte la onda en fichas; Qwen3-TTS-12Hz: 12,5 por segundo, 80 ms cada una. |
| 2 | Texto de la muestra + texto nuevo, huecos | El modelo recibe texto de la muestra + texto nuevo y las fichas de tu audio: tu audio es el comienzo. |
| 3 | Las fichas nuevas se llenan una a una (clímax) | Predice la ficha siguiente como un LLM predice la palabra siguiente. VALL-E clonaba con 3 s; Qwen3-TTS dice que el par texto–audio conserva mejor la prosodia que solo el vector. |
| 4 | Hotspot: eco | VALL-E conserva la emoción y el ambiente acústico de la muestra. |
| 5 | Sello NO COINCIDE y la nota se corrige | Si el texto no coincide, falla el inicio; el laboratorio transcribe la toma para revisarla. Esto último es observación del laboratorio, no del paper. |

Wang, C., Chen, S., Wu, Y. et al. (2023). Neural Codec Language Models are Zero-Shot Text to Speech Synthesizers. arXiv:2301.02111. Versión de revista: IEEE/ACM TASLP 33 (2025), pp. 705–718.
https://arxiv.org/abs/2301.02111

Hu, H., Zhu, X., He, T. et al. (Qwen Team) (2026). Qwen3-TTS Technical Report. arXiv:2601.15621. Sección 2.2 (tokenizador 12,5 Hz) y 3.3 (clonación por vector o por par texto–audio).
https://arxiv.org/abs/2601.15621

## Una voz clonada sin permiso engaña

| Paso | Figura | Relato |
|---|---|---|
| 1 | Sí · tu voz | Tu voz te identifica como tu rostro o tu firma. |
| 2 | Sí · con permiso / No · sin permiso | El laboratorio exige la casilla «Es mi voz, o su dueño me dio permiso para clonarla». La grabación no se guarda. |
| 3 | Línea de 2024 · 21 de enero, sello FALSO | Llamadas con voz clonada de Biden a votantes de New Hampshire, dos días antes de la primaria. |
| 4 | 8 de febrero · 26 de septiembre | FCC 24-17: voz hecha con IA = «voz artificial», exige consentimiento previo. FCC 24-104: multa de US$ 6 millones a Steve Kramer (por falsear el identificador de llamada); Lingo Telecom pagó US$ 1 millón. |
| 5 | Pastilla con las tres reglas | Tu voz o con permiso · di que es sintética · palabra clave en familia. |

FCC (2024). Declaratory Ruling, Implications of Artificial Intelligence Technologies on Protecting Consumers from Unwanted Robocalls and Robotexts, FCC 24-17, CG Docket 23-362 (adoptado 2 feb., publicado 8 feb.).
https://docs.fcc.gov/public/attachments/FCC-24-17A1.pdf

FCC (2024). Forfeiture Order, In the Matter of Steve Kramer, FCC 24-104 (adoptado 26 set., publicado 30 set.).
https://docs.fcc.gov/public/attachments/FCC-24-104A1.pdf

## Producto comprobado (09-12-2026)

- Laboratorio de voz en `github.com/davrv93/pandora`, `addons/laboratorio-voz/`. Release pública `voz-v1.0.0` (06-12-2026) con `.dmg`/`.zip` (Mac arm64), `.exe` (Windows x64) y `.AppImage` (Linux x86_64).
- Textos de la maqueta copiados de `ui.html` en main: «Tu muestra de voz», «Habla 10 a 15 s, en el idioma del texto, en un lugar sin eco.», «Grabar · hasta 25 s», «Tus tomas», «Revisa que el texto de cada toma diga exactamente lo que se oye.», casilla de permiso, «Generar audio», «Descargar WAV».
- **Ojo:** `voz-v1.0.0` se etiquetó antes del commit `c34ef40` (Clonar rediseñado con tomas transcritas y tope de 25 s). Si no se publica `voz-v1.0.1`, la pantalla de Clonar del instalador no coincide con la maqueta.
- Mac Intel: no hay instalador; la ruta PyTorch desde el código no está probada.
