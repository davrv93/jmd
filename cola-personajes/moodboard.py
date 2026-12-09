"""Moodboard de diseñador para el paso 1 del asistente.

En vez de pedirle a un modelo «un collage» (sale una cuadrícula confusa, con retratos realistas y estampillas), se
generan piezas sueltas con un estilo común, no realista, y se montan como lo haría un diseñador de personajes:

  escenario (plano general) · objeto icónico · materiales y texturas · estudio de luz y color
  + paleta de 6 colores sacada de las piezas (k-means) + título con el tema.

Motor: DreamLite-mobile con MFLUX en la Mac (4 pasos, ~5 s por pieza, 1,5 GB, proceso aparte que libera su memoria).
Si no está, la función `pintar` que pase el trabajador (Stable Diffusion) hace lo mismo.

  python moodboard.py "a mountain village with lanterns" "un pueblo de montaña con faroles" salida.png [semilla]
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Callable

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

DREAMLITE = Path(os.environ.get("COLA_DREAMLITE", Path.home() / "Downloads/dreamlite-local/models/dreamlite-mobile-q4"))
CLI = os.environ.get("COLA_DREAMLITE_CLI") or shutil.which("mflux-generate-dreamlite") or \
    str(Path.home() / ".local/bin/mflux-generate-dreamlite")

# Estilo común: animación estilizada, nada de foto. Todas las piezas lo comparten para que el tablero sea coherente.
ESTILO = ("stylized 3D animated film still, rounded appealing shapes, soft global illumination, vibrant harmonious "
          "colors, whimsical, charming, clean readable shapes, high quality")
PINTURA = ("painterly concept art, visible brush strokes, color script, simplified shapes, animation background "
           "painting, cinematic light")
NEGATIVO = ("photo, photorealistic, realistic portrait, old painting, people, person, human face, man, woman, text, "
            "letters, watermark, logo, frame, border, collage, grid, ugly, blurry, dark, horror, scary")

# (clave, rótulo, plantilla del prompt, ancho, alto, negativo propio). Cada pieza tiene un encuadre distinto para que
# el tablero no repita el mismo paisaje. Lo que NO debe salir va al negativo: «no characters» dentro del prompt
# nombra justamente lo que no queremos y el modelo tiende a dibujarlo.
PIEZAS = [
    ("mundo", "Mundo", "wide establishing shot of {t}, empty scenery, {e}", 768, 576, "characters, creatures, animals"),
    ("personaje", "Habitantes", "cute stylized mascot character inspired by {t}, full body, big expressive eyes, "
     "simple pastel background, character design, {e}", 512, 640, ""),
    ("objetos", "Objetos", "flat lay of small props and objects inspired by {t}, top-down view, neatly arranged on a plain "
     "pastel table, {e}", 512, 512, "characters, landscape"),
    ("material", "Patrón", "seamless textile pattern inspired by {t}, woven fabric print, repeating motifs, flat colors, "
     "folk art pattern design, fills the frame", 512, 512, "landscape, scenery, perspective"),
    ("luz", "Luz y color", "atmosphere and lighting study of {t}, {p}", 768, 448, "characters"),
    ("forma", "Stickers", "sticker sheet of cute flat vector icons inspired by {t}, simple rounded shapes, thick "
     "outlines, white background, flat colors", 512, 512, "landscape, scenery, photo"),
]
POR_CLAVE = {p[0]: p for p in PIEZAS}


def protegidas(clave: str) -> set[str]:
    """Frases del encuadre y del estilo de una pieza: una corrección no las quita (sin ellas la pieza deja de encajar
    en el tablero). Son las partes de la plantilla que no llevan el tema."""
    partes = POR_CLAVE[clave][2].split(", ") + ESTILO.split(", ") + PINTURA.split(", ")
    return {x.strip().lower() for x in partes if x.strip() and "{" not in x}
# Dónde va cada pieza en el tablero de 1024×768: (x, y, ancho, alto) de la foto, sin el borde. El orden es el de
# pegado (lo de atrás primero). La web usa los mismos rectángulos para que el alumno toque la pieza a corregir.
LAYOUT = [
    ("luz", 26, 484, 380, 222),
    ("mundo", 22, 80, 470, 352),
    ("objetos", 760, 22, 226, 226),
    ("personaje", 512, 60, 224, 280),
    ("forma", 688, 300, 200, 200),
    ("material", 438, 392, 230, 230),
]


def disponible() -> bool:
    return DREAMLITE.is_dir() and Path(CLI).is_file()


def negativo_de(clave: str, extra: str = "") -> str:
    return ", ".join(x for x in (NEGATIVO, POR_CLAVE[clave][5], extra) if x)


def dreamlite(prompt: str, semilla: int, ancho: int, alto: int, negativo: str = NEGATIVO) -> Image.Image:
    with tempfile.TemporaryDirectory() as d:
        sal = Path(d) / "p.png"
        env = dict(os.environ, HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
        r = subprocess.run([CLI, "--model", str(DREAMLITE), "--base-model", "dreamlite-mobile", "--prompt", prompt,
                            "--negative-prompt", negativo, "--seed", str(semilla), "--width", str(ancho), "--height",
                            str(alto), "--steps", "4", "--compute-precision", "float16", "--output", str(sal)],
                           capture_output=True, text=True, timeout=120, env=env)
        if r.returncode != 0 or not sal.exists():
            raise RuntimeError("DreamLite: " + ((r.stderr or r.stdout).strip().splitlines() or ["sin salida"])[-1])
        return Image.open(sal).convert("RGB")


def paleta(imgs: list[Image.Image], k: int = 6) -> list[tuple[int, int, int]]:
    """Los k colores dominantes de todas las piezas (k-means en Lab), sin casi-blancos ni casi-negros, de claro a oscuro."""
    import cv2
    px = np.concatenate([np.asarray(i.resize((96, 72))).reshape(-1, 3) for i in imgs]).astype(np.uint8)
    lab = cv2.cvtColor(px[None], cv2.COLOR_RGB2LAB)[0].astype(np.float32)
    util = (lab[:, 0] > 25) & (lab[:, 0] < 240)
    lab = lab[util] if util.sum() > k * 20 else lab
    crit = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5)
    _, etq, centros = cv2.kmeans(lab, k + 4, None, crit, 3, cv2.KMEANS_PP_CENTERS)
    cuenta = np.bincount(etq.ravel(), minlength=k + 4).astype(np.float32)
    elegidos = [int(np.argmax(cuenta))]
    while len(elegidos) < k:   # el siguiente: frecuente Y distinto de los ya elegidos (si no, todo sale verde)
        dist = np.min([np.linalg.norm(centros - centros[m], axis=1) for m in elegidos], axis=0)
        puntaje = np.sqrt(cuenta) * dist
        puntaje[elegidos] = -1
        elegidos.append(int(np.argmax(puntaje)))
    cols = cv2.cvtColor(centros[elegidos][None].astype(np.uint8), cv2.COLOR_LAB2RGB)[0]
    cols = sorted((tuple(int(v) for v in c) for c in cols), key=lambda c: -(0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]))
    return cols


def _fuente(tam: int, negrita: bool = True):
    for f in ([Path(__file__).resolve().parent / "web/vendor/kalam-bold.ttf"] if negrita else []) + [
            Path("/System/Library/Fonts/Supplemental/ChalkboardSE.ttc"), Path("/System/Library/Fonts/Supplemental/Chalkboard.ttc"),
            Path("/System/Library/Fonts/Supplemental/Arial Rounded Bold.ttf"), Path("/Library/Fonts/Arial Unicode.ttf")]:
        if f.exists():
            try:
                return ImageFont.truetype(str(f), tam, index=1 if (negrita and f.suffix == ".ttc") else 0)
            except Exception:  # noqa: BLE001
                continue
    return ImageFont.load_default()


def _encuadrar(img: Image.Image, an: int, al: int) -> Image.Image:
    k = max(an / img.width, al / img.height)
    img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
    x, y = (img.width - an) // 2, (img.height - al) // 2
    return img.crop((x, y, x + an, y + al))


def _pegar(lienzo: Image.Image, img: Image.Image, x: int, y: int, an: int, al: int, rot: float, rotulo: str) -> None:
    """Pieza con borde blanco, rótulo, cinta adhesiva y sombra suave, levemente girada."""
    borde, pie = 10, 30
    hoja = Image.new("RGBA", (an + 2 * borde, al + borde + pie), (255, 253, 248, 255))
    hoja.paste(_encuadrar(img, an, al), (borde, borde))
    d = ImageDraw.Draw(hoja)
    d.text((borde + 2, al + borde + 4), rotulo, font=_fuente(19), fill=(70, 64, 76))
    hoja = hoja.rotate(rot, resample=Image.BICUBIC, expand=True)
    sombra = Image.new("RGBA", hoja.size, (0, 0, 0, 0))
    sombra.paste((40, 30, 20, 70), mask=hoja.split()[3])
    sombra = sombra.filter(ImageFilter.GaussianBlur(7))
    lienzo.alpha_composite(sombra, (x + 5, y + 7))
    lienzo.alpha_composite(hoja, (x, y))
    cinta = Image.new("RGBA", (86, 26), (246, 226, 150, 170)).rotate(-rot * 3 + 4, expand=True, resample=Image.BICUBIC)
    lienzo.alpha_composite(cinta, (x + hoja.width // 2 - cinta.width // 2, y - 10))


def montar(piezas: dict[str, Image.Image], tema_es: str, semilla: int) -> Image.Image:
    """Collage de 1024×768 sobre papel: seis piezas de tamaños distintos, un poco giradas y montadas unas sobre otras,
    con cinta adhesiva, más una columna de muestras de color con su código y el tema escrito como título."""
    rng = np.random.default_rng(semilla)
    papel = np.full((768, 1024, 3), (241, 235, 224), np.float32)
    papel += rng.normal(0, 3.2, (768, 1024, 1))
    lienzo = Image.fromarray(np.clip(papel, 0, 255).astype(np.uint8)).convert("RGBA")
    d = ImageDraw.Draw(lienzo)
    titulo = " ".join(tema_es.split())
    f = _fuente(28)
    if d.textlength(titulo, font=f) > 460:
        palabras = titulo.split()
        while len(palabras) > 2 and d.textlength(" ".join(palabras) + "…", font=f) > 460:
            palabras.pop()                       # corta entre palabras, no a mitad
        titulo = " ".join(palabras).rstrip(" ,.;") + "…"
    d.text((28, 14), "MOODBOARD", font=_fuente(16), fill=(216, 27, 114))
    d.text((28, 32), titulo, font=f, fill=(29, 27, 34))
    gira = lambda: float(rng.uniform(-2.6, 2.6))  # noqa: E731
    # orden de pegado: lo de atrás primero, para que los bordes se monten como en un collage hecho a mano
    for clave, x, y, an, al in LAYOUT:
        _pegar(lienzo, piezas[clave], x, y, an, al, gira(), POR_CLAVE[clave][1])
    # muestras de color: fichas como las de una tienda de pintura
    cols = paleta(list(piezas.values()))
    d = ImageDraw.Draw(lienzo)
    fx = _fuente(13, negrita=False)
    for i, c in enumerate(cols):
        x0, y0 = 908 + (i % 2) * 0 , 300 + i * 74
        if i >= 3:
            x0, y0 = 700 + (i - 3) * 96, 560
        if i < 3:
            x0, y0 = 910, 300 + i * 84
        d.rounded_rectangle((x0 + 3, y0 + 4, x0 + 87, y0 + 79), 6, fill=(205, 196, 182))
        d.rounded_rectangle((x0, y0, x0 + 84, y0 + 75), 6, fill=(255, 253, 248), outline=(29, 27, 34), width=2)
        d.rectangle((x0 + 6, y0 + 6, x0 + 78, y0 + 54), fill=c)
        d.text((x0 + 7, y0 + 57), "#%02X%02X%02X" % c, font=fx, fill=(70, 64, 76))
    d.text((700, 660), "Paleta del mundo", font=_fuente(22), fill=(29, 27, 34))
    return lienzo.convert("RGB")


def nitidez(img: Image.Image) -> float:
    """Varianza del laplaciano a 256 px: alta = bordes definidos; baja = pieza borrosa o vacía."""
    import cv2
    g = np.asarray(img.convert("L").resize((256, round(256 * img.height / img.width))), np.float32)
    return float(cv2.Laplacian(g, cv2.CV_32F).var())


def revisar(nit: dict[str, float]) -> dict[str, str]:
    """El asistente marca las piezas que conviene corregir: mucho menos nítidas que la mediana del tablero."""
    med = float(np.median(list(nit.values())))
    return {k: "borrosa" for k, v in nit.items() if v < 0.45 * med}


def guardar(carpeta: Path, piezas: dict[str, Image.Image], meta: dict) -> None:
    carpeta.mkdir(parents=True, exist_ok=True)
    for k, im in piezas.items():
        im.save(carpeta / f"{k}.png")
    (carpeta / "meta.json").write_text(__import__("json").dumps(meta, ensure_ascii=False, indent=1))


def generar(tema_en: str, tema_es: str, semilla: int, pintar: Callable | None = None,
            carpeta: Path | None = None, avance: Callable | None = None) -> tuple[Image.Image, list[dict]]:
    """Devuelve el tablero y la traza de cada pieza. `pintar(prompt, semilla, ancho, alto, negativo)` sustituye a
    DreamLite. Si hay `carpeta`, guarda las piezas y sus prompts para poder corregir una sola después."""
    motor = dreamlite if pintar is None else pintar
    piezas, traza, meta = {}, [], {"tema_es": tema_es, "semilla": semilla, "piezas": {}}
    tema = tema_en or "an imaginary world"
    for i, (clave, rotulo, plantilla, an, al, _) in enumerate(PIEZAS):
        t0 = time.time()
        if avance:
            avance(i, len(PIEZAS), rotulo)
        prompt = plantilla.format(t=tema, e=ESTILO, p=PINTURA)
        neg = negativo_de(clave)
        piezas[clave] = motor(prompt, semilla + i, an, al, neg)
        meta["piezas"][clave] = {"prompt": prompt, "negativo": neg, "semilla": semilla + i}
        traza.append({"clave": clave, "pieza": rotulo, "seg": round(time.time() - t0, 2), "prompt": prompt,
                      "negativo": neg, "semilla": semilla + i, "nitidez": round(nitidez(piezas[clave]), 1)})
    alertas = revisar({x["clave"]: x["nitidez"] for x in traza})
    for x in traza:
        x["alerta"] = alertas.get(x["clave"], "")
    if carpeta:
        guardar(carpeta, piezas, meta)
    return montar(piezas, tema_es, semilla), traza


def corregir(base: Path, clave: str, prompt: str, negativo: str, carpeta: Path | None = None,
             pintar: Callable | None = None, editar: Callable | None = None) -> tuple[Image.Image, dict]:
    """Rehace UNA pieza con su misma semilla y el prompt corregido; las demás se reutilizan tal cual.
    Con `editar(img, prompt, negativo, semilla)` parte de la pieza actual (img2img) en vez de generarla de cero."""
    import json
    motor = dreamlite if pintar is None else pintar
    meta = json.loads((base / "meta.json").read_text())
    piezas = {k: Image.open(base / f"{k}.png").convert("RGB") for k in POR_CLAVE}
    antes = meta["piezas"][clave]
    _, _, _, an, al, _ = POR_CLAVE[clave]
    t0 = time.time()
    if editar:
        piezas[clave] = editar(piezas[clave], prompt, negativo, antes["semilla"]).resize((an, al), Image.LANCZOS)
    else:
        piezas[clave] = motor(prompt, antes["semilla"], an, al, negativo)
    meta["piezas"][clave] = {"prompt": prompt, "negativo": negativo, "semilla": antes["semilla"]}
    if carpeta:
        guardar(carpeta, piezas, meta)
    info = {"clave": clave, "pieza": POR_CLAVE[clave][1], "seg": round(time.time() - t0, 2), "antes": antes["prompt"],
            "despues": prompt, "negativo": negativo, "semilla": antes["semilla"],
            "nitidez": round(nitidez(piezas[clave]), 1)}
    return montar(piezas, meta["tema_es"], meta["semilla"]), info

if __name__ == "__main__":
    import sys
    t0 = time.time()
    tab, tr = generar(sys.argv[1], sys.argv[2], int(sys.argv[4]) if len(sys.argv) > 4 else 7,
                      carpeta=Path(sys.argv[3]).with_suffix(""))
    tab.save(sys.argv[3])
    for x in tr:
        print(f"{x['pieza']}: {x['seg']} s · nitidez {x['nitidez']} {x['alerta']}")
    print(f"{sys.argv[3]} en {time.time() - t0:.1f} s")
