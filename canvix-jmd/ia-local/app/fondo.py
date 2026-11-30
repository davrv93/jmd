"""Quitar fondo: sesiones ONNX de rembg (en CPU) con los modelos ligeros elegidos.

Los modelos viven en $REMBG_HOME/models/<nombre>/<nombre>.onnx (en Docker: /modelos). Las variantes
«-int8» las genera herramientas/cuantizar.py (quantize_dynamic) y se cargan con la misma
clase de sesión que su original: mismo preprocesado, solo cambian los pesos.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

import onnxruntime as ort
from PIL import Image
from rembg.sessions.base import BaseSession
from rembg.sessions.birefnet_general_lite import BiRefNetSessionGeneralLite
from rembg.sessions.dis_general_use import DisSession
from rembg.sessions.u2netp import U2netpSession

# nombre → (clase de rembg que sabe preprocesar ese modelo, licencia, endurecer)
# «endurecer» (lo, hi): estira el alfa entre lo y hi. u2netp trabaja a 320 px y al agrandar la máscara
# deja un halo de 3–5 px; con (0,4, 0,8) el contorno queda tan nítido como el de IS-Net (zoom-endurecer.png).
CATALOGO: dict[str, tuple[type[BaseSession], str, tuple[float, float] | None]] = {
    "u2netp": (U2netpSession, "Apache-2.0 (U²-Net, xuebinqin)", (0.4, 0.8)),
    "isnet-general-use-int8": (DisSession, "Apache-2.0 (DIS / IS-Net, xuebinqin)", None),
    "isnet-general-use": (DisSession, "Apache-2.0 (DIS / IS-Net, xuebinqin)", None),
    # descartados tras la comparación del 27-11-2026 (se dejan para repetirla):
    "u2netp-int8": (U2netpSession, "Apache-2.0 (U²-Net, xuebinqin)", (0.4, 0.8)),   # int8 lo rompe
    "birefnet-general-lite": (BiRefNetSessionGeneralLite, "MIT (BiRefNet, ZhengPeng7)", None),  # ~10× más lento
    "birefnet-general-lite-int8": (BiRefNetSessionGeneralLite, "MIT (BiRefNet, ZhengPeng7)", None),
}


def carpeta_modelos() -> Path:
    return Path(os.path.expanduser(os.environ.get("REMBG_HOME", "~/.rembg"))) / "models"


def ruta_modelo(nombre: str) -> Path:
    return carpeta_modelos() / nombre / f"{nombre}.onnx"


def opciones_sesion(hilos: int) -> ort.SessionOptions:
    o = ort.SessionOptions()
    o.intra_op_num_threads = hilos
    o.inter_op_num_threads = 1
    o.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    # sin arena ni patrón de memoria: el pico de RAM baja (lección del servicio recorte-ia, que murió por OOM)
    o.enable_cpu_mem_arena = False
    o.enable_mem_pattern = False
    o.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    return o


@dataclass
class Fondo:
    nombre: str
    sesion: BaseSession
    endurecer: tuple[float, float] | None = None

    @classmethod
    def cargar(cls, nombre: str, hilos: int = 2) -> "Fondo":
        if nombre not in CATALOGO:
            raise ValueError(f"modelo de fondo desconocido: {nombre}")
        base, _lic, endurecer = CATALOGO[nombre]
        ruta = ruta_modelo(nombre)
        if not ruta.exists():
            raise FileNotFoundError(f"falta el modelo {ruta} (ver modelos/descargar.sh)")
        # subclase al vuelo: misma predicción de rembg, pero el archivo es el nuestro (int8 o fp32)
        clase = type(f"Sesion_{nombre.replace('-', '_')}", (base,), {
            "download_models": classmethod(lambda c, *a, **k: str(ruta)),
            "name": classmethod(lambda c, *a, **k: nombre),
        })
        sesion = clase(nombre, opciones_sesion(hilos), providers=["CPUExecutionProvider"])
        return cls(nombre, sesion, endurecer)

    def mascara(self, img: Image.Image, lado_max: int = 1024) -> Image.Image:
        """Máscara L (0–255) del tamaño ORIGINAL de img. Si el lado mayor pasa de lado_max,
        el modelo trabaja sobre una copia reducida y la máscara se vuelve a agrandar."""
        w, h = img.size
        trabajo = img
        if max(w, h) > lado_max:
            f = lado_max / max(w, h)
            trabajo = img.resize((max(1, round(w * f)), max(1, round(h * f))), Image.Resampling.LANCZOS)
        m = self.sesion.predict(trabajo.convert("RGB"))[0]
        if self.endurecer:
            lo, hi = self.endurecer
            m = m.point(lambda v: max(0, min(255, round((v / 255 - lo) / (hi - lo) * 255))))
        if m.size != (w, h):
            m = m.resize((w, h), Image.Resampling.LANCZOS)
        return m

    def recortar(self, img: Image.Image, lado_max: int = 1024) -> Image.Image:
        """PNG RGBA: la imagen original con la máscara como canal alfa."""
        m = self.mascara(img, lado_max)
        out = img.convert("RGBA")
        if "A" in img.getbands():  # respeta la transparencia que ya traía (logos)
            from PIL import ImageChops
            m = ImageChops.multiply(m, img.getchannel("A"))
        out.putalpha(m)
        return out
