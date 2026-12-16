"""Entrena tu voz (10-12-2026): afina Seed-VC con las muestras de un alumno y prueba el resultado.

Corre con el Python del modo Cantar del Laboratorio de voz (cantar/.venv: PyTorch + Seed-VC parchado para Mac):
  python entrenar.py --muestras DIR --salida DIR --nombre alumno-xxxx [--pasos 300] [--guardar]

1. Prepara: pasa cada muestra a 44,1 kHz mono, quita los silencios largos, aparta 12 s de voz como referencia (no entran
   al entrenamiento) y corta el resto en trozos de ~10 s. Pide al menos 45 s de voz.
2. Entrena: seed-vc/train.py con el modelo de voz cantada con F0 (el mismo de «mi-voz», 06-12-2026), en CPU porque
   el retroceso falla en MPS con torch 2.5.
3. Prueba: una frase de una voz nativa (narradora o profesor, la de tono más cercano) convertida a la voz del alumno
   sin entrenar (modelo general + su referencia) y con su modelo; mide el parecido con CAM++ (coseno de huellas de voz).
4. Escribe en --salida: tuya.m4a, fuente.m4a, antes.m4a, despues.m4a y resultado.json. Con --modelo DIR guarda el
   modelo comprimido (~185 MB, modelo_voz.py) para convertir otros audios después (convertir.py); la prueba «después»
   ya usa ese modelo rearmado, así que si se guardó mal se nota aquí. Borra la corrida de 785 MB salvo con --guardar.
Protocolo por stdout: «FASE <nombre>», «AVANCE <0..1>», «ERROR <mensaje para el alumno>», «LISTO».
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

CANTAR = Path(os.environ.get("CANTAR_DIR", Path.home() / "Downloads/pandora/addons/laboratorio-voz/cantar"))
SEED = CANTAR / "seed-vc"
FUENTES = Path(os.environ.get("COLA_VOCES_ES", Path.home() / "Downloads/cola-voz/voces-es"))
CONFIG = "configs/presets/config_dit_mel_seed_uvit_whisper_base_f0_44k.yml"
FFMPEG = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
SR = 44100
MIN_VOZ = 45.0
MAX_VOZ = 600.0
REF_S = 12.0
TROZO_S = 10.0
os.environ["HF_HOME"] = str(CANTAR / "hf")
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")


class ParaAlumno(Exception):
    """Error que se le muestra tal cual al alumno."""


def dice(*partes):
    print(*partes, flush=True)


def ffmpeg(*args):
    r = subprocess.run([FFMPEG, "-v", "error", "-y", *args], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[-300:] or "ffmpeg falló")


def lee(ruta, sr=SR):
    import numpy as np
    r = subprocess.run([FFMPEG, "-v", "error", "-i", str(ruta), "-t", "1800", "-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "pipe:1"],
                       capture_output=True)
    if r.returncode != 0 or not r.stdout:
        return None
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def solo_voz(a, sr=SR):
    """Tramos con voz (RMS en ventanas de 20 ms); los silencios de más de 0,3 s se acortan a 0,15 s."""
    import numpy as np
    v = int(sr * 0.02)
    n = len(a) // v
    if n < 10:
        return np.zeros(0, dtype=np.float32)
    rms = np.sqrt(np.mean(a[: n * v].reshape(n, v) ** 2, axis=1))
    umbral = max(0.006, float(np.percentile(rms, 30)) * 1.6)
    voz = rms > umbral
    # Dilata 100 ms para no comerse los bordes de las palabras.
    k = 5
    voz = np.convolve(voz.astype(int), np.ones(2 * k + 1, dtype=int), mode="same") > 0
    partes, silencio = [], 0
    for i in range(n):
        if voz[i]:
            partes.append(a[i * v:(i + 1) * v]); silencio = 0
        else:
            silencio += 1
            if silencio <= 7:
                partes.append(a[i * v:(i + 1) * v])
    return np.concatenate(partes) if partes else np.zeros(0, dtype=np.float32)


def normaliza(a):
    import numpy as np
    pico = float(np.abs(a).max()) if len(a) else 0.0
    return a * min(4.0, 0.9 / pico) if pico > 0 else a


def huella(modelo, a, sr):
    """Huella de voz CAM++ (la misma que usa Seed-VC para el estilo) de un audio float32."""
    import torch
    import torchaudio
    w = torch.from_numpy(a).float().unsqueeze(0)
    if sr != 16000:
        w = torchaudio.functional.resample(w, sr, 16000)
    f = torchaudio.compliance.kaldi.fbank(w, num_mel_bins=80, dither=0, sample_frequency=16000)
    f = f - f.mean(dim=0, keepdim=True)
    with torch.no_grad():
        e = modelo(f.unsqueeze(0))[0]
    return e / e.norm()


def campplus():
    import torch
    sys.path.insert(0, str(SEED))
    from modules.campplus.DTDNN import CAMPPlus
    ck = next((CANTAR / "hf" / "hub" / "models--funasr--campplus").rglob("campplus_cn_common.bin"))
    m = CAMPPlus(feat_dim=80, embedding_size=192)
    m.load_state_dict(torch.load(str(ck), map_location="cpu"))
    return m.eval()


def tono_medio(a, sr=SR):
    """Mediana de F0 en Hz (pyin sobre 20 s como mucho), o 0 si no la encuentra."""
    import numpy as np
    import librosa
    x = librosa.resample(a[: sr * 20], orig_sr=sr, target_sr=16000)
    f0, voiced, _ = librosa.pyin(x, fmin=65, fmax=400, sr=16000, frame_length=1024)
    f0 = f0[voiced & ~np.isnan(f0)] if f0 is not None else []
    return float(np.median(f0)) if len(f0) else 0.0


def prepara(muestras, trabajo):
    import numpy as np
    import soundfile as sf
    trozos_voz, leidas = [], 0
    archivos = sorted(p for p in Path(muestras).iterdir() if p.is_file())
    for i, p in enumerate(archivos):
        a = lee(p)
        dice(f"AVANCE {0.5 * (i + 1) / len(archivos):.3f}")
        if a is None or len(a) < SR:
            continue
        leidas += 1
        v = solo_voz(a)
        if len(v):
            trozos_voz.append(normaliza(v))
    if not leidas:
        raise ParaAlumno("No pude leer ninguna de tus muestras. Súbelas como mp3, m4a o wav.")
    voz = np.concatenate(trozos_voz) if trozos_voz else np.zeros(0, dtype=np.float32)
    total = len(voz) / SR
    if total < MIN_VOZ:
        raise ParaAlumno(f"Encontré {round(total)} s de voz en tus muestras (sin contar silencios). "
                         "Necesito al menos 1 minuto; lo ideal son 3 a 5. Agrega más grabaciones y vuelve a enviarla.")
    voz = voz[: int(MAX_VOZ * SR)]
    total = len(voz) / SR
    # La referencia sale del medio, no del principio (donde la gente suele dudar o probar el micrófono).
    medio = len(voz) // 2
    ref = voz[medio - int(REF_S * SR / 2): medio + int(REF_S * SR / 2)]
    resto = np.concatenate([voz[: medio - int(REF_S * SR / 2)], voz[medio + int(REF_S * SR / 2):]])
    datos = trabajo / "datos"
    datos.mkdir()
    n = 0
    paso = int(TROZO_S * SR)
    for i in range(0, len(resto), paso):
        t = resto[i:i + paso]
        if len(t) < 3 * SR:
            continue
        sf.write(str(datos / f"t{n:03d}.wav"), t, SR, subtype="PCM_16")
        n += 1
    sf.write(str(trabajo / "ref.wav"), ref, SR, subtype="PCM_16")
    dice("AVANCE 1")
    return {"voz_s": round(total, 1), "clips": n, "ref": trabajo / "ref.wav", "datos": datos, "voz": resto}


def entrena(datos, nombre, pasos):
    ck = next((CANTAR / "hf" / "hub" / "models--Plachta--Seed-VC").rglob("DiT_seed_v2_uvit_whisper_base_f0_44k_bigvgan_pruned_ft_ema_v2.pth"))
    run = SEED / "runs" / nombre
    shutil.rmtree(run, ignore_errors=True)
    env = {**os.environ, "SEEDVC_DEVICE": "cpu"}
    cmd = [sys.executable, "train.py", "--config", CONFIG, "--pretrained-ckpt", str(ck), "--dataset-dir", str(datos),
           "--run-name", nombre, "--batch-size", "2", "--max-steps", str(pasos), "--max-epochs", "1000",
           "--save-every", "100000", "--num-workers", "0"]
    p = subprocess.Popen(cmd, cwd=SEED, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    cola = []
    for linea in p.stdout:
        linea = linea.rstrip()
        m = re.search(r"\bstep (\d+), loss", linea)
        if m:
            dice(f"AVANCE {min(1.0, int(m.group(1)) / pasos):.3f}")
        if "Warning" not in linea and "warn(" not in linea:
            cola = (cola + [linea])[-12:]
    if p.wait() != 0 or not (run / "ft_model.pth").exists():
        raise RuntimeError("train.py falló: " + " | ".join(cola[-4:])[-500:])
    return run


def convierte(fuente, ref, trabajo, etiqueta, ck=None, cfg=None, pasos=30):
    import torch
    out = trabajo / f"conv-{etiqueta}"
    out.mkdir()
    cmd = [sys.executable, "inference.py", "--source", str(fuente), "--target", str(ref), "--output", str(out),
           "--diffusion-steps", str(pasos), "--length-adjust", "1.0", "--inference-cfg-rate", "0.7",
           "--f0-condition", "True", "--auto-f0-adjust", "True", "--semi-tone-shift", "0",
           "--fp16", "True" if torch.backends.mps.is_available() else "False"]
    if ck:
        cmd += ["--checkpoint", str(ck), "--config", str(cfg)]
    r = subprocess.run(cmd, cwd=SEED, capture_output=True, text=True)
    wavs = sorted(out.glob("*.wav"))
    if r.returncode != 0 or not wavs:
        raise RuntimeError(f"inference {etiqueta}: " + (r.stdout + r.stderr).strip()[-400:])
    return wavs[-1]


def m4a(origen, destino):
    ffmpeg("-i", str(origen), "-ac", "1", "-ar", "44100", "-af", "loudnorm=I=-18:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "96k",
           "-movflags", "+faststart", str(destino))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--muestras", required=True)
    ap.add_argument("--salida", required=True)
    ap.add_argument("--nombre", required=True)
    ap.add_argument("--pasos", type=int, default=int(os.environ.get("ENTRENO_PASOS", 300)))
    ap.add_argument("--guardar", action="store_true", help="conserva la corrida en seed-vc/runs/<nombre> (785 MB)")
    ap.add_argument("--modelo", help="carpeta donde guardar el modelo comprimido para convertir otros audios")
    a = ap.parse_args()
    nombre = re.sub(r"[^a-zA-Z0-9_-]", "", a.nombre)[:40] or "alumno"
    salida = Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    run = None
    modelo_mb = 0
    with tempfile.TemporaryDirectory(prefix="entreno-") as t:
        trabajo = Path(t)
        dice("FASE preparando")
        prep = prepara(a.muestras, trabajo)
        t1 = time.time()
        dice("FASE entrenando")
        dice("AVANCE 0")
        try:
            run = entrena(prep["datos"], nombre, a.pasos)
            t2 = time.time()
            dice("FASE probando")
            dice("AVANCE 0.05")
            import numpy as np
            import soundfile as sf
            ref_audio, _ = sf.read(str(prep["ref"]), dtype="float32")
            tono = tono_medio(ref_audio)
            fuente_id = "narradora" if tono >= 165 else "profesor"
            fuente = FUENTES / f"{fuente_id}.wav"
            if not fuente.exists():
                raise RuntimeError(f"falta la voz de prueba {fuente}")
            cfg = sorted(run.glob("*.yml"))[0]
            ck = run / "ft_model.pth"
            if a.modelo:
                import modelo_voz
                modelo_mb = round(modelo_voz.comprimir(ck, a.modelo, cfg, prep["ref"], {"tono_hz": round(tono), "pasos": a.pasos,
                                                       "voz_s": prep["voz_s"]}) / 1e6)
                ck = modelo_voz.rearmar(a.modelo, trabajo / "rearmado.pth")
            dice("AVANCE 0.15")
            antes = convierte(fuente, prep["ref"], trabajo, "antes")
            dice("AVANCE 0.5")
            despues = convierte(fuente, prep["ref"], trabajo, "despues", ck, cfg)
            dice("AVANCE 0.85")
            # Parecido: huella de cada audio contra la huella media de los trozos de entrenamiento del alumno.
            cam = campplus()
            voz = prep["voz"]
            paso = max(1, len(voz) // 8)
            h = [huella(cam, voz[i:i + 10 * SR], SR) for i in range(0, len(voz), paso)[:8] if len(voz) - i >= SR]
            yo = sum(h) / len(h)
            yo = yo / yo.norm()
            sim = {}
            for k, ruta in (("antes", antes), ("despues", despues), ("fuente", fuente)):
                x, sr = sf.read(str(ruta), dtype="float32", always_2d=True)
                sim[k] = round(float((huella(cam, x.mean(axis=1), sr) * yo).sum()), 3)
            for k, ruta in (("tuya", prep["ref"]), ("fuente", fuente), ("antes", antes), ("despues", despues)):
                m4a(ruta, salida / f"{k}.m4a")
        finally:
            if run and not a.guardar:
                shutil.rmtree(run, ignore_errors=True)
    aviso = ""
    if prep["voz_s"] < 120:
        aviso = "Entrenaste con menos de 2 minutos de voz: con 3 a 5 minutos el modelo se parece más."
    (salida / "resultado.json").write_text(json.dumps({
        "similitud": sim, "voz_s": prep["voz_s"], "clips": prep["clips"], "pasos": a.pasos, "tono_hz": round(tono),
        "fuente_voz": {"narradora": "Narradora", "profesor": "Profesor"}[fuente_id], "aviso": aviso, "modelo_mb": modelo_mb,
        "segundos": {"preparar": round(t1 - t0), "entrenar": round(t2 - t1), "probar": round(time.time() - t2)},
    }, ensure_ascii=False))
    dice("LISTO")


if __name__ == "__main__":
    try:
        main()
    except ParaAlumno as e:
        dice("ERROR", str(e))
        sys.exit(2)
    except Exception as e:  # noqa: BLE001
        import traceback
        traceback.print_exc(file=sys.stderr)
        dice("FALLO", str(e)[:400])
        sys.exit(1)
