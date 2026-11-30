"""MI-GAN con pesos en fp16 + Cast → pesos fp32 sin Cast (mismo cálculo, bit a bit).
Medido el 28-11 en el navegador: la sesión de onnxruntime-web pliega los Cast y guarda las dos copias; en fp32
la RAM pico del borrado baja ~67 MB de huella (+596 frente a +663) a cambio de 14,5 MB más de descarga (28 MB).
Uso: uv run --frozen python -I herramientas/migan_a_fp32.py entrada-f16.onnx salida-f32.onnx"""
import sys, onnx, numpy as np
from onnx import numpy_helper
m = onnx.load(sys.argv[1]); g = m.graph
inits = {i.name: i for i in g.initializer}
quitar = []
for n in g.node:
    if n.op_type == 'Cast' and n.input[0] in inits and inits[n.input[0]].data_type == onnx.TensorProto.FLOAT16:
        a = numpy_helper.to_array(inits[n.input[0]]).astype(np.float32)
        nuevo = numpy_helper.from_array(a, n.output[0])
        g.initializer.append(nuevo); quitar.append(n)
for n in quitar: g.node.remove(n)
usados = {i for n in g.node for i in n.input}
for i in list(g.initializer):
    if i.data_type == onnx.TensorProto.FLOAT16 and i.name not in usados: g.initializer.remove(i)
onnx.checker.check_model(m)
onnx.save(m, sys.argv[2]); print('casts quitados', len(quitar))
