"""Comprueba el generador extraído de MI-GAN frente al pipeline original y compara fp32 / pesos fp16 / int8.

Para cada imagen de prueba (512 px) se abre un hueco y se rellena:
  - pipeline  : migan_pipeline_v2.onnx tal cual (uint8, máscara 255 = conservar, 0 = hueco)
  - fp32/f16/int8 : el generador extraído con el mismo pre y posprocesado que hace tareas/borrar.mjs
Imprime el PSNR dentro del hueco de cada variante frente al pipeline y el tiempo (CPU, 4 hilos).
Uso: uv run --frozen python -I herramientas/migan_comparar.py
"""
import time
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

R = Path(__file__).resolve().parent.parent
D = R / "modelos" / "models" / "migan"
E = R / "pruebas" / "entradas"


def sesion(f, hilos=4):
    o = ort.SessionOptions(); o.intra_op_num_threads = hilos; o.inter_op_num_threads = 1
    return ort.InferenceSession(str(D / f), o, providers=["CPUExecutionProvider"])


def hueco(h, w, cx, cy, r):
    yy, xx = np.mgrid[:h, :w]
    return ((xx - cx) ** 2 + (yy - cy) ** 2) < r * r


def generador(s, img, agujero):
    m = (~agujero).astype(np.float32)[None, None]
    x = img.astype(np.float32).transpose(2, 0, 1)[None] * 2 / 255 - 1
    ent = np.concatenate([m - 0.5, x * m], axis=1).astype(np.float32)
    t = time.time(); y = s.run(None, {"x": ent})[0]; dt = time.time() - t
    y = np.clip((y[0].transpose(1, 2, 0) * 0.5 + 0.5) * 255, 0, 255)
    out = img.astype(np.float32).copy(); out[agujero] = y[agujero]
    return np.round(out).astype(np.uint8), dt


def psnr(a, b, sel):
    e = ((a[sel].astype(np.float64) - b[sel].astype(np.float64)) ** 2).mean()
    return 99.0 if e == 0 else 10 * np.log10(255 ** 2 / e)


pipe = sesion("migan_pipeline_v2.onnx")
var = {k: sesion(f) for k, f in (("fp32", "migan-512.onnx"), ("f16", "migan-512-f16.onnx"), ("int8", "migan-512-int8.onnx")) if (D / f).exists()}  # int8: migan_preparar.py --int8
for nombre in ("persona", "producto", "logo"):
    img = np.array(Image.open(E / f"{nombre}-512.png").convert("RGB").resize((512, 512)))
    ag = hueco(512, 512, 300, 220, 60)
    mask = np.where(ag, 0, 255).astype(np.uint8)[None, None]
    t = time.time(); ref = pipe.run(None, {"image": img.transpose(2, 0, 1)[None].copy(), "mask": mask})[0][0].transpose(1, 2, 0); tp = time.time() - t
    fila = [f"{nombre:9s} pipeline {tp*1000:5.0f} ms"]
    outs = {}
    for k, s in var.items():
        generador(s, img, ag)  # calentar
        o, dt = generador(s, img, ag)
        outs[k] = o
        fila.append(f"{k}: {dt*1000:5.0f} ms PSNR vs pipeline {psnr(o, ref, ag):5.1f} dB")
    fila.append(f"f16 vs fp32 {psnr(outs['f16'], outs['fp32'], ag):5.1f} dB" + (f" · int8 vs fp32 {psnr(outs['int8'], outs['fp32'], ag):5.1f} dB" if 'int8' in outs else ""))
    print(" | ".join(fila))
    Image.fromarray(np.concatenate([img, ref] + list(outs.values()), axis=1)).save(
        R.parent / "ia-navegador" / "pruebas" / "borrar" / f"variantes-{nombre}.png")
