"""Oráculo de PRUEBA (nunca se distribuye): fonemas reales de espeak-ng (fork de rhasspy) vía
piper-phonemize-cross (GPL-3.0 por espeak-ng). Solo sirve para medir g2p-es.mjs.
Uso: python -I oraculo.py [voz=es-419] < frases.txt > salida.jsonl   (una línea JSON por frase)"""
import json, sys, unicodedata
import piper_phonemize as pp
voz = sys.argv[1] if len(sys.argv) > 1 else 'es-419'
for linea in sys.stdin:
    t = linea.rstrip('\n')
    if not t.strip():
        continue
    frases = pp.phonemize_espeak(t, voz)
    print(json.dumps({'texto': t, 'fonemas': [unicodedata.normalize('NFC', ''.join(s)) for s in frases]}, ensure_ascii=False))
