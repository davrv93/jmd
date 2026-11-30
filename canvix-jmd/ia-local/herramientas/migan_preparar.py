"""Prepara MI-GAN 512 para el navegador a partir del ONNX publicado por su primer autor.

Entrada: modelos/models/migan/migan_pipeline_v2.onnx
  (huggingface.co/andraniksargsyan/migan @ 406830d, sha256 6f1f3530…c40b, 28,1 MB, MIT: LICENSE y LICENSE-WEIGHTS).
  Es un «pipeline»: recorta alrededor del hueco, redimensiona a 512, corre el generador y vuelve a pegar,
  con formas dinámicas (NonZero, ScatterND…). En el navegador ese trabajo lo hace tareas/borrar.mjs, así
  que aquí se extrae SOLO el generador, con forma fija:
    entrada  «x»   float32 [1, 4, 512, 512] = concat(máscara − 0,5, imagen·máscara)
                   (máscara 1 = conservar, 0 = hueco; imagen en −1..1)
    salida   «y»   float32 [1, 3, 512, 512] en −1..1

Salidas (modelos/models/migan/):
  migan-512.onnx       generador fp32 (≈ 27 MB)
  migan-512-f16.onnx   mismos cálculos en fp32, pesos GUARDADOS en fp16 + Cast (≈ 14 MB de descarga)
  migan-512-int8.onnx  int8 dinámico (quantize_dynamic), SOLO con --int8: prueba descartada el 27-11-2026
                       (10,1 MB, pero 18–23 dB frente a fp32, manchas de color visibles y más lento en CPU)

Uso: uv run --frozen python -I herramientas/migan_preparar.py [--int8]
Al navegador va migan-512-f16.onnx (60 dB frente a fp32: mismo resultado, mitad de descarga).
"""
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from onnx.utils import Extractor

D = Path(__file__).resolve().parent.parent / "modelos" / "models" / "migan"
PIPE = D / "migan_pipeline_v2.onnx"
ENT, SAL = "/Concat_23_output_0", "/model/synthesis/b512/Add_1_output_0"


def extraer():
    m = onnx.load(str(PIPE))
    # el Extractor necesita el tipo de los cortes: se declaran a mano (la inferencia de formas no llega
    # a través de NonZero/ScatterND del pipeline)
    m.graph.value_info.append(helper.make_tensor_value_info(ENT, TensorProto.FLOAT, [1, 4, 512, 512]))
    m.graph.value_info.append(helper.make_tensor_value_info(SAL, TensorProto.FLOAT, [1, 3, 512, 512]))
    g = Extractor(m).extract_model([ENT], [SAL])
    # nombres cortos y forma fija 512
    for n in g.graph.node:
        n.input[:] = ["x" if i == ENT else i for i in n.input]
        n.output[:] = ["y" if o == SAL else o for o in n.output]
    del g.graph.input[:]
    del g.graph.output[:]
    g.graph.input.append(helper.make_tensor_value_info("x", TensorProto.FLOAT, [1, 4, 512, 512]))
    g.graph.output.append(helper.make_tensor_value_info("y", TensorProto.FLOAT, [1, 3, 512, 512]))
    del g.graph.value_info[:]
    g.producer_name = "canvix-jmd migan_preparar.py (generador de migan_pipeline_v2.onnx)"
    onnx.checker.check_model(g)
    onnx.save(g, str(D / "migan-512.onnx"))
    return g


def pesos_f16(g, destino=None):
    """Initializers float32 grandes → float16 + Cast a float32 donde se leen (el cálculo sigue en fp32)."""
    g = onnx.ModelProto.FromString(g.SerializeToString())
    nuevos, casts = [], []
    for t in g.graph.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype == np.float32 and a.size >= 64:
            h = numpy_helper.from_array(a.astype(np.float16), t.name + "__f16")
            nuevos.append(h)
            casts.append(helper.make_node("Cast", [h.name], [t.name], to=TensorProto.FLOAT, name=t.name + "__cast"))
        else:
            nuevos.append(t)
    del g.graph.initializer[:]
    g.graph.initializer.extend(nuevos)
    nodos = list(g.graph.node)
    del g.graph.node[:]
    g.graph.node.extend(casts + nodos)
    onnx.checker.check_model(g)
    onnx.save(g, str(destino or (D / "migan-512-f16.onnx")))


def int8():
    from onnxruntime.quantization import QuantType, quantize_dynamic
    quantize_dynamic(str(D / "migan-512.onnx"), str(D / "migan-512-int8.onnx"), weight_type=QuantType.QUInt8)


if __name__ == "__main__":
    import sys
    if "--f16" in sys.argv:  # --f16 entrada.onnx salida.onnx (p. ej. el generador 256 de migan256_exportar.py)
        i = sys.argv.index("--f16")
        pesos_f16(onnx.load(sys.argv[i + 1]), sys.argv[i + 2])
        sys.exit()
    g = extraer()
    pesos_f16(g)
    if "--int8" in __import__("sys").argv:
        int8()
    for f in sorted(D.glob("*.onnx")):
        print(f"{f.name:28s} {f.stat().st_size / 2**20:6.1f} MB")
