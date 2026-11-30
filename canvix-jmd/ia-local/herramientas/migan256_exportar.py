"""Exporta el GENERADOR de MI-GAN 256 (Places2) a ONNX, con la misma interfaz que migan-512.onnx:
    entrada «x» float32 [1, 4, 256, 256] = concat(conservar − 0,5, imagen·conservar)   (imagen en −1..1)
    salida  «y» float32 [1, 3, 256, 256] en −1..1

Para qué: MI-GAN 512 tiene activaciones de 64 canales a 512×512 (64 MB cada una) y en onnxruntime CPU
pasa de 450 MB de RAM extra; la versión 256 (mismos autores, misma licencia MIT de LICENSE-WEIGHTS) cabe
mejor en un PC de 4 GB. No hay ONNX publicado de la 256, por eso este script.

Necesita torch (NO va en el venv de ia-local): úsese un venv desechable, p. ej.
    uv venv /tmp/venv-torch && VIRTUAL_ENV=/tmp/venv-torch uv pip install --index-url https://download.pytorch.org/whl/cpu torch onnx onnxscript numpy
    /tmp/venv-torch/bin/python -I herramientas/migan256_exportar.py <repo MI-GAN> <migan_256_places2.pt> <salida.onnx>
Fuentes: github.com/Picsart-AI-Research/MI-GAN (lib/model_zoo/migan_inference.py, @2b793c5) y los pesos
migan_256_places2.pt del Google Drive enlazado en su README (sha256 8b82b2e8…097f, 24,1 MB).
Los pesos se cargan con weights_only=True (sin ejecutar código del pickle).
"""
import importlib.util
import sys
from pathlib import Path

import torch

repo, pesos, salida = (Path(a) for a in sys.argv[1:4])
spec = importlib.util.spec_from_file_location("migan_inference", repo / "lib" / "model_zoo" / "migan_inference.py")
mi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mi)  # solo la definición del generador (sin el resto de lib/, que trae CUDA)

g = mi.Generator(resolution=256)
estado = torch.load(str(pesos), map_location="cpu", weights_only=True)
faltan = g.load_state_dict(estado, strict=True)
g.eval()
x = torch.zeros(1, 4, 256, 256)
with torch.no_grad():
    torch.onnx.export(g, (x,), str(salida), input_names=["x"], output_names=["y"], opset_version=17,
                      do_constant_folding=True, dynamo=False)
print("exportado", salida, f"{salida.stat().st_size / 2**20:.1f} MB", faltan)
