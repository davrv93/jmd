"""Compara los modelos de quitar fondo (fp32 vs int8, IS-Net vs BiRefNet-lite vs u2netp) en CPU.

Cada modelo corre en su propio proceso para medir su RAM pico sin contaminarse con los demás.
Mide, con 2 hilos (el servidor tiene 2 vCPU): carga, ms por imagen de 512 y de 1024 px (mediana
de 3 tras 1 de calentamiento), RAM pico (ru_maxrss) y la calidad frente a la referencia IS-Net fp32
(IoU de la máscara binarizada a 0,5 y error medio del alfa). En el logo compara además con su alfa real.
Salidas: pruebas/salidas/<modelo>/*.png, pruebas/salidas/resultados.json y la lámina comparacion-fondo.png.

Uso: uv run python pruebas/comparar_fondo.py [modelo ...]
"""
from __future__ import annotations

import json, os, resource, statistics, subprocess, sys, time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
ENT, SAL = AQUI / "entradas", AQUI / "salidas"
IMAGENES = ["persona", "producto", "logo"]
MODELOS = ["isnet-general-use", "isnet-general-use-int8", "birefnet-general-lite",
           "birefnet-general-lite-int8", "u2netp", "u2netp-int8"]
REF = "isnet-general-use"
HILOS = int(os.environ.get("HILOS", "2"))


def rss_pico_mb() -> float:
    r = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return r / 2**20 if sys.platform == "darwin" else r / 1024   # macOS: bytes; Linux: KB


def uno(nombre: str) -> dict:
    sys.path.insert(0, str(RAIZ))
    from app.fondo import Fondo, ruta_modelo
    base = rss_pico_mb()
    t = time.perf_counter()
    f = Fondo.cargar(nombre, hilos=HILOS)
    carga_ms = (time.perf_counter() - t) * 1000
    tras_carga = rss_pico_mb()
    out = SAL / nombre
    out.mkdir(parents=True, exist_ok=True)
    ms = {}
    for lado in (512, 1024):
        tiempos = []
        for img_n in IMAGENES:
            img = Image.open(ENT / f"{img_n}-{lado}.png")
            if lado == 512 and img_n == IMAGENES[0]:
                f.recortar(img)  # calentamiento
            for _ in range(3):
                t = time.perf_counter()
                r = f.recortar(img)
                tiempos.append((time.perf_counter() - t) * 1000)
            if lado == 1024:
                r.save(out / f"{img_n}.png")
        ms[lado] = round(statistics.median(tiempos))
    return {
        "modelo": nombre, "archivo_mb": round(ruta_modelo(nombre).resolve().stat().st_size / 2**20, 1),
        "carga_ms": round(carga_ms), "ms_512": ms[512], "ms_1024": ms[1024],
        "ram_base_mb": round(base), "ram_tras_carga_mb": round(tras_carga), "ram_pico_mb": round(rss_pico_mb()),
        "hilos": HILOS,
    }


def alfa(p: Path) -> np.ndarray:
    return np.asarray(Image.open(p).getchannel("A"), dtype=np.float32) / 255


def calidad(res: list[dict]) -> None:
    real = np.asarray(Image.open(ENT / "logo-alfa-real.png").convert("L"))  # solo para tamaño
    logo_rgba = Image.open(Path(__import__("skimage").__file__).parent / "data" / "logo.png").convert("RGBA")
    for r in res:
        r["calidad"] = {}
        for img_n in IMAGENES:
            a = alfa(SAL / r["modelo"] / f"{img_n}.png")
            ref = alfa(SAL / REF / f"{img_n}.png")
            inter = np.logical_and(a > .5, ref > .5).sum(); union = np.logical_or(a > .5, ref > .5).sum()
            q = {"iou_vs_isnet": round(float(inter / max(union, 1)), 3), "mae_vs_isnet": round(float(np.abs(a - ref).mean()), 3)}
            if img_n == "logo":
                verdad = np.asarray(logo_rgba.getchannel("A").resize(a.shape[::-1], Image.Resampling.LANCZOS), dtype=np.float32) / 255
                i2 = np.logical_and(a > .5, verdad > .5).sum(); u2 = np.logical_or(a > .5, verdad > .5).sum()
                q["iou_vs_alfa_real"] = round(float(i2 / max(u2, 1)), 3)
            r["calidad"][img_n] = q
    del real


def lamina(res: list[dict]) -> Path:
    """Filas = imágenes, columnas = original + cada modelo, recorte sobre damero."""
    c = 256
    cab = 34
    W, H = c * (len(res) + 1), (c + cab) * len(IMAGENES)
    hoja = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(hoja)
    dam = Image.new("RGB", (c, c), (255, 255, 255))
    dd = ImageDraw.Draw(dam)
    for y in range(0, c, 16):
        for x in range(0, c, 16):
            if (x // 16 + y // 16) % 2:
                dd.rectangle([x, y, x + 15, y + 15], fill=(205, 205, 205))
    for fi, img_n in enumerate(IMAGENES):
        y0 = fi * (c + cab)
        orig = Image.open(ENT / f"{img_n}-1024.png").convert("RGB")
        orig.thumbnail((c, c))
        hoja.paste(orig, (0, y0 + cab))
        d.text((4, y0 + 4), f"{img_n} (original)", fill=(0, 0, 0))
        for ci, r in enumerate(res, start=1):
            rec = Image.open(SAL / r["modelo"] / f"{img_n}.png").convert("RGBA")
            rec.thumbnail((c, c))
            celda = dam.copy()
            celda.paste(rec, ((c - rec.width) // 2, (c - rec.height) // 2), rec)
            hoja.paste(celda, (ci * c, y0 + cab))
            q = r["calidad"][img_n]
            d.text((ci * c + 4, y0 + 2), r["modelo"], fill=(0, 0, 0))
            d.text((ci * c + 4, y0 + 16), f"IoU {q['iou_vs_isnet']:.3f} · {r['ms_1024']} ms", fill=(90, 90, 90))
    p = SAL / "comparacion-fondo.png"
    hoja.save(p)
    return p


def main() -> None:
    if len(sys.argv) > 2 and sys.argv[1] == "--uno":
        print(json.dumps(uno(sys.argv[2])))
        return
    modelos = sys.argv[1:] or MODELOS
    if REF not in modelos:
        modelos = [REF] + modelos
    res = []
    for m in modelos:
        p = subprocess.run([sys.executable, "-I", __file__, "--uno", m], capture_output=True, text=True,
                           env={**os.environ, "REMBG_HOME": str(RAIZ / "modelos")})
        if p.returncode:
            print(m, "FALLÓ", p.stderr[-800:]); continue
        r = json.loads(p.stdout.strip().splitlines()[-1]); res.append(r)
        print(f"{m:28s} {r['archivo_mb']:7.1f} MB  carga {r['carga_ms']:5d} ms  512px {r['ms_512']:5d} ms  1024px {r['ms_1024']:5d} ms  RAM pico {r['ram_pico_mb']} MB")
    calidad(res)
    for r in res:
        print(f"{r['modelo']:28s} " + "  ".join(f"{k}: IoU {v['iou_vs_isnet']:.3f} MAE {v['mae_vs_isnet']:.3f}" + (f" (alfa real {v['iou_vs_alfa_real']:.3f})" if 'iou_vs_alfa_real' in v else '') for k, v in r["calidad"].items()))
    (SAL / "resultados.json").write_text(json.dumps(res, indent=2, ensure_ascii=False))
    print("lámina:", lamina(res))


if __name__ == "__main__":
    main()
