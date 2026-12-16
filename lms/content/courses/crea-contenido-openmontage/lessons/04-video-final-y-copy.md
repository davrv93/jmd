---
id: om-04
title: "Sesión 4 · Tu video final y su copy"
published: true
starts_at: 2026-12-06T21:00:00-05:00
duration: 60
objectives:
  - id: om-04-o1
    title: Renderizar tu video final y comprobar su formato con la revisión de OpenMontage
  - id: om-04-o2
    title: Escribir el copy para redes con la etapa publish y corregirlo con tu voz
  - id: om-04-o3
    title: Revisar el video antes de publicarlo con criterios de aprendizaje multimedia
  - id: om-04-o4
    title: Presentar tu proyecto final y dar comentarios concretos a tus compañeros
recording:
  url: "https://jmd-learn.online/grabaciones/crea-contenido-openmontage--om-04.html"
  passcode: ""
repo:
  url: https://github.com/calesthio/OpenMontage
  ref: main
materials:
  - id: om-04-m1
    title: Repositorio de OpenMontage
    kind: repo
    url: https://github.com/calesthio/OpenMontage
    objective_ids: [om-04-o1]
  - id: om-04-m2
    title: "OpenMontage en español (README_es.md): instalación, Backlot y autorrevisión"
    kind: doc
    url: https://github.com/calesthio/OpenMontage/blob/main/README_es.md
    objective_ids: [om-04-o1]
  - id: om-04-m3
    title: "Guía de la etapa publish (publish-director.md): título, descripción, hashtags y miniatura"
    kind: doc
    url: https://github.com/calesthio/OpenMontage/blob/main/skills/pipelines/explainer/publish-director.md
    objective_ids: [om-04-o2]
  - id: om-04-m4
    title: "Mayer (2017). Using multimedia for e-learning: los 12 principios con su tamaño de efecto"
    kind: link
    url: https://doi.org/10.1111/jcal.12197
    objective_ids: [om-04-o3]
  - id: om-04-m5
    title: "Guo, Kim y Rubin (2014). How video production affects student engagement (6,9 millones de sesiones en edX)"
    kind: link
    url: https://doi.org/10.1145/2556325.2566239
    objective_ids: [om-04-o3]
  - id: om-04-m6
    title: "Brame (2016). Effective educational videos: resumen de la evidencia, de acceso libre"
    kind: link
    url: https://doi.org/10.1187/cbe.16-03-0125
    objective_ids: [om-04-o3]
cycle:
  - id: ver
    title: Ver la clase
    tool: zoom
    phase: experiencia
    description: Asiste en vivo o mira la grabación.
    check: Has visto la clase completa (o la grabación)
  - id: render
    title: Renderizar tu video final
    tool: terminal
    phase: experimentacion
    description: En la escena 3 pide a tu asistente terminar la etapa compose y comprueba el archivo con ffprobe o en Backlot.
    check: Tienes projects/<tu-proyecto>/renders/final.mp4 y sabes si es vertical u horizontal
  - id: copy
    title: Escribir el copy para redes
    tool: terminal
    phase: experimentacion
    description: En la escena 4 pide la etapa publish, lee el primer renglón y corrige el texto con tu voz.
    check: Tienes exports/metadata/description.txt y una versión corregida por ti
  - id: revisar
    title: Revisar antes de publicar
    tool: lms
    phase: reflexion
    description: En la escena 5 marca la lista de nueve preguntas y anota lo que falta.
    check: Marcaste la lista y sabes qué arreglar y en qué etapa
  - id: presentar
    title: Presentar tu video
    tool: zoom
    phase: reflexion
    description: En la escena 6 muestra tu video, lee el primer renglón de tu copy y cuenta una decisión.
    check: Presentaste tu video o dejaste tu comentario a dos compañeros en el chat
  - id: preguntar
    title: Entregar el proyecto final
    tool: lms
    phase: reflexion
    description: Publica en el hilo de la sesión tu video final (archivo o enlace) y tu copy corregido, en el mismo mensaje.
    check: Tu video y tu copy aparecen en el hilo de la sesión
---

## Avance de la sesión

Última sesión del curso. Partes del proyecto que vienes armando desde la sesión 1 y sales con dos cosas: el archivo final de tu video explicativo y el texto para publicarlo en redes. Ese par es tu proyecto final.

Llega con OpenMontage abierto en tu asistente de IA (Claude Code, Codex, Cursor u otro) y una terminal en la misma carpeta, con el entorno activo:

- macOS y Linux: `source .venv/bin/activate`
- Windows (PowerShell): `.venv\Scripts\Activate.ps1`

Si tu video no está completo, igual sirve: hoy lo cierras con lo que tengas. Un video corto y terminado vale más que uno largo a medias.

## Agenda (60 minutos)

| Min | Escena | Qué haces |
|---|---|---|
| 3 | Bienvenida | El plan de hoy |
| 7 | Teoría: quita lo que sobra | Coherencia, señalización y redundancia (Mayer) y cuánto se mira un video según su duración (Guo, Kim y Rubin) |
| 12 | Guía 1 · Render final | Cierras la etapa compose y compruebas `renders/final.mp4` |
| 10 | Guía 2 · Copy para redes | La etapa publish escribe título, descripción y hashtags; tú los corriges |
| 6 | Guía 3 · Revisión | Nueve preguntas antes de publicar |
| 17 | Presentaciones | Dos minutos por persona: video, primer renglón del copy y una decisión |
| 5 | Cierre | Entrega del proyecto final y lo que sigue |

## Teoría: quita lo que sobra

Richard E. Mayer resume décadas de experimentos sobre cómo se aprende con palabras e imágenes. Tres de sus principios sirven directo para un explicador corto (tamaños de efecto de su revisión de 2017):

- **Coherencia** (d = 0,70): la gente entiende mejor cuando se quita el material interesante pero ajeno al tema: datos curiosos, adornos, música que compite con la voz.
- **Señalización** (d = 0,46): una flecha, un color o un acercamiento que marque lo esencial guía la vista.
- **Redundancia** (d = 0,87): si la voz ya lo dice, no repitas el mismo párrafo en pantalla; deja una palabra clave. En redes mucha gente mira sin sonido y ahí el subtítulo es su único acceso a las palabras: mantenerlo es una decisión práctica, no una conclusión de Mayer.

Guo, Kim y Rubin analizaron 6,9 millones de sesiones de video en cuatro cursos de edX. Los videos cortos se miraron mucho más: con menos de 6 minutos, la mediana fue casi el video completo; con 12 a 40 minutos, cerca del 20 % (cifras según el resumen de Brame, 2016). Eran cursos en línea, no redes sociales, así que tómalo como orientación.

De ahí salen las cuatro preguntas para tu video: ¿sobra algo?, ¿se ve lo esencial?, ¿la pantalla repite la voz?, ¿dura lo justo?

## Render final

En tu asistente:

> Termina la etapa compose de mi proyecto y explícame la revisión final en palabras simples: qué revisaste y qué recomiendas.

Antes de mostrarte el video, OpenMontage lo revisa solo: valida el archivo con ffprobe, saca fotogramas sueltos, mide el audio y comprueba los subtítulos. El resultado queda en `artifacts/final_review.json`; el campo `recommended_action` dice si se presenta (`present_to_user`) o qué etapa repetir.

Luego compruébalo tú en la terminal (cambia `<tu-proyecto>` por el nombre de tu carpeta dentro de `projects/`):

```bash
ls projects/<tu-proyecto>/renders/
ffprobe -v error -show_entries format=duration:stream=codec_name,width,height -of compact=p=0 projects/<tu-proyecto>/renders/final.mp4
python -m backlot open <tu-proyecto>
```

En Windows usa `dir` en vez de `ls`. Cómo leer la ficha técnica:

- `width=1080|height=1920`: vertical, para Reels, TikTok y Shorts.
- `width=1920|height=1080`: horizontal, para YouTube y LinkedIn.
- `h264` y `aac`: se sube a cualquier red.

¿Necesitas otro formato? Pide «una versión 9:16 con el perfil instagram_reels». OpenMontage trae perfiles por red en `lib/media_profiles.py`.

## Copy para redes

Con el render aprobado, pide la etapa publish:

> Pasa a la etapa publish de mi proyecto. Escribe el copy en español de Perú para Instagram Reels, TikTok y LinkedIn: un primer renglón que se entienda sin ver el video, dos o tres líneas con lo que aprende quien lo mira, una invitación a actuar y de 3 a 5 hashtags. No inventes datos que no estén en el guion. Muéstramelo antes de guardarlo.

La herramienta `export_bundle` arma el paquete en `projects/<tu-proyecto>/exports/`: el video, la miniatura y, en `metadata/`, los archivos `metadata.json`, `description.txt` y `tags.txt` (y `chapters.txt` si hay capítulos). No publica nada: solo empaqueta. Las versiones para otras redes te llegan en el chat; guárdalas en un archivo tuyo.

Antes de aprobar:

1. **Lee solo el primer renglón.** En el feed casi solo se ve el inicio; la guía de la etapa pide cuidar los primeros 150 caracteres.
2. **Ponle tu voz.** Cambia lo que tú no dirías y borra lo que exagera. El texto no puede decir nada que el video no diga.
3. **Di que usaste IA.** YouTube y TikTok exigen marcar el contenido hecho con IA que parece real (personas, lugares o hechos). Una animación no lo exige, pero decirlo genera confianza.

## Revisión antes de publicar

La escena 5 trae una lista de nueve preguntas que se guarda en tu navegador:

- **El archivo:** dura lo prometido en la propuesta (±5 %), tiene el formato de la red, se oye la voz sobre la música.
- **Lo que dice y muestra:** cada dato tiene su fuente en la investigación (`artifacts/research_brief.json`), nada sobra y lo esencial está señalado, ninguna toma se repite y los subtítulos se leen sin sonido.
- **El copy:** el primer renglón se entiende solo, termina con una invitación a actuar, dice que usaste IA y da crédito a la música si su licencia lo pide (la licencia está en `artifacts/asset_manifest.json`).

Si algo grande falla, no lo arregles en clase: anótalo, presenta igual y corrígelo en la semana.

## Presentaciones

Unos dos minutos por persona: comparte pantalla, pon tu video (si dura más de un minuto, solo el primer minuto), lee el primer renglón de tu copy y cuenta una decisión que tomaste en alguna etapa. Los demás comentan en el chat con el formato «Me quedo con… / Probaría…».

## Tu proyecto final

Publica en el hilo de la sesión, en un solo mensaje:

1. Tu video final (`renders/final.mp4` o un enlace).
2. Tu copy corregido.

Si lo publicas en una red, comparte también el enlace. Para el segundo video, reusa lo que ya decidiste:

> Quiero un segundo video explicativo de 60 segundos sobre [tu tema nuevo]. Usa el mismo estilo visual, voz y tono que mi proyecto [nombre de tu carpeta en projects/]. Antes de generar nada, muéstrame la propuesta con su costo estimado.

## Fuentes

- Mayer, R. E. (2009). *Multimedia Learning* (2.ª ed.), cap. 4, «Coherence Principle». Cambridge University Press. https://doi.org/10.1017/CBO9780511811678.007
- Mayer, R. E. (2017). Using multimedia for e-learning. *Journal of Computer Assisted Learning*, 33(5), 403–423. https://doi.org/10.1111/jcal.12197
- Guo, P. J., Kim, J. y Rubin, R. (2014). How video production affects student engagement: An empirical study of MOOC videos. *Proceedings of the First ACM Conference on Learning @ Scale (L@S ’14)*, 41–50. https://doi.org/10.1145/2556325.2566239
- Brame, C. J. (2016). Effective educational videos: Principles and guidelines for maximizing student learning from video content. *CBE—Life Sciences Education*, 15(4), es6. https://doi.org/10.1187/cbe.16-03-0125
- YouTube (2024 y 2026). Avisos sobre contenido alterado o sintético y etiquetas de IA, blog oficial de YouTube. TikTok, Normas de la comunidad: Integridad y autenticidad.
- OpenMontage: `pipeline_defs/animated-explainer.yaml`, `skills/pipelines/explainer/publish-director.md`, `tools/publishers/export_bundle.py`, `schemas/artifacts/final_review.schema.json`, `lib/media_profiles.py`.
