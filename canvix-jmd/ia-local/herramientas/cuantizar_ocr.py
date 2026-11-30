"""Cuantización int8 dinámica (onnxruntime.quantization.quantize_dynamic) de los modelos del OCR del navegador
(PP-OCRv5 mobile det + rec latín). Prueba para E1-A3: el int8 se usa solo si no baja la precisión.
Uso: uv run --frozen python -I herramientas/cuantizar_ocr.py [carpeta]   (por defecto ../wt-ia/public/modelos)
Sale <nombre>-int8.onnx junto al original."""
import sys, time
from pathlib import Path
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process

D = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / "wt-ia" / "public" / "modelos"
for nombre in ("ppocrv5-det-mobile", "ppocrv5-rec-latin-mobile"):
    ent = D / f"{nombre}.onnx"
    pre = D / f"{nombre}-pre.onnx"
    dst = D / f"{nombre}-int8.onnx"
    t = time.time()
    try:
        quant_pre_process(str(ent), str(pre), skip_symbolic_shape=True)
        fuente = pre
    except Exception as e:  # el preproceso es opcional
        print(f"{nombre}: preproceso omitido ({type(e).__name__}: {str(e)[:120]})")
        fuente = ent
    quantize_dynamic(str(fuente), str(dst), weight_type=QuantType.QUInt8, per_channel=False)
    pre.unlink(missing_ok=True)
    print(f"{nombre}: {ent.stat().st_size / 2**20:.2f} MB → {dst.stat().st_size / 2**20:.2f} MB en {time.time() - t:.1f} s")
