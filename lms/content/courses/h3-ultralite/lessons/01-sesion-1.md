---
id: h3u-01
title: "Sesión 1 · MiniMax H3 en tu computadora"
starts_at: 2026-12-01T21:00:00-05:00
published: true
duration: 85
objectives:
  - id: h3u-01-o1
    title: Explicar cómo una frase se convierte en video con sonido (lector de texto, DiT y VAE)
  - id: h3u-01-o2
    title: Entender por qué un modelo de casi 14 GB cabe en una Mac (cuantizar y leer por partes)
  - id: h3u-01-o3
    title: Escribir un pedido que funcione con la fórmula lugar, sujeto, acción, luz y sonido
recording:
  url: "https://us06web.zoom.us/rec/share/A4OxPJHF9O8UxEjOJSs-rIpQhjXLchjTTzvHveXh6BVheeg2FOt5TtD1KMZX0roo.gZbRR_6Lv3tD7dH0?pwd=DAmyHu91Mqnk6CtBSwAAIAAAACL50wKz4tUWcHnIOC5DZkXUXk3KGc-EDru5b1w6bY9h1oupvaXZ0K2Fp42LJsmoxjAwMDAwNA"
  passcode: "e6h9^UG6"
materials:
  - id: h3u-01-resumen-1min
    title: "Resumen en 1 minuto"
    kind: video
    url: https://github.com/davrv93/jmd-resumenes/releases/download/semana-2026-11-30/h3u-01-resumen-1min.mp4
  - id: h3u-01-resumen-5min
    title: "Resumen en 5 minutos"
    kind: video
    url: https://github.com/davrv93/jmd-resumenes/releases/download/semana-2026-11-30/h3u-01-resumen-5min.mp4
  - id: h3u-01-v1
    title: "Video · Ositos panda en el bambú, generado con H3 UltraLite (2 s)"
    kind: video
    file: materials/videos/h3u-01-pandas.mp4
    objective_ids: [h3u-01-o1, h3u-01-o3]
  - id: h3u-01-v2
    title: "Video · Vaquitas al amanecer, generado con H3 UltraLite (2 s)"
    kind: video
    file: materials/videos/h3u-01-vaquitas.mp4
    objective_ids: [h3u-01-o1, h3u-01-o3]
  - id: h3u-01-v3
    title: "Video · Conejito al atardecer, generado con H3 UltraLite (2 s)"
    kind: video
    file: materials/videos/h3u-01-conejito.mp4
    objective_ids: [h3u-01-o1, h3u-01-o3]
---

# MiniMax H3 en tu computadora

Una frase entra y sale un video con sonido, sin enviar nada a internet. En esta sesión ves el camino completo:
el lector de texto (Qwen3-VL), el ruido inicial, los siete pasos del transformador de difusión (DiT) y el
decodificador (VAE). Luego, los dos trucos que hacen que casi 14 GB de modelos quepan en una Mac: cuantizar a
unos 3,4 bits por peso y leer el modelo por partes desde el SSD.

## La fórmula para pedir

**Lugar + sujeto + acción + luz + sonido**, en ese orden y en positivo. H3 no recuerda la escena anterior, no
entiende el «no» y funde a los animales que se tocan: lo que no escribes, lo inventa.

## Tres escenas de ejemplo

Pandas en el bambú, vaquitas al amanecer y un conejito al atardecer: 384 × 672, 2,3 s, 7 pasos, entre 9 y
17 minutos cada una en una Mac con chip Apple y 24 GB de memoria.
