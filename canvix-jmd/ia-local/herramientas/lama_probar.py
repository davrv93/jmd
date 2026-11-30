"""Factibilidad de LaMa int8 (Carve/LaMa-ONNX @ c3c0c9e, Apache-2.0) como alternativa a MI-GAN.

  uv run --frozen python -I herramientas/lama_probar.py cuantizar        → lama_int8.onnx
  uv run --frozen python -I herramientas/lama_probar.py medir <archivo> <hilos>
      → MB del archivo, RSS pico extra del proceso (crear sesión + 3 inferencias a 512) y ms por inferencia

Entrada del modelo: image float32 [1,3,512,512] en 0..1 y mask float32 [1,1,512,512] (1 = hueco).
"""
import sys
import threading
import time
from pathlib import Path

import numpy as np
import psutil
from PIL import Image

D = Path(__file__).resolve().parent.parent / "modelos" / "models" / "lama"
E = Path(__file__).resolve().parent.parent.parent / "ia-navegador" / "pruebas" / "borrar" / "entradas"

if sys.argv[1] == "cuantizar":
    from onnxruntime.quantization import QuantType, quantize_dynamic
    t = time.time()
    quantize_dynamic(str(D / "lama_fp32.onnx"), str(D / "lama_int8.onnx"), weight_type=QuantType.QUInt8)
    print(f"lama_int8.onnx {(D / 'lama_int8.onnx').stat().st_size / 2**20:.1f} MB en {time.time() - t:.0f} s")
    sys.exit()

import onnxruntime as ort  # noqa: E402

archivo, hilos = sys.argv[2], int(sys.argv[3])
p = psutil.Process()
base = p.memory_info().rss
pico = [base]
vivo = [True]


def muestrear():
    while vivo[0]:
        pico[0] = max(pico[0], p.memory_info().rss)
        time.sleep(0.02)


threading.Thread(target=muestrear, daemon=True).start()
o = ort.SessionOptions(); o.intra_op_num_threads = hilos; o.inter_op_num_threads = 1
t0 = time.time()
s = ort.InferenceSession(str(D / archivo), o, providers=["CPUExecutionProvider"])
t_ses = time.time() - t0
img = np.array(Image.open(E / "1-objeto-en-pasto.png").convert("RGB").crop((354, 124, 866, 636)), dtype=np.float32) / 255
m = np.array(Image.open(E / "1-objeto-en-pasto-mascara.png").convert("L").crop((354, 124, 866, 636)), dtype=np.float32) > 127
x = img.transpose(2, 0, 1)[None].copy()
mk = m.astype(np.float32)[None, None]
tiempos = []
for _ in range(3):
    t = time.time(); y = s.run(None, {"image": x, "mask": mk})[0]; tiempos.append(time.time() - t)
vivo[0] = False
y = y[0].transpose(1, 2, 0)
if y.max() <= 1.5:
    y = y * 255
out = np.clip(y, 0, 255).astype(np.uint8)
Image.fromarray(out).save(E.parent / "salidas" / f"lama-{archivo.replace('.onnx', '')}-{hilos}h.png")
print(f"{archivo} {(D / archivo).stat().st_size / 2**20:.1f} MB · {hilos} hilos · sesión {t_ses*1000:.0f} ms · "
      f"inferencia 1.ª {tiempos[0]*1000:.0f} ms, luego {np.mean(tiempos[1:])*1000:.0f} ms · RSS pico extra {(pico[0]-base)/2**20:.0f} MB")
