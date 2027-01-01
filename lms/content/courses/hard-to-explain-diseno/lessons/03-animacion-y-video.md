---
id: de-03
starts_at: 2026-11-05T21:15:00-05:00
title: "Sesión 3 · Animación y video con HyperFrames"
published: true
objectives:
  - id: de-03-o1
    title: Leer un video como una línea de tiempo de escenas, con cortes al pulso
  - id: de-03-o2
    title: Animar en 2D y en 3D sin cansar la vista, con siluetas, texto cinético, collage y profundidad
  - id: de-03-o3
    title: Editar con pedidos al agente (orden, duración, texto, música y formato) y renderizar el MP4
  - id: de-03-o4
    title: Sacar de la misma pieza el flyer de 1080 × 1350 y el estado de 1080 × 1920
recording:
  url: "https://jmd-learn.online/grabaciones/hard-to-explain-diseno--de-03.html"
  passcode: ""
repo:
  url: https://github.com/davrv93/jmd
  ref: main
materials:
  - id: de-03-temario
    title: Programa del taller (PDF, v2)
    kind: pdf
    file: materials/temario-dificil-de-explicar-v2.pdf
    objective_ids: [de-03-o1, de-03-o2, de-03-o3, de-03-o4]
  - id: de-03-willie
    title: "Pieza «Willie, difícil de explicar» de la sesión 1 (el punto de partida)"
    kind: zip
    file: materials/willie/index.html
    objective_ids: [de-03-o1, de-03-o2]
  - id: de-03-m1
    title: GSAP · documentación (la línea de tiempo)
    kind: doc
    url: https://gsap.com/docs/v3/
    objective_ids: [de-03-o1, de-03-o2]
  - id: de-03-m2
    title: Three.js · documentación (el objeto 3D)
    kind: doc
    url: https://threejs.org/docs/
    objective_ids: [de-03-o2]
  - id: de-03-m3
    title: Playwright · introducción (capturas cuadro a cuadro)
    kind: doc
    url: https://playwright.dev/docs/intro
    objective_ids: [de-03-o3]
  - id: de-03-m4
    title: FFmpeg · documentación (del cuadro al MP4)
    kind: doc
    url: https://ffmpeg.org/documentation.html
    objective_ids: [de-03-o3]
  - id: de-03-estudio
    title: "Demo: dirige un video con un agente (39 s)"
    kind: file
    file: materials/demo-estudio-con-agente.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-video
    title: "Video final del recorrido «Dirige un video» (30 s)"
    kind: file
    file: materials/estudio/video-final.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-voz
    title: "Voz del recorrido «Dirige un video»"
    kind: file
    file: materials/estudio/voz.mp3
    objective_ids: [de-03-o3]
  - id: de-03-estudio-musica
    title: "Música del recorrido «Dirige un video»"
    kind: file
    file: materials/estudio/musica.mp3
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-1
    title: "Estudio · colibrí, referencia 1: apertura"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__1-apertura.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-2
    title: "Estudio · colibrí, referencia 2: de lado"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__2-de-lado.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-3
    title: "Estudio · colibrí, referencia 3: de frente"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__3-de-frente.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-4
    title: "Estudio · colibrí, referencia 4: de noche"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__4-de-noche.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-5
    title: "Estudio · colibrí, referencia 5: el ojo"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__5-ojo.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-6
    title: "Estudio · colibrí, referencia 6: aleteo 3D"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__6-aleteo-3d-procedural.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-7
    title: "Estudio · «Mi cafetería de barrio»: música de fondo"
    kind: file
    file: materials/estudio-ver/video-20261105-150809__assets__music__cafe-barrio-bed.mp3
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-8
    title: "Estudio · «Mi cafetería de barrio»: música completa"
    kind: file
    file: materials/estudio-ver/video-20261105-150809__assets__music__cafe-barrio.mp3
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-9
    title: "Estudio · «Mi cafetería de barrio»: video final (15 s)"
    kind: file
    file: materials/estudio-ver/video-20261105-150809__renders__final.mp4
    objective_ids: [de-03-o3]
  - id: de-03-manual-backlot
    title: "Manual de Backlot: modelos, consumo, skills, tutorial p5 + GSAP y personaje corriendo (PDF)"
    kind: pdf
    file: materials/manual-backlot.pdf
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-10
    title: "Estudio · tutorial «¿Qué es un agente?» hecho con p5 + GSAP (27 s, horizontal)"
    kind: file
    file: materials/estudio-ver/tutorial-p5-demo__renders__que-es-un-agente.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-11
    title: "Estudio · tutorial «¿Qué es un agente?» (27 s, vertical para estados)"
    kind: file
    file: materials/estudio-ver/tutorial-p5-demo__renders__que-es-un-agente-vertical.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-12
    title: "Estudio · colibrí, música del tema"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__music__colibri-tema.mp3
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-13
    title: "Estudio · colibrí, clip Veo: de lado"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__veo__e2-lado.mp4
    objective_ids: [de-03-o3]
  - id: de-03-estudio-ver-14
    title: "Estudio · colibrí, clip Veo: de frente"
    kind: file
    file: materials/estudio-ver/colibri-con-veo__assets__video__veo__e5-frente.mp4
    objective_ids: [de-03-o3]
cycle:
  - id: ver
    title: Ver «Willie, difícil de explicar» en pantalla
    tool: zoom
    phase: experiencia
    description: 20 segundos, nueve escenas y una silueta en bits, sin sonido. Trae el mensaje de tu pieza en una frase.
    check: Has visto la clase completa (o la grabación)
  - id: abrir
    title: Abrir un video en Studio
    tool: jmd
    phase: experiencia
    description: Crea un proyecto corto de HyperFrames y mira sus escenas como clips en una línea de tiempo. Pide al agente cambiar un texto y míralo en la vista previa. «Willie» se abre en el navegador, no en Studio.
    check: El texto cambiado se ve en la vista previa
  - id: desarmar
    title: Desarmarlo
    tool: lms
    phase: reflexion
    description: "Por qué «Willie» no cansa la vista: cortes al pulso, pasteles de brillo parejo, ningún corte menor de 0,25 s. Anota tres cortes y su segundo."
    check: Tu storyboard de la pieza del taller en el hilo de la sesión
  - id: conceptos
    title: Escenas, línea de tiempo, 2D y 3D
    tool: vscode
    phase: conceptualizacion
    description: Cada escena tiene inicio y duración; todo el movimiento vive en una línea de tiempo; el render la graba cuadro a cuadro. Siluetas, texto cinético, collage, tarjetas en perspectiva y un objeto 3D.
    check: Identificas en el código la escena y el segundo en que entra el título
  - id: tu-pieza
    title: Tu pieza de 15 a 20 s
    tool: jmd
    phase: experimentacion
    description: Brief, storyboard de cuatro a seis escenas, pedidos al agente, revisión automática y render a MP4.
    check: El MP4 pasa la revisión automática sin errores
  - id: formatos
    title: Otra música, flyer y estado
    tool: jmd
    phase: experimentacion
    description: La misma imagen con otra pista, y las piezas de 1080 × 1350 y 1080 × 1920 para WhatsApp.
    check: "Tres archivos: MP4 horizontal, flyer y estado vertical"
---

Esta guía se completa la semana de la sesión.

## Avance de la clase

Un video escrito en HTML: escenas al pulso, siluetas en bits, collage que cae letra a letra,
profundidad en 3D y render a MP4. De la misma pieza salen el flyer y el estado. Vemos «Willie,
difícil de explicar», que está en los materiales; la leemos como lo que es (una página web con una
línea de tiempo) y después haces la tuya en un proyecto de HyperFrames.

### El ciclo de esta clase

| Fase | En esta clase |
|---|---|
| **1 · Experiencia** | «Willie, difícil de explicar» en pantalla y un proyecto corto abierto en Studio. |
| **2 · Reflexión** | Por qué no cansa la vista: pulso, color y cortes. |
| **3 · Conceptos** | Escenas y línea de tiempo; animación 2D y 3D. |
| **4 · Aplicación** | Tu video en MP4, con flyer y estado. |

### Bloques de la clase (75 minutos)

- 0:00 a 0:05 · «Willie, difícil de explicar» en pantalla: 20 s, nueve escenas y una silueta en bits, sin sonido.
- 0:05 a 0:15 · Un proyecto nuevo en Studio: dos escenas como clips en una línea de tiempo. Un cambio de texto y se ve en la vista previa.
- 0:15 a 0:23 · Desarmar «Willie»: ocho cortes entre los segundos 4 y 6, pasteles de brillo parejo, ningún corte de menos de 0,25 s.
- 0:23 a 0:35 · Cómo piensa HyperFrames: inicio y duración por escena; una sola línea de tiempo; render cuadro a cuadro.
- 0:35 a 0:43 · Animación 2D y 3D: siluetas, texto cinético, collage de PinePaper; tarjetas en perspectiva y un objeto 3D.
- 0:43 a 1:04 · Tu pieza de 15 a 20 s: brief, storyboard, pedidos, revisión automática y render a MP4.
- 1:04 a 1:11 · Otra música, flyer y estado.
- 1:11 a 1:15 · Entregable, «Lo logré» y cierre del taller.

## 1. «Willie» en pantalla y un proyecto en Studio · Experiencia

En una frase: cada escena es una caja que entra en un segundo y dura lo que dura; Studio la
muestra como un clip en una línea de tiempo.

| Segundos | Escena de «Willie» |
|---|---|
| 0 a 2 | Encendido |
| 2 a 4 | Título letra a letra |
| 4 a 6 | Ráfaga de ocho cortes, con cuatro tratamientos de la misma silueta |
| 6 a 10 | Cámara: paneo y zoom |
| 10 a 13 | Profundidad con capas a distinta velocidad |
| 13 a 16 | Salto: aplastar y estirar |
| 16 a 18 | «¿Difícil de explicar?» |
| 18 a 19 | «¡No!» |
| 19 a 20 | Créditos |

Ábrela desde los materiales: el botón «Reproducir» la pone en marcha, la barra espaciadora la pausa
y las flechas avanzan o retroceden un cuarto de segundo. «Willie» lleva su propio reloj en
JavaScript, así que se ve en el navegador y no en Studio. Para Studio creas un proyecto nuevo:

```bash
npx hyperframes init mi-video --skip-skills
cd mi-video
npx hyperframes preview
```

Necesitas Node.js 22 o más nuevo y FFmpeg.

## 2. Por qué no cansa la vista · Reflexión

En una frase: 120 pulsos por minuto, un compás de 2 s, cortes en la rejilla de 0,25 s, fondo
tinta y seis pasteles de brillo parejo para que un corte rápido no destelle.

## 3. Cómo piensa HyperFrames · Conceptos

En una frase: `<section class="clip" data-start="6" data-duration="4">` es la escena, igual que en
«Willie»; `tl.from("h1", { y: 80, opacity: 0 }, 6.5)` es el movimiento en la línea de tiempo; el render
recorre la línea cuadro a cuadro y graba un MP4 de 1920 × 1080 a 30 fps.

## 4. Animación 2D y 3D, con diseño · Conceptos

En una frase: siluetas en bits con tratamientos distintos sin redibujar, texto cinético al pulso,
el collage que cae letra a letra, tarjetas en perspectiva y un objeto 3D con Three.js dentro de la
misma línea de tiempo. El movimiento explica; si solo adorna, se quita.

## 5. Tu video, tu flyer y tu estado · Aplicación

En una frase: de una sola pieza salen el MP4 de 15 a 40 s, la versión con otra música, el flyer
de 1080 × 1350 y el estado de 1080 × 1920.

## Extra · Dirige un video con un agente

La primera escena del LIVE recorre un video real de 30 segundos hecho con un agente de IA. Empieza
con una frase y sigue con una aprobación por etapa: idea, guion, escenas, voz y música, y video.
Es la forma de trabajar de hoy: tú decides qué se hace y cómo debe verse; el agente lo ejecuta.

Ese estudio completo se enseña en el curso **Crea contenido con OpenMontage**: 4 sesiones en vivo
de 1 hora, domingos 15, 22 y 29 de noviembre y 6 de diciembre de 2026, de 9:00 a 10:00 p. m. (Lima).
S/ 50, con certificado. Inscripción por WhatsApp al 986 149 476.

## Tareas

- **Tarea 3 · Video, flyer y estado.** MP4 de 15 a 40 s que pasa la revisión automática, versión
  con otra música y las dos piezas para WhatsApp, con brief y storyboard. Se abre la semana de la
  sesión.
