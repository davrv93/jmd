---
id: cdv-01
title: "Sesión 1 · Clona tu voz"
starts_at: 2026-12-09T19:00:00-05:00
published: true
duration: 60
objectives:
  - {id: cdv-01-o1, title: "Explicar cómo una IA aprende una voz con pocos segundos de muestra y por qué el texto de la muestra debe coincidir con lo que se oye"}
  - {id: cdv-01-o2, title: "Instalar el Laboratorio de voz en Mac, Windows o Linux"}
  - {id: cdv-01-o3, title: "Grabar una muestra limpia de 10 a 15 s, clonar tu voz y generar tu primer audio"}
  - {id: cdv-01-o4, title: "Aplicar las reglas de consentimiento: solo tu voz, o una con permiso"}
materials:
  - {id: cdv-01-instaladores, title: "Instaladores del Laboratorio de voz v1.0.0 · Mac (chip Apple), Windows y Linux", kind: link, url: https://github.com/davrv93/pandora/releases/tag/voz-v1.0.0, objective_ids: [cdv-01-o2]}
  - {id: cdv-01-codigo, title: "Código fuente del Laboratorio de voz (addons/laboratorio-voz)", kind: link, url: https://github.com/davrv93/pandora/tree/main/addons/laboratorio-voz, objective_ids: [cdv-01-o2]}
  - {id: cdv-01-guia, title: "Guía de instalación · instalador por sistema y ruta desde el código fuente", kind: file, file: materials/instalar-laboratorio-de-voz.md, objective_ids: [cdv-01-o2]}
recording:
  url: ""
  passcode: ""
---

**Miércoles 9 de diciembre, 7:00 p. m. – 8:00 p. m. (hora de Lima).** En vivo por Zoom.

Clonas tu voz en tu propia computadora: grabas de 10 a 15 segundos, el Laboratorio de voz aprende cómo suenas y luego dice con tu voz el texto que escribas. Todo corre en tu equipo y tu grabación no se guarda.

## Qué hacemos

- **Teoría (17 min):** cómo una IA resume tu voz en un vector con unos segundos de audio (Jia et al., 2018), por qué el modelo *continúa* tu grabación y copia hasta su eco (VALL-E, 2023; Qwen3-TTS, 2026), y por qué solo se clona una voz con permiso (el caso de la voz falsa de Biden y la FCC, 2024).
- **Instalación (12 min):** el Laboratorio de voz en Mac, Windows o Linux.
- **Práctica (22 min):** **¡Clona tu voz!** Graba 10 a 15 s, revisa que el texto de la toma diga exactamente lo que se oye, genera tu primer audio y descárgalo en WAV.
- **Cierre (6 min):** tarea para la sesión 2.

## Antes de la clase

1. **Instala el Laboratorio de voz** con el instalador de tu sistema (enlace en el material de la sesión):
   - Mac con chip Apple (M1 o posterior): `.dmg`;
   - Windows 10/11: `.exe`;
   - Linux de 64 bits: `.AppImage`.
2. **Ábrelo una vez antes de la clase** para que instale sus paquetes y baje los modelos de voz. La primera vez baja varios GB y tarda según tu internet; si se corta, sigue donde quedó.
3. Ten **8 GB libres** en el disco y, de preferencia, 8 GB de RAM o más.
4. Prepara un **lugar callado** y un micrófono: el de tus audífonos, el de la laptop o el del celular.

Si tu Mac tiene procesador Intel o el instalador no abre, revisa la ruta desde el código fuente en la guía de instalación y escríbenos por WhatsApp al 986 149 476 antes de la clase.

## Te llevas

El código fuente y el instalador del Laboratorio de voz, y tu primer audio con tu voz clonada.

**Sesión 2:** jueves 10 de diciembre, 7:00 p. m. – 8:00 p. m. Texto a voz por escenas, «Describir voz» y demo de canción.
