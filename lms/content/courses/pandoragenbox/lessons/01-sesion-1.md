---
id: pgb-01
title: "Sesión 1 · Tus primeras imágenes con PandoraGenBox"
starts_at: 2026-12-06T15:00:00-05:00
published: true
duration: 120
objectives:
  - {id: pgb-01-o1, title: "Explicar cómo un modelo de difusión convierte ruido en una imagen y por qué el celular limita tamaño, pasos y tiempo"}
  - {id: pgb-01-o2, title: "Generar una imagen desde el celular, en la nube o en el propio dispositivo, con un prompt de seis partes"}
  - {id: pgb-01-o3, title: "Usar la semilla para repetir una imagen y crear variantes controladas cuando la herramienta lo permite"}
  - {id: pgb-01-o4, title: "Registrar tiempo, consumo y resolución real en una ficha del dispositivo, sin confundir ampliación con resolución nativa"}
---
## Sesión 1 · Tus primeras imágenes con PandoraGenBox

**Domingo 6 de diciembre, 3:00 p. m. – 5:00 p. m. (hora de Lima).** En vivo por Zoom.

Parte del taller especial Pack Creative AI.

PandoraGenBox es el nombre de este taller: tu caja de herramientas para generar imágenes con IA. No es una app que tengas que instalar. Hoy trabajamos con herramientas reales y gratuitas que funcionan en el celular, y medimos lo que de verdad entrega cada una.

### Qué vas a lograr

- Entender, en tres láminas, qué hace un modelo de difusión, por qué el celular pone límites y por qué ampliar una imagen no le agrega detalle real.
- Generar tu primera imagen por uno de estos caminos:
  - **En la nube, desde cualquier celular con internet:** la app o la web de Gemini (`gemini.google.com`) o Bing Image Creator (`bing.com/create`, con cuenta personal de Microsoft). Las dos son gratuitas con un cupo diario que cada empresa puede cambiar.
  - **En el propio dispositivo, sin internet una vez descargado el modelo:** Draw Things en iPhone o iPad (gratis en el App Store), o Local Dream en Android (código abierto, `github.com/xororz/local-dream`; acelera con la NPU de los Snapdragon compatibles y, si no, usa CPU o GPU).
- Repetir una imagen con la misma semilla y crear variantes cambiando una sola cosa.
- Llenar la ficha de tu dispositivo con datos medidos: tiempo por imagen, consumo, resolución nativa y resolución tras ampliar.

### Antes de empezar

- Tu celular con al menos 50 % de batería y, si vas a probar en el dispositivo, 2 GB libres de almacenamiento para el modelo. Descarga el modelo con wifi: pesa cientos de megas o más.
- Una cuenta de Google o una cuenta personal de Microsoft para el camino en la nube.
- La laptop con Zoom abierto y esta lección a la vista para copiar los prompts.

### Agenda (120 min)

| Bloque | Min |
|---|---|
| Bienvenida y caminos de hoy | 10 |
| Teoría: ruido → imagen, límites del celular, ampliar no es crear | 23 |
| Demostración: elige camino, imagen en la nube, imagen en el dispositivo | 32 |
| Pausa | 5 |
| Laboratorio: semilla y variantes, ficha del dispositivo | 35 |
| Verificación, uso responsable y tarea | 15 |

### Laboratorio

Genera la escena de prueba de la clase en tu dispositivo y registra los resultados reales:

```text
Una llama con chalina tejida de colores frente a montañas nevadas al amanecer, ilustración plana, colores cálidos, plano medio, cielo despejado
```

**Entregable:** una galería de 3 a 6 pruebas y la ficha del dispositivo (modelo del celular, herramienta, modelo de IA, tamaño de la descarga, tiempo por imagen, batería antes y después, resolución nativa y resolución final).

**Criterios de aceptación:**

1. Los resultados son tuyos y medidos: nada copiado de una reseña ni de otro compañero.
2. La ficha separa la resolución nativa (la que sale del modelo) de la ampliada (la que sale del reescalador).
3. Sin contenido no autorizado: nada de fotos de otras personas sin su permiso, ni marcas, ni contenido para adultos.

### Fuentes

- Ho, J., Jain, A. y Abbeel, P. (2020). *Denoising Diffusion Probabilistic Models.* NeurIPS 33.
- Rombach, R., Blattmann, A., Lorenz, D., Esser, P. y Ommer, B. (2022). *High-Resolution Image Synthesis with Latent Diffusion Models.* CVPR 2022, pp. 10684–10695.
- Chen, Y.-H. et al. (2023). *Speed Is All You Need: On-Device Acceleration of Large Diffusion Models via GPU-Aware Optimizations.* arXiv:2304.11267.
- Zhao, Y., Xu, Y., Xiao, Z. y Hou, T. (2023). *MobileDiffusion: Subsecond Text-to-Image Generation on Mobile Devices.* arXiv:2311.16567.
- Wang, X., Xie, L., Dong, C. y Shan, Y. (2021). *Real-ESRGAN: Training Real-World Blind Super-Resolution with Pure Synthetic Data.* ICCV Workshops 2021.

En la sesión 2 (domingo 13 de diciembre, 3:00 p. m.) pasamos a personajes y estilos consistentes, y a exportar piezas listas para publicar.
