"""Genera las 3 imágenes de prueba (persona, producto, logo) a partir de las muestras libres que trae
scikit-image: astronaut.png (NASA, dominio público), coffee.png (Rachel Michetti, CC0) y logo.png
(logo de scikit-image, BSD-3) puesto sobre un fondo liso. Salen en pruebas/entradas/ a 512 y 1024 px."""
from pathlib import Path
from PIL import Image
import skimage

D = Path(skimage.__file__).parent / "data"
OUT = Path(__file__).parent / "entradas"
OUT.mkdir(exist_ok=True)


def lado(img: Image.Image, n: int) -> Image.Image:
    w, h = img.size
    f = n / max(w, h)
    return img.resize((round(w * f), round(h * f)), Image.Resampling.LANCZOS)


persona = Image.open(D / "astronaut.png").convert("RGB")
producto = Image.open(D / "coffee.png").convert("RGB")
logo_rgba = Image.open(D / "logo.png").convert("RGBA")
logo = Image.new("RGB", logo_rgba.size, (236, 240, 245))
logo.paste(logo_rgba, mask=logo_rgba.split()[3])
logo.save(OUT / "logo-alfa-real.png")  # alfa verdadero del logo, sirve de referencia exacta

for nombre, img in (("persona", persona), ("producto", producto), ("logo", logo)):
    for n in (512, 1024):
        lado(img, n).save(OUT / f"{nombre}-{n}.png")
print(sorted(p.name for p in OUT.iterdir()))
