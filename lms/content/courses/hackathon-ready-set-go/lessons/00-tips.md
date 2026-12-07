---
id: hk-00
title: "Tips para la hackathon · ambiente realista en tu juego de Phaser"
starts_at: 2026-12-06T19:30:00-05:00
duration: 40
published: true
objectives:
  - {id: hk-00-o1, title: "Usar un evento «gol» para que sonido, hinchada y cámara reaccionen sin tocar la jugada"}
  - {id: hk-00-o2, title: "Integrar seis recursos (ambiente, cántico, hinchada, penal, tiro libre y fotos) en un juego de Phaser"}
materials:
  - {id: laminas, title: "Láminas de la sesión (empiezan en «El evento gol»)", kind: link, url: "/api/v1/live/hk-00/escenas/01-el-evento-gol/html", objective_ids: [hk-00-o1]}
cycle:
  - id: recursos
    title: Reúne los seis recursos en assets/
    tool: lms
    phase: experiencia
    description: "Dos audios, un video de hinchada, dos fotos de tu futbolista y dos videos para estudiar (penal y tiro libre)."
    check: Tu carpeta assets/ tiene los cinco archivos del juego
  - id: evento
    title: Emite el evento gol
    tool: lms
    phase: experimentacion
    description: "this.events.emit('gol') cuando la pelota cruza la línea; cada efecto se suscribe con this.events.on('gol')."
    check: La consola muestra «¡GOL!» al meter un gol
  - id: prompt
    title: Pídele a tu IA que junte todo
    tool: lms
    phase: experimentacion
    description: "Copia el prompt de la última lámina, pégalo con tu escena de Phaser y prueba con un gol."
    check: Tu gol suena a estadio y la tribuna salta
---
## Tips: ambiente realista en tu juego de Phaser

**Domingo 6 de diciembre, 7:30 p. m. (hora de Lima).** Una sesión corta antes de la hackathon para que
tu juego de fútbol se sienta como un estadio: el criterio 4 de la hackathon es **Ambiente / Entorno**.

Abre la pestaña **Contenido** para seguir las láminas. Cada una trae el código para Phaser 4 y un
«Pruébalo tú».

### Los seis recursos

| Archivo | Para qué |
| --- | --- |
| `ambiente.mp3` | Murmullo del estadio en bucle, al 35 % |
| `cantico.mp3` | Cántico del gol: sube en 0,6 s, dura 12 s, baja en 2 s |
| `hinchada.mp4` | Tribuna de fondo que salta con el gol |
| `frente.jpg` y `perfil.jpg` | Tu futbolista favorito, quieto y corriendo |
| `penal.mp4` | Para medir el reflejo del arquero (0,12 a 0,29 s) |
| `tiro-libre.mp4` | Para ver la barrera a 9,15 m |

Los recursos son para fines educativos. En tu repositorio público sube solo fotos y audios propios o con
licencia libre, y anota de dónde salió cada uno.
