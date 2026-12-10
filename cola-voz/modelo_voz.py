"""Guarda el modelo afinado de un alumno en ~185 MB en lugar de 785 MB, y lo rearma para convertir audios.

El afinado de Seed-VC (300 pasos) mueve los pesos menos de un 6 %: se guarda solo la diferencia con el modelo base,
en int8 con una escala por fila. El error que eso mete es ~1 % de la diferencia (~0,06 % del peso), inaudible.

Carpeta de un modelo:  delta.pt (diferencia + tensores sueltos), config.yml (el de su entrenamiento),
                       ref.wav (12 s de su voz, la referencia para convertir) y meta.json.
"""
import json
import os
from pathlib import Path

CANTAR = Path(os.environ.get("CANTAR_DIR", Path.home() / "Downloads/pandora/addons/laboratorio-voz/cantar"))
BASE_NOMBRE = "DiT_seed_v2_uvit_whisper_base_f0_44k_bigvgan_pruned_ft_ema_v2.pth"
VERSION = 1


def ruta_base():
    return next((CANTAR / "hf" / "hub" / "models--Plachta--Seed-VC").rglob(BASE_NOMBRE))


def _base():
    import torch
    net = torch.load(str(ruta_base()), map_location="cpu", weights_only=False)["net"]
    return {k: {n.removeprefix("module."): t for n, t in v.items()} for k, v in net.items()}


def comprimir(ft_model, carpeta, config, ref, meta=None):
    """ft_model: el ft_model.pth de train.py. Escribe la carpeta del modelo y devuelve su tamaño en bytes."""
    import shutil
    import torch
    carpeta = Path(carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    base = _base()
    ft = torch.load(str(ft_model), map_location="cpu", weights_only=False)["net"]
    q, s, completos, iguales = {}, {}, {}, []
    for k, tensores in ft.items():
        for n, t in tensores.items():
            clave = f"{k}/{n}"
            b = base.get(k, {}).get(n)
            if b is None or not t.is_floating_point() or b.shape != t.shape:
                completos[clave] = t.clone()
                continue
            d = (t.float() - b.float())
            if not d.any():
                iguales.append(clave)
                continue
            d2 = d.reshape(d.shape[0], -1) if d.dim() > 1 else d.reshape(1, -1)
            esc = d2.abs().amax(1, keepdim=True).clamp(min=1e-12) / 127
            q[clave] = torch.round(d2 / esc).to(torch.int8)
            s[clave] = esc.float()
    formas = {c: list(ft[c.split("/", 1)[0]][c.split("/", 1)[1]].shape) for c in q}
    tmp = carpeta / "delta.pt.tmp"
    torch.save({"version": VERSION, "base": BASE_NOMBRE, "q": q, "s": s, "formas": formas, "completos": completos,
                "iguales": iguales, "claves": {k: list(v.keys()) for k, v in ft.items()}}, str(tmp))
    tmp.replace(carpeta / "delta.pt")
    shutil.copyfile(config, carpeta / "config.yml")
    shutil.copyfile(ref, carpeta / "ref.wav")
    (carpeta / "meta.json").write_text(json.dumps({"version": VERSION, **(meta or {})}, ensure_ascii=False))
    return sum(p.stat().st_size for p in carpeta.iterdir())


def rearmar(carpeta, destino):
    """Escribe en destino un ft_model.pth que inference.py lee como cualquier otro."""
    import torch
    d = torch.load(str(Path(carpeta) / "delta.pt"), map_location="cpu", weights_only=True)
    if d.get("version") != VERSION or d.get("base") != BASE_NOMBRE:
        raise RuntimeError("modelo guardado con otra versión")
    base = _base()
    net = {}
    for k, nombres in d["claves"].items():
        net[k] = {}
        for n in nombres:
            c = f"{k}/{n}"
            if c in d["completos"]:
                net[k][n] = d["completos"][c]
            elif c in d["q"]:
                b = base[k][n]
                delta = (d["q"][c].float() * d["s"][c]).reshape(d["formas"][c])
                net[k][n] = (b.float() + delta).to(b.dtype)
            else:
                net[k][n] = base[k][n].clone()
    torch.save({"net": net}, str(destino))
    return destino
