"""Seed-VC residente (16-12-2026): deja los modelos cargados para que cada conversión corta tarde segundos, no minutos.

convertir.py lanza inference.py en cada encargo y pierde ~80 s cargando whisper, RMVPE, CAM++, BigVGAN y el DiT. Con
textos de 10 s eso es casi todo el tiempo. Este proceso los carga una vez y, al cambiar de voz, solo rearma el DiT del
alumno (modelo_voz.rearmar). Lo arranca entrenador.mjs y le habla por stdin/stdout, un encargo por línea:

  entrada:  {"modelo": DIR, "fuente": WAV, "salida": M4A, "pasos": 20, "max": 30}
  salida:   «OK {"dur": s, "segundos": s}»  o  «ERROR <mensaje para el alumno>»  o  «FALLO <detalle>»

Corre con el Python del modo Cantar, igual que convertir.py.
"""
import argparse
import json
import os
import sys
import tempfile
import time
import traceback
from pathlib import Path

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
import entrenar as E  # noqa: E402  (fija HF_HOME, HF_HUB_OFFLINE y el retroceso de MPS)
import modelo_voz  # noqa: E402

os.chdir(E.SEED)
sys.path.insert(0, str(E.SEED))
import inference as I  # noqa: E402
import yaml  # noqa: E402
from modules.commons import build_model, load_checkpoint, recursive_munch  # noqa: E402

BASE = argparse.Namespace(f0_condition=True, checkpoint=None, config=None, fp16=I.torch.backends.mps.is_available())
comunes = None          # (semantic_fn, f0_fn, vocoder_fn, campplus, to_mel, mel_fn_args) del modelo general
actual = {"dir": None, "dit": None}
TMP = Path(tempfile.mkdtemp(prefix="vc-residente-"))


def dit(ck, cfg):
    """Solo el DiT (lo único que cambia de una voz a otra), como lo arma inference.load_models."""
    config = yaml.safe_load(open(cfg, "r"))
    p = recursive_munch(config["model_params"])
    p.dit_type = "DiT"
    m = build_model(p, stage="DiT")
    m, _, _, _ = load_checkpoint(m, None, str(ck), load_only_params=True, ignore_modules=[], is_distributed=False)
    for k in m:
        m[k].eval()
        m[k].to(I.device)
    m.cfm.estimator.setup_caches(max_batch_size=1, max_seq_length=8192)
    return m


def vocoder_mps(nombre, nucleo=80, ctx=16, hop=512):
    """BigVGAN en la GPU por trozos de mel. MPS no acepta una salida de más de 65 536 muestras («Output channels >
    65536»), por eso inference.py lo deja en CPU (~4 s por segundo de audio). Con trozos de 80 + 16 de contexto a cada
    lado la salida es idéntica (error relativo < 1e-4, medido el 16-12-2026) y va unas 4 veces más rápido."""
    from modules.bigvgan import bigvgan
    m = bigvgan.BigVGAN.from_pretrained(nombre, use_cuda_kernel=False)
    m.remove_weight_norm()
    m = m.eval().to(I.device)

    def fn(x):
        T = x.shape[-1]
        partes = []
        for i in range(0, T, nucleo):
            a, b = max(0, i - ctx), min(T, i + nucleo + ctx)
            y = m(x[..., a:b].to(I.device)).float().cpu()[0, 0]
            partes.append(y[(i - a) * hop:(i - a) * hop + (min(i + nucleo, T) - i) * hop])
        return I.torch.cat(partes)[None, None]
    return fn


def modelos(carpeta):
    global comunes
    if comunes is None:
        t = I.load_models(BASE)
        comunes = list(t[1:])
        if str(I.device).startswith("mps"):
            cfg = yaml.safe_load(open(Path(E.SEED) / E.CONFIG, "r"))
            comunes[2] = vocoder_mps(cfg["model_params"]["vocoder"]["name"])
        comunes = tuple(comunes)
    if actual["dir"] != carpeta:
        actual["dit"] = None
        if I.torch.backends.mps.is_available():
            I.torch.mps.empty_cache()
        ck = modelo_voz.rearmar(carpeta, TMP / "modelo.pth")
        actual["dit"] = dit(ck, Path(carpeta) / "config.yml")
        actual["dir"] = carpeta
        ck.unlink(missing_ok=True)
    return (actual["dit"], *comunes)


def convertir(d):
    import numpy as np
    import soundfile as sf
    carpeta = str(Path(d["modelo"]))
    if not (Path(carpeta) / "delta.pt").exists():
        raise E.ParaAlumno("Ese modelo de voz ya no está guardado en la laptop del instructor.")
    t0 = time.time()
    audio = E.lee(d["fuente"])
    if audio is None or len(audio) < E.SR // 2:
        raise E.ParaAlumno("No pude leer el audio a convertir.")
    audio = audio[: int(float(d.get("max", 30)) * E.SR)]
    if float(np.sqrt(np.mean(audio ** 2))) < 0.002:
        raise E.ParaAlumno("El audio está en silencio.")
    trabajo = Path(tempfile.mkdtemp(dir=TMP))
    try:
        fuente = trabajo / "fuente.wav"
        sf.write(str(fuente), E.normaliza(audio), E.SR, subtype="PCM_16")
        cargados = modelos(carpeta)
        I.load_models = lambda _args: cargados      # inference.main llama a load_models: le damos los ya cargados
        args = argparse.Namespace(source=str(fuente), target=str(Path(carpeta) / "ref.wav"), output=str(trabajo / "out"),
                                  diffusion_steps=int(d.get("pasos", 20)), length_adjust=1.0, inference_cfg_rate=0.7,
                                  f0_condition=True, auto_f0_adjust=True, semi_tone_shift=0, checkpoint=None, config=None,
                                  fp16=BASE.fp16)
        I.main(args)
        wav = sorted((trabajo / "out").glob("*.wav"))[-1]
        salida = Path(d["salida"])
        salida.parent.mkdir(parents=True, exist_ok=True)
        E.m4a(wav, salida)
    finally:
        import shutil
        shutil.rmtree(trabajo, ignore_errors=True)
    return {"dur": round(len(audio) / E.SR, 1), "segundos": round(time.time() - t0, 1)}


def principal():
    print("LISTO-PROCESO", flush=True)
    for linea in sys.stdin:
        if not linea.strip():
            continue
        try:
            r = convertir(json.loads(linea))
            print("OK " + json.dumps(r), flush=True)
        except E.ParaAlumno as e:
            print("ERROR " + str(e).replace("\n", " "), flush=True)
        except Exception as e:  # noqa: BLE001
            traceback.print_exc(file=sys.stderr)
            print("FALLO " + str(e).replace("\n", " ")[:400], flush=True)


if __name__ == "__main__":
    principal()
