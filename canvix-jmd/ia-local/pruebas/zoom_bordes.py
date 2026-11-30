"""Recorte ampliado de los bordes (pelo de la persona, asa de la taza) para juzgar la calidad del contorno
de cada modelo a tamaño real. Sale en pruebas/salidas/zoom-bordes.png."""
from pathlib import Path
from PIL import Image, ImageDraw
S = Path(__file__).parent / "salidas"
MODELOS = ["isnet-general-use", "isnet-general-use-int8", "u2netp", "birefnet-general-lite-int8"]
ZONAS = [("persona", (300, 20, 700, 320)), ("producto", (580, 120, 880, 420))]
fondo = (40, 44, 52)
celdas = []
for img, caja in ZONAS:
    for m in MODELOS:
        r = Image.open(S / m / f"{img}.png").convert("RGBA").crop(caja)
        c = Image.new("RGB", r.size, fondo); c.paste(r, mask=r.getchannel("A"))
        celdas.append((f"{img} · {m}", c))
w, h = celdas[0][1].size
hoja = Image.new("RGB", (w * len(MODELOS), (h + 18) * len(ZONAS)), (255, 255, 255))
d = ImageDraw.Draw(hoja)
for i, (t, c) in enumerate(celdas):
    x, y = (i % len(MODELOS)) * w, (i // len(MODELOS)) * (h + 18)
    hoja.paste(c, (x, y + 18)); d.text((x + 4, y + 3), t, fill=(0, 0, 0))
hoja.save(S / "zoom-bordes.png"); print(S / "zoom-bordes.png")
