# Pantallas simuladas, animación y voz con IA

Domingo 6 de diciembre · 8:00–9:15 · Lima · 75 min. Sesión preparada para el docente a cargo.

## La pantalla simulada es fiel y señala lo que importa

| Paso | Figura | Relato |
|---|---|---|
| 1 | Ventana, cinta de opciones y botón real | Copia la interfaz real: Una pantalla simulada no es un dibujo libre: usa los mismos nombres, el mismo orden y la misma posición que verá el alumno. La pauta 2.1 de van der Meij y van der Meij pide ser fiel a la interfaz real. Si el botón no está donde lo mostraste, el alumno se detiene. |
| 2 | Notas de ruido que aparecen y se atenúan | Quita lo que no ayuda: Notificaciones, pestañas abiertas y datos personales distraen y, además, exponen información. Mayer llama coherencia a eliminar el material que no sirve al objetivo. En una simulación los retiras sin cambiar el recorrido que el alumno debe repetir. |
| 3 | Anillo rojo sobre el botón y nota de la señal | Señala sin confundir: Un anillo, un foco o el cursor resaltado llevan la mirada al lugar exacto. Los autores advierten que la señal debe verse añadida, nunca como un botón más de la interfaz, y conviene mantenerla constante: mismo color, misma forma. |
| 4 | Nota del caso | Caso: los videos de Word: Con estas pautas diseñaron videos sobre el formato de Word: señales rojas, pausas deliberadas de unos 5 s y un video por tarea, de poco más de un minuto. En la conclusión informan 90 % de éxito durante el entrenamiento, frente a 63 % con un tutorial en papel. (Esa cifra compara video con papel; no aísla el efecto de la señal.) |
| 5 | La nota gira hacia la fila del guion y el punto viaja al botón | Tu guion ya trae las pantallas: Cada fila de tu guion de la sesión 1 con «acción en pantalla» será una pantalla simulada con una sola señal. En la práctica la construirás con HTML y la animarás con GSAP dentro de HyperFrames. |

van der Meij, H. y van der Meij, J. (2013). Eight guidelines for the design of instructional videos for software training. Technical Communication, 60(3), 205–228. · https://ris.utwente.nl/ws/portalfiles/portal/6827789/s4.pdf
Mayer, R. E. (2021). Multimedia Learning (3.ª ed.). Cambridge University Press. · https://doi.org/10.1017/9781316941355

## La voz narra mientras la pantalla actúa

| Paso | Figura | Relato |
|---|---|---|
| 1 | Carriles de voz y pantalla, eje del tiempo y el primer par | Lo que se ve y lo que se oye: El alumno mira la pantalla para seguir el clic. Si además tiene que leer instrucciones largas, la vista se satura. El principio de modalidad de Mayer recomienda decir con voz lo que la imagen muestra, en lugar de escribirlo encima. |
| 2 | Texto en pantalla que repite la voz, con sello SOBRA | No repitas la voz por escrito: Poner en pantalla el mismo texto que dice la voz obliga a leer y escuchar a la vez: es el principio de redundancia. Un rótulo de pocas palabras junto al botón es distinto: señala, no duplica. (Los subtítulos de accesibilidad son otro tema.) |
| 3 | Segundo par y marcas de sincronía | Al mismo tiempo, no después: La voz nombra el botón mientras el cursor llega a él. Mayer lo llama contigüidad temporal y van der Meij y van der Meij lo piden en su pauta 2.3: acción y voz sincronizadas. Entre un paso y otro, una pausa breve da tiempo para asimilar. |
| 4 | Regla de 2003 con sello REVISADA y resultado de 2017 | Caso: ¿voz de máquina?: Mayer, Sobko y Mautone (2003) encontraron que una voz humana enseñaba mejor que una voz sintética de la época. Craig y Schroeder (2017) repitieron la prueba con un motor clásico, uno moderno y una voz humana: el moderno logró más transferencia y se calificó tan creíble como la humana. (Estudio con agente virtual y participantes en línea: escuchar la voz antes de publicar.) |
| 5 | Las frases giran hacia el guion y el punto recorre el tiempo | Tu guion ya trae la voz: La columna «voz» de tu guion es el texto que leerá la IA. En la práctica la generarás, corregirás cómo pronuncia los nombres de los botones y la alinearás con cada clic de tu pantalla simulada. |

Craig, S. D. y Schroeder, N. L. (2017). Reconsidering the voice effect when learning from a virtual human. Computers & Education, 114, 193–205. · https://doi.org/10.1016/j.compedu.2017.07.003
Mayer, R. E., Sobko, K. y Mautone, P. D. (2003). Social cues in multimedia learning: Role of speaker’s voice. Journal of Educational Psychology, 95(2), 419–425.

## Práctica (láminas VT2, tecla N para las notas del docente)

| Lámina | Minutos | Qué hace el alumno | Evidencia en el chat |
|---|---|---|---|
| Guía 1 · Crea tu proyecto de video | 10 | `node -v`, `ffmpeg -version`, `npx hyperframes init mi-tutorial`, `cd mi-tutorial`, `npx hyperframes preview` (si falla: `npx hyperframes doctor`) | Captura de la vista previa |
| Guía 2 · Anima una pantalla simulada | 20 | Reemplaza `index.html` por el archivo de arranque de la lección y lo adapta a una fila de su guion | Captura con el anillo sobre su botón real |
| Guía 3 · Genera la voz con IA en tu compu | 15 | `npx hyperframes tts guion-voz.txt --voice ef_dora --speed 0.9 --output assets/voz.wav`; plan B: grabarse con el celular | Duración del audio y una palabra reescrita |
| Guía 4 · Sincroniza voz y pantalla | 8 | Agrega `<audio id="voz" …>`, alinea los tiempos, `npx hyperframes check` y `npx hyperframes render --quality draft --output borrador.mp4` | 9 de 9 en la lista, o qué casilla falta |
