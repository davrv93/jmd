"""Trabajador de la cola de personajes: corre en la laptop del instructor (Mac con Apple Silicon, MPS).

Toma los pedidos de https://jmd-learn.online/cola-personajes/. Con moodboard crea el personaje con IP-Adapter
(el moodboard como prompt de imagen); con dibujo hace la variación con Stable Diffusion 1.5 img2img (ToonYou beta6 para anime, DreamShaper 8 para el resto) y devuelve el PNG. Nada sale a la nube:
el texto del alumno se traduce con Qwen local (Ollama) y la imagen se genera en esta máquina.

Uso (con el entorno de ~/Downloads/animatediff-lightning):
  ~/Downloads/animatediff-lightning/.venv/bin/python trabajador.py               # atiende la cola
  ~/Downloads/animatediff-lightning/.venv/bin/python trabajador.py --ligero      # sesión 3: sólo animar, ~0 GB en reposo
  ~/Downloads/animatediff-lightning/.venv/bin/python trabajador.py --prueba hoja.png anime medio estilo
La clave va en ~/.cola-personajes.env (COLA_CLAVE_TRABAJADOR=…); nunca en el código.
"""
from __future__ import annotations

import io
import json
import os
import platform
import random
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import requests
import torch
from diffusers import DPMSolverMultistepScheduler, StableDiffusionImg2ImgPipeline, StableDiffusionPipeline
from PIL import Image

HF = Path(os.environ.get("COLA_HF", Path.home() / "Downloads/animatediff-lightning/hf/hub"))
URL = os.environ.get("COLA_URL", "https://jmd-learn.online/cola-personajes/").rstrip("/") + "/"
COPIAS = Path(os.environ.get("COLA_COPIAS", Path.home() / "Downloads/taller-personajes-s2"))
OLLAMA = os.environ.get("COLA_OLLAMA", "http://127.0.0.1:11434")
MODELO_TXT = os.environ.get("COLA_MODELO_TXT", "qwen2.5:3b")  # el de 14B llena la memoria y la Mac entra en swap
DISPOSITIVO = "mps" if torch.backends.mps.is_available() else ("cuda" if torch.cuda.is_available() else "cpu")
TIPO_DATOS = torch.float32 if DISPOSITIVO == "cpu" else torch.float16

ESTILOS = {
    # estilo: (modelo, descripción en inglés)
    "anime": ("toonyou", "anime style illustration, clean lineart, cel shading, vibrant colors"),
    "comic": ("dreamshaper", "comic book illustration, bold black ink outlines, flat colors, halftone shading"),
    "acuarela": ("dreamshaper", "watercolor painting, soft color washes, visible paper texture, delicate pencil lines"),
    "libro": ("dreamshaper", "children's picture book illustration, soft gouache, warm friendly colors, storybook art"),
    "plastilina": ("dreamshaper", "claymation character, plasticine clay figure, handmade, soft studio lighting, 3d"),
    "pixel": ("dreamshaper", "pixel art, 16-bit video game sprite, limited color palette, crisp pixels"),
    "neon": ("dreamshaper", "neon glow art, glowing outlines, synthwave colors, dark background"),
}
TIPOS = {
    "moodboard": "",
    "estilo": "the same character, character design",
    "ropa": "the same character wearing {d}",
    "color": "the same character, new color palette: {d}",
    "escena": "the same character standing in {d}, detailed background",
}
FUERZA = {"poco": 0.45, "medio": 0.60, "mucho": 0.75}
EXTRA_FUERZA = {"moodboard": 0.0, "estilo": 0.0, "color": 0.0, "ropa": 0.05, "escena": 0.07}
NEGATIVO = ("photo, photorealistic, deformed, bad anatomy, extra limbs, extra fingers, mutated hands, blurry, "
            "low quality, text, watermark, signature, nsfw, nude, gore, blood, weapon, earrings, jewelry")
VETO = "BLOQUEAR"
MODELOS_TXT = {"toonyou": "ToonYou beta6 (afinado de Stable Diffusion 1.5)", "dreamshaper": "DreamShaper 8 (afinado de Stable Diffusion 1.5)"}
MUESTREADOR = "DPM-Solver++ 2M, sigmas Karras"
UNET = "UNet 860 M parámetros, espacio latente 4 canales a 1/8 de la resolución"

# Traza del encargo en curso: cada paso con su tiempo y sus parámetros. Se manda al servidor antes del resultado y la
# web la muestra en «Cómo se hizo».
TRAZA: list[dict] = []


def trazar(paso: str, desde: float, **det) -> None:
    TRAZA.append({"paso": paso, "seg": round(time.time() - desde, 2), "det": {k: str(v) for k, v in det.items()}})


def latente(an: int, al: int) -> str:
    return f"{an}×{al} px → latente 4×{al // 8}×{an // 8}"


def enviar_traza(s, id_: str) -> None:
    try:
        s.post(URL + f"api/trabajador/{id_}/traza", json={"pasos": TRAZA}, timeout=20)
    except Exception:  # noqa: BLE001 — la traza es un extra: si falla, el resultado igual se entrega
        pass

_tuberias: dict[str, StableDiffusionImg2ImgPipeline] = {}
_texto_a_imagen: dict[str, StableDiffusionPipeline] = {}
PESO_MOODBOARD = {"poco": 0.35, "medio": 0.5, "mucho": 0.7}


def snapshot(repo: str) -> Path:
    base = HF / f"models--{repo.replace('/', '--')}" / "snapshots"
    return next(base.iterdir())


def tuberia(nombre: str) -> StableDiffusionImg2ImgPipeline:
    if nombre in _tuberias:
        return _tuberias[nombre]
    t0 = time.time()
    if nombre == "toonyou":
        snap = snapshot("frankjoshua/toonyou_beta6")
        base = StableDiffusionPipeline.from_single_file(
            str(snap / "toonyou_beta6.safetensors"), config=str(snap), torch_dtype=TIPO_DATOS,
            safety_checker=None, feature_extractor=None, local_files_only=True)
        tub = StableDiffusionImg2ImgPipeline(**base.components)
    else:
        tub = StableDiffusionImg2ImgPipeline.from_pretrained(
            snapshot("Lykon/dreamshaper-8"), torch_dtype=TIPO_DATOS, variant="fp16",
            safety_checker=None, feature_extractor=None, local_files_only=True)
    tub.scheduler = DPMSolverMultistepScheduler.from_config(
        tub.scheduler.config, algorithm_type="dpmsolver++", solver_type="midpoint", use_karras_sigmas=True)
    # IP-Adapter: el moodboard entra como «prompt de imagen». El codificador de imagen (ViT-H, 1,2 GB) se carga una
    # sola vez y lo comparten los dos modelos.
    ip = snapshot("h94/IP-Adapter")
    otra = next(iter(_tuberias.values()), None)
    if otra is not None:
        tub.register_modules(image_encoder=otra.image_encoder, feature_extractor=otra.feature_extractor)
        tub.load_ip_adapter(str(ip), subfolder="models", weight_name="ip-adapter_sd15.safetensors",
                            image_encoder_folder=None, local_files_only=True)
    else:
        tub.load_ip_adapter(str(ip), subfolder="models", weight_name="ip-adapter_sd15.safetensors",
                            local_files_only=True)
    tub = tub.to(DISPOSITIVO, TIPO_DATOS)
    tub.set_progress_bar_config(disable=True)
    _tuberias[nombre] = tub
    _texto_a_imagen[nombre] = StableDiffusionPipeline(**tub.components)  # mismos pesos, sin memoria extra
    print(f"  modelo {nombre} cargado en {time.time() - t0:.1f} s", flush=True)
    return tub


VETADAS_EN = re.compile(r"\b(nude|naked|nsfw|sexy|lingerie|bikini|erotic|porn\w*|blood\w*|gore|corpse|zombie|horror|demon\w*|"
                        r"gun|pistol|rifle|knife|weapon\w*|pig|pork)\b", re.I)


def traducir(texto: str) -> str:
    """Pasa el detalle del alumno a inglés con Qwen local (pocos ejemplos, sin chat). VETO si el pedido no va."""
    texto = texto.strip()
    if not texto:
        return ""
    t0 = time.time()
    prompt = ("Translate from Spanish to English. Output only the translation.\n"
              "Spanish: con sombrero rojo y capa azul\nEnglish: with a red hat and a blue cape\n"
              "Spanish: en un bosque de noche\nEnglish: in a forest at night\n"
              "Spanish: un zorrito y un gatito con bufanda\nEnglish: a little fox and a little cat with a scarf\n"
              f"Spanish: {texto}\nEnglish:")
    try:
        r = requests.post(f"{OLLAMA}/api/generate", timeout=60, json={
            "model": MODELO_TXT, "prompt": prompt, "raw": True, "stream": False, "keep_alive": "60m",
            "options": {"temperature": 0, "num_predict": 50, "stop": ["\n", "Spanish"]}})
        r.raise_for_status()
        sal = r.json().get("response", "").strip().strip('"')[:200]
    except Exception as e:  # sin Ollama, el CLIP de SD entiende algo de español: mejor eso que nada
        print(f"  (sin traducción: {e})", flush=True)
        sal = texto
    vetado = bool(VETADAS_EN.search(sal))
    trazar("Traducción español → inglés", t0, modelo=f"{MODELO_TXT} en Ollama (local, cuantizado Q4)",
           tecnica="few-shot sin plantilla de chat (raw), temperature 0, máx. 50 tokens, corta en salto de línea",
           por_que="el codificador de texto CLIP ViT-L/14 de SD 1.5 se entrenó con textos en inglés",
           entrada=texto, salida=sal, filtro="vetado por lista negra en inglés" if vetado else "pasa el filtro de palabras")
    return VETO if vetado else sal


def fondo_con_ruido(img: Image.Image) -> Image.Image:
    """Cambia el fondo blanco que toca los bordes por ruido de color, para que img2img pinte un lugar."""
    import numpy as np
    from PIL import ImageDraw, ImageFilter
    a = np.asarray(img).astype(np.int16)
    blanco = Image.fromarray(((a.min(axis=2) > 225) * 255).astype("uint8")).copy()  # copy: si no, es de solo lectura
    for xy in [(0, 0), (img.width - 1, 0), (0, img.height - 1), (img.width - 1, img.height - 1)]:
        if blanco.getpixel(xy) == 255:
            ImageDraw.floodfill(blanco, xy, 128)
    fondo = np.asarray(blanco) == 128
    rng = np.random.default_rng(0)
    ruido = Image.fromarray(rng.integers(60, 200, (img.height // 16 + 1, img.width // 16 + 1, 3), dtype=np.uint8))
    ruido = np.asarray(ruido.resize(img.size, Image.BICUBIC).filter(ImageFilter.GaussianBlur(6)))
    sal = np.asarray(img).copy()
    sal[fondo] = ruido[fondo]
    return Image.fromarray(sal)


def medida(img: Image.Image, lado: int = 768) -> tuple[int, int]:
    k = lado / max(img.size)
    an, al = (max(256, int(round(v * k / 8)) * 8) for v in img.size)
    return an, al


PIEZAS_DIR = COPIAS / "piezas"


def tablero(tema_en: str, tema_es: str, semilla: int, id_: str = "") -> Image.Image:
    """Moodboard desde un texto (paso 1 del asistente): seis piezas con un mismo estilo animado, no realista (mundo,
    habitantes, objetos, patrón, luz, stickers), montadas como collage con paleta. Ver moodboard.py."""
    import moodboard as mb
    t0 = time.time()
    if mb.disponible():
        motor, pintar = "DreamLite-mobile (MFLUX/MLX, Q4, 4 pasos, proceso aparte)", None
    else:
        tuberia("dreamshaper")
        t2i = _texto_a_imagen["dreamshaper"]
        t2i.set_ip_adapter_scale(0.0)
        blanco = Image.new("RGB", (224, 224), "white")

        def pintar(prompt: str, sem: int, an: int, al: int, neg: str = mb.NEGATIVO) -> Image.Image:
            g = torch.Generator("cpu").manual_seed(sem)
            return t2i(prompt=prompt, negative_prompt=neg, ip_adapter_image=blanco, width=an, height=al,
                       guidance_scale=7.0, num_inference_steps=20, generator=g).images[0]
        motor = f"{MODELOS_TXT['dreamshaper']}, {MUESTREADOR}, 20 pasos, CFG 7"
    sal, piezas = mb.generar(tema_en, tema_es, semilla, pintar, PIEZAS_DIR / id_ if id_ else None)
    for x in piezas:
        det = {"clave": x["clave"], "modelo": motor, "prompt": x["prompt"], "negativo": x["negativo"],
               "semilla": str(x["semilla"]), "nitidez": f"{x['nitidez']} (varianza del laplaciano)"}
        if x["alerta"]:
            det["alerta"] = "borrosa: menos de la mitad de nitidez que la mediana del tablero; conviene corregirla"
        TRAZA.append({"paso": f"Pieza «{x['pieza']}»", "seg": x["seg"], "det": det})
    trazar("Montaje del collage", t0, metodo="cada pieza se recorta a su marco, se gira ±2,6°, lleva borde, cinta y sombra; "
           "se pegan de atrás hacia adelante sobre papel con grano",
           paleta="k-means en espacio Lab sobre todas las piezas; se eligen 6 colores frecuentes y distintos entre sí "
                  "(cantidad × distancia al más cercano ya elegido)",
           por_que="pedirle «un collage» a un modelo da paneles confusos y retratos realistas; piezas sueltas con un estilo "
                   "común y el montaje en código dan un tablero coherente", tema=tema_es, semilla_tablero=semilla)
    print(f"  moodboard de {len(piezas)} piezas · {motor} · semilla {semilla}", flush=True)
    return sal


def desde_moodboard(img: Image.Image, estilo: str, cambio: str, personaje_en: str, semilla: int) -> Image.Image:
    """Crea el personaje desde cero con el texto del alumno; el moodboard aporta paleta, texturas y ambiente."""
    modelo, desc = ESTILOS[estilo]
    tuberia(modelo)
    t0 = time.time()
    t2i = _texto_a_imagen[modelo]
    peso = PESO_MOODBOARD[cambio]
    t2i.set_ip_adapter_scale(peso)
    prompt = (f"{desc}, full body character design of {personaje_en or 'an original character'}, single character, "
              "standing, plain simple background, masterpiece, best quality")
    g = torch.Generator("cpu").manual_seed(semilla)
    sal = t2i(prompt=prompt, negative_prompt=NEGATIVO + ", collage, grid, multiple views, frame, border",
              ip_adapter_image=img, width=512, height=640, guidance_scale=7.0, num_inference_steps=22,
              generator=g).images[0]
    print(f"  prompt: {prompt} | moodboard {peso:.2f} | semilla {semilla}", flush=True)
    trazar("Texto + moodboard a imagen (IP-Adapter)", t0, modelo=MODELOS_TXT[modelo], red=UNET, muestreador=MUESTREADOR,
           pasos="22", cfg="7.0", resolucion=latente(512, 640),
           ip_adapter=f"peso {peso}: el moodboard pasa por CLIP ViT-H/14 (codificador de imagen, 632 M) y sus "
                      "embeddings entran por una atención cruzada aparte (decoupled cross-attention), sumada a la del texto",
           prompt=prompt, negativo=NEGATIVO + ", collage, grid, multiple views, frame, border",
           semilla=semilla, dispositivo=f"{DISPOSITIVO} en float16")
    return sal


def generar(img: Image.Image, tipo: str, estilo: str, cambio: str, detalle_en: str, semilla: int) -> Image.Image:
    if img.mode in ("RGBA", "LA", "P"):  # lo transparente pasa a blanco, no a negro
        img = img.convert("RGBA")
        fondo = Image.new("RGB", img.size, "white"); fondo.paste(img, mask=img.split()[3]); img = fondo
    img = img.convert("RGB")
    if tipo == "moodboard":
        sal = desde_moodboard(img, estilo, cambio, detalle_en, semilla)
        an, al = sal.size
        if estilo == "pixel":
            p = sal.resize((an // 6, al // 6), Image.NEAREST).quantize(colors=32).convert("RGB")
            sal = p.resize((an, al), Image.NEAREST)
            trazar("Pixelado", time.time(), metodo="reducir 1/6 con vecino más cercano, cuantizar a 32 colores, ampliar sin suavizar")
        return sal
    modelo, desc = ESTILOS[estilo]
    que = TIPOS[tipo].format(d=detalle_en or {"ropa": "a new outfit", "color": "harmonious colors",
                                              "escena": "a colorful place"}.get(tipo, ""))
    if tipo == "estilo" and detalle_en:
        que += ", " + detalle_en
    prompt = f"{desc}, {que}, masterpiece, best quality"
    fuerza = min(0.82, FUERZA[cambio] + EXTRA_FUERZA[tipo])
    an, al = medida(img)
    ini = img.resize((an, al), Image.LANCZOS)
    if tipo == "escena":
        ini = fondo_con_ruido(ini)
    g = torch.Generator("cpu").manual_seed(semilla)
    tub = tuberia(modelo)
    t0 = time.time()
    tub.set_ip_adapter_scale(0.0)  # con dibujo no se usa el prompt de imagen (peso 0)
    sal = tub(prompt=prompt, negative_prompt=NEGATIVO, image=ini, strength=fuerza, ip_adapter_image=ini,
              guidance_scale=7.0, num_inference_steps=24, generator=g).images[0]
    if estilo == "pixel":  # el SD 1.5 no hace píxeles nítidos: se fuerzan reduciendo y ampliando sin suavizar
        p = sal.resize((an // 6, al // 6), Image.NEAREST).quantize(colors=32).convert("RGB")
        sal = p.resize((an, al), Image.NEAREST)
    print(f"  prompt: {prompt} | fuerza {fuerza:.2f} | {an}x{al} | semilla {semilla}", flush=True)
    trazar("Imagen a imagen (SDEdit)", t0, modelo=MODELOS_TXT[modelo], red=UNET, muestreador=MUESTREADOR,
           fuerza=f"{fuerza:.2f}: el VAE codifica tu dibujo, se le suma ruido hasta el paso {round(24 * fuerza)} de 24 "
                  "y la UNet lo quita guiada por el texto",
           cfg="7.0", resolucion=latente(an, al), fondo="ruido de color en el fondo blanco" if tipo == "escena" else "tal cual",
           prompt=prompt, negativo=NEGATIVO, semilla=semilla, dispositivo=f"{DISPOSITIVO} en float16")
    if estilo == "pixel":
        trazar("Pixelado", time.time(), metodo="reducir 1/6 con vecino más cercano, cuantizar a 32 colores, ampliar sin suavizar")
    return sal


def _motor_tablero():
    """(nombre, pintar) para las piezas: DreamLite si está; si no, DreamShaper."""
    import moodboard as mb
    if mb.disponible():
        return "DreamLite-mobile (MFLUX/MLX, Q4, 4 pasos, proceso aparte)", None
    tuberia("dreamshaper")
    t2i = _texto_a_imagen["dreamshaper"]
    t2i.set_ip_adapter_scale(0.0)
    blanco = Image.new("RGB", (224, 224), "white")

    def pintar(prompt, sem, an, al, neg=mb.NEGATIVO):
        g = torch.Generator("cpu").manual_seed(sem)
        return t2i(prompt=prompt, negative_prompt=neg, ip_adapter_image=blanco, width=an, height=al,
                   guidance_scale=7.0, num_inference_steps=20, generator=g).images[0]
    return f"{MODELOS_TXT['dreamshaper']}, 20 pasos", pintar


def carpeta_tablero(s, base: str) -> Path:
    """Piezas guardadas de un moodboard. Si no están en esta laptop, se rehacen con sus prompts y semillas de la traza
    (misma semilla y mismo prompt = misma imagen)."""
    import json
    import moodboard as mb
    d = PIEZAS_DIR / base
    if (d / "meta.json").exists():
        return d
    tr = s.get(URL + f"api/encargos/{base}/traza", timeout=20).json()
    meta = {"tema_es": "", "semilla": tr.get("semilla") or 1, "piezas": {}}
    for p in tr.get("pasos", []):
        det = p.get("det", {})
        if det.get("clave") in mb.POR_CLAVE:
            meta["piezas"][det["clave"]] = {"prompt": det["prompt"], "negativo": det.get("negativo") or mb.NEGATIVO,
                                            "semilla": int(det["semilla"])}
        if p.get("paso") == "Montaje del collage":
            meta["tema_es"] = det.get("tema", "")
            meta["semilla"] = int(det.get("semilla_tablero") or meta["semilla"])
    if set(meta["piezas"]) != set(mb.POR_CLAVE):
        raise ValueError("Este moodboard es anterior a las piezas: genera uno nuevo para corregirlo por partes.")
    _, pintar = _motor_tablero()
    motor = mb.dreamlite if pintar is None else pintar
    piezas = {}
    for k, v in meta["piezas"].items():
        _, _, _, an, al, _ = mb.POR_CLAVE[k]
        piezas[k] = motor(v["prompt"], v["semilla"], an, al, v["negativo"])
    mb.guardar(d, piezas, meta)
    return d


def corregir_tablero(s, e: dict) -> tuple[Image.Image, int]:
    import json
    import moodboard as mb
    t0 = time.time()
    base = carpeta_tablero(s, e["base"])
    meta = json.loads((base / "meta.json").read_text())
    nombre_motor, pintar = _motor_tablero()
    intensidad = e.get("intensidad") or "rehacer"
    editar = None
    p_traza = n_traza = None
    if intensidad in FUERZA_RETOQUE:   # img2img sobre la pieza actual: conserva la composición
        fuerza = FUERZA_RETOQUE[intensidad]
        agregar, evitar = e.get("agregar") or "", e.get("evitar") or ""
        # CLIP de SD 1.5 lee sólo 77 tokens: aquí lo nuevo va ADELANTE para que no se corte
        base_p = e["prompt"][: -len(", " + agregar)] if agregar and e["prompt"].endswith(", " + agregar) else e["prompt"]
        p_sd = f"{agregar}, {base_p}" if agregar else base_p
        n_base = e["negativo"][: -len(", " + evitar)] if evitar and e["negativo"].endswith(", " + evitar) else e["negativo"]
        n_sd = f"{evitar}, {n_base}" if evitar else n_base
        p_traza, n_traza = p_sd, n_sd

        def editar(img, prompt, negativo, semilla):
            tub = tuberia("dreamshaper")
            tub.set_ip_adapter_scale(0.0)
            an, al = img.width // 8 * 8, img.height // 8 * 8
            ini = img.resize((an, al), Image.LANCZOS)
            g = torch.Generator("cpu").manual_seed(semilla)
            # CFG algo más alto: el negativo es lo único que «borra» en img2img, y pesa en proporción a la guía
            return tub(prompt=p_sd, negative_prompt=n_sd, image=ini, strength=fuerza, ip_adapter_image=ini,
                       guidance_scale=8.5, num_inference_steps=24, generator=g).images[0]
        nombre_motor = (f"{MODELOS_TXT['dreamshaper']} img2img (SDEdit) sobre la pieza actual, fuerza {fuerza}: "
                        f"se re-ruidea hasta el paso {round(24 * fuerza)} de 24 y se limpia hacia el prompt nuevo")
    sal, info = mb.corregir(base, e["pieza"], e["prompt"], e["negativo"], PIEZAS_DIR / e["id"], pintar, editar)
    trazar(f"Pieza «{info['pieza']}» corregida", t0, clave=info["clave"], modelo=nombre_motor,
           correccion=e.get("correccion", ""), intensidad=intensidad, antes=info["antes"], prompt=p_traza or info["despues"],
           negativo=n_traza or info["negativo"],
           semilla=f"{info['semilla']} (la misma: se conserva la composición y cambia lo pedido)",
           nitidez=f"{info['nitidez']} (varianza del laplaciano)")
    trazar("Montaje del collage", time.time(), reutilizadas="las otras 5 piezas, idénticas (guardadas en la laptop)",
           paleta="se recalcula con la pieza nueva", tema=meta["tema_es"], semilla_tablero=meta["semilla"])
    return sal, int(meta["semilla"])


FUERZA_RETOQUE = {"retoque": 0.55, "medio": 0.65}   # «rehacer» no parte de la imagen: DreamLite con la misma semilla
PALABRAS_PIEZA = [   # respaldo si el análisis no devuelve una pieza válida
    ("personaje", r"personaj|habitant|mascota|animal|criatura|ser |persona|niñ|cara|ojos"),
    ("objetos", r"objeto|cosa|herramient|accesori|flat lay"),
    ("material", r"patr[oó]n|tela|tejid|textil|textura|estampad"),
    ("forma", r"sticker|[ií]cono|pegatina|forma"),
    ("luz", r"\bluz|ilumin|ambiente|atardecer|noche|oscur|brill"),
    ("mundo", r"mundo|paisaje|lugar|fondo|escenario|bosque|ciudad|castillo|cielo"),
]


def analizar(s, a: dict) -> dict:
    """La queja del alumno (español) + los prompts de las 6 piezas → pieza a corregir y prompt nuevo, con notas de
    ingeniería de prompts. Qwen 2.5 3B propone en JSON; las reglas de abajo lo validan y lo arman."""
    import json
    import moodboard as mb
    t0 = time.time()
    base = carpeta_tablero(s, a["base"])
    meta = json.loads((base / "meta.json").read_text())
    piezas = meta["piezas"]
    lista = "\n".join(f'- {k} ({mb.POR_CLAVE[k][1]}): {v["prompt"][:220]}' for k, v in piezas.items())
    elegida = a.get("pieza") or ""
    traduccion = traducir(a["texto"])
    if traduccion == VETO:
        raise ValueError("Ese pedido no va en este taller.")
    pedido = ("You are a prompt engineer for an image model. A mood board has 6 pieces, each with its prompt:\n"
              f"{lista}\n\nThe student asked for this change: \"{traduccion}\"\n"
              + (f"The student chose the piece: {elegida}.\n" if elegida else "")
              + 'Answer only JSON with keys: "pieza" (one key from the list), "agregar" (short English phrase, max 15 words, describing what the student WANTS to see, '
              'positive wording only), "quitar" (list of words or short phrases copied exactly from that piece prompt '
              'that contradict the student), "evitar" (comma separated English things the student does NOT want).')
    try:
        r = requests.post(f"{OLLAMA}/api/generate", timeout=60, json={
            "model": MODELO_TXT, "prompt": pedido, "stream": False, "format": "json", "keep_alive": "60m",
            "options": {"temperature": 0, "num_predict": 220}})
        r.raise_for_status()
        j = json.loads(r.json().get("response", "{}"))
    except Exception as err:  # noqa: BLE001
        print(f"  análisis sin Qwen: {err}", flush=True)
        j = {}
    notas = []
    pieza = elegida or str(j.get("pieza", ""))
    motivo = "la elegiste tú" if elegida else "la sugirió el análisis"
    if pieza not in piezas:
        texto = a["texto"].lower()
        pieza = next((k for k, rx in PALABRAS_PIEZA if re.search(rx, texto)), "mundo")
        motivo = "por las palabras de tu pedido"
    if elegida and j.get("pieza") in piezas and j.get("pieza") != elegida:
        notas.append(f"El análisis habría elegido «{mb.POR_CLAVE[j['pieza']][1]}», pero se respeta tu elección.")
    original = piezas[pieza]["prompt"]
    texto_es = a["texto"].lower()
    # ¿Pide quitar algo, agregar algo o las dos cosas? Decide si el prompt recibe frases nuevas.
    quita = bool(re.search(r"no (es|son) necesari|no (lo |la |los |las )?quiero|qu[ií]t|elimin|borr|\bsac|retir|sobra|\bsin\b|no deber|no va|de m[aá]s", texto_es))
    pide = bool(re.search(r"\bquiero\b|agreg|a[ñn]ad|\bpon|cambi|que sea|que tenga|\bm[aá]s\b|convierte|reemplaz", texto_es))
    traduccion = traduccion.replace('"', "").replace("«", "").replace("»", "")
    # Qué objeto quiere sacar, leído del español (la traducción de la frase entera varía: «take off your shirt»,
    # «the cape is too big»). Cada objeto se traduce solo, así sale una palabra limpia.
    objetos_es = []
    art = r"(?:(?:el|la|los|las|un|una|unos|unas|ese|esa|esos|esas|su|sus|tu|tus)\s+)?(?:objetos?\s+)?"
    obj = r"([a-záéíóúñü]{3,}(?:\s+(?:de|con)\s+[a-záéíóúñü]{3,})?)"
    for rx in (r"(?:qu[ií]t\w*|elimin\w*|borr\w*|\bsac\w*|retir\w*|sobra\w*|no quiero|\bsin)\s+" + art + obj,
               art + obj + r"\s+(?:no (?:es|son) necesari|sobra|est[aá]n? de m[aá]s|no va)"):
        for m in re.findall(rx, texto_es):
            if m not in objetos_es and m.split()[0] not in {"que", "nada", "eso", "esto", "todo", "favor", "objeto", "objetos"}:
                objetos_es.append(m)
    objetos_en = []
    for o in objetos_es[:3]:
        en = traducir(o)
        if en == VETO:
            continue
        en = re.sub(r"^(?:the|a|an|your|my|his|her|its|their|some)\s+", "", en.lower().strip(' ."\'')).strip()
        if en and len(en.split()) <= 3:
            objetos_en.append(en)
    palabras_trad = re.findall(r"[a-z]+", (traduccion + " " + " ".join(objetos_en)).lower())

    def del_pedido(frase: str) -> bool:   # cada palabra de la frase aparece en el pedido traducido
        ws = [w for w in re.findall(r"[a-z]+", frase.lower()) if len(w) > 2]
        return bool(ws) and all(any(t.startswith(w[:4]) for t in palabras_trad) for w in ws)

    crudo = j.get("evitar") or ""
    crudo = ", ".join(map(str, crudo)) if isinstance(crudo, list) else str(crudo)
    evitar, descartadas, protegidas_vistas = [], [], []
    for x in crudo.split(","):
        x = x.strip().lower()
        if not x or len(x.split()) > 3 or x in evitar:
            continue
        (evitar if del_pedido(x) else descartadas).append(x)
    # Lo que el alumno quiere sacar, leído directamente de su pedido traducido
    relleno = {"object", "objects", "item", "thing", "the", "a", "an", "it", "this", "that", "which", "there", "one",
               "your", "my", "his", "her", "its", "their", "some", "please"}
    evitar += [o for o in objetos_en if o not in evitar]
    for rx in (r"(?:the |a |an )?([a-z]+(?: [a-z]+)?) (?:is|are) not (?:necessary|needed)",
               r"(?:remove|delete|take out|take off|get rid of|erase) (?:the |a |an )?([a-z]+(?: [a-z]+)?)",
               r"\bwithout (?:the |a |an )?([a-z]+(?: [a-z]+)?)",
               r"(?:seems|looks|appears)(?: to be)? like (?:a |an )?([a-z]+(?: [a-z]+)?)",
               r"\bno (?:more )?([a-z]+)"):
        for m in re.findall(rx, traduccion, re.I):
            ws = [w for w in m.lower().split() if w not in relleno]
            while ws and ws[-1] in {"and", "with", "or", "to", "from", "on", "in", "of", "please"}:
                ws.pop()
            m = " ".join(ws)
            if m and m not in evitar and len(m) > 2:
                evitar.append(m)
    evitar = evitar[:6]
    # agregar: sólo si pide algo nuevo, corto y sin reescribir el prompt entero
    agregar = re.sub(r"\s+", " ", str(j.get("agregar") or "")).strip().strip(".")
    if quita and not pide:
        if agregar:
            notas.append("Sólo pediste quitar: no se agrega nada al prompt (cualquier palabra nueva cambia la imagen).")
        agregar = ""
    else:
        if not agregar:
            m = re.search(r"(?:i want|i would like|make it|should be|add|put) (.+)", traduccion, re.I)
            agregar = m.group(1).strip(" .") if m else ""
        cont = [w for w in re.findall(r"[a-z]+", agregar.lower()) if len(w) > 3]
        repetidas = [w for w in cont if w in original.lower()]
        ajenas = [w for w in cont if not any(t.startswith(w[:4]) for t in palabras_trad)]
        if cont and (len(repetidas) / len(cont) > 0.5 or len(ajenas) / len(cont) > 0.4):
            notas.append("El análisis agregaba palabras que no pediste; se descartan: sólo se aplica tu cambio.")
            m = re.search(r"(?:i want|i would like|make it|should be|add|put) (.+)", traduccion, re.I)
            agregar = m.group(1).strip(" .") if m else ""
        m = re.match(r"(?:the |a |an )?(.+?) (?:to be|to have|should be|is) (.+)$", agregar, re.I)
        if m:                                   # «the cape to be red» → «red cape»: el prompt describe, no ordena
            agregar = f"{m.group(2)} {m.group(1)}"
        agregar = " ".join(agregar.split()[:10])
    for m in re.findall(r"\b(?:no|without|not)\s+([a-z][a-z\-]{1,30})", agregar, re.I):
        if m.lower() not in evitar:
            evitar.append(m.lower())
        notas.append(f"«no {m}» pasa al negativo: escrito en el positivo, se dibuja.")
    agregar = re.sub(r"\b(?:no|without|not)\s+[a-z][a-z\-]{1,30}", "", agregar, flags=re.I).strip(" ,")
    for x in evitar:          # lo que va al negativo no puede pedirse a la vez en el positivo
        if re.search(r"\b" + re.escape(x) + r"\b", agregar, re.I):
            agregar = re.sub(r"\s*\b" + re.escape(x) + r"\b", "", agregar, flags=re.I).strip(" ,")
    # quitar del prompt: lo que propone Qwen + lo que el alumno quiere evitar, si está escrito en el prompt
    nuevo, quitadas = original, []
    quitar = j.get("quitar") or []
    quitar = list(quitar) if isinstance(quitar, list) else str(quitar).split(",")
    for q in [str(x).strip() for x in quitar[:6]] + evitar:
        if len(q) < 3 or q.lower() in (x.lower() for x in quitadas):
            continue
        if not del_pedido(q):      # Qwen a veces propone quitar frases que el alumno no nombró
            continue
        if any(q.lower() in f or f in q.lower() for f in mb.protegidas(pieza)):
            protegidas_vistas.append(q)
            continue
        patron = r"(?<![A-Za-z])(?:(?:a|an|the)\s+)?" + re.escape(q) + r"(?![A-Za-z])(?:\s+and\b)?"
        if re.search(patron, nuevo, re.I) and len(q) < 60:
            nuevo = re.sub(patron, "", nuevo, flags=re.I); quitadas.append(q)
    nuevo = re.sub(r"\b(?:and|with|a|an|the)\s*(?=[,.!]|$)", "", nuevo)       # restos: «with a,», «a cloak and»
    nuevo = re.sub(r"\s+([,.!])", r"\1", re.sub(r"\s*,\s*(,\s*)+", ", ", nuevo))
    nuevo = re.sub(r"\s{2,}", " ", nuevo).strip(" ,")
    if protegidas_vistas:
        notas.append(f"Se conservan porque arman el encuadre de la pieza: {', '.join(protegidas_vistas[:5])}.")
    if agregar:
        nuevo = f"{nuevo}, {agregar}"
        notas.append("Lo nuevo va AL FINAL: el codificador de texto lee de izquierda a derecha (atención causal); "
                     "si el principio del prompt no cambia, la imagen cambia menos.")
    negativo = piezas[pieza]["negativo"] + (", " + ", ".join(evitar) if evitar else "")
    if VETADAS_EN.search(nuevo + " " + ", ".join(evitar)):
        raise ValueError("Ese pedido no va en este taller.")
    if not agregar and not quitadas and not evitar:
        notas.append("El análisis no encontró qué cambiar: prueba con «quita X» o «quiero Y».")
    notas.append(f"Misma semilla ({piezas[pieza]['semilla']}). En «Retoque» y «Medio» además se parte de la imagen "
                 "actual (img2img), así que la composición se conserva.")
    nombre = mb.POR_CLAVE[pieza][1]
    explicacion = (f"Corrijo «{nombre}» ({motivo})."
                   + (f" Agrego al final: «{agregar}»." if agregar else "")
                   + (f" Quito del prompt: «{'», «'.join(quitadas)}»." if quitadas else "")
                   + (f" Evito: {', '.join(evitar)}." if evitar else ""))
    trazar("Análisis de la corrección", t0, modelo=f"{MODELO_TXT} en Ollama, salida JSON (format: json), temperature 0",
           pieza=nombre, agregar=agregar, quitar=", ".join(quitadas), evitar=", ".join(evitar))
    return {"pieza": pieza, "original": original, "prompt": nuevo, "negativo": negativo, "agregar": agregar,
            "quitar": quitadas, "negativoExtra": ", ".join(evitar), "notas": notas, "explicacion": explicacion,
            "traduccion": traduccion, "semilla": piezas[pieza]["semilla"], "motivo": motivo}

def clave() -> str:
    v = os.environ.get("COLA_CLAVE_TRABAJADOR", "")
    f = Path.home() / ".cola-personajes.env"
    if not v and f.exists():
        for linea in f.read_text().splitlines():
            if linea.startswith("COLA_CLAVE_TRABAJADOR="):
                v = linea.split("=", 1)[1].strip()
    if not v:
        sys.exit("Falta la clave: pon COLA_CLAVE_TRABAJADOR=… en ~/.cola-personajes.env")
    return v


def atender(precargar: bool = True) -> None:
    s = requests.Session()
    s.headers["Authorization"] = "Bearer " + clave()
    s.headers["X-Trabajador"] = f"{platform.node()} · {DISPOSITIVO}"
    COPIAS.mkdir(parents=True, exist_ok=True)
    print(f"Atendiendo {URL} con {DISPOSITIVO}. Copias en {COPIAS}. Ctrl+C para salir.", flush=True)
    if precargar:  # con --ligero no se cargan: sólo animaciones (CPU); un pedido de imagen los carga al llegar
        tuberia("toonyou"); tuberia("dreamshaper")  # se cargan antes de que llegue el primer pedido
        t0 = time.time(); traducir("hola")          # deja a Qwen cargado en Ollama
        print(f"  traductor listo en {time.time() - t0:.1f} s", flush=True)
    else:
        print("  modo ligero: sin modelos de imagen en memoria hasta que llegue un pedido de imagen", flush=True)
    espera = 2.0
    while True:
        try:
            r = s.post(URL + "api/trabajador/tomar", timeout=20)
            if r.status_code == 401:
                sys.exit("La clave del trabajador no coincide con la del servidor.")
            r.raise_for_status()
            d = r.json()
            e = d.get("encargo")
        except requests.RequestException as err:
            print(f"sin conexión ({err.__class__.__name__}); reintento en {espera:.0f} s", flush=True)
            time.sleep(espera); espera = min(espera * 2, 30); continue
        espera = 2.0
        if d.get("analisis"):
            a = d["analisis"]
            print(f"→ análisis {a['id']} · «{a['texto']}»", flush=True)
            TRAZA.clear()
            try:
                res = analizar(s, a)
                print(f"  pieza {res['pieza']} · {res['prompt'][:100]}", flush=True)
            except Exception as err:  # noqa: BLE001
                res = {"error": str(err) if "taller" in str(err) or "anterior" in str(err) else "No se pudo analizar. Reintenta."}
                print(f"  error de análisis: {err}", flush=True)
            try:
                s.post(URL + f"api/trabajador/analisis/{a['id']}", json=res, timeout=20)
            except requests.RequestException:
                pass
            continue
        if not e:
            time.sleep(2); continue
        print(f"→ {e['id']} · {e['nombre']} · {e['tipo']}/{e['estilo']}/{e['cambio']} · «{e['detalle']}»", flush=True)
        t0 = time.time()
        TRAZA.clear()
        if e["tipo"] == "animar":
            animar(s, e, t0); continue
        try:
            if e["tipo"] == "tablero" and e.get("base"):   # corrige una pieza de un moodboard, con la misma semilla
                ent = None
                sal, semilla = corregir_tablero(s, e)
                det = ""
            else:
                det = traducir(e["detalle"])
            if det == VETO:
                s.post(URL + f"api/trabajador/{e['id']}/error", json={"nota": "Ese pedido no va en este taller."}, timeout=20)
                print("  vetado por el filtro", flush=True); continue
            if e["tipo"] == "tablero" and e.get("base"):
                pass
            elif e["tipo"] == "tablero":   # paso 1 del asistente: el moodboard sale de un texto
                semilla = random.randint(1, 2**31 - 1)
                ent = None
                sal = tablero(det, e["detalle"], semilla, e["id"])
            else:
                semilla = random.randint(1, 2**31 - 1)
                ent = s.get(URL + e["entrada"], timeout=30); ent.raise_for_status()
                img = Image.open(io.BytesIO(ent.content))
                sal = generar(img, e["tipo"], e["estilo"], e["cambio"], det, semilla)
            t_png = time.time()
            buf = io.BytesIO(); sal.save(buf, "PNG", optimize=True)
            seg = round(time.time() - t0, 1)
            nombre = "".join(c if c.isalnum() else "-" for c in e["nombre"])[:30]
            if ent is not None:
                (COPIAS / f"{nombre}-{e['id']}-entrada.png").write_bytes(ent.content)
            (COPIAS / f"{nombre}-{e['id']}-{e['estilo'] or e['tipo']}.png").write_bytes(buf.getvalue())
            trazar("Codificar PNG y entregar", t_png, vae="el VAE decodifica el latente a píxeles", formato=f"PNG {sal.width}×{sal.height}, "
                   f"{len(buf.getvalue()) // 1024} KB", total=f"{seg} s en la laptop")
            enviar_traza(s, e["id"])
            r = s.post(URL + f"api/trabajador/{e['id']}/listo", params={"seg": seg, "semilla": semilla},
                       data=buf.getvalue(), headers={"Content-Type": "image/png"}, timeout=60)
            r.raise_for_status()
            print(f"  listo en {seg} s", flush=True)
        except Exception as err:
            print(f"  error: {err}", flush=True)
            try:
                s.post(URL + f"api/trabajador/{e['id']}/error", json={"nota": "La laptop no pudo generarla. Reintenta."}, timeout=20)
            except requests.RequestException:
                pass


ANIMADOR = Path(__file__).resolve().parent / "animacion" / "titere.py"
_control = None


def controlnet():
    """ControlNet OpenPose (fp16, 0,7 GB): se carga la primera vez que alguien pide una hoja de poses."""
    global _control
    if _control is None:
        from diffusers import ControlNetModel
        t0 = time.time()
        _control = ControlNetModel.from_pretrained(snapshot("lllyasviel/control_v11p_sd15_openpose"), torch_dtype=TIPO_DATOS,
                                                   variant="fp16", local_files_only=True).to(DISPOSITIVO)
        print(f"  ControlNet OpenPose cargado en {time.time() - t0:.1f} s", flush=True)
    return _control


def recorte(img_bytes: bytes, punto: dict | None) -> Image.Image:
    """El personaje tocado, solo sobre blanco (IS-Net en un proceso aparte: su pico de memoria no se queda aquí)."""
    t0 = time.time()
    with tempfile.TemporaryDirectory() as d:
        src, dst = Path(d) / "entrada.png", Path(d) / "recorte.png"
        src.write_bytes(img_bytes)
        pt = punto or {}
        r = subprocess.run([sys.executable, str(ANIMADOR), "recorte", str(src), str(dst), str(pt.get("x", 0.5)),
                            str(pt.get("y", 0.4))], capture_output=True, text=True, timeout=90)
        if r.returncode != 0 or not dst.exists():
            raise RuntimeError("No encontré al personaje: " + ((r.stderr or "").strip().splitlines() or [""])[-1])
        trazar("Recorte del personaje", t0, modelo="IS-Net general-use (ONNX Runtime en CPU, entrada 1024×1024)",
               metodo="mapa de probabilidad > 0,5, cierre morfológico, componente conexa que contiene tu toque "
                      "(si falla, se vuelve a segmentar una ventana del 60 % alrededor), huecos rellenos con flood fill",
               toque=f"x {pt.get('x', 0.5)}, y {pt.get('y', 0.4)}", proceso="subproceso aparte: su memoria se libera al terminar")
        return Image.open(dst).convert("RGB")


def con_poses(personaje: Image.Image, estilo: str, personaje_en: str, semilla: int, esqueletos: Image.Image,
              accion: str, peso: float = 0.6) -> Image.Image:
    """Varias poses del mismo personaje en UNA imagen ancha: ControlNet OpenPose fija cada esqueleto e IP-Adapter mete
    al personaje recortado. Al pintarse juntas, las figuras salen más parecidas entre sí."""
    from diffusers import StableDiffusionControlNetPipeline
    t0 = time.time()
    modelo, desc = ESTILOS[estilo]
    c = tuberia(modelo).components
    tub = StableDiffusionControlNetPipeline(vae=c["vae"], text_encoder=c["text_encoder"], tokenizer=c["tokenizer"],
                                            unet=c["unet"], controlnet=controlnet(), scheduler=c["scheduler"],
                                            safety_checker=None, feature_extractor=c["feature_extractor"],
                                            image_encoder=c["image_encoder"], requires_safety_checker=False)
    tub.set_progress_bar_config(disable=True)
    tub.set_ip_adapter_scale(peso)
    prompt = (f"{desc}, {accion}, {personaje_en or 'the same character'}, the same character repeated, full body, "
              "plain white background, consistent character design, masterpiece, best quality")
    g = torch.Generator("cpu").manual_seed(semilla)
    negativo = (NEGATIVO + ", different characters, inconsistent design, twisted neck, "
                "head turned backwards, flying objects, props, rock, stone, platform, pedestal, stand, cropped, text, frame")
    sal = tub(prompt=prompt, negative_prompt=negativo, image=esqueletos, ip_adapter_image=personaje,
              width=esqueletos.width, height=esqueletos.height, guidance_scale=7.0, num_inference_steps=22,
              controlnet_conditioning_scale=1.0, generator=g).images[0]
    if estilo == "pixel":
        p = sal.resize((sal.width // 6, sal.height // 6), Image.NEAREST).quantize(colors=32).convert("RGB")
        sal = p.resize((sal.width, sal.height), Image.NEAREST)
    print(f"  {accion}: {prompt[:160]}… | IP-Adapter {peso} | semilla {semilla}", flush=True)
    trazar("Poses con ControlNet + IP-Adapter", t0, modelo=MODELOS_TXT[modelo],
           controlnet="control_v11p_sd15_openpose: copia entrenable del codificador de la UNet que recibe los esqueletos "
                      "COCO-18 dibujados y suma sus residuos a la UNet (escala 1.0)",
           esqueletos=f"{esqueletos.width}×{esqueletos.height} px, todas las poses en una sola imagen: la autoatención "
                      "comparte rasgos entre figuras y así se parecen entre sí",
           ip_adapter=f"peso {peso}: tu personaje recortado entra como prompt de imagen", muestreador=MUESTREADOR,
           pasos="22", cfg="7.0", resolucion=latente(esqueletos.width, esqueletos.height), prompt=prompt, negativo=negativo,
           semilla=semilla)
    return sal


def _ciclos():
    sys.path.insert(0, str(ANIMADOR.parent))
    import ciclos
    return ciclos


def hoja_de_poses(personaje: Image.Image, estilo: str, personaje_en: str, semilla: int) -> Image.Image:
    """Frente, tres cuartos, perfil y espalda (los de lado miran a la derecha, con pistas de dirección)."""
    return con_poses(personaje, estilo, personaje_en, semilla, _ciclos().hoja_giro(),
                     "character turnaround reference sheet, front view, three-quarter view facing right, "
                     "side view facing right, back view")


def ciclo(personaje: Image.Image, estilo: str, personaje_en: str, semilla: int, nombre: str) -> tuple[bytes, Image.Image]:
    """Animación básica de 6 cuadros dibujados por la IA: devuelve el MP4 (cuadro grande + tira) y la fila de cuadros."""
    cl = _ciclos()
    fn, accion, fps = cl.CICLOS[nombre]
    esq = cl.esqueletos(nombre)
    hoja = con_poses(personaje, estilo, personaje_en, semilla, esq, f"animation sprite sheet, {accion}, six frames in a row")
    n = esq.width // cl.CUADRO_W
    vueltas = max(2, round(4 * fps / n))                     # unos 4 s
    t0 = time.time()
    with tempfile.TemporaryDirectory() as d:
        fila, dst = Path(d) / "fila.png", Path(d) / "ciclo.mp4"
        hoja.save(fila)
        # recorte de cada cuadro y puesta en escena en un proceso aparte: el pico de IS-Net se libera al terminar
        r = subprocess.run([sys.executable, str(ANIMADOR), "ciclo", str(fila), str(n), nombre, str(fps), str(vueltas),
                            str(dst)], capture_output=True, text=True, timeout=TOPE_ANIMAR_S)
        if r.returncode != 0 or not dst.exists():
            print(f"  escena falló, va la tira simple: {(r.stderr or '').strip()[-300:]}", flush=True)
            sys.path.insert(0, str(ANIMADOR.parent))
            import titere
            titere.FPS = fps
            titere.a_mp4(cl.componer(hoja, n) * vueltas, dst)
        trazar("Puesta en escena y video", t0, cuadros=f"{n} cuadros de {cl.CUADRO_W}×{cl.CUADRO_H} cortados de la fila",
               recorte="IS-Net en cada cuadro (rellenado a cuadrado para no deformar)",
               estabilizar="misma escala para todos (mediana de alturas), centrado por el centroide de cabeza y torso, "
                           "pie apoyado en el suelo; al saltar se conserva la altura relativa",
               color="media y desvío por canal de cada cuadro llevados a la mediana (70 %): menos parpadeo",
               escena="papel, suelo con rayas que avanzan, sombra que se achica con la altura, contorno de tinta",
               video=f"H.264 512×640 a {fps} cuadros por segundo, {vueltas} vueltas, ffmpeg libx264 CRF 24")
        return dst.read_bytes(), hoja
TOPE_ANIMAR_S = 120


def animar(s: requests.Session, e: dict, t0: float) -> None:
    """Títere de recortes en un proceso aparte: CPU, ~3 GB de pico que se liberan al terminar, tope de 120 s.
    La hoja de poses sí usa Stable Diffusion (en este proceso, con los modelos ya cargados)."""
    try:
        ent = s.get(URL + e["entrada"], timeout=30); ent.raise_for_status()
        if e["movimiento"] in ("caminar", "correr", "saltar", "saludar"):
            det = traducir(e.get("detalleOrigen") or "")
            semilla = random.randint(1, 2**31 - 1)
            video, fila = ciclo(recorte(ent.content, e.get("punto")), e["estilo"] if e["estilo"] in ESTILOS else "anime",
                                "" if det == VETO else det, semilla, e["movimiento"])
            buf = io.BytesIO(); fila.save(buf, "PNG", optimize=True)
            seg = round(time.time() - t0, 1)
            nombre = "".join(c if c.isalnum() else "-" for c in e["nombre"])[:30]
            (COPIAS / f"{nombre}-{e['id']}-{e['movimiento']}.mp4").write_bytes(video)
            (COPIAS / f"{nombre}-{e['id']}-{e['movimiento']}-sprites.png").write_bytes(buf.getvalue())
            enviar_traza(s, e["id"])
            s.post(URL + f"api/trabajador/{e['id']}/hoja", data=buf.getvalue(), headers={"Content-Type": "image/png"},
                   timeout=60).raise_for_status()
            r = s.post(URL + f"api/trabajador/{e['id']}/listo", params={"seg": seg, "semilla": semilla}, data=video,
                       headers={"Content-Type": "video/mp4"}, timeout=60)
            r.raise_for_status()
            print(f"  ciclo {e['movimiento']} listo en {seg} s", flush=True)
            return
        if e["movimiento"] == "poses":
            det = traducir(e.get("detalleOrigen") or "")
            semilla = random.randint(1, 2**31 - 1)
            hoja = hoja_de_poses(recorte(ent.content, e.get("punto")), e["estilo"] if e["estilo"] in ESTILOS else "anime",
                                 "" if det == VETO else det, semilla)
            buf = io.BytesIO(); hoja.save(buf, "PNG", optimize=True)
            seg = round(time.time() - t0, 1)
            nombre = "".join(c if c.isalnum() else "-" for c in e["nombre"])[:30]
            (COPIAS / f"{nombre}-{e['id']}-poses.png").write_bytes(buf.getvalue())
            enviar_traza(s, e["id"])
            r = s.post(URL + f"api/trabajador/{e['id']}/listo", params={"seg": seg, "semilla": semilla}, data=buf.getvalue(),
                       headers={"Content-Type": "image/png"}, timeout=60)
            r.raise_for_status()
            print(f"  hoja de poses lista en {seg} s", flush=True)
            return
        with tempfile.TemporaryDirectory() as d:
            src, dst = Path(d) / "entrada.png", Path(d) / "salida.mp4"
            src.write_bytes(ent.content)
            pt = e.get("punto") or {}
            cmd = [sys.executable, str(ANIMADOR), str(src), e["movimiento"], str(dst),
                   str(pt.get("x", 0.5)), str(pt.get("y", 0.4)), e.get("frase") or "", e.get("voz") or "serena"]
            t1 = time.time()
            r = subprocess.run(cmd, capture_output=True, text=True, timeout=TOPE_ANIMAR_S)
            if r.returncode != 0 or not dst.exists():
                raise RuntimeError((r.stderr or r.stdout).strip().splitlines()[-1:] or "sin salida")
            video = dst.read_bytes()
            recorte_ = (f"IS-Net general-use (ONNX Runtime en CPU); tu toque en x {pt.get('x', 0.5)}, y {pt.get('y', 0.4)} "
                        "elige la figura")
            if e["movimiento"] == "hablar":
                trazar("Títere que habla (CPU, proceso aparte)", t1, recorte=recorte_, voz=f"síntesis de voz «{e.get('voz') or 'serena'}» (laboratorio de voz local o voz del sistema)",
                       boca="energía RMS del audio por cuadro, en 4 niveles; abre la mandíbula con un campo de desplazamiento (cv2.remap) bajo tu toque",
                       globo="globo de cómic que escribe la frase al ritmo del audio",
                       video="H.264 512×640 a 24 cuadros por segundo + audio AAC 96 kbps")
            else:
                trazar("Títere de recortes (CPU, proceso aparte)", t1, recorte=recorte_, piernas="campo de desplazamiento suave (cv2.remap) en la mitad de abajo",
                       cuerpo="rebote, inclinación y estirar/aplastar", video="H.264 512×640 a 24 cuadros por segundo")
        if len(video) > 8 * 1024 * 1024:
            raise RuntimeError("el video pasa de 8 MB")
        seg = round(time.time() - t0, 1)
        nombre = "".join(c if c.isalnum() else "-" for c in e["nombre"])[:30]
        (COPIAS / f"{nombre}-{e['id']}-{e['movimiento']}.mp4").write_bytes(video)
        enviar_traza(s, e["id"])
        r = s.post(URL + f"api/trabajador/{e['id']}/listo", params={"seg": seg}, data=video,
                   headers={"Content-Type": "video/mp4"}, timeout=60)
        r.raise_for_status()
        print(f"  animación lista en {seg} s ({len(video) // 1024} KB)", flush=True)
    except Exception as err:  # noqa: BLE001
        nota = "No encontré al personaje: toca justo encima de él." if "personaje" in str(err) else "La laptop no pudo animarla. Reintenta."
        print(f"  error al animar: {err}", flush=True)
        try:
            s.post(URL + f"api/trabajador/{e['id']}/error", json={"nota": nota}, timeout=20)
        except requests.RequestException:
            pass


def prueba(ruta: str, estilo: str = "anime", cambio: str = "medio", tipo: str = "estilo", detalle: str = "") -> None:
    t0 = time.time()
    img = Image.open(ruta)
    sal = generar(img, tipo, estilo, cambio, traducir(detalle), 7)
    dest = Path(ruta).with_name(f"{Path(ruta).stem}-{tipo}-{estilo}-{cambio}.png")
    sal.save(dest)
    print(f"{dest} en {time.time() - t0:.1f} s")


if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--prueba-poses":   # imagen x y estilo "detalle en español"
        ruta, x, y, est = sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
        t0 = time.time()
        fig = recorte(Path(ruta).read_bytes(), {"x": x, "y": y})
        for sem in (7, 21):
            dest = Path(ruta).with_name(f"{Path(ruta).stem}-poses-{est}-{sem}.png")
            hoja_de_poses(fig, est, traducir(sys.argv[6] if len(sys.argv) > 6 else ""), sem).save(dest)
            print(f"{dest} en {time.time() - t0:.1f} s", flush=True); t0 = time.time()
    elif len(sys.argv) > 2 and sys.argv[1] == "--prueba-ciclo":   # imagen x y estilo ciclo,ciclo "detalle"
        ruta, x, y, est = sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
        fig = recorte(Path(ruta).read_bytes(), {"x": x, "y": y})
        det = traducir(sys.argv[7] if len(sys.argv) > 7 else "")
        for nom in sys.argv[6].split(","):
            t0 = time.time()
            video, hoja = ciclo(fig, est, det, 7, nom)
            base = Path(ruta).with_name(f"{Path(ruta).stem}-{nom}-{est}")
            base.with_suffix(".mp4").write_bytes(video); hoja.save(base.with_suffix(".png"))
            print(f"{base}.mp4 en {time.time() - t0:.1f} s", flush=True)
    elif len(sys.argv) > 2 and sys.argv[1] == "--prueba":
        prueba(*sys.argv[2:])
    else:
        atender(precargar="--ligero" not in sys.argv)
