"""Cuantización de un .onnx cualquiera para las pruebas de presupuesto (int8 dinámico o fp16).

  uv run --frozen python -I herramientas/cuantizar_onnx.py int8 entrada.onnx salida.onnx [--por-canal] [--qint8] [--solo-matmul]
  uv run --frozen python -I herramientas/cuantizar_onnx.py fp16 entrada.onnx salida.onnx   # pesos fp16, E/S fp32

int8: onnxruntime.quantization.quantize_dynamic (MatMul/Gemm → MatMulInteger; Conv → ConvInteger).
fp16: se guardan los pesos en fp16 con un Cast a fp32 delante
(«almacenar en fp16, calcular en fp32»: baja la descarga a la mitad y el CPU de WASM no necesita kernels fp16).
"""
import sys
import time
from pathlib import Path

import numpy as np
import onnx
from onnx import helper, numpy_helper, TensorProto


def int8(ent, sal, por_canal, qint8, solo_matmul=False):
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from onnxruntime.quantization.shape_inference import quant_pre_process
    pre = Path(sal).with_suffix('.pre.onnx')
    try:
        quant_pre_process(ent, str(pre), skip_symbolic_shape=True)
        fuente = str(pre)
    except Exception as e:  # el preproceso es opcional
        print(f'preproceso omitido ({type(e).__name__}: {str(e)[:100]})')
        fuente = ent
    quantize_dynamic(fuente, sal, weight_type=QuantType.QInt8 if qint8 else QuantType.QUInt8, per_channel=por_canal,
                     op_types_to_quantize=['MatMul', 'Gemm'] if solo_matmul else None)
    pre.unlink(missing_ok=True)


def fp16_almacen(ent, sal):
    """Pesos float32 grandes → float16 + Cast(to=float). El cálculo sigue en fp32."""
    m = onnx.load(ent)
    g = m.graph
    nuevos, casts = [], []
    for t in list(g.initializer):
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) >= 256:
            a = numpy_helper.to_array(t).astype(np.float16)
            nombre16 = t.name + '__fp16'
            nuevos.append(numpy_helper.from_array(a, nombre16))
            casts.append(helper.make_node('Cast', [nombre16], [t.name], to=TensorProto.FLOAT))
            g.initializer.remove(t)
    g.initializer.extend(nuevos)
    for n in reversed(casts):
        g.node.insert(0, n)
    onnx.save(m, sal)


if __name__ == '__main__':
    modo, ent, sal = sys.argv[1:4]
    t = time.time()
    if modo == 'int8':
        int8(ent, sal, '--por-canal' in sys.argv, '--qint8' in sys.argv, '--solo-matmul' in sys.argv)
    elif modo == 'fp16':
        fp16_almacen(ent, sal)
    else:
        sys.exit('modo: int8 | fp16')
    print(f'{Path(ent).name}: {Path(ent).stat().st_size / 2**20:.1f} MB → {Path(sal).name}: {Path(sal).stat().st_size / 2**20:.1f} MB ({time.time() - t:.0f} s)')
