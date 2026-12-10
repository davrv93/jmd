"""Lectura larga con una voz clonada (cola de voz · «Lee con tu voz», 09-12-2026).

Recibe por stdin un JSON {texto, idioma, referencia (WAV en base64), referencia_texto, salida} y:
  1. normaliza el texto para que el modelo lo lea bien (números a palabras, letras sueltas por su nombre, rayas de diálogo);
  2. lo corta en tramos cortos (el 1.7B Base clona mejor de a 1–3 frases);
  3. genera cada tramo con el Laboratorio de voz (127.0.0.1:18820, modo «clonar»), lo transcribe con whisper y lo rehace
     hasta 3 veces si no dice lo que debía (se queda con la toma más fiel);
  4. une los tramos con pausas hechas del propio ruido de fondo de la toma y fundidos de 12 ms (nunca ceros digitales:
     se oyen como «estática» al cortar);
  5. normaliza el volumen y lo guarda en m4a.
Imprime «AVANCE i n» por tramo y al final «LISTO <segundos>». Corre con el Python del Laboratorio (numpy + soundfile).
"""
import base64
import difflib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.request

import numpy as np
import soundfile as sf

LAB = os.environ.get("LAB_URL", "http://127.0.0.1:18820").rstrip("/")
FFMPEG = shutil.which("ffmpeg") or os.path.expanduser("~/Downloads/cola-voz/bin/ffmpeg")
WHISPER = shutil.which("whisper-cli") or "/opt/homebrew/bin/whisper-cli"
WHISPER_MODELO = os.path.expanduser("~/.cache/hyperframes/whisper/models/ggml-small.bin")
MAX_TRAMO = 240
INTENTOS = 3
FIEL = 0.86          # parecido mínimo (palabras) entre lo pedido y lo que oye whisper para aceptar la toma

# ---------- texto ----------
UNI = "cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve".split()
DEC = {3: "treinta", 4: "cuarenta", 5: "cincuenta", 6: "sesenta", 7: "setenta", 8: "ochenta", 9: "noventa"}
CEN = {1: "ciento", 2: "doscientos", 3: "trescientos", 4: "cuatrocientos", 5: "quinientos", 6: "seiscientos", 7: "setecientos", 8: "ochocientos", 9: "novecientos"}


def numero(n):
    if n < 30:
        return UNI[n]
    if n < 100:
        d, u = divmod(n, 10)
        return DEC[d] + ("" if u == 0 else " y " + UNI[u])
    if n == 100:
        return "cien"
    if n < 1000:
        c, r = divmod(n, 100)
        return CEN[c] + ("" if r == 0 else " " + numero(r))
    if n < 1_000_000:
        m, r = divmod(n, 1000)
        pre = "mil" if m == 1 else numero(m).replace("uno", "un") + " mil"
        return pre + ("" if r == 0 else " " + numero(r))
    mi, r = divmod(n, 1_000_000)
    pre = "un millón" if mi == 1 else numero(mi).replace("uno", "un") + " millones"
    return pre + ("" if r == 0 else " " + numero(r))


LETRA = {"A": "a", "B": "be", "C": "ce", "D": "de", "E": "e", "F": "efe", "G": "ge", "H": "hache", "I": "i", "J": "jota",
         "K": "ka", "L": "ele", "M": "eme", "N": "ene", "Ñ": "eñe", "O": "o", "P": "pe", "Q": "cu", "R": "erre", "S": "ese",
         "T": "te", "U": "u", "V": "uve", "W": "uve doble", "X": "equis", "Y": "ye", "Z": "zeta"}


def normalizar(texto, idioma):
    t = texto.replace("\r", "")
    t = re.sub(r"^\s*[—–-]\s*", "", t, flags=re.M)               # raya de diálogo al inicio
    t = re.sub(r"\s[—–]\s?", ", ", t)                            # raya de inciso
    t = t.replace("«", "").replace("»", "").replace("“", "").replace("”", "")
    if idioma == "es":
        # Letras sueltas en una lista («A, E, I») o nombradas («el camino B»): por su nombre. «A veces» no se toca.
        t = re.sub(r"(?:(?<=, )|(?<=\bcamino )|(?<=\bletra )|(?<=: ))([A-ZÑ])(?![\wáéíóúñ])", lambda m: LETRA[m.group(1)], t)
        # Enteros sueltos a palabras. Las horas (7:45), los soles (S/ 2,50) y los decimales los arregla el Laboratorio.
        t = re.sub(r"(?<![\d:/,.])(?<!S/ )(?<!S/)\b(\d{1,9})\b(?![:,.]\d)(?!\s?%)(?!\s?°)", lambda m: numero(int(m.group(1))), t)
    return t


def tramos(texto):
    """Lista de (tramo, pausa_después_en_s). Párrafos → frases → tramos de hasta MAX_TRAMO caracteres."""
    out = []
    parrafos = [p.strip() for p in re.split(r"\n\s*\n|\n", texto) if p.strip()]
    for pi, p in enumerate(parrafos):
        frases = [f.strip() for f in re.split(r"(?<=[.!?…])\s+(?=[¿¡A-ZÁÉÍÓÚÑ\"«(])", p) if f.strip()]
        actual = ""
        for f in frases:
            if len(f) > MAX_TRAMO:                                 # frase muy larga: por comas
                partes = re.split(r"(?<=[,;:])\s+", f)
            else:
                partes = [f]
            for parte in partes:
                if actual and len(actual) + 1 + len(parte) > MAX_TRAMO:
                    out.append([actual, 0.38])
                    actual = parte
                else:
                    actual = (actual + " " + parte).strip()
        if actual:
            out.append([actual, 0.38])
        if out:
            out[-1][1] = 0.75 if pi < len(parrafos) - 1 else 0.0  # entre párrafos, más aire
    return [(t, p) for t, p in out]


def palabras(s, idioma):
    if idioma == "es":
        # whisper escribe las letras dichas como mayúsculas («BCDFGH», «A, E, I»): se comparan por su nombre
        s = re.sub(r"\b[A-ZÑ]{2,}\b", lambda m: " ".join(LETRA[c] for c in m.group(0)) if not re.search(r"[AEIOU]", m.group(0)) or len(m.group(0)) > 6 else m.group(0), s)
        s = re.sub(r"(?<![\wÁÉÍÓÚÑáéíóúñ])([A-ZÑ])(?=\s*[,.;:]|\s+y\s|$)", lambda m: LETRA[m.group(1)], s)
    s = unicodedata.normalize("NFKD", s.lower())
    s = "".join(c for c in s if not unicodedata.combining(c))
    if idioma == "es":
        s = re.sub(r"\d+", lambda m: numero(int(m.group(0))) if len(m.group(0)) < 10 else m.group(0), s)
        s = unicodedata.normalize("NFKD", s)
        s = "".join(c for c in s if not unicodedata.combining(c))
    tokens = re.findall(r"[a-zñ]+", s)
    if idioma == "es":   # una consonante suelta («J-K-L», «"t"») es una letra dicha: se compara por su nombre
        tokens = [LETRA[t.upper()] if len(t) == 1 and t not in "aeiouy" else t for t in tokens]
        tokens = [w for t in tokens for w in t.split()]
    return tokens


# ---------- Laboratorio ----------
def pedir(ruta, cuerpo, crudo=False):
    datos = json.dumps(cuerpo).encode()
    for _ in range(200):
        req = urllib.request.Request(LAB + ruta, data=datos, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                return (r.read(), dict(r.headers)) if crudo else json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(2)
                continue
            detalle = e.read()[:300].decode("utf8", "replace")
            raise RuntimeError(f"Laboratorio {e.code}: {detalle}")
    raise RuntimeError("El Laboratorio sigue ocupado.")


def oir(audio, sr, idioma):
    if not (os.path.exists(WHISPER) and os.path.exists(WHISPER_MODELO)):
        return None
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, "a.wav"), os.path.join(d, "b.wav")
        sf.write(a, audio, sr)
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", a, "-ar", "16000", "-ac", "1", b], check=True)
        r = subprocess.run([WHISPER, "-m", WHISPER_MODELO, "-l", idioma, "-f", b, "-nt", "-np"], capture_output=True, text=True, timeout=120)
        return r.stdout.strip()


def generar_tramo(t, idioma, ref, ref_texto):
    mejor = None
    for intento in range(INTENTOS):
        wav, cab = pedir("/api/generar", {"modo": "clonar", "idioma": idioma, "texto": t, "referencia": ref,
                                           "referencia_texto": ref_texto}, crudo=True)
        audio, sr = sf.read(io.BytesIO(wav), dtype="float32")
        if audio.ndim > 1:
            audio = audio.mean(axis=1)
        oido = oir(audio, sr, idioma)
        if oido is None:
            return audio, sr, 1.0
        parecido = difflib.SequenceMatcher(None, palabras(t, idioma), palabras(oido, idioma)).ratio()
        if mejor is None or parecido > mejor[2]:
            mejor = (audio, sr, parecido)
        if parecido >= FIEL:
            break
        print(f"REHACER {intento + 1} {parecido:.2f} «{oido[:80]}»", flush=True)
    return mejor


def generar_con_respaldo(t, idioma, ref, ref_texto):
    """Si tras los intentos el tramo sigue sin decir lo pedido (típico: listas largas, que el modelo corta), se parte por
    comas en trozos cortos, se genera cada uno y se unen con pausas breves."""
    audio, sr, parecido = generar_tramo(t, idioma, ref, ref_texto)
    if parecido >= 0.6 or t.count(",") < 2:
        return audio, sr, parecido
    piezas, actual = [], ""
    for p in re.split(r"(?<=[,:])\s+", t):
        if actual and len(actual) + len(p) > 50:
            piezas.append(actual)
            actual = p
        else:
            actual = (actual + " " + p).strip()
    if actual:
        piezas.append(actual)
    print(f"PARTIR {len(piezas)} «{t[:50]}»", flush=True)
    total, notas = None, []
    for pz in piezas:
        a, sr2, pc = generar_tramo(pz, idioma, ref, ref_texto)
        notas.append(pc)
        total = a if total is None else unir(unir(total, tono_de_sala(a, sr2, 0.18), sr2), a, sr2)
    nuevo = sum(notas) / len(notas)
    return (total, sr2, nuevo) if nuevo > parecido else (audio, sr, parecido)


# ---------- montaje ----------
def tono_de_sala(audio, sr, largo_s):
    """Relleno de pausa hecho con la ventana más quieta de la propia toma (sin ceros digitales)."""
    v = int(sr * 0.03)
    n = len(audio) // v
    if n < 3:
        return np.zeros(int(sr * largo_s), dtype=np.float32) + 1e-5
    rms = np.sqrt(np.mean(audio[: n * v].reshape(n, v) ** 2, axis=1))
    i = int(np.argmin(rms[1:-1])) + 1
    trozo = audio[i * v:(i + 1) * v].copy()
    trozo -= trozo.mean()
    if np.max(np.abs(trozo)) < 1e-5:                           # toma limpísima: ruido de sala muy bajo (-80 dBFS)
        trozo = (np.random.default_rng(7).standard_normal(v) * 1e-4).astype(np.float32)
    total = int(sr * largo_s)
    f = int(sr * 0.012)
    out = np.zeros(total + v, dtype=np.float32)
    pos = 0
    while pos < total:
        seg = trozo.copy()
        if pos:
            ramp = np.sin(np.linspace(0, np.pi / 2, f)) ** 2
            out[pos:pos + f] = out[pos:pos + f] * (1 - ramp) + seg[:f] * ramp
            out[pos + f:pos + v] = seg[f:]
        else:
            out[:v] = seg
        pos += v - f
    return out[:total]


def unir(a, b, sr):
    f = int(sr * 0.012)
    if len(a) < f or len(b) < f:
        return np.concatenate([a, b])
    t = np.linspace(0, np.pi / 2, f)
    medio = a[-f:] * np.cos(t) + b[:f] * np.sin(t)           # fundido de igual potencia
    return np.concatenate([a[:-f], medio, b[f:]])


def principal():
    d = json.load(sys.stdin)
    idioma = d.get("idioma", "es")
    lista = tramos(normalizar(d["texto"], idioma))
    total = None
    sr0 = None
    fieles = []
    print(f"AVANCE 0 {len(lista)}", flush=True)
    for i, (t, pausa) in enumerate(lista):
        audio, sr, parecido = generar_con_respaldo(t, idioma, d["referencia"], d["referencia_texto"])
        fieles.append(parecido)
        sr0 = sr0 or sr
        if sr != sr0:
            raise RuntimeError("frecuencias distintas entre tramos")
        total = audio if total is None else unir(total, audio, sr)
        if pausa:
            total = unir(total, tono_de_sala(audio, sr, pausa), sr)
        print(f"AVANCE {i + 1} {len(lista)}", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        w = os.path.join(tmp, "lectura.wav")
        sf.write(w, total, sr0)
        subprocess.run([FFMPEG, "-v", "error", "-y", "-i", w, "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-ac", "1",
                        "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", d["salida"]], check=True)
    print(f"FIDELIDAD {min(fieles):.2f} {sum(fieles) / len(fieles):.2f}", flush=True)
    print(f"LISTO {len(total) / sr0:.1f}", flush=True)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--texto":       # ver cómo queda el texto: python lectura.py --texto < archivo
        for t, p in tramos(normalizar(sys.stdin.read(), "es")):
            print(f"[{p:.2f}] {t}")
        sys.exit(0)
    principal()
