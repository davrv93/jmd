"""Cuantización int8 dinámica (onnxruntime.quantization.quantize_dynamic) de los modelos de fondo.
Uso: uv run python herramientas/cuantizar.py isnet-general-use birefnet-general-lite
Sale en modelos/models/<nombre>-int8/<nombre>-int8.onnx (archivo real, no enlace)."""
import sys, time
from pathlib import Path
from onnxruntime.quantization import QuantType, quantize_dynamic
from onnxruntime.quantization.shape_inference import quant_pre_process

M = Path(__file__).resolve().parent.parent / "modelos" / "models"
for nombre in sys.argv[1:]:
    ent = (M / nombre / f"{nombre}.onnx").resolve()
    dst_dir = M / f"{nombre}-int8"; dst_dir.mkdir(parents=True, exist_ok=True)
    pre = dst_dir / "pre.onnx"; dst = dst_dir / f"{nombre}-int8.onnx"
    t = time.time()
    try:
        quant_pre_process(str(ent), str(pre), skip_symbolic_shape=True)
        fuente = pre
    except Exception as e:  # el preproceso es opcional: si falla se cuantiza el original
        print(f"{nombre}: preproceso omitido ({type(e).__name__}: {str(e)[:120]})"); fuente = ent
    quantize_dynamic(str(fuente), str(dst), weight_type=QuantType.QUInt8, per_channel=False)
    pre.unlink(missing_ok=True)
    print(f"{nombre}: {ent.stat().st_size/2**20:.1f} MB → {dst.stat().st_size/2**20:.1f} MB en {time.time()-t:.0f} s")
