"""Animaciones básicas cuadro a cuadro (6 cuadros) con esqueletos OpenPose: caminar, correr, saltar y saludar.

Un esqueleto de perfil sólo dice hacia dónde mira la cabeza; si las piernas están rectas, Stable Diffusion puede
pintar el cuerpo mirando al otro lado (cuello torcido). Aquí el muñeco de perfil siempre da pistas de dirección:
rodillas que se doblan hacia delante, manos por delante, un pie adelantado. Todos miran a la DERECHA.

Los 6 cuadros van en una sola fila (6 × 256 × 512): Stable Diffusion los pinta a la vez y el personaje sale igual en
todos. Después se cortan, se ponen en bucle y se arma la hoja de sprites.

  python ciclos.py caminar salida.png      → dibuja los esqueletos para revisarlos
"""
from __future__ import annotations

import math
import sys

from PIL import Image

import hoja_poses as hp

# Largo de cada segmento, en fracción de la altura (las mismas medidas que los esqueletos de frente de hoja_poses).
TORSO, BRAZO, ANTEBRAZO, MUSLO, CANILLA = 0.29, 0.14, 0.14, 0.18, 0.19
SUELO = 0.90


def perfil(lean=0.05, muslo=(0.1, -0.08), rodilla=(0.08, 0.08), brazo=(0.05, -0.05), codo=(0.2, 0.2), alto=0.0,
           cabeza=0.0) -> list:
    """Muñeco de perfil mirando a la derecha. Ángulos en radianes desde la vertical, positivos = hacia delante.
    Tuplas (cerca, lejos): cerca es el lado derecho del personaje (el que ve la cámara cuando mira a la derecha).
    `rodilla` es cuánto se dobla (la canilla va hacia atrás); `codo` cuánto se dobla el antebrazo hacia delante."""
    cad = (0.5, 0.53)
    cue = (cad[0] + math.sin(lean) * TORSO, cad[1] - math.cos(lean) * TORSO)

    def pierna(t, k, dx):
        c = (cad[0] + dx, cad[1])
        r = (c[0] + math.sin(t) * MUSLO, c[1] + math.cos(t) * MUSLO)
        return c, r, (r[0] + math.sin(t - k) * CANILLA, r[1] + math.cos(t - k) * CANILLA)

    def brazo_(a, b, dx):
        h = (cue[0] + dx, cue[1] + 0.01)
        c = (h[0] + math.sin(a) * BRAZO, h[1] + math.cos(a) * BRAZO)
        return h, c, (c[0] + math.sin(a + b) * ANTEBRAZO, c[1] + math.cos(a + b) * ANTEBRAZO)

    cd, rd, td = pierna(muslo[0], rodilla[0], 0.006)
    ci, ri, ti = pierna(muslo[1], rodilla[1], -0.006)
    hd, ed, md = brazo_(brazo[0], codo[0], 0.004)
    hi, ei, mi = brazo_(brazo[1], codo[1], -0.018)
    cab = cabeza + lean * 0.5
    nariz = (cue[0] + 0.075 + 0.02 * cab, cue[1] - 0.10 + 0.03 * cab)
    ojo = (cue[0] + 0.05, cue[1] - 0.125)
    oreja = (cue[0] - 0.01, cue[1] - 0.11)
    pts = [nariz, cue, hd, ed, md, hi, ei, mi, cd, rd, td, ci, ri, ti, ojo, None, oreja, None]
    baja = SUELO - max(td[1], ti[1])           # el pie más bajo toca el suelo
    return [(q[0], q[1] + baja - alto) if q else None for q in pts]


def espejo(pts: list) -> list:
    """Voltea horizontalmente y cambia derecha por izquierda (para que OpenPose no confunda los lados)."""
    cambio = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10, 15, 14, 17, 16]
    return [(1 - pts[j][0], pts[j][1]) if pts[j] else None for j in cambio]


def escalar(pts: list, s: float) -> list:
    """Achica el muñeco desde el suelo (para que el salto quepa en el cuadro)."""
    return [(0.5 + (q[0] - 0.5) * s, SUELO - (SUELO - q[1]) * s) if q else None for q in pts]


def caminar(n=6) -> list:
    cuadros = []
    for i in range(n):
        p = 2 * math.pi * i / n
        t = 0.38 * math.sin(p)
        cuadros.append(perfil(lean=0.06, muslo=(t, -t),
                              rodilla=(0.1 + 0.65 * max(0, math.cos(p)) ** 1.5, 0.1 + 0.65 * max(0, -math.cos(p)) ** 1.5),
                              brazo=(-0.35 * math.sin(p), 0.35 * math.sin(p)), codo=(0.3, 0.3)))
    return cuadros


def correr(n=6) -> list:
    cuadros = []
    for i in range(n):
        p = 2 * math.pi * i / n
        t = 0.62 * math.sin(p)
        cuadros.append(perfil(lean=0.2, muslo=(t, -t),
                              rodilla=(0.35 + 1.35 * max(0, math.cos(p)) ** 1.2, 0.35 + 1.35 * max(0, -math.cos(p)) ** 1.2),
                              brazo=(-0.75 * math.sin(p), 0.75 * math.sin(p)), codo=(1.35, 1.35),
                              alto=0.03 * abs(math.cos(p))))
    return cuadros


def de_frente(agacha=0.0, brazos=0.0, rodillas=0.0, alto=0.0, abre=0.0) -> list:
    """Muñeco de frente. agacha 0..1 baja la cadera doblando las rodillas hacia fuera; brazos 0 = abajo, 1 = en
    horizontal, 2 = arriba; rodillas 0..1 las sube (en el aire); abre separa los pies."""
    pts = [list(q) if q else None for q in hp.FRENTE]
    baja = 0.13 * agacha
    for j in (0, 1, 2, 5, 8, 11, 14, 15, 16, 17, 3, 4, 6, 7):          # todo lo de la cadera para arriba baja
        pts[j][1] += baja
    for lado, (c, r, t), s in (("d", (8, 9, 10), -1), ("i", (11, 12, 13), 1)):
        hx, hy = pts[c]
        sube = 0.12 * rodillas
        rx = hx + s * (0.05 * agacha + 0.03 * rodillas)
        ry = hy + 0.18 - 0.05 * agacha - sube
        tx = hx + s * (0.02 + 0.04 * abre)
        ty = SUELO - sube * 1.2 if rodillas else SUELO
        pts[r], pts[t] = [rx, ry], [tx, ty]
    for (h, c, m), s in (((2, 3, 4), -1), ((5, 6, 7), 1)):
        hx, hy = pts[h]
        a = brazos * math.pi / 2                                          # ángulo desde abajo hacia fuera/arriba
        cx, cy = hx + s * math.sin(a) * BRAZO, hy + math.cos(a) * BRAZO
        pts[c], pts[m] = [cx, cy], [cx + s * math.sin(a * 1.05) * ANTEBRAZO, cy + math.cos(a * 1.05) * ANTEBRAZO]
    return [(q[0], q[1] - alto) if q else None for q in pts]


def saltar(n=6) -> list:
    """De frente (las extremidades no se tapan): de pie, se agacha, se estira con brazos arriba, arriba con rodillas
    recogidas, baja con brazos abiertos, aterriza agachado."""
    cuadros = [de_frente(), de_frente(agacha=1, brazos=0.35), de_frente(brazos=1.85, alto=0.03),
               de_frente(brazos=1.6, rodillas=1, alto=0.1), de_frente(brazos=1.0, abre=1, alto=0.05),
               de_frente(agacha=0.8, brazos=0.7, abre=0.6)]
    return [escalar(c, 0.8) for c in cuadros[:n]]            # al 80 %: los brazos arriba caben en el cuadro


def saludar(n=6) -> list:
    """De frente, mano izquierda arriba saludando de lado a lado."""
    cuadros = []
    for i in range(n):
        p = 2 * math.pi * i / n
        pts = list(hp.FRENTE)
        hom = pts[5]
        codo = (hom[0] + 0.12, hom[1] - 0.06)
        ang = 0.45 * math.sin(p)                              # 0 = antebrazo vertical hacia arriba
        mano = (codo[0] + math.sin(ang) * 0.14, codo[1] - math.cos(ang) * 0.14)
        pts[6], pts[7] = codo, mano
        inc = 0.012 * math.sin(p)                             # la cabeza se mece un poco
        for j in (0, 14, 15, 16, 17):
            pts[j] = (pts[j][0] + inc, pts[j][1])
        cuadros.append(pts)
    return cuadros


# Pose de pie, de perfil y de tres cuartos, mirando a la derecha (para la hoja de poses).
PERFIL_DE_PIE = perfil(lean=0.03, muslo=(0.14, -0.08), rodilla=(0.12, 0.08), brazo=(0.12, -0.08), codo=(0.35, 0.3))
TRES_CUARTOS_DER = espejo(hp.TRES_CUARTOS)

CICLOS = {
    "caminar": (caminar, "walking cycle, side view, facing right, profile", 8),
    "correr": (correr, "running cycle, side view, facing right, profile, dynamic", 10),
    "saltar": (saltar, "jumping in place, front view, crouch, jump up in mid-air with feet off the ground, land, shadow on the floor", 8),
    "saludar": (saludar, "waving hello with one hand, front view, friendly", 8),
}


# 6 × 192 × 448 = 1152 × 448: los mismos tokens de atención que la hoja de poses (1024 × 512). A 1536 × 512 la Mac se
# queda sin memoria de GPU (la atención crece con el cuadrado de los píxeles).
CUADRO_W, CUADRO_H = 192, 448


def esqueletos(ciclo: str) -> Image.Image:
    fn = CICLOS[ciclo][0]
    cuadros = fn()
    return hp.dibujar(cuadros, ancho=CUADRO_W * len(cuadros), alto=CUADRO_H)


if __name__ == "__main__":
    esqueletos(sys.argv[1]).save(sys.argv[2] if len(sys.argv) > 2 else f"esqueletos-{sys.argv[1]}.png")


def hoja_giro() -> Image.Image:
    """Frente, tres cuartos y perfil mirando a la derecha, y espalda: los dos de lado con pistas de dirección."""
    return hp.dibujar([hp.FRENTE, TRES_CUARTOS_DER, PERFIL_DE_PIE, hp.ESPALDA])


def componer(hoja: Image.Image, n: int) -> list:
    """Corta la fila de cuadros y arma, para cada uno, un fotograma de 512×640: el cuadro grande arriba y abajo la
    tira con los n cuadros, con el que está sonando marcado (así se ve que la animación son dibujos sueltos)."""
    from PIL import ImageDraw
    import numpy as np
    w = hoja.width // n
    cuadros = [hoja.crop((i * w, 0, (i + 1) * w, hoja.height)) for i in range(n)]
    papel = (245, 240, 230)
    tinta = (29, 27, 34)
    acento = (216, 27, 114)
    salida = []
    th_h = 112
    th_w = th_h * w // hoja.height
    sep = (512 - n * th_w) // (n + 1)
    for i in range(n):
        lienzo = Image.new("RGB", (512, 640), papel)
        d = ImageDraw.Draw(lienzo)
        g = cuadros[i].resize((int(w * 500 / hoja.height), 500), Image.LANCZOS)
        x = (512 - g.width) // 2
        d.rectangle((x - 3, 6, x + g.width + 2, 6 + g.height + 2), outline=tinta, width=3)
        lienzo.paste(g, (x, 8))
        for j, c in enumerate(cuadros):
            tx = sep + j * (th_w + sep)
            lienzo.paste(c.resize((th_w, th_h), Image.LANCZOS), (tx, 520))
            d.rectangle((tx - 2, 518, tx + th_w + 1, 520 + th_h + 1), outline=acento if j == i else tinta,
                        width=4 if j == i else 1)
        salida.append(np.asarray(lienzo))
    return salida
