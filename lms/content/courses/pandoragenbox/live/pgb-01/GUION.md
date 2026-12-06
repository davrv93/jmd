# Tus primeras imágenes con PandoraGenBox

Domingo 6 de diciembre · 15:00–17:00 · Lima · 120 min. Sesión 1 de 2 del Pack Creative AI.

**Qué es PandoraGenBox.** Es el nombre del taller, no una app: no existe una herramienta pública con ese nombre. La práctica usa herramientas reales y gratuitas que funcionan en el celular:

- **Nube:** Gemini (app o gemini.google.com; gratis con un cupo diario que Google puede cambiar; sus imágenes llevan SynthID) y Bing Image Creator (bing.com/create; gratis con cuenta personal de Microsoft, no con cuentas de trabajo o de estudios).
- **Dispositivo:** Draw Things (iPhone o iPad, gratis en el App Store, funciona sin conexión, iOS 15.4 o superior) y Local Dream (Android, código abierto, github.com/xororz/local-dream; SD 1.5 en la NPU de los Snapdragon con Hexagon V68 o superior; CPU o GPU en los demás; trae Real-ESRGAN para ampliar).

## Escaleta

| Min | Escena | Qué pasa |
|---|---|---|
| 0–10 | 00-bienvenida | Agenda, los dos caminos y la escena de prueba (la llama con chalina). |
| 10–18 | 00a · Teoría 1 | Difusión: del ruido a la imagen; el espacio comprimido; la semilla. |
| 18–26 | 00b · Teoría 2 | Límites del celular, nube frente a dispositivo, dos medidas de laboratorio. |
| 26–33 | 00c · Teoría 3 | Resolución nativa frente a ampliada. |
| 33–39 | 01 · Tu camino | Cada alumno elige herramienta y la abre. Encuesta en el chat. |
| 39–52 | 02 · Nube | Prompt de seis partes, un solo cambio, descargar y anotar. |
| 52–65 | 03 · Dispositivo | Descarga del modelo, 512 × 512, 20 pasos, semilla 1234, modo avión. |
| 65–70 | Pausa | 5 min. |
| 70–80 | 04 · Semilla | Base, igual, variante y semilla nueva. |
| 80–105 | 05 · Ficha | Laboratorio: medir y llenar la ficha; tabla de la clase en Zoom. |
| 105–120 | 06 · Cierre | Verificación con los tres criterios, uso responsable, tarea y sesión 2. |

**Escena de prueba:** «Una llama con chalina tejida de colores frente a montañas nevadas al amanecer, ilustración plana, colores cálidos, plano medio, cielo despejado».

**Criterios del laboratorio:** resultados reales registrados; no confundir ampliación con resolución nativa; sin contenido no autorizado.

## Una imagen nace del ruido, paso a paso

| Paso | Figura | Relato |
|---|---|---|
| 1 | Cuadro de ruido | Todo empieza en ruido: el modelo aprendió a quitar ruido poco a poco; para crear, arranca de ruido al azar. |
| 2 | Manchas → formas → imagen | Cada paso limpia un poco: primero manchas, luego formas, al final detalle. Más pasos, más tiempo. |
| 3 | Nota del prompt y líneas guía | Tu texto guía la limpieza: un prompt concreto da resultados más previsibles. |
| 4 | Nota «64 × 64 × 4» y sello 48× | Stable Diffusion limpia una versión comprimida: 16 384 valores en vez de 786 432. Por eso cabe en un celular. |
| 5 | Nota «En tu celular» y punto que recorre | La semilla es el ruido inicial: misma semilla y mismo texto, mismo punto de partida. |

Ho, J., Jain, A. y Abbeel, P. (2020). Denoising Diffusion Probabilistic Models. NeurIPS 33. · Rombach, R., Blattmann, A., Lorenz, D., Esser, P. y Ommer, B. (2022). High-Resolution Image Synthesis with Latent Diffusion Models. CVPR 2022, pp. 10684–10695.

## El celular pone el límite; el modelo decide cuánto se acerca

| Paso | Figura | Relato |
|---|---|---|
| 1 | Celular con tres notas | Memoria, chip y batería con calor: los tres límites. |
| 2 | Caminos nube y dispositivo | En la nube limita el cupo y la conexión; en el dispositivo, la memoria y el chip. |
| 3 | Barra roja de 11,5 s | Stable Diffusion 1.4, 512 × 512, 20 pasos, Galaxy S23 Ultra con optimizaciones de GPU (Google, 2023). |
| 4 | Barra verde de 0,2 s | MobileDiffusion, unos 520 M de parámetros, 512 × 512 en un iPhone 15 Pro. Es investigación, no una app. |
| 5 | Nota «Tu celular» y pastilla | Ningún paper probó tu equipo: hoy lo mides tú. |

Chen, Y.-H. et al. (2023). Speed Is All You Need: On-Device Acceleration of Large Diffusion Models via GPU-Aware Optimizations. arXiv:2304.11267. · Zhao, Y., Xu, Y., Xiao, Z. y Hou, T. (2023). MobileDiffusion: Subsecond Text-to-Image Generation on Mobile Devices. arXiv:2311.16567.

## Ampliar no es crear detalle: anota las dos resoluciones

| Paso | Figura | Relato |
|---|---|---|
| 1 | Imagen nativa con rejilla | La resolución nativa es la que crea el modelo; SD 1.5 trabaja en 512 × 512. |
| 2 | Flecha ×4 e imagen grande | 2048 × 2048 son 16 veces más píxeles calculados desde los mismos 262 144. |
| 3 | Acercamientos «estirar» y «reescalador con IA» | Estirar deja escalones; Real-ESRGAN dibuja bordes nítidos, con detalle inventado. |
| 4 | Ficha con dos líneas | Mira las dimensiones en la información de la foto antes y después de ampliar. |
| 5 | Nota con el criterio | En la ficha, nativa y final van separadas. |

Wang, X., Xie, L., Dong, C. y Shan, Y. (2021). Real-ESRGAN: Training Real-World Blind Super-Resolution with Pure Synthetic Data. ICCV Workshops 2021.

## Notas para el docente

- No prometas tiempos ni resoluciones: los de la teoría son de laboratorio. Los de la clase salen de la ficha de cada alumno.
- Si Gemini llega al límite diario, pasa a Bing Image Creator. Si alguien no puede instalar nada, sigue por la nube: su ficha también vale.
- Prompts de ejemplo sin personas reales ni marcas. Si alguien quiere personas: descritas sin aretes ni accesorios, con ropa sencilla y sin parecido a nadie real.
- Para la sesión 2 (domingo 13, 15:00) pide que traigan su mejor imagen de hoy y su ficha.
