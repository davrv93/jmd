"""ia-local · PROTOTIPO DE REFERENCIA en Python (FastAPI + rembg + onnxruntime en CPU).

Solo sirve para comparar calidad y medir: el respaldo real es ../nodo/ (Node + onnxruntime-node) y los
alumnos corren los modelos en su navegador (../../ia-navegador/). Ver ../API.md.

Contrato completo en ../API.md. Hoy funciona /quitar-fondo; /borrar, /expandir, /segmentar, /mejorar
y /ocr responden 501 con lo que traerán en la etapa 2.

Variables de entorno (valores por defecto entre paréntesis):
  MODELO_FONDO (u2netp)  MODELO_FONDO_ALTA (isnet-general-use-int8)  HILOS (2)  LADO_MAX (1024)  LADO_ENTRADA_MAX (4096)
  MAX_MB (10)  TIMEOUT_S (60)  MAX_PENDIENTES (6)  DESCARGAR_INACTIVO_S (900; 0 = nunca)
  PRECARGAR (0)  REMBG_HOME (~/.rembg; en Docker /modelos)
"""
from __future__ import annotations

import asyncio
import ctypes
import gc
import io
import os
import platform
import resource
import sys
import threading
import time
import warnings
from contextlib import asynccontextmanager

import onnxruntime as ort
import psutil
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response
from PIL import Image, ImageOps

from .cola import Cola, ColaLlena, TiempoAgotado
from .fondo import CATALOGO, Fondo, ruta_modelo

ENV = os.environ.get
MODELO_FONDO = ENV("MODELO_FONDO", "u2netp")
MODELO_FONDO_ALTA = ENV("MODELO_FONDO_ALTA", "isnet-general-use-int8")
HILOS = int(ENV("HILOS", "2"))
LADO_MAX = int(ENV("LADO_MAX", "1024"))
LADO_ENTRADA_MAX = int(ENV("LADO_ENTRADA_MAX", "4096"))
MAX_BYTES = int(float(ENV("MAX_MB", "10")) * 2**20)
INACTIVO_S = float(ENV("DESCARGAR_INACTIVO_S", "900"))
Image.MAX_IMAGE_PIXELS = LADO_ENTRADA_MAX * LADO_ENTRADA_MAX
warnings.simplefilter("error", Image.DecompressionBombWarning)

cola = Cola(max_pendientes=int(ENV("MAX_PENDIENTES", "6")), timeout_s=float(ENV("TIMEOUT_S", "60")))
_modelos: dict[str, Fondo] = {}
_carga = threading.Lock()
_inicio = time.time()

# lo que traerá cada endpoint pendiente (etapa 2); ver API.md
PENDIENTES = {
    "/borrar": ("inpainting", "E2-A1", "MI-GAN (Picsart, MIT) o LaMa int8; big-lama solo como referencia"),
    "/expandir": ("inpainting", "E2-A3", "el mismo modelo de /borrar sobre el lienzo ampliado"),
    "/segmentar": ("segmentar", "E2-A2", "MobileSAM o EfficientSAM-Ti (Apache-2.0); EdgeSAM descartado por licencia no comercial"),
    "/mejorar": ("mejorar", "E2-A4", "Real-ESRGAN compacto realesr-general-x4v3 (SRVGG, ~1,2 M parámetros)"),
    "/ocr": ("ocr", "E1-A3", "PP-OCRv5 mobile (detección + reconocimiento) con RapidOCR"),
}


def rss_mb() -> float:
    return psutil.Process().memory_info().rss / 2**20


def pico_mb() -> float:
    r = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return r / 2**20 if sys.platform == "darwin" else r / 1024


def soltar_memoria() -> None:
    gc.collect()
    if platform.system() == "Linux":  # devuelve al sistema lo que glibc retiene
        try:
            ctypes.CDLL("libc.so.6").malloc_trim(0)
        except OSError:
            pass


def modelo_fondo(nombre: str = MODELO_FONDO) -> Fondo:
    """Carga perezosa: el modelo entra en RAM con la primera petición y sale tras INACTIVO_S sin uso."""
    with _carga:
        if nombre not in _modelos:
            _modelos[nombre] = Fondo.cargar(nombre, hilos=HILOS)
        return _modelos[nombre]


async def vigilante() -> None:
    """Descarga los modelos que llevan INACTIVO_S sin uso (el servidor no tiene RAM de sobra)."""
    while True:
        await asyncio.sleep(30)
        st = cola.stats.get("fondo")
        if INACTIVO_S > 0 and _modelos and st and not st.en_curso and not st.esperando \
                and time.time() - (st.ultimo_uso or _inicio) > INACTIVO_S:
            with _carga:
                _modelos.clear()
            soltar_memoria()


@asynccontextmanager
async def vida(app: FastAPI):
    if ENV("PRECARGAR", "0") == "1":
        await asyncio.to_thread(modelo_fondo)
    tarea = asyncio.create_task(vigilante())
    yield
    tarea.cancel()


app = FastAPI(title="ia-local · Canvix JMD", version="0.1.0", lifespan=vida, docs_url=None, redoc_url=None)


def error(estado: int, mensaje: str, **extra) -> JSONResponse:
    return JSONResponse({"error": mensaje, **extra}, status_code=estado)


async def leer_imagen(req: Request, campo: str = "imagen") -> Image.Image:
    """Acepta multipart (campo «imagen») o el cuerpo crudo con Content-Type image/*."""
    tipo = req.headers.get("content-type", "")
    largo = int(req.headers.get("content-length") or 0)
    if largo > MAX_BYTES + 64 * 1024:
        raise ValueError(f"413|La imagen pasa de {MAX_BYTES // 2**20} MB.")
    if tipo.startswith("multipart/form-data"):
        form = await req.form()
        f = form.get(campo)
        if f is None or not hasattr(f, "read"):
            raise ValueError(f"400|Falta el archivo «{campo}» en el formulario.")
        datos = await f.read()
    elif tipo.startswith("image/"):
        datos = await req.body()
    else:
        raise ValueError("415|Envía la imagen como multipart (campo «imagen») o con Content-Type image/png, image/jpeg o image/webp.")
    if not datos:
        raise ValueError("400|La imagen llegó vacía.")
    if len(datos) > MAX_BYTES:
        raise ValueError(f"413|La imagen pasa de {MAX_BYTES // 2**20} MB.")
    try:
        img = Image.open(io.BytesIO(datos))
        if img.format not in ("PNG", "JPEG", "WEBP"):
            raise ValueError(f"415|Formato {img.format} no admitido: usa PNG, JPEG o WebP.")
        if max(img.size) > LADO_ENTRADA_MAX:
            raise ValueError(f"413|La imagen mide {img.width}×{img.height}: el lado mayor admitido es {LADO_ENTRADA_MAX} px.")
        img.load()
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise ValueError(f"413|La imagen tiene demasiados píxeles (más de {LADO_ENTRADA_MAX}×{LADO_ENTRADA_MAX}).")
    except ValueError:
        raise
    except Exception:
        raise ValueError("400|No se pudo leer la imagen (¿archivo dañado?).")
    return ImageOps.exif_transpose(img)


@app.get("/salud")
async def salud():
    cargados = {n: {"familia": "fondo", "licencia": CATALOGO[n][1]} for n in _modelos}

    def ficha(nombre: str) -> dict:
        a = ruta_modelo(nombre)
        return {"nombre": nombre, "archivo_existe": a.exists(),
                "archivo_mb": round(a.resolve().stat().st_size / 2**20, 1) if a.exists() else None,
                "licencia": CATALOGO.get(nombre, (None, "?"))[1]}
    return {
        "ok": True,
        "version": app.version,
        "modelos_cargados": cargados,
        "modelos_configurados": {
            "quitar-fondo": ficha(MODELO_FONDO),
            "quitar-fondo?calidad=alta": ficha(MODELO_FONDO_ALTA),
            **{ep.strip("/"): {"estado": "pendiente (501)", "actividad": a, "modelo_previsto": m} for ep, (_f, a, m) in PENDIENTES.items()},
        },
        "ram_mb": round(rss_mb(), 1),
        "ram_pico_mb": round(pico_mb(), 1),
        "ram_sistema_libre_mb": round(psutil.virtual_memory().available / 2**20),
        "cola": cola.resumen(),
        "limites": {"lado_max_proceso": LADO_MAX, "lado_max_entrada": LADO_ENTRADA_MAX, "max_mb": MAX_BYTES // 2**20,
                    "hilos_onnx": HILOS, "descargar_inactivo_s": INACTIVO_S},
        "onnxruntime": ort.__version__,
        "activo_s": round(time.time() - _inicio),
    }


def _quitar(img: Image.Image, nombre: str) -> tuple[bytes, tuple[int, int]]:
    f = modelo_fondo(nombre)
    out = f.recortar(img, LADO_MAX)
    b = io.BytesIO()
    out.save(b, "PNG", optimize=False, compress_level=6)
    return b.getvalue(), out.size


@app.post("/quitar-fondo")
async def quitar_fondo(req: Request):
    calidad = req.query_params.get("calidad", "normal")
    if calidad not in ("normal", "alta"):
        return error(400, "«calidad» admite «normal» o «alta».")
    nombre = MODELO_FONDO_ALTA if calidad == "alta" else MODELO_FONDO
    try:
        img = await leer_imagen(req)
    except ValueError as e:
        estado, msg = str(e).split("|", 1)
        return error(int(estado), msg)
    try:
        (png, tam), ms = await cola.ejecutar("fondo", _quitar, img, nombre)
    except ColaLlena:
        return error(503, "Hay muchas imágenes en cola. Intenta de nuevo en unos segundos.", reintentar_s=10)
    except TiempoAgotado:
        return error(504, f"El recorte tardó más de {int(cola.timeout_s)} s y se canceló la espera.")
    except FileNotFoundError as e:
        return error(503, "El modelo de quitar fondo no está instalado en el servidor.", detalle=str(e))
    return Response(png, media_type="image/png", headers={
        "X-IA-Modelo": nombre, "X-IA-Ms": str(ms), "X-IA-Tamano": f"{tam[0]}x{tam[1]}",
        "X-IA-Lado-Proceso": str(min(LADO_MAX, max(tam))), "Cache-Control": "no-store",
    })


def _pendiente(ruta: str):
    familia, actividad, modelo = PENDIENTES[ruta]

    async def h(req: Request):
        return error(501, f"Aún no implementado: llega en la etapa 2 ({actividad}).", endpoint=ruta,
                     familia=familia, modelo_previsto=modelo, contrato="ver ia-local/API.md")
    return h


for _ruta in PENDIENTES:
    app.add_api_route(_ruta, _pendiente(_ruta), methods=["POST"], name=_ruta.strip("/"))
