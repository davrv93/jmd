# La ruta técnica · tu propio editor de video con Claude Code

Claude Code PRO · sesión 4 · **opcional, si ya programas**.

En clase hicimos el video conversando con Claude y el Estudio de Video JMD, sin programar. Esta es la versión original de la sesión, para quien quiera construir el editor por su cuenta: lo programas con Claude Code, lo renderizas con HyperFrames (el mismo motor que usa el estudio por dentro) y lo pruebas como un equipo de QA.

## Lo que necesitas

- Claude Code con tu plan Pro.
- Node.js 22 o superior, FFmpeg y Google Chrome. Compruébalo con `npx hyperframes doctor`: Node.js, FFmpeg y FFprobe deben salir con ✓.
  - FFmpeg en Mac: `brew install ffmpeg` · en Windows: `winget install Gyan.FFmpeg`.
- El kit `editor-video.zip` (Materiales), descomprimido en una carpeta nueva. Trae 3 imágenes, una música y `proyecto-ejemplo.json`.

## 1. Línea base: el editor pedido en una frase

```
mkdir editor-vago; cd editor-vago; claude
```

Pide solo «Hazme un editor de video.», dale 10 minutos como máximo, mide con `/context` y ponle nota del 1 al 10: ¿puedes armar un video de 15 segundos con 3 imágenes, textos y música, y sacar un MP4?

## 2. Prepara la carpeta y pide el plan

```
cd editor-video
npx hyperframes init video --non-interactive
claude
```

Pide el plan antes del código:

> Quiero programar un editor de video muy simple, para gente que no sabe editar. En esta carpeta tienes imagenes/, musica/ y proyecto-ejemplo.json, que muestra cómo guardo la línea de tiempo: clips de imagen, texto y música, con inicio y duración en segundos. La carpeta video/ es un proyecto de HyperFrames.
>
> Antes de escribir código, propón un plan corto con: 1) las pantallas del editor, 2) cómo guardas la línea de tiempo (usa el formato de proyecto-ejemplo.json), 3) cómo un script de Node convierte proyecto.json en video/index.html, una composición de HyperFrames, 4) qué revisa antes de exportar y 5) cómo lo vamos a probar. Usa la skill hyperframes. No escribas código todavía.

Luego: «Aprobado, con este cambio: [tu cambio]. Construye solo la pieza 1 y espera a que la revise.»

## 3. El editor, pieza por pieza

1. > Pieza 1: haz editor.html y lib.js. La página muestra la línea de tiempo en tres pistas (imágenes, textos, música), una vista previa 16:9 con un deslizador de tiempo y un botón Reproducir, y un panel para editar el clip que elijo. Empieza con los clips de proyecto-ejemplo.json. Que se abra con doble clic, sin instalar nada.
2. > Pieza 2: agrega botones para sumar una imagen, un texto o una música, para quitar un clip y para guardar proyecto.json. Muestra en rojo los errores que encuentra lib.js: duración 0 o negativa, un texto de más de 40 letras y dos imágenes a la vez.
3. > Pieza 3: haz exportar.js. Con «node exportar.js proyecto.json video» debe revisar el proyecto con lib.js, copiar imágenes y música a video/assets y escribir video/index.html como composición de HyperFrames, con cada clip en su segundo. Después corre npx hyperframes check video y corrige lo que salga.

Cuando algo falle, da el dato exacto: «En la vista previa, en el segundo 7, aparece una pastilla negra vacía donde no debería haber texto. Corrígelo y no toques nada más.»

## 4. Renderiza y mira los cuadros

```
node exportar.js proyecto.json video
npx hyperframes check video
npx hyperframes render video --quality draft -o salida/mi-video.mp4
npx hyperframes snapshot video --at 2,7,12 -o cuadros
ffmpeg -ss 7 -i salida/mi-video.mp4 -frames:v 1 cuadros/mp4-7s.png
```

Para la entrega final, renderiza sin `--quality draft`.

## 5. QA por riesgo

> Escribe en QA.md entre 6 y 8 casos de QA para mi editor y mi video, ordenados por riesgo, del más alto al más bajo. Para cada caso: qué riesgo cubre, los pasos, el resultado esperado y una columna Resultado vacía. Incluye la duración del MP4, la música hasta el final, textos que se leen completos, imágenes en orden, un archivo que falta y un texto muy largo. No cambies código.

Prueba cada caso a mano y anota el resultado. Cada fallo, con su dato: «El caso QA-3 falló: en el segundo 11 el texto se corta a la derecha. Corrígelo, vuelve a exportar y anota en QA.md qué cambiaste.»

## 6. Pruebas automáticas hasta verlas en verde

> Escribe pruebas con node:test, sin instalar nada, en la carpeta pruebas/: que la duración total sea el final del último clip, que lib.js avise los errores (duración 0, texto largo, dos imágenes a la vez) y que video/index.html tenga cada clip con su inicio y su duración. Córrelas y arregla hasta que pasen.

> Agrega pruebas/video.test.js que revise salida/mi-video.mp4 con ffprobe: que dure lo mismo que la línea de tiempo, que tenga duración × 30 cuadros y que la música no se quede muda antes del final (usa silencedetect de ffmpeg). Ojo: el audio del MP4 siempre dura lo mismo que el video, aunque la música se acabe antes.

```
node --test
```

## Si quieres entregarlo

Además del entregable 4 de la clase, puedes subir tu editor (sin `node_modules`), el video renderizado con HyperFrames, tu `QA.md` y la captura de `node --test` en verde.

## Documentación

- HyperFrames, guía de inicio: https://hyperframes.heygen.com/quickstart
- HyperFrames, código abierto (Apache 2.0): https://github.com/heygen-com/hyperframes
- FFmpeg: https://ffmpeg.org/download.html
- Node.js, el probador integrado (`node --test`): https://nodejs.org/api/test.html

Las escenas LIVE originales de esta ruta se guardan en el repositorio del curso, en `live/ccp-04/_tecnico/` (el LMS no las carga).
