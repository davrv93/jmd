"""Cuantización dinámica int8 de una voz Piper (onnxruntime.quantization). Uso: python -I cuantizar.py entrada.onnx salida.onnx"""
import sys, time
from onnxruntime.quantization import quantize_dynamic, QuantType
t = time.time()
quantize_dynamic(sys.argv[1], sys.argv[2], weight_type=QuantType.QUInt8)
print('ok', sys.argv[2], round(time.time() - t, 1), 's')
