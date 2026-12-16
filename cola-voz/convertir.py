"""Convierte un audio a la voz de un alumno con el modelo que se le entrenó (entrenar.py --modelo).

  python convertir.py --modelo DIR --fuente ARCHIVO --salida voz.m4a [--max 60]

Toma hasta --max segundos del audio (habla o canto de cualquier persona), rearma el modelo del alumno
(modelo_voz.py) y corre la inferencia de Seed-VC con su referencia de 12 s. En la Mac la inferencia va por MPS,
así que puede correr mientras otra voz se entrena en la CPU.
Protocolo por stdout: «FASE convirtiendo», «AVANCE <0..1>», «ERROR <mensaje para el alumno>», «LISTO <segundos>».
"""
import argparse
import json
import sys
import tempfile
import time
from pathlib import Path

import entrenar as E  # mismas rutas, ffmpeg y entorno de Hugging Face
import modelo_voz


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--modelo", required=True)
    ap.add_argument("--fuente", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--max", type=float, default=60.0)
    ap.add_argument("--pasos", type=int, default=30, help="pasos de difusión de Seed-VC (15 = el doble de rápido)")
    a = ap.parse_args()
    modelo = Path(a.modelo)
    if not (modelo / "delta.pt").exists():
        raise E.ParaAlumno("Tu modelo ya no está guardado en la laptop del instructor. Pídele que lo revise.")
    t0 = time.time()
    E.dice("FASE convirtiendo")
    E.dice("AVANCE 0.02")
    audio = E.lee(a.fuente)
    if audio is None or len(audio) < E.SR:
        raise E.ParaAlumno("No pude leer ese audio, o dura menos de 1 segundo. Súbelo como mp3, m4a o wav.")
    import numpy as np
    import soundfile as sf
    original = len(audio) / E.SR
    audio = audio[: int(a.max * E.SR)]
    if float(np.sqrt(np.mean(audio ** 2))) < 0.002:
        raise E.ParaAlumno("Ese audio está en silencio: no hay voz que convertir.")
    with tempfile.TemporaryDirectory(prefix="convertir-") as t:
        trabajo = Path(t)
        fuente = trabajo / "fuente.wav"
        sf.write(str(fuente), E.normaliza(audio), E.SR, subtype="PCM_16")
        E.dice("AVANCE 0.1")
        ck = modelo_voz.rearmar(modelo, trabajo / "modelo.pth")
        E.dice("AVANCE 0.25")
        wav = E.convierte(fuente, modelo / "ref.wav", trabajo, "alumno", ck, modelo / "config.yml", a.pasos)
        E.dice("AVANCE 0.95")
        salida = Path(a.salida)
        salida.parent.mkdir(parents=True, exist_ok=True)
        E.m4a(wav, salida)
    dur = round(len(audio) / E.SR, 1)
    E.dice("LISTO " + json.dumps({"dur": dur, "recortado": original > dur + 0.5,
                                  "segundos": round(time.time() - t0)}))


if __name__ == "__main__":
    try:
        main()
    except E.ParaAlumno as e:
        E.dice("ERROR", str(e))
        sys.exit(2)
    except Exception as e:  # noqa: BLE001
        import traceback
        traceback.print_exc(file=sys.stderr)
        E.dice("FALLO", str(e)[:400])
        sys.exit(1)
