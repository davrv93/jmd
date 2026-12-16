"""«Descargar mi voz» (16-12-2026): arma el zip con la voz entrenada de un alumno.

  python paquete.py --modelo DIR --salida mi-voz.zip --nombre "Ana Pérez"

Dentro del zip:
  LEEME.txt                 qué es cada cosa y cómo usarla
  referencia.wav            12 s de su voz (la misma que usa su modelo) + referencia.txt con lo que dice: sirve para
                            clonar la voz en cualquier programa que pida «audio de referencia + su texto»
  seed-vc/delta.pt          su modelo de Seed-VC, guardado como diferencia con el modelo base (175 MB en vez de 785)
  seed-vc/config.yml        la configuración con la que se entrenó
  seed-vc/meta.json         tono medio, pasos, segundos de voz
  seed-vc/rearmar.py        rearma ft_model.pth a partir del modelo base público (Plachta/Seed-VC en Hugging Face)
Protocolo por stdout: «AVANCE <0..1>», «ERROR <mensaje para el alumno>», «LISTO <bytes>».
"""
import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

WHISPER = shutil.which("whisper-cli") or "/opt/homebrew/bin/whisper-cli"
WHISPER_MODELO = next((m for m in (Path.home() / "Downloads/cola-voz/whisper/ggml-small.bin",
                        Path.home() / ".cache/hyperframes/whisper/models/ggml-small.bin") if m.exists()), Path("/nada"))
FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"

REARMAR = r'''"""Rearma el modelo de Seed-VC de tu voz (ft_model.pth) a partir del modelo base público.

  pip install torch huggingface_hub
  python rearmar.py                      # baja el modelo base (~785 MB) la primera vez y escribe ft_model.pth
  python rearmar.py --base RUTA.pth      # si ya tienes el modelo base

Después, con Seed-VC (https://github.com/Plachta/Seed-VC):
  python inference.py --source audio_de_otra_persona.wav --target ../referencia.wav --output salida \
     --checkpoint ft_model.pth --config config.yml --f0-condition True --auto-f0-adjust True --diffusion-steps 30
"""
import argparse
from pathlib import Path

import torch

BASE = "DiT_seed_v2_uvit_whisper_base_f0_44k_bigvgan_pruned_ft_ema_v2.pth"


def main():
    aqui = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", help="ruta al modelo base " + BASE)
    ap.add_argument("--salida", default=str(aqui / "ft_model.pth"))
    a = ap.parse_args()
    ruta = a.base
    if not ruta:
        from huggingface_hub import hf_hub_download
        ruta = hf_hub_download("Plachta/Seed-VC", BASE)
    base = torch.load(ruta, map_location="cpu", weights_only=False)["net"]
    base = {k: {n.removeprefix("module."): t for n, t in v.items()} for k, v in base.items()}
    d = torch.load(str(aqui / "delta.pt"), map_location="cpu", weights_only=True)
    if d.get("base") != BASE:
        raise SystemExit("Este modelo se entrenó sobre otro modelo base: " + str(d.get("base")))
    net = {}
    for k, nombres in d["claves"].items():
        net[k] = {}
        for n in nombres:
            c = f"{k}/{n}"
            if c in d["completos"]:
                net[k][n] = d["completos"][c]
            elif c in d["q"]:
                b = base[k][n]
                net[k][n] = (b.float() + (d["q"][c].float() * d["s"][c]).reshape(d["formas"][c])).to(b.dtype)
            else:
                net[k][n] = base[k][n].clone()
    torch.save({"net": net}, a.salida)
    print("Listo:", a.salida)


if __name__ == "__main__":
    main()
'''

LEEME = """La voz de {nombre} · JMD Learning (jmd-learn.online/cola-voz)
Entrenada el {fecha} con {voz_s} s de voz y {pasos} pasos de Seed-VC.

QUÉ HAY AQUÍ

1. referencia.wav y referencia.txt
   12 segundos de tu voz y lo que dices en ellos. Es lo que piden los programas que clonan una voz «al vuelo»
   (Qwen3-TTS en modo clonar, F5-TTS, el Laboratorio de voz de JMD, etc.): les das este audio y su texto, y dicen
   lo que tú escribas con tu voz.

2. seed-vc/  — tu modelo entrenado
   Convierte el audio de otra persona (hablando o cantando) a tu voz, conservando su ritmo y entonación.
   Va guardado como la diferencia con el modelo base público para que pese 175 MB en vez de 785 MB.
   Para usarlo:
     cd seed-vc
     pip install torch huggingface_hub
     python rearmar.py          (baja el modelo base de Hugging Face y escribe ft_model.pth)
   y luego, dentro de Seed-VC (github.com/Plachta/Seed-VC):
     python inference.py --source otro_audio.wav --target ../referencia.wav --output salida \\
        --checkpoint ruta/a/ft_model.pth --config ruta/a/config.yml \\
        --f0-condition True --auto-f0-adjust True --diffusion-steps 30
   Funciona en Windows, Mac y Linux; con GPU va mucho más rápido.

ÚSALA CON RESPONSABILIDAD
Es tu voz: no la compartas con quien pueda usarla para hacerse pasar por ti, y no la uses para imitar a nadie más.
"""


def dice(*p):
    print(*p, flush=True)


def transcribir(ref, tmp):
    if not (Path(WHISPER).exists() and WHISPER_MODELO.exists()):
        return ""
    w = tmp / "ref16.wav"
    subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(ref), "-ar", "16000", "-ac", "1", str(w)], check=True)
    r = subprocess.run([WHISPER, "-m", str(WHISPER_MODELO), "-l", "es", "-nt", "-np", "-f", str(w)], capture_output=True, text=True)
    return " ".join(r.stdout.split()) if r.returncode == 0 else ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--modelo", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--nombre", default="alumno")
    a = ap.parse_args()
    m = Path(a.modelo)
    if not (m / "delta.pt").exists():
        dice("ERROR Tu modelo ya no está guardado en la laptop del instructor.")
        sys.exit(2)
    meta = {}
    try:
        meta = json.loads((m / "meta.json").read_text())
    except Exception:  # noqa: BLE001
        pass
    dice("AVANCE 0.05")
    with tempfile.TemporaryDirectory(prefix="paquete-") as t:
        texto = transcribir(m / "ref.wav", Path(t))
    dice("AVANCE 0.3")
    fecha = time.strftime("%d-%m-%Y", time.localtime((m / "delta.pt").stat().st_mtime))
    salida = Path(a.salida)
    tmp = salida.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("LEEME.txt", LEEME.format(nombre=a.nombre, fecha=fecha, voz_s=round(meta.get("voz_s") or 0),
                                             pasos=meta.get("pasos") or 300))
        z.write(m / "ref.wav", "referencia.wav")
        z.writestr("referencia.txt", (texto or "(no se pudo transcribir: escucha el audio y escribe lo que dice)") + "\n")
        z.write(m / "config.yml", "seed-vc/config.yml")
        z.write(m / "meta.json", "seed-vc/meta.json")
        z.writestr("seed-vc/rearmar.py", REARMAR)
        dice("AVANCE 0.4")
        z.write(m / "delta.pt", "seed-vc/delta.pt", compress_type=zipfile.ZIP_STORED)   # int8: comprimirlo no gana nada
    tmp.replace(salida)
    dice("AVANCE 1")
    dice(f"LISTO {salida.stat().st_size}")


if __name__ == "__main__":
    main()
