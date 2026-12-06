# Crea sin límites y con IA (JMCanvix · sesión 2)

Domingo 6 de diciembre · 11:30–12:45 · Lima · 75 min. Todo se hace en https://jmd-learn.online/canvix/.

| Escena | Min | Qué pasa |
|---|---|---|
| 00-bienvenida | 5 | Agenda, abrir Canvix, tener a mano foto y textos |
| 00a-una-foto-se-vuelve-capas | 7 | Teoría 1: SAM y MobileSAM |
| 00b-un-sonido-libre-tiene-licencia | 6 | Teoría 2: licencias de Freesound |
| 01-plantilla-y-sonido | 12 | Plantilla + Sound library + Freesound + Vista previa |
| 02-tu-foto-en-capas | 15 | Subidos → Quitar fondo → Captura → Texto |
| 03-textos-y-voz-con-ia | 12 | Chat de IA → textos en dos páginas → Voz con IA |
| 04-comparte-y-descarga | 10 | Compartir, Descargar, Mockups |
| 05-tarea-y-cierre | 8 | Tarea y preguntas |

Total: 75 min.

## Antes de la clase

- En este Canvix la IA externa está apagada (`/canvix/api/ai/capabilities` → `magicWrite`, `translation` y `vision` en `false`).
  Por eso **no** se enseñan «Capas mágicas», «Traducir» ni «Escritura mágica» dentro del editor: no aparecen.
  En su lugar se usa la IA que corre en el navegador (Quitar fondo, Captura, Texto de la imagen, Voz con IA)
  y un chat de IA externo para los textos. Si alguien pregunta por «Capas mágicas» del temario, la Captura
  y el Texto de la imagen hacen ese trabajo: convierten una foto en capas editables.
- Abre una vez Quitar fondo, Captura y Voz con IA en tu laptop para que los modelos queden en caché antes de compartir pantalla.
- Ten una foto de ejemplo con un objeto claro y una etiqueta con texto.

## Teoría 1 · Un clic basta para que una foto se vuelva capas

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota «Tu foto» | Una foto es una sola capa: para la computadora es una cuadrícula de puntos de color; no sabe dónde termina el objeto. |
| 2 | Tres capas apiladas con flechas | La IA propone tres capas: Quitar fondo, Captura mágica y Texto de la imagen; cada una entrega una capa que se mueve o se borra. |
| 3 | El punto viaja a «Objeto» y cae el sello «1 CLIC» | SAM recibe un punto y devuelve la máscara del objeto; no necesita saber qué es. |
| 4 | Nota roja SA-1B | Meta entrenó SAM con más de 1.100 millones de máscaras en 11 millones de fotos; el codificador tiene 632 millones de parámetros. |
| 5 | Nota lila MobileSAM | MobileSAM destila el codificador a 5,78 millones de parámetros; por eso corre en el navegador. Sin WebGPU, Canvix baja unos 22 MB la primera vez. |
| 6 | El punto recorre las capas | Puente: con tu foto vas a quitar el fondo, separar un objeto y convertir el texto de una etiqueta. |

Kirillov, A., et al. (2023). Segment Anything. ICCV 2023, pp. 4015–4026. · https://openaccess.thecvf.com/content/ICCV2023/html/Kirillov_Segment_Anything_ICCV_2023_paper.html
Zhang, C., et al. (2023). Faster Segment Anything: Towards Lightweight SAM for Mobile Applications. arXiv:2306.14289. · https://arxiv.org/abs/2306.14289

## Teoría 2 · Un sonido gratis no siempre es libre

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota «¿Lo puedo usar en un anuncio de mi negocio?» | Gratis no es lo mismo que libre: cada sonido de Freesound tiene la licencia que eligió quien lo subió. |
| 2 | CC0 con sello SÍ | Dominio público: usar, cambiar y vender; no puedes decir que es tuyo. |
| 3 | CC BY con sello CRÉDITO | Uso comercial permitido si nombras al autor. |
| 4 | CC BY-NC con sello NO | Crédito y sin ganar dinero: no sirve para un anuncio. |
| 5 | Regla de Freesound | Una mezcla con un sonido BY-NC solo puede publicarse como BY-NC. Freesound aclara que su resumen no es asesoría legal. |
| 6 | En Canvix | La búsqueda de Freesound en Canvix trae solo CC0 y muestra autor y licencia; los 16 efectos propios también son CC0. |

Freesound. Help · Frequently Asked Questions, sección «Licenses» (consultado el 6-12-2026). · https://freesound.org/help/faq/
Creative Commons. CC0 1.0 Universal. · https://creativecommons.org/publicdomain/zero/1.0/

## Práctica (VT2)

1. **Plantilla y sonido (12 min).** Crear diseño → plantilla → riel «Audio» → «Sound library» (16 efectos CC0, en inglés) → buscador de Freesound (mejor en inglés: rain, whoosh, click) → «Vista previa». Los sonidos solo suenan en Vista previa y Presentar.
2. **Tu foto en capas (15 min).** «Subidos» → «Subir archivos» (imagen hasta 10 MB) → seleccionar la foto → «Quitar fondo» → «Captura» (clic, «Añadir»/«Quitar», «Separar como capa», opcional «Rellenar el hueco en la foto») → «Texto» → «Convertir en capas de texto».
3. **Textos y voz (12 min).** Prompt en el chat de IA de cada uno → pegar textos, «Agregar página» (+) para el segundo idioma → «Audio» → «Voz con IA» → «Generar voz» (voz Aldo, español latinoamericano, hasta 1000 caracteres, ~20 MB la primera vez).
4. **Comparte y descarga (10 min).** «Compartir» → «Copiar enlace» y la regla de acceso (sin dueño = cualquiera con el enlace edita; con dueño = los demás solo ven) → descarga (PNG, JPG, WebP, PDF, PDF imprenta, PPTX, SVG, Video, GIF) → «Mockups» (Polera, Taza, Celular, Caja) → «Descargar PNG».

## Tarea

Terminar el diseño (plantilla + foto en capas + sonido + voz), segunda página traducida, compartir el enlace en el grupo con una descarga en PNG o PDF y dar crédito si usó un sonido CC BY.
