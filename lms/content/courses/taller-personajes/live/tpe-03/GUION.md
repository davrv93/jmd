# Anima tu personaje

Miércoles 9 de diciembre · 20:30–21:30 · Lima · 60 min. Última sesión del taller, con la artista invitada en la presentación final. La práctica usa la [cola de personajes](https://jmd-learn.online/cola-personajes/?clase=tpe-03): los alumnos encolan y la laptop del instructor genera.

## Antes de entrar (instructor)

- Cola en línea: `https://jmd-learn.online/cola-personajes/api/estado` debe responder `ok: true` y `pausado: false`.
- Trabajador en la laptop, **solo él** como proceso pesado (nada de laboratorio de voz con VoiceDesign 1.7B, AnimateDiff ni otro modelo a la vez):
  `nohup ~/Downloads/animatediff-lightning/.venv/bin/python ~/Documents/jmd/cola-personajes/trabajador.py --ligero > ~/cola-s3.log 2>&1 & disown`
  Con `--ligero` arranca sin modelos de imagen; el primer pedido de «Crear personaje» o de ciclo los carga (la primera vez tarda más).
- Disco libre de al menos 20 GB antes de empezar (la Mac se congela sin espacio para swap).
- «Habla» usa el laboratorio de voz (`127.0.0.1:18820`) si está arriba y, si no, la voz del sistema (`say`): suena distinto, pero funciona.
- En la franja «cola activa» de la cola debe verse la laptop conectada.

## Tiempos

| Escena | Min | Qué pasa |
|---|---|---|
| 00-bienvenida | 3 | Agenda y qué tener a mano: la versión elegida ayer, la cola de hoy |
| 00a-un-ciclo-son-poses-clave | 6 | Teoría 1: poses clave, esqueleto OpenPose, ControlNet, 6 cuadros en una imagen |
| 00b-del-dibujo-quieto-al-bucle | 6 | Teoría 2: por qué no AnimateDiff en la laptop; recorte IS-Net, cuadros, estabilizar, bucle |
| 01-prepara-tu-imagen | 6 | De pie, de frente, cuerpo entero, una figura, fondo liso; frase para «Habla» |
| 02-anima-en-la-cola | 18 | Paso 2 «Dibujo» + Crear personaje; paso 3 «Animar». Compuerta «Lo logré» |
| 03-presenta-tu-proyecto | 15 | Galería; cada alumno 1 min; comenta la artista invitada |
| 04-cierre-del-taller | 4 | Descargar MP4 y hoja de sprites; carpeta del proyecto final |
| **Total** | **58** | |

## Un ciclo se arma con poses clave

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota «12 fotos de un caballo, 1878» | El movimiento cabe en cuadros sueltos: Muybridge, Sallie Gardner, Palo Alto, 19-06-1878, doce cuadros de un galope. Animar es elegir poses. |
| 2 | Flecha y nota «18 puntos por figura» | OpenPose (Cao et al., 2017) resume la pose en un esqueleto de 18 puntos (formato COCO que usa la cola). |
| 3 | Flecha y nota «ControlNet respeta la pose» | Zhang, Rao y Agrawala: copia entrenable del codificador que lee el esqueleto; la pose la manda el esqueleto, el aspecto el personaje y el texto. |
| 4 | Nota «6 cuadros» y fila de 6 muñecos | La cola pinta 6 esqueletos en una sola imagen de 1152 × 448: los cuadros se parecen entre sí. De perfil, pistas de dirección (rodillas y manos adelante). |
| 5 | Cierra el ciclo y viaja el punto | Revisa tu hoja de sprites cuadro por cuadro, como Muybridge. |

Muybridge (1878), Library of Congress https://www.loc.gov/item/97502309/ · Cao et al. (2017) CVPR · Zhang, Rao y Agrawala (2023) ICCV, arXiv:2302.05543.

## Del dibujo quieto al bucle, en una laptop

| Paso | Figura | Relato |
|---|---|---|
| 1 | Nota «Tu personaje, de pie y de frente» | AnimateDiff (Guo et al., ICLR 2024) agrega un módulo de movimiento entrenado con videos; la prueba en la laptop (con pose y referencia) llegó a ~10 GB: no sirve para atender a la clase. |
| 2 | Flecha y nota «IS-Net separa la figura» | Tocas a tu personaje; IS-Net (Qin et al., ECCV 2022) segmenta y se queda con la pieza del toque. |
| 3 | Flecha y nota «6 cuadros, cada uno con su pose» | Recorte como referencia (IP-Adapter) + esqueletos. Camina y Corre de perfil a la derecha; Salta y Saluda de frente. |
| 4 | Flecha y nota «Un video de unos 4 segundos» | Re-recorte, misma escala, centrado por cabeza y torso, color igualado; bucle a 8–10 cps con suelo y sombra. |
| 5 | Cierra el ciclo y viaja el punto | Ciclo 1–2 min; Habla segundos; hoja de poses 4 vistas. Topes: 4 con IA y 8 en total por alumno y clase. |

Guo et al. (2024) arXiv:2307.04725 · Qin et al. (2022) arXiv:2203.03041.

## La práctica, como está hoy en la cola

- En `?clase=tpe-03` la lista es **por clase**: los personajes de ayer (tpe-02) **no aparecen** en el paso 3. Cada alumno sube su imagen en el paso 2 como **Dibujo**, con **Estilo**, su estilo de ayer y **Poco**, y pulsa **Crear personaje** (unos 30–45 s en la laptop). Ese personaje ya aparece en el paso 3 para **Animar**.
- Atajo en la escena 02: el botón «Mis personajes de ayer» cambia el marco a `?clase=tpe-02`. En el **mismo navegador de ayer** (la identidad vive en `localStorage`), el paso 3 lista sus personajes ya listos y anima sin volver a crearlos. Esas animaciones quedan en la galería de la sesión 2 (la escena 03 tiene un botón para verla). Los topes de animación se cuentan en la clase del personaje de origen: quien ya animó ayer en tpe-02 tiene menos cupo ahí que en tpe-03.
- Orden sugerido: un ciclo por alumno primero (1–2 min cada uno, la laptop atiende de uno en uno) y «Habla» mientras espera. Con 10 alumnos, la primera ronda de ciclos tarda unos 15 min.
- Cada alumno puede tener hasta 3 pedidos abiertos a la vez.

## Presentación final (con la artista invitada)

Cada alumno en un minuto: moodboard → personaje → animación. Pregunta guía: ¿qué rasgo querías que se reconociera y sobrevivió al movimiento? La artista comenta qué conservaría y qué ajustaría. Si el tiempo no alcanza, priorizar a quienes tienen animación lista.

## Si algo falla

- «Laptop desconectada»: revisar `~/cola-s3.log` y relanzar el trabajador (no lanzar un segundo proceso pesado).
- Un ciclo sale con el cuerpo torcido o varias figuras: suele ser la imagen (collage, cuerpo cortado). Volver a la escena 01 y pedir «Hoja de poses» o «Habla» mientras tanto.
- Pausar la cola: `?clase=tpe-03&instructor` y la clave del instructor.
