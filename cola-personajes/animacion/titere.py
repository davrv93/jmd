"""Títere de recortes: anima al personaje del alumno sin modelo de video (CPU, < 1 GB de RAM, segundos por clip).

1. Recorta al personaje con IS-Net (ONNX en CPU). El alumno toca su personaje (o su boca) y se queda la figura que
   contiene ese punto, aunque la imagen sea un moodboard con varias.
2. Lo arma como títere de recortes: deforma la parte de abajo (piernas) con un campo de desplazamiento suave, sin
   cortes, y mueve el cuerpo entero con rebote, inclinación y estirar/aplastar.
3. Tres movimientos:  lado (corre hacia la derecha), frente (corre hacia la cámara), hablar (voz + boca que se abre
   con el volumen del audio + globo de cómic con la frase).
4. Sale un MP4 H.264 de 512×640 a 24 cuadros por segundo, en bucle perfecto los de correr.

  python titere.py imagen.png lado|frente|hablar salida.mp4 [x y] ["frase"] [voz]
"""
from __future__ import annotations

import io
import math
import os
import subprocess
import tempfile
import time
from pathlib import Path

import cv2
import numpy as np
import requests
from PIL import Image, ImageDraw, ImageFont

ANCHO, ALTO, FPS = 512, 640, 24
PAPEL = np.array([245, 240, 230], np.float32)
TINTA = (29, 27, 34)
ACENTO = (216, 27, 114)
CICLO = 16                     # cuadros por zancada doble (0,67 s): ritmo de carrera de dibujo animado
CUADROS_CORRER = CICLO * 6     # 4 s, bucle perfecto
MAX_FRASE = 120
MAX_AUDIO_S = 10.0
LAB_VOZ = os.environ.get("COLA_LAB_VOZ", "http://127.0.0.1:18820")
VOCES = {"serena": "Mónica", "vivian": "Paulina", "uncle_fu": "Reed (Español (México))", "ryan": "Rocko (Español (México))"}
FUENTE = next((f for f in ("/System/Library/Fonts/Supplemental/ChalkboardSE.ttc",
                           "/System/Library/Fonts/Supplemental/Chalkboard.ttc",
                           "/System/Library/Fonts/Supplemental/Comic Sans MS.ttf") if Path(f).exists()), None)
_sesion = None


# ───────────────────────────── recorte ─────────────────────────────

def _modelo_seg() -> str:
    for p in (Path.home() / ".rembg/models/isnet-general-use/isnet-general-use.onnx",
              Path.home() / ".rembg/models/isnet-general-use.onnx",
              Path.home() / "Downloads/taller-personaje-rafaga/modelos/isnet-general-use.onnx"):
        if p.exists():
            return str(p)
    raise FileNotFoundError("Falta isnet-general-use.onnx (pon una copia en ~/.rembg/models/isnet-general-use/)")


def probabilidad(img: Image.Image) -> np.ndarray:
    global _sesion
    if _sesion is None:
        import onnxruntime as ort
        op = ort.SessionOptions(); op.intra_op_num_threads = 4; op.enable_cpu_mem_arena = False
        _sesion = ort.InferenceSession(_modelo_seg(), op, providers=["CPUExecutionProvider"])
    a = np.asarray(img.convert("RGB").resize((1024, 1024), Image.BILINEAR), dtype=np.float32)
    a = a / max(float(a.max()), 1e-6) - 0.5
    pr = _sesion.run(None, {_sesion.get_inputs()[0].name: a.transpose(2, 0, 1)[None]})[0][0, 0]
    pr = (pr - pr.min()) / max(float(pr.max() - pr.min()), 1e-6)
    return cv2.resize(pr.astype(np.float32), img.size, interpolation=cv2.INTER_LINEAR)


def recortar(img: Image.Image, punto: tuple[float, float] | None) -> tuple[np.ndarray, tuple[int, int] | None]:
    """Devuelve el RGBA recortado del personaje (uint8) y el punto tocado en coordenadas del recorte.

    IS-Net se queda con lo más llamativo de la imagen entera; en un moodboard con varias figuras puede ignorar la que
    tocó el alumno. Si el punto no cae en una figura, se repite en una ventana alrededor del punto (un panel)."""
    img = img.convert("RGB")
    p = probabilidad(img)
    if punto:
        w, h = img.size
        px, py = punto[0] * (w - 1), punto[1] * (h - 1)
        if p[int(py), int(px)] < 0.5:
            vw, vh = 0.6 * w, 0.6 * h
            x0 = int(min(max(0, px - vw / 2), w - vw)); y0 = int(min(max(0, py - vh / 2), h - vh))
            img = img.crop((x0, y0, x0 + int(vw), y0 + int(vh)))
            punto = ((px - x0) / (img.width - 1), (py - y0) / (img.height - 1))
            p = probabilidad(img)
    w, h = img.size
    m = (p > 0.5).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    grandes = [k for k in range(1, n) if st[k, cv2.CC_STAT_AREA] > 0.01 * w * h]
    if not grandes:
        raise ValueError("No encontré un personaje en la imagen.")
    if punto:
        px, py = int(punto[0] * (w - 1)), int(punto[1] * (h - 1))
        k = lab[py, px]
        if k not in grandes:     # tocó cerca, no encima: la figura más cercana al punto
            dist = []
            for j in grandes:
                ys, xs = np.nonzero(lab[::2, ::2] == j)
                dist.append(float(np.min((xs * 2 - px) ** 2 + (ys * 2 - py) ** 2)))
            k = grandes[int(np.argmin(dist))]
    else:
        k = max(grandes, key=lambda j: st[j, cv2.CC_STAT_AREA])
    fig = (lab == k).astype(np.uint8)
    # huecos interiores (ojos blancos, espacios entre brazos cerrados) pasan a ser del personaje
    inv = (1 - fig).copy()
    cv2.floodFill(inv, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 2)
    fig[inv == 1] = 1
    fig = cv2.dilate(fig, np.ones((5, 5), np.uint8))
    alfa = np.clip((p - 0.25) / 0.5, 0, 1) * fig
    alfa = np.maximum(alfa, cv2.erode(fig, np.ones((9, 9), np.uint8)).astype(np.float32))
    x, y, bw, bh = cv2.boundingRect(fig)
    rgba = np.dstack([np.asarray(img), (alfa * 255).astype(np.uint8)])[y:y + bh, x:x + bw]
    tocado = None
    if punto:
        tocado = (int(punto[0] * (w - 1)) - x, int(punto[1] * (h - 1)) - y)
    return rgba, tocado


# ───────────────────────────── títere ─────────────────────────────

class Titere:
    """Recorte con margen alrededor (para que la deformación tenga dónde moverse) y escala al lienzo."""

    def __init__(self, rgba: np.ndarray, alto_px: int, boca: tuple[int, int] | None = None):
        k = alto_px / rgba.shape[0]
        if rgba.shape[1] * k > ANCHO * 0.9:
            k = ANCHO * 0.9 / rgba.shape[1]
        r = cv2.resize(rgba, None, fx=k, fy=k, interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        r[..., :3] *= r[..., 3:4]                       # alfa premultiplicado: bordes limpios al deformar
        self.m = m = int(0.18 * max(r.shape[:2]))
        self.img = cv2.copyMakeBorder(r, m, m, m, m, cv2.BORDER_CONSTANT, value=(0, 0, 0, 0))
        self.h, self.w = r.shape[:2]
        H, W = self.img.shape[:2]
        self.yy, self.xx = np.mgrid[0:H, 0:W].astype(np.float32)
        a = r[..., 3] > 0.5
        cols = np.nonzero(a.any(0))[0]
        self.cx = m + (cols[0] + cols[-1]) / 2 if len(cols) else m + self.w / 2
        self.pies = m + self.h                          # y de la base dentro del recorte con margen
        self.cadera = m + 0.66 * self.h
        self.boca = (m + boca[0] * k, m + boca[1] * k) if boca else None

    def deformar(self, dx: np.ndarray, dy: np.ndarray) -> np.ndarray:
        return cv2.remap(self.img, self.xx - dx, self.yy - dy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                         borderValue=(0, 0, 0, 0))

    def piernas(self, fase: float, modo: str) -> tuple[np.ndarray, np.ndarray]:
        """Campo de desplazamiento de las piernas: tijera de lado, rodillas por turnos de frente."""
        peso = np.clip((self.yy - self.cadera) / (self.pies - self.cadera), 0, 1) ** 1.3
        lado = np.tanh((self.xx - self.cx) / (0.07 * self.w))          # −1 izquierda, +1 derecha, suave al centro
        izq, der = (1 - lado) / 2, (1 + lado) / 2
        s = math.sin(fase)
        if modo == "lado":
            dx = -lado * 0.2 * self.w * s * peso
            dy = -0.12 * self.h * peso * (izq * max(0.0, s) + der * max(0.0, -s))
        else:
            dx = 0.02 * self.w * lado * peso
            dy = -0.12 * self.h * peso * (izq * max(0.0, s) + der * max(0.0, -s))
        # lo de arriba (pelo, orejas, capa) se agita un poco con retraso: da vida
        arriba = np.clip(1 - (self.yy - self.m) / (0.45 * self.h), 0, 1) ** 2
        dx = dx + arriba * 0.025 * self.w * math.sin(2 * fase - 1.2)
        return dx.astype(np.float32), dy.astype(np.float32)

    def mandibula(self, abre: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """Baja lo que está bajo la boca y devuelve la máscara del hueco (el interior de la boca)."""
        bx, by = self.boca
        rw = 0.085 * max(self.w, self.h)
        cae = abre * 0.6 * rw
        vx = np.clip(1 - ((self.xx - bx) / rw) ** 2, 0, 1)
        vy = np.where(self.yy < by, 0, np.clip(1 - (self.yy - by - rw) / (2.2 * rw), 0, 1))
        dy = (cae * vx * vy).astype(np.float32)
        hueco = (self.yy >= by) & (self.yy < by + dy) & (vx > 0.2)
        return np.zeros_like(dy), dy, hueco


def colocar(lienzo: np.ndarray, capa: np.ndarray, ancla: tuple[float, float], base: tuple[float, float],
            ang: float = 0.0, sx: float = 1.0, sy: float = 1.0) -> None:
    """Pega la capa RGBA premultiplicada con contorno de tinta. `ancla` es el punto de la capa que cae en `base`."""
    M = cv2.getRotationMatrix2D(ancla, ang, 1.0)
    M[:, :2] = M[:, :2] @ np.diag([sx, sy])
    M[:, 2] = np.array(base) - M[:, :2] @ np.array(ancla)
    c = cv2.warpAffine(capa, M, (ANCHO, ALTO), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                       borderValue=(0, 0, 0, 0))
    a = c[..., 3]
    borde = cv2.dilate((a > 0.35).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    borde = cv2.GaussianBlur(borde.astype(np.float32), (3, 3), 0)
    tinta = np.array(TINTA, np.float32) / 255
    lienzo[:] = lienzo * (1 - borde[..., None]) + tinta * borde[..., None]
    lienzo[:] = lienzo * (1 - a[..., None]) + c[..., :3]


# ───────────────────────────── fondos ─────────────────────────────

def papel() -> np.ndarray:
    rng = np.random.default_rng(3)
    g = sum(cv2.resize(rng.standard_normal((ALTO // e + 2, ANCHO // e + 2)).astype(np.float32), (ANCHO, ALTO),
                       interpolation=cv2.INTER_CUBIC) * p for e, p in ((2, 2.5), (8, 2.0), (40, 3.0)))
    return np.clip(PAPEL + g[..., None], 0, 255) / 255


PAPEL_IMG = None


def fondo_lado(t: int, suelo: int) -> Image.Image:
    im = Image.fromarray((PAPEL_IMG * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    rng = np.random.default_rng(11)
    for i in range(9):                                   # líneas de velocidad (bucle: 16 px × 96 = 2 × 768)
        y = int(rng.uniform(0.12, 0.7) * ALTO); largo = int(rng.uniform(60, 190)); x0 = rng.uniform(0, 768)
        x = (x0 - 16 * t) % 768 - 128
        d.line((x, y, x + largo, y), fill=(29, 27, 34, 255) if i % 3 else ACENTO, width=2 if i % 2 else 3)
    d.line((0, suelo, ANCHO, suelo), fill=TINTA, width=3)
    for k in range(12):                                  # rayas del suelo (8 px × 96 = 12 × 64)
        x = (k * 64 - 8 * t) % 768 - 64
        d.line((x, suelo + 14, x + 26, suelo + 14), fill=TINTA, width=3)
        d.line((x + 30, suelo + 34, x + 44, suelo + 34), fill=TINTA, width=2)
    return im


def fondo_frente(t: int, fuga: tuple[int, int]) -> Image.Image:
    im = Image.fromarray((PAPEL_IMG * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    fx, fy = fuga
    d.rectangle((0, fy, ANCHO, ALTO), fill=(232, 224, 210))                      # suelo, un tono más oscuro
    d.polygon([(fx - 6, fy), (fx + 6, fy), (ANCHO + 60, ALTO), (-60, ALTO)], fill=(250, 246, 238))  # camino
    d.line((0, fy, ANCHO, fy), fill=TINTA, width=3)                               # horizonte
    for bx in (-60, ANCHO + 60):                                                   # bordes del camino
        d.line((fx, fy, bx, ALTO), fill=TINTA, width=3)
    for k in range(6):                                   # rayas del centro que vienen hacia la cámara
        u = ((k / 6 + t / CUADROS_CORRER * 3) % 1.0)
        y0 = fy + (ALTO - fy) * u ** 2; y1 = fy + (ALTO - fy) * min(1, (u + 0.06)) ** 2
        d.line((fx, y0, fx, y1), fill=TINTA, width=max(2, int(9 * u)))
    rng = np.random.default_rng(5)
    for i in range(14):                                  # rayos de velocidad que parpadean
        if (i + t // 2) % 3 == 0:
            continue
        ang = rng.uniform(0, 2 * math.pi); r0 = rng.uniform(230, 290)
        x0, y0 = fx + math.cos(ang) * r0, fy + math.sin(ang) * r0 * 0.9
        x1, y1 = fx + math.cos(ang) * (r0 + 70), fy + math.sin(ang) * (r0 + 70) * 0.9
        d.line((x0, y0, x1, y1), fill=ACENTO if i % 4 == 0 else TINTA, width=2)
    return im


def polvo(d: ImageDraw.ImageDraw, x: float, y: float, edad: int, dur: int = 10) -> None:
    if edad >= dur:
        return
    k = edad / dur
    for j, (ox, r) in enumerate(((-14, 9), (0, 13), (14, 8))):
        rr = r * (0.6 + 1.2 * k)
        cx, cy = x + ox * (1 + k) - 10 * k, y - 6 - 10 * k - (j == 1) * 6
        d.ellipse((cx - rr, cy - rr, cx + rr, cy + rr), outline=TINTA, width=2 if k < 0.6 else 1, fill=(250, 247, 240))


def sombra(lienzo: np.ndarray, cx: float, cy: float, rx: float, ry: float, fuerza: float = 0.16) -> None:
    m = np.zeros((ALTO, ANCHO), np.float32)
    cv2.ellipse(m, (int(cx), int(cy)), (max(1, int(rx)), max(1, int(ry))), 0, 0, 360, 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), 4) * fuerza
    lienzo[:] = lienzo * (1 - m[..., None])


# ───────────────────────────── movimientos ─────────────────────────────

def correr(rgba: np.ndarray, vista: str) -> list[np.ndarray]:
    global PAPEL_IMG
    PAPEL_IMG = papel() if PAPEL_IMG is None else PAPEL_IMG
    tit = Titere(rgba, int(ALTO * (0.64 if vista == "lado" else 0.6)))
    cuadros = []
    suelo = int(ALTO * 0.86)
    fuga = (ANCHO // 2, int(ALTO * 0.36))
    for t in range(CUADROS_CORRER):
        fase = 2 * math.pi * t / CICLO
        paso = abs(math.sin(fase))                       # 0 = pie en el suelo, 1 = en el aire (dos por ciclo)
        dx, dy = tit.piernas(fase, vista)
        capa = tit.deformar(dx, dy)
        fondo = fondo_lado(t, suelo) if vista == "lado" else fondo_frente(t, fuga)
        d = ImageDraw.Draw(fondo)
        for s in range(0, CUADROS_CORRER, CICLO // 2):   # polvo en cada apoyo
            edad = (t - s) % CUADROS_CORRER
            if vista == "lado":
                polvo(d, ANCHO * 0.42 - 8 * edad, suelo, edad)
            else:
                lado = -1 if (s // (CICLO // 2)) % 2 else 1
                polvo(d, ANCHO / 2 + lado * (0.16 * tit.w + 6 * edad), ALTO * 0.92, edad)
        lienzo = np.asarray(fondo, np.float32) / 255
        aplasta = 1 - 0.05 * (1 - paso)                  # aplasta al apoyar, estira en el aire
        sube = 0.045 * ALTO * paso
        if vista == "lado":
            sombra(lienzo, ANCHO * 0.5, suelo, tit.w * 0.42 * (1 - 0.25 * paso), 7)
            colocar(lienzo, capa, (tit.cx, tit.pies), (ANCHO * 0.5, suelo - sube), ang=-7 - 2 * paso,
                    sx=2 - aplasta, sy=aplasta)
        else:
            vaiven = 3.0 * math.sin(fase)
            sombra(lienzo, ANCHO / 2, ALTO * 0.94, tit.w * 0.5 * (1 - 0.2 * paso), 9)
            colocar(lienzo, capa, (tit.cx, tit.pies), (ANCHO / 2 + 6 * math.sin(fase), ALTO * 0.94 - sube),
                    ang=vaiven, sx=2 - aplasta, sy=aplasta)
        cuadros.append((np.clip(lienzo, 0, 1) * 255).astype(np.uint8))
    return cuadros


def voz(frase: str, id_voz: str, destino: Path) -> Path:
    """Voz con el laboratorio local (Qwen3-TTS 0.6B, voces fijas). Si no responde, la voz del sistema de macOS."""
    try:
        r = requests.post(f"{LAB_VOZ}/api/generar", timeout=90, json={
            "modo": "voces", "voz": id_voz, "idioma": "es", "texto": frase, "temperatura": 0.6})
        if r.status_code == 200 and r.content[:4] == b"RIFF":
            destino.write_bytes(r.content)
            return destino
        print(f"  (laboratorio de voz: {r.status_code}; uso la voz del sistema)", flush=True)
    except requests.RequestException as e:
        print(f"  (laboratorio de voz sin respuesta: {e.__class__.__name__}; uso la voz del sistema)", flush=True)
    aiff = destino.with_suffix(".aiff")
    subprocess.run(["say", "-v", VOCES.get(id_voz, "Paulina").split(" (")[0], "-o", str(aiff), frase], check=True,
                   timeout=60)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(aiff), str(destino)], check=True, timeout=60)
    return destino


def volumen(wav: Path) -> tuple[np.ndarray, float]:
    """Apertura de la boca por cuadro (0..1) a partir del volumen del audio, en 4 niveles como en los dibujos animados."""
    crudo = subprocess.run(["ffmpeg", "-v", "error", "-i", str(wav), "-t", str(MAX_AUDIO_S), "-ac", "1", "-ar", "16000",
                            "-f", "s16le", "-"], capture_output=True, check=True, timeout=60).stdout
    a = np.frombuffer(crudo, np.int16).astype(np.float32) / 32768
    paso = 16000 // FPS
    n = max(1, len(a) // paso)
    rms = np.array([np.sqrt(np.mean(a[i * paso:(i + 1) * paso] ** 2) + 1e-9) for i in range(n)])
    piso, techo = np.percentile(rms, 20), np.percentile(rms, 92)
    v = np.clip((rms - piso * 1.3) / max(techo - piso * 1.3, 1e-6), 0, 1)
    sal, prev = [], 0.0
    for x in v:                                          # abre rápido, cierra un poco más lento
        prev = x if x > prev else prev * 0.55 + x * 0.45
        sal.append(prev)
    return np.round(np.array(sal) * 3) / 3, len(a) / 16000


def globo(im: Image.Image, frase: str, avance: float) -> None:
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype(FUENTE, 25) if FUENTE else ImageFont.load_default()
    palabras = frase.split()
    ver = palabras[:max(1, math.ceil(len(palabras) * min(1.0, avance * 1.15)))]
    lineas, act = [], ""
    for p in palabras:                                   # se mide con la frase entera: el globo no cambia de tamaño
        prueba = (act + " " + p).strip()
        if d.textlength(prueba, font=f) > ANCHO * 0.74 and act:
            lineas.append(act); act = p
        else:
            act = prueba
    lineas.append(act)
    lineas = lineas[:4]
    alto = 34 * len(lineas) + 30
    x0, y0, x1, y1 = ANCHO * 0.07, 22, ANCHO * 0.93, 22 + alto
    d.rounded_rectangle((x0 + 4, y0 + 5, x1 + 4, y1 + 5), 26, fill=TINTA)
    d.rounded_rectangle((x0, y0, x1, y1), 26, fill=(255, 253, 248), outline=TINTA, width=3)
    cola = [(ANCHO * 0.46, y1 - 2), (ANCHO * 0.56, y1 - 2), (ANCHO * 0.5, y1 + 34)]
    d.polygon(cola, fill=(255, 253, 248)); d.line([cola[0], cola[2], cola[1]], fill=TINTA, width=3)
    quedan = len(ver)
    for i, linea in enumerate(lineas):
        trozo = []
        for p in linea.split():
            if quedan <= 0:
                break
            trozo.append(p); quedan -= 1
        d.text((x0 + 22, y0 + 15 + 34 * i), " ".join(trozo), font=f, fill=TINTA)


def hablar(rgba: np.ndarray, boca: tuple[int, int], frase: str, id_voz: str, tmp: Path) -> tuple[list[np.ndarray], Path]:
    global PAPEL_IMG
    PAPEL_IMG = papel() if PAPEL_IMG is None else PAPEL_IMG
    wav = voz(frase, id_voz, tmp / "voz.wav")
    abre, dur = volumen(wav)
    tit = Titere(rgba, int(ALTO * 0.6), boca)
    n = len(abre) + FPS // 2                              # medio segundo de cola en silencio
    cuadros = []
    for t in range(n):
        o = float(abre[t]) if t < len(abre) else 0.0
        dx, dy, hueco = tit.mandibula(o)
        capa = tit.deformar(dx, dy)
        if hueco.any():                                  # interior de la boca: oscuro con lengua
            lengua = hueco & (tit.yy > tit.boca[1] + dy * 0.55)
            capa[hueco] = (0.22, 0.07, 0.12, 1.0)
            capa[lengua] = (0.78, 0.33, 0.38, 1.0)
        fondo = Image.fromarray((PAPEL_IMG * 255).astype(np.uint8))
        d = ImageDraw.Draw(fondo)
        r = 0.33 * ALTO
        d.ellipse((ANCHO / 2 - r, ALTO * 0.63 - r, ANCHO / 2 + r, ALTO * 0.63 + r), fill=(250, 222, 232))
        globo(fondo, frase, t / max(1, len(abre)))
        lienzo = np.asarray(fondo, np.float32) / 255
        sombra(lienzo, ANCHO / 2, ALTO * 0.95, tit.w * 0.45, 8)
        respira = 1 + 0.012 * math.sin(2 * math.pi * t / (FPS * 1.6))
        colocar(lienzo, capa, (tit.cx, tit.pies), (ANCHO / 2, ALTO * 0.95), ang=1.6 * o * math.sin(t * 0.7),
                sx=1.0, sy=respira + 0.01 * o)
        cuadros.append((np.clip(lienzo, 0, 1) * 255).astype(np.uint8))
    return cuadros, wav


def a_mp4(cuadros: list[np.ndarray], destino: Path, audio: Path | None = None) -> None:
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{ANCHO}x{ALTO}",
           "-r", str(FPS), "-i", "-"]
    if audio:
        cmd += ["-i", str(audio), "-c:a", "aac", "-b:a", "96k", "-shortest"]
    cmd += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            str(destino)]
    subprocess.run(cmd, input=b"".join(c.tobytes() for c in cuadros), check=True, timeout=120)


def animar(img: Image.Image, movimiento: str, punto: tuple[float, float] | None, frase: str = "",
           id_voz: str = "serena") -> bytes:
    """Punto de entrada del trabajador: devuelve los bytes del MP4."""
    if movimiento not in ("lado", "frente", "hablar"):
        raise ValueError("movimiento")
    rgba, tocado = recortar(img, punto)
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        if movimiento == "hablar":
            frase = " ".join(frase.split())[:MAX_FRASE] or "¡Hola! Este soy yo."
            if not tocado:
                tocado = (rgba.shape[1] // 2, int(rgba.shape[0] * 0.22))
            cuadros, wav = hablar(rgba, tocado, frase, id_voz if id_voz in VOCES else "serena", tmp)
            a_mp4(cuadros, tmp / "sal.mp4", wav)
        else:
            a_mp4(correr(rgba, movimiento), tmp / "sal.mp4")
        return (tmp / "sal.mp4").read_bytes()


# ───────────────────────────── ciclos en escena ─────────────────────────────

ESCENA = {   # avance del suelo por cuadro (px), líneas de velocidad, si el personaje despega del suelo
    "caminar": (30, False, False),
    "correr": (58, True, False),
    "saltar": (0, False, True),
    "saludar": (0, False, False),
}


def _figura(cuadro: Image.Image) -> np.ndarray:
    """Recorta la figura de un cuadro de la fila (la pieza más grande, con sus huecos rellenos). RGBA float 0..1."""
    w, h = cuadro.size
    lado = max(w, h)
    cuad = Image.new("RGB", (lado, lado), "white")
    ox, oy = (lado - w) // 2, (lado - h) // 2
    cuad.paste(cuadro.convert("RGB"), (ox, oy))          # IS-Net pide un cuadrado: sin estirar la figura
    p = probabilidad(cuad)[oy:oy + h, ox:ox + w]
    m = (p > 0.5).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(m)
    if n < 2:
        raise ValueError("cuadro vacío")
    k = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    fig = (lab == k).astype(np.uint8)
    for j in range(1, n):   # piezas sueltas grandes cerca del cuerpo (una mano, la cola) también cuentan
        if j != k and st[j, cv2.CC_STAT_AREA] > 0.08 * st[k, cv2.CC_STAT_AREA]:
            fig |= (lab == j).astype(np.uint8)
    inv = (1 - fig).copy()
    cv2.floodFill(inv, np.zeros((h + 2, w + 2), np.uint8), (0, 0), 2)
    fig[inv == 1] = 1
    alfa = np.clip((p - 0.3) / 0.4, 0, 1) * cv2.dilate(fig, np.ones((3, 3), np.uint8))
    rgb = np.asarray(cuadro.convert("RGB"), np.float32) / 255
    return np.dstack([rgb, alfa]).astype(np.float32)


def _igualar_color(figs: list[np.ndarray], fuerza: float = 0.7) -> None:
    """La IA cambia un poco el tono de cuadro a cuadro y eso parpadea: lleva media y desvío de cada uno a la mediana."""
    stats = []
    for f in figs:
        sel = f[..., 3] > 0.6
        px = f[..., :3][sel] if sel.any() else f[..., :3].reshape(-1, 3)
        stats.append((px.mean(0), px.std(0) + 1e-4))
    mu = np.median([s[0] for s in stats], axis=0); sd = np.median([s[1] for s in stats], axis=0)
    for f, (m, d) in zip(figs, stats):
        nuevo = (f[..., :3] - m) * (sd / d) + mu
        f[..., :3] = np.clip(f[..., :3] * (1 - fuerza) + nuevo * fuerza, 0, 1)


def ciclo_en_escena(hoja: Image.Image, n: int, nombre: str) -> list[np.ndarray]:
    """Cada cuadro de la fila se recorta y se pone en escena: suelo con rayas que avanzan (camina/corre), sombra que se
    achica al saltar, misma escala para todos y el cuerpo centrado (sin el temblor de posición de la IA). Abajo, la
    tira con los cuadros originales y el que suena marcado."""
    global PAPEL_IMG
    if PAPEL_IMG is None:
        PAPEL_IMG = papel()
    paso, rayas, despega = ESCENA.get(nombre, (0, False, False))
    w = hoja.width // n
    crudos = [hoja.crop((i * w, 0, (i + 1) * w, hoja.height)) for i in range(n)]
    figs = [_figura(c) for c in crudos]
    _igualar_color(figs)
    cajas = [cv2.boundingRect((f[..., 3] > 0.5).astype(np.uint8)) for f in figs]
    pie = [y + bh for (_, y, _, bh) in cajas]                  # pie más bajo de cada cuadro, en la fila original
    alto_fig = float(np.median([bh for (_, _, _, bh) in cajas]))
    suelo = 492
    k = min(430 / max(alto_fig, 1), 2.6)                       # misma escala para todos los cuadros
    th_h = 84; th_w = th_h * w // hoja.height
    sep = (ANCHO - n * th_w) // (n + 1)
    tiras = [c.resize((th_w, th_h), Image.LANCZOS) for c in crudos]
    salida = []
    for i, f in enumerate(figs):
        x, y, bw, bh = cajas[i]
        a = f[..., 3]
        arriba = a[: y + int(bh * 0.55)]                       # centra por cabeza y torso: las piernas se mueven
        xs = np.nonzero(arriba.sum(0) > 0.5)[0]
        cx = float((arriba.sum(0) * np.arange(a.shape[1])).sum() / max(arriba.sum(), 1e-6)) if xs.size else x + bw / 2
        alza = (max(pie) - pie[i]) * k if despega else 0.0
        alza = max(0.0, min(alza, suelo - bh * k - 12))          # la cabeza no se sale por arriba
        im = Image.fromarray((PAPEL_IMG * 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        if rayas:
            rng = np.random.default_rng(11)
            for j in range(7):
                yy = int(rng.uniform(0.12, 0.62) * ALTO); largo = int(rng.uniform(60, 170)); x0 = rng.uniform(0, 768)
                xx = (x0 - paso * 1.6 * i) % 768 - 128
                d.line((xx, yy, xx + largo, yy), fill=ACENTO if j % 3 == 0 else TINTA, width=2)
        d.line((0, suelo, ANCHO, suelo), fill=TINTA, width=3)
        desp = paso * i
        for q in range(10):
            xx = (q * 96 - desp) % (96 * 8) - 96
            d.line((xx, suelo + 13, xx + 30, suelo + 13), fill=TINTA, width=3)
            d.line((xx + 46, suelo + 27, xx + 60, suelo + 27), fill=TINTA, width=2)
        lienzo = np.asarray(im, np.float32) / 255
        ancho_s = bw * k * (0.42 if not despega else 0.5) * (1 - min(alza / 260, 0.6))
        sombra(lienzo, ANCHO / 2, suelo + 2, ancho_s, 7, 0.22 * (1 - min(alza / 200, 0.7)))
        capa = f.copy(); capa[..., :3] *= capa[..., 3:4]        # premultiplicada, como pide colocar()
        colocar(lienzo, capa, (cx, float(pie[i])), (ANCHO / 2, suelo + 3 - alza), 0.0, k, k)
        out = Image.fromarray((np.clip(lienzo, 0, 1) * 255).astype(np.uint8))
        d = ImageDraw.Draw(out)
        d.rectangle((0, 536, ANCHO, ALTO), fill=(236, 229, 216))
        for j, t in enumerate(tiras):
            tx = sep + j * (th_w + sep)
            out.paste(t, (tx, 548))
            d.rectangle((tx - 2, 546, tx + th_w + 1, 548 + th_h + 1), outline=ACENTO if j == i else TINTA,
                        width=4 if j == i else 1)
        salida.append(np.asarray(out))
    return salida


def recorte_en_blanco(img: Image.Image, punto: tuple[float, float] | None, lado: int = 512) -> Image.Image:
    """El personaje tocado, solo, centrado sobre blanco: así entra limpio al IP-Adapter de la hoja de poses."""
    rgba, _ = recortar(img, punto)
    im = Image.fromarray(rgba, "RGBA")
    k = lado * 0.9 / max(im.size)
    im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    fondo = Image.new("RGB", (lado, lado), "white")
    fondo.paste(im, ((lado - im.width) // 2, (lado - im.height) // 2), im)
    return fondo


if __name__ == "__main__":
    import sys
    if sys.argv[1] == "ciclo":     # python titere.py ciclo fila.png n nombre fps vueltas salida.mp4
        _, _, fila, n, nombre, fps, vueltas, sal = sys.argv
        t0 = time.time()
        FPS = int(fps)
        cuadros = ciclo_en_escena(Image.open(fila), int(n), nombre)
        a_mp4(cuadros * int(vueltas), Path(sal))
        print(f"{sal} en {time.time() - t0:.1f} s")
        sys.exit(0)
    if sys.argv[1] == "recorte":   # python titere.py recorte imagen.png salida.png x y
        pt = (float(sys.argv[4]), float(sys.argv[5])) if len(sys.argv) > 5 else None
        recorte_en_blanco(Image.open(sys.argv[2]), pt).save(sys.argv[3])
        sys.exit(0)
    ruta, mov, sal = sys.argv[1], sys.argv[2], sys.argv[3]
    pt = (float(sys.argv[4]), float(sys.argv[5])) if len(sys.argv) > 5 else None
    frase = sys.argv[6] if len(sys.argv) > 6 else ""
    vz = sys.argv[7] if len(sys.argv) > 7 else "serena"
    t0 = time.time()
    Path(sal).write_bytes(animar(Image.open(ruta), mov, pt, frase, vz))
    print(f"{sal} en {time.time() - t0:.1f} s, {Path(sal).stat().st_size // 1024} KB")
