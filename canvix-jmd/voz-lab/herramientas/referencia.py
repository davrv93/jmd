"""Audio de REFERENCIA (solo prueba): mismas frases normalizadas, fonemas reales de espeak-ng (piper-phonemize-cross)
y la misma voz en onnxruntime de Python. Mismo pico (0,9) y mismo silencio entre frases que piper-trabajador.mjs.
Uso: python -I referencia.py frases-normalizadas.json voz1[,voz2…] carpeta_salida"""
import json, sys, wave, unicodedata
import numpy as np
import piper_phonemize as pp
from piper import PiperVoice
from piper.config import SynthesisConfig
from piper.phonemize_espeak import _merge_known_vowel_clusters
frases = json.load(open(sys.argv[1]))
for voz in sys.argv[2].split(','):
    v = PiperVoice.load(f'modelos/{voz}.onnx')
    sr = v.config.sample_rate
    for f in frases:
        partes = []
        for s in pp.phonemize_espeak(f['normal'], 'es-419'):
            fon = list(unicodedata.normalize('NFD', ''.join(s)))
            if v.config.vowel_clusters:
                fon = _merge_known_vowel_clusters(fon, v.config.vowel_clusters)
            a = v.phoneme_ids_to_audio(v.phonemes_to_ids(fon), SynthesisConfig())
            a = a if not isinstance(a, tuple) else a[0]
            m = np.max(np.abs(a))
            partes.append(a / m * 0.9 if m > 1e-8 else a)
        sil = np.zeros(int(0.22 * sr), dtype=np.float32)
        audio = np.concatenate(sum([[p, sil] for p in partes], [])[:-1])
        import os; os.makedirs(f'{sys.argv[3]}/{voz}', exist_ok=True)
        with wave.open(f"{sys.argv[3]}/{voz}/{f['nombre']}.wav", 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes((np.clip(audio, -1, 1) * 32767).astype(np.int16).tobytes())
    print('ok', voz)
