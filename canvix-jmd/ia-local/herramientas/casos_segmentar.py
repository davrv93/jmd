"""Cinco casos de «Captura mágica» con verdad de terreno EXACTA (por construcción: se pega un objeto
con su alfa conocido sobre otro fondo, así que la máscara verdadera es ese mismo alfa).

Salen en ../ia-navegador/pruebas/segmentar/casos/: <caso>.png (RGB), <caso>-gt.png (máscara 0/255) y
casos.json con el clic de cada caso = el punto más interior del objeto (máximo de la transformada de
distancia), que es donde haría clic una persona.

Fuentes (muestras libres de scikit-image): logo.png (BSD-3), horse.png, astronaut.png (NASA, dominio
público), coffee.png (CC0), chelsea.png (CC0), brick/grass/gravel (texturas, CC0), rocket.jpg (dominio
público). Los recortes de la persona y la taza usan el alfa de IS-Net (ia-local/pruebas/salidas).
  uv run --frozen python -I herramientas/casos_segmentar.py
"""
import json
from pathlib import Path

import numpy as np
import skimage
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

D = Path(skimage.__file__).parent / 'data'
RAIZ = Path(__file__).resolve().parent.parent
SAL = RAIZ.parent / 'ia-navegador' / 'pruebas' / 'segmentar' / 'casos'
SAL.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)


def textura(nombre, w, h, tinte):
    t = Image.open(D / nombre).convert('L').resize((w, h), Image.Resampling.BICUBIC)
    a = np.asarray(t, np.float32) / 255
    return Image.fromarray(np.clip(a[..., None] * np.array(tinte, np.float32), 0, 255).astype(np.uint8))


def foto(nombre, w, h):
    return Image.open(D / nombre).convert('RGB').resize((w, h), Image.Resampling.LANCZOS)


def pegar(fondo, objeto_rgba, x, y):
    """Pega con alfa binario (> 127) y devuelve (imagen, gt)."""
    a = np.asarray(objeto_rgba.split()[3]) > 127
    gt = np.zeros((fondo.height, fondo.width), np.uint8)
    gt[y:y + a.shape[0], x:x + a.shape[1]] = a * 255
    m = Image.fromarray((a * 255).astype(np.uint8))
    img = fondo.copy()
    img.paste(objeto_rgba.convert('RGB'), (x, y), m)
    return img, gt


def con_alfa(rgb_path, alfa_path, escala):
    im = Image.open(rgb_path).convert('RGB')
    a = Image.open(alfa_path).split()[3]
    o = Image.merge('RGBA', (*im.split(), a))
    bb = a.point(lambda v: 255 if v > 127 else 0).getbbox()
    o = o.crop(bb)
    return o.resize((round(o.width * escala), round(o.height * escala)), Image.Resampling.LANCZOS)


casos = {}

# 1) logo de scikit-image sobre césped. Su PNG no trae alfa (fondo blanco): el objeto es el disco entero,
#    incluida la franja blanca en «S» que separa las dos mitades (con un clic hay que tomar el logo completo)
lrgb = np.asarray(Image.open(D / 'logo.png').convert('RGB'))
ys, xs = np.nonzero((lrgb.astype(int).sum(-1) < 720))
cx, cy, r = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2, (xs.max() - xs.min() + ys.max() - ys.min()) / 4
yy, xx = np.mgrid[0:lrgb.shape[0], 0:lrgb.shape[1]]
disco = (((xx - cx) ** 2 + (yy - cy) ** 2) <= r * r).astype(np.uint8) * 255
logo = Image.merge('RGBA', (*Image.fromarray(lrgb).split(), Image.fromarray(disco))).crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
logo = logo.resize((420, 420), Image.Resampling.LANCZOS)
casos['logo'] = pegar(textura('grass.png', 1024, 768, (120, 200, 90)), logo, 300, 170)

# 2) astronauta (recorte con alfa de IS-Net) sobre ladrillo
ast = con_alfa(RAIZ / 'pruebas/entradas/persona-1024.png', RAIZ / 'pruebas/salidas/isnet-general-use/persona.png', 0.62)
casos['astronauta'] = pegar(textura('brick.png', 1024, 768, (230, 160, 130)), ast, 360, 768 - ast.height)

# 3) taza de café (alfa de IS-Net) sobre la foto del cohete
taza = con_alfa(RAIZ / 'pruebas/entradas/producto-1024.png', RAIZ / 'pruebas/salidas/isnet-general-use/producto.png', 0.45)
casos['taza'] = pegar(foto('rocket.jpg', 1024, 683), taza, 520, 200)

# 4) caballo (silueta de scikit-image) con pelaje de gato encima de la foto del café
hor = Image.open(D / 'horse.png').convert('L').resize((560, 459), Image.Resampling.LANCZOS)
sil = np.asarray(hor) < 128                                # el caballo es negro sobre blanco
pelo = foto('chelsea.png', 560, 459)
caballo = Image.merge('RGBA', (*pelo.split(), Image.fromarray((sil * 255).astype(np.uint8))))
casos['caballo'] = pegar(foto('coffee.png', 1024, 683), caballo, 260, 140)

# 5) estrella roja con sombreado sobre la moto (fondo con mucho detalle)
w = h = 360
yy, xx = np.mgrid[0:h, 0:w]
est = Image.new('L', (w, h), 0)
pts = []
for k in range(10):
    ang = -np.pi / 2 + k * np.pi / 5
    r = 170 if k % 2 == 0 else 72
    pts.append((w / 2 + r * np.cos(ang), h / 2 + r * np.sin(ang)))
ImageDraw.Draw(est).polygon(pts, fill=255)
sombra = np.clip(1.15 - 0.6 * ((xx - 120) ** 2 + (yy - 110) ** 2) ** 0.5 / 260, 0.45, 1.1)
rgb = np.stack([215 * sombra, 40 * sombra + 10, 50 * sombra], -1).clip(0, 255).astype(np.uint8)
estrella = Image.merge('RGBA', (*Image.fromarray(rgb).split(), est))
casos['estrella'] = pegar(foto('motorcycle_left.png', 1024, 691), estrella, 560, 150)

meta = {}
for nombre, (img, gt) in casos.items():
    img.save(SAL / f'{nombre}.png')
    Image.fromarray(gt).save(SAL / f'{nombre}-gt.png')
    zona = gt > 0
    if nombre == 'logo':   # el clic va en la parte de color del logo, no en la franja blanca
        zona = zona & (np.asarray(img).astype(int).sum(-1) < 600)
    dt = ndimage.distance_transform_edt(np.pad(zona, 1))[1:-1, 1:-1]   # el borde de la foto también cuenta como borde
    y, x = np.unravel_index(np.argmax(dt), dt.shape)
    meta[nombre] = {'ancho': img.width, 'alto': img.height, 'clic': {'x': int(x), 'y': int(y)}, 'area': int((gt > 0).sum())}
(SAL / 'casos.json').write_text(json.dumps(meta, indent=1))
print(json.dumps(meta))
