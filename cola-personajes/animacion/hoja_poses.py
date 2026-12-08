"""Esqueletos OpenPose (COCO-18) para una hoja de giro del personaje: frente, tres cuartos, perfil y espalda.

Las cuatro vistas van en UNA sola imagen ancha: Stable Diffusion las pinta a la vez y comparten atención, así que el
personaje sale más parecido entre vistas que si se generaran por separado. ControlNet OpenPose fija cada pose.
De espalda no lleva nariz ni ojos (así sabe ControlNet que no se ve la cara) y lleva izquierda y derecha cambiadas.

  python hoja_poses.py salida.png      → dibuja los esqueletos para revisarlos
"""
from __future__ import annotations

import math
import sys

from PIL import Image, ImageDraw

EXTREMIDADES = [(1, 2), (1, 5), (2, 3), (3, 4), (5, 6), (6, 7), (1, 8), (8, 9), (9, 10), (1, 11), (11, 12), (12, 13),
                (1, 0), (0, 14), (14, 16), (0, 15), (15, 17)]
COLORES = [(255, 0, 0), (255, 85, 0), (255, 170, 0), (255, 255, 0), (170, 255, 0), (85, 255, 0), (0, 255, 0),
           (0, 255, 85), (0, 255, 170), (0, 255, 255), (0, 170, 255), (0, 85, 255), (0, 0, 255), (85, 0, 255),
           (170, 0, 255), (255, 0, 255), (255, 0, 170), (255, 0, 85)]

# x, y en 0..1 dentro de su columna. Orden COCO: 0 nariz, 1 cuello, 2-4 brazo derecho, 5-7 brazo izquierdo,
# 8-10 pierna derecha, 11-13 pierna izquierda, 14/15 ojos D/I, 16/17 orejas D/I (derecha del personaje).
FRENTE = [(.50, .14), (.50, .24), (.35, .25), (.30, .39), (.28, .53), (.65, .25), (.70, .39), (.72, .53),
          (.42, .53), (.41, .71), (.41, .90), (.58, .53), (.59, .71), (.59, .90),
          (.47, .12), (.53, .12), (.43, .13), (.57, .13)]
TRES_CUARTOS = [(.43, .14), (.49, .24), (.38, .25), (.34, .39), (.33, .53), (.61, .25), (.65, .39), (.66, .53),
                (.44, .53), (.42, .71), (.41, .90), (.57, .53), (.58, .71), (.59, .89),
                (.41, .12), (.47, .12), None, (.55, .13)]
PERFIL = [(.37, .15), (.50, .24), (.47, .25), (.43, .39), (.41, .52), (.52, .25), (.55, .39), (.54, .53),
          (.48, .53), (.46, .71), (.45, .90), (.52, .53), (.54, .71), (.56, .90),
          None, (.41, .12), None, (.51, .13)]
ESPALDA = [None, (.50, .24), (.65, .25), (.70, .39), (.72, .53), (.35, .25), (.30, .39), (.28, .53),
           (.58, .53), (.59, .71), (.59, .90), (.42, .53), (.41, .71), (.41, .90),
           None, None, (.57, .13), (.43, .13)]
VISTAS = [("frente", FRENTE), ("tres cuartos", TRES_CUARTOS), ("perfil", PERFIL), ("espalda", ESPALDA)]
ANCHO, ALTO = 1024, 512


def caricatura(y: float) -> float:
    """Proporciones de personaje (cabeza ~1/4 de la altura) en vez de las de un adulto (~1/7)."""
    return 0.30 / 0.24 * y if y <= 0.24 else 0.30 + (y - 0.24) * (0.91 - 0.30) / (0.90 - 0.24)


def dibujar(columnas: list[list], ancho: int = ANCHO, alto: int = ALTO) -> Image.Image:
    img = Image.new("RGB", (ancho, alto), "black")
    d = ImageDraw.Draw(img)
    col = ancho / len(columnas)
    grosor = max(3, alto // 110)
    for i, pts in enumerate(columnas):
        p = [(col * i + col / 2 + (q[0] - 0.5) * alto / 2, caricatura(q[1]) * alto) if q else None for q in pts]   # x en medidas de la altura: la figura no se deforma si la columna es más angosta
        for (a, b), c in zip(EXTREMIDADES, COLORES):
            if p[a] is None or p[b] is None:
                continue
            (x1, y1), (x2, y2) = p[a], p[b]
            largo, ang = math.hypot(x2 - x1, y2 - y1), math.atan2(y2 - y1, x2 - x1)
            mx, my = (x1 + x2) / 2, (y1 + y2) / 2
            poli = [(mx + largo / 2 * math.cos(t) * math.cos(ang) - grosor * math.sin(t) * math.sin(ang),
                     my + largo / 2 * math.cos(t) * math.sin(ang) + grosor * math.sin(t) * math.cos(ang))
                    for t in (math.radians(k) for k in range(0, 360, 15))]
            d.polygon(poli, fill=tuple(int(v * 0.6) for v in c))
        for q, c in zip(p, COLORES):
            if q:
                d.ellipse((q[0] - grosor, q[1] - grosor, q[0] + grosor, q[1] + grosor), fill=c)
    return img


def hoja() -> Image.Image:
    return dibujar([v for _, v in VISTAS])


if __name__ == "__main__":
    hoja().save(sys.argv[1] if len(sys.argv) > 1 else "esqueletos.png")
