---
id: tv-02
title: "Sesión 2 · Pantallas simuladas, animación y voz con IA"
starts_at: 2026-12-06T08:00:00-05:00
published: true
duration: 75
objectives:
  - {id: tv-02-o1, title: "Construir una pantalla simulada fiel a la interfaz real, sin ruido y con una sola señal por paso"}
  - {id: tv-02-o2, title: "Animar el cursor y la señal con GSAP en un proyecto de HyperFrames"}
  - {id: tv-02-o3, title: "Generar la narración con IA desde la columna voz del guion y corregir su pronunciación"}
  - {id: tv-02-o4, title: "Sincronizar voz y acción y revisar un borrador renderizado"}
---
## Sesión 2 · Pantallas simuladas, animación y voz con IA

**Domingo 6 de diciembre, 8:00 a. m. – 9:15 a. m. (hora de Lima).** En vivo por Zoom.

En la sesión 1 convertiste un tema en un guion probado, con columnas de voz, acción en pantalla y señal de éxito. Hoy ese guion se vuelve video: cada fila con «acción en pantalla» será una **pantalla simulada** hecha con HTML, animada con **GSAP** dentro de **HyperFrames**, y la columna «voz» será una **narración generada con IA** que suena al mismo tiempo que cada clic.

### Agenda (75 min)

| Bloque | Qué pasa | Tiempo |
|---|---|---|
| Bienvenida | Eliges la fila del guion que vas a animar | 5 min |
| Teoría 1 | La pantalla simulada es fiel y señala lo que importa (van der Meij y van der Meij, 2013; Mayer, 2021) | 6 min |
| Teoría 2 | La voz narra mientras la pantalla actúa (Mayer, 2021; Craig y Schroeder, 2017) | 6 min |
| Guía 1 | Creas tu proyecto con `npx hyperframes init` y abres la vista previa | 10 min |
| Guía 2 | Copias la interfaz con HTML y animas cursor y señal con GSAP | 20 min |
| Guía 3 | Generas la voz con Kokoro, en tu compu, y corriges la pronunciación | 15 min |
| Guía 4 | Juntas voz y pantalla, revisas con la lista y sacas un borrador | 8 min |
| Cierre | Tarea y lo que sigue en la sesión 3 | 5 min |

### Qué vas a hacer

- **Tu proyecto de video:** `npx hyperframes init mi-tutorial` y `npx hyperframes preview` para ver la escena en el navegador mientras la editas.
- **Una pantalla simulada:** copias pestañas y botones con sus nombres reales, quitas lo que distrae (notificaciones, datos personales) y agregas una sola señal roja por paso.
- **Animación con GSAP:** el cursor llega al botón en el segundo en que la voz lo nombra.
- **Voz con IA:** `npx hyperframes tts` genera la narración con Kokoro, un modelo abierto que corre en tu compu; la escuchas completa y reescribes lo que pronuncia mal.
- **Borrador:** `npx hyperframes check` y `npx hyperframes render --quality draft --output borrador.mp4`.

### Qué traes

- Tu **guion de la sesión 1** (tabla con voz, acción en pantalla y señal de éxito).
- Una laptop con Windows, macOS o Linux y una terminal (en Windows, PowerShell).
- **Node.js 22.19 o más** (desde nodejs.org, versión LTS) y **FFmpeg** (`brew install ffmpeg` en macOS, `winget install Gyan.FFmpeg` en Windows, `sudo apt install ffmpeg` en Linux). Si puedes, instálalos antes de la clase y comprueba con `node -v` y `ffmpeg -version`.
- Audífonos para escuchar la voz.

Si tu equipo no te deja instalar programas, ven igual: trabajarás en pareja y, para la voz, podrás grabarte con el celular.

### Archivo de arranque: `index.html`

Reemplaza el `index.html` que crea `npx hyperframes init` por este. Es una escena de 8 s: el cursor llega al botón en el segundo 2 y la señal roja aparece en el segundo 3. Cambia los nombres de pestañas y botón por los de tu tarea y ajusta `x` e `y` hasta que la punta del cursor caiga sobre tu botón.

```html
<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>Mi tutorial · escena 1</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <style>
      body { margin: 0; background: #e9edf2; font-family: system-ui, sans-serif; }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; }
      .clip { position: absolute; inset: 0; }
      .ventana { position: absolute; left: 260px; top: 140px; width: 1400px; height: 800px; background: #fff;
        border-radius: 18px; overflow: hidden; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.18); }
      .tabs { display: flex; gap: 48px; padding: 22px 40px 0; background: #1f6f43; color: #fff; font-size: 30px; }
      .tabs span, .tabs b { padding-bottom: 14px; }
      .tabs b { border-bottom: 6px solid #fff; }
      .cinta { padding: 28px 40px; border-bottom: 2px solid #e3e3e3; }
      .boton { position: relative; display: inline-block; }
      #inmovilizar { font: 600 30px system-ui, sans-serif; padding: 16px 28px; border-radius: 10px;
        border: 2px solid #d5d5d5; background: #f3f3f3; color: #1d1b19; }
      #senal { position: absolute; inset: -16px; border: 8px solid #e11d48; border-radius: 20px; opacity: 0; }
      #cursor { position: absolute; left: 1240px; top: 820px; width: 44px; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-width="1920" data-height="1080" data-duration="8">
      <section id="pantalla" class="clip" data-start="0" data-duration="8" data-track-index="1">
        <div class="ventana">
          <nav class="tabs"><span>Inicio</span><span>Insertar</span><b>Vista</b></nav>
          <div class="cinta">
            <span class="boton"><button id="inmovilizar">Inmovilizar</button><span id="senal"></span></span>
          </div>
        </div>
        <svg id="cursor" viewBox="0 0 24 24"><path d="M4 2.5l15 8.6-6.6 1.6 3.9 7-2.6 1.4-3.9-7L5 18.6z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>
      </section>
      <!-- Guía 4: aquí va la voz. Quita los signos de comentario cuando tengas assets/voz.wav -->
      <!-- <audio id="voz" src="assets/voz.wav" data-start="0" data-track-index="2"></audio> -->
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.to("#cursor", { x: -830, y: -538, duration: 1 }, 2);
      tl.fromTo("#senal", { opacity: 0, scale: 1.3 }, { opacity: 1, scale: 1, duration: 0.4 }, 3);
      window.__timelines = window.__timelines || {};
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
```

Reglas que no se tocan: el `data-composition-id` de la raíz y el nombre en `window.__timelines` son iguales (`main`); el cursor y la señal se animan con `x`, `y`, `scale` y `opacity`, no con `left` ni `top`; y cada `<audio>` lleva su `id`, o el render sale mudo. Si algo no se ve, `npx hyperframes check` indica qué corregir.

### Tarea para la sesión 3

1. Arma una escena por cada fila clave de tu guion: mínimo dos, entre 20 y 40 s en total.
2. Entrega `borrador.mp4`, tu `index.html` y `guion-voz.txt`, con la lista de revisión de la Guía 4 marcada.
3. Anota qué palabra reescribiste para que la voz la pronuncie bien y qué falta comprobar.

Trae la carpeta `mi-tutorial` completa a la **sesión 3 (sábado 12 de diciembre, 9:15 p. m.)**: ahí sumamos edición, música bajita y publicación.

### Fuentes de la teoría

- van der Meij, H. y van der Meij, J. (2013). Eight guidelines for the design of instructional videos for software training. *Technical Communication, 60*(3), 205–228.
- Mayer, R. E. (2021). *Multimedia Learning* (3.ª ed.). Cambridge University Press.
- Mayer, R. E., Sobko, K. y Mautone, P. D. (2003). Social cues in multimedia learning: Role of speaker's voice. *Journal of Educational Psychology, 95*(2), 419–425.
- Craig, S. D. y Schroeder, N. L. (2017). Reconsidering the voice effect when learning from a virtual human. *Computers & Education, 114*, 193–205.
- Documentación de HyperFrames (CLI, `tts`, render): hyperframes.heygen.com
