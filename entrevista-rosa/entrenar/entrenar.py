# Entrena el clasificador de preguntas de «Entrevista a Rosa» (fastText supervisado) y lo exporta a web/modelo.bin.
#
# CÓMO REENTRENAR / AGREGAR EJEMPLOS
#   1. Agrega frases a la lista de su etiqueta en datos.py (EJ["porque"], EJ["solucion"]…) o a una plantilla.
#      Si una pregunta real salió mal clasificada, agrégala tal cual la dijo el alumno.
#   2. ./entrenar.sh   (crea el venv si falta, genera datos, entrena, mide, exporta web/modelo.bin y comprueba que
#      web/clasificador.js da lo mismo que Python en todo el held-out y el conjunto realista).
#   3. Despliega con ../desplegar.sh (el modelo va embebido en el binario de Go).
#   No metas en realista.py frases que también estén en datos.py: realista.py es el examen honesto.
#
# Formato de web/modelo.bin: "FTJS" + uint32 LE largo del encabezado + encabezado JSON (UTF-8) {dim, minn, maxn,
# wordNgrams, bucket, nwords, labels, words, quant, umbral} + matriz de entrada ((nwords+bucket) × dim; por fila un
# float32 de escala y dim int8) + matriz de salida (nlabels × dim, float32). Todo little-endian.
import json
import os
import struct
import sys
import time

import fasttext
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from datos import ETIQUETAS, generar, normalizar  # noqa: E402
from realista import REALISTA  # noqa: E402

AQUI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(AQUI, "..", "web")
TMP = os.environ.get("TMPDIR_FT", "/tmp")
PARAMS = dict(lr=0.2, epoch=80, wordNgrams=2, minn=3, maxn=5, dim=32, bucket=20000, loss="softmax", thread=1,
              seed=7, minCount=1)


def escribir(ruta, filas):
    with open(ruta, "w") as f:
        for lab, t in filas:
            f.write(f"__label__{lab} {normalizar(t)}\n")


def metricas(modelo, filas):
    y, yp, ps = [], [], []
    for lab, t in filas:
        l, p = modelo.predict(normalizar(t), k=1)
        y.append(lab); yp.append(l[0].replace("__label__", "")); ps.append(float(p[0]))
    acc = sum(a == b for a, b in zip(y, yp)) / len(y)
    f1s = {}
    for lab in ETIQUETAS:
        tp = sum(a == lab and b == lab for a, b in zip(y, yp))
        fp = sum(a != lab and b == lab for a, b in zip(y, yp))
        fn = sum(a == lab and b != lab for a, b in zip(y, yp))
        pr = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        f1s[lab] = 2 * pr * rc / (pr + rc) if pr + rc else 0.0
    return acc, sum(f1s.values()) / len(f1s), f1s, y, yp, ps


def elegir_umbral(y, yp, ps, meta=0.93):
    mejor = 0.0
    for u in [i / 100 for i in range(0, 96)]:
        acept = [(a == b) for a, b, p in zip(y, yp, ps) if p >= u]
        if acept and sum(acept) / len(acept) >= meta:
            return u
        mejor = u
    return mejor


GRUPOS = {"porque": "repregunta", "sentimiento": "repregunta", "despues": "repregunta",
          "trabajo": "tema", "citas": "tema", "salud": "tema", "familia": "tema", "datos": "tema",
          "saludo": "social", "despedida": "social"}


def grueso(l):
    return GRUPOS.get(l, l)


def validacion_cruzada(grupos, k=5, seed=11):
    """5 pliegues por grupo (las variantes de una frase van juntas), estratificado por etiqueta. Cada frase base se
    evalúa una vez con un modelo que no la vio (ni a sus variantes). Devuelve [(esperado, texto)], predicciones, probs."""
    import random
    rnd = random.Random(seed)
    por = {}
    for g in grupos:
        por.setdefault(g[0], []).append(g)
    pliegue = []
    for lab, gs in por.items():
        rnd.shuffle(gs)
        for i, g in enumerate(gs):
            pliegue.append((i % k, g))
    filas, yp, ps = [], [], []
    ruta = os.path.join(TMP, "rosa-cv.txt")
    for f in range(k):
        tr = [(g[0], t) for (i, g) in pliegue if i != f for t in g[1]]
        vistos = {normalizar(t) for _, t in tr}
        te = []
        for (i, g) in pliegue:
            if i != f:
                continue
            for j, t in enumerate(g[1][:2]):
                n = normalizar(t)
                if n and n not in vistos:
                    vistos.add(n)
                    te.append((g[0], t, j == 0))
        escribir(ruta, tr)
        m = fasttext.train_supervised(input=ruta, verbose=0, **PARAMS)
        for lab, t, limpio in te:
            l, p = m.predict(normalizar(t), k=1)
            filas.append((lab, t)); yp.append(l[0].replace("__label__", "")); ps.append(float(p[0]))
            LIMPIOS.append(limpio)
    return filas, yp, ps


LIMPIOS = []  # por cada fila de la CV: True si es la frase escrita a mano, False si es su variante con ruido


def f1_macro(y, yp):
    f1s = {}
    for lab in ETIQUETAS:
        tp = sum(a == lab and b == lab for a, b in zip(y, yp))
        fp = sum(a != lab and b == lab for a, b in zip(y, yp))
        fn = sum(a == lab and b != lab for a, b in zip(y, yp))
        pr = tp / (tp + fp) if tp + fp else 0.0
        rc = tp / (tp + fn) if tp + fn else 0.0
        f1s[lab] = 2 * pr * rc / (pr + rc) if pr + rc else 0.0
    return sum(f1s.values()) / len(f1s), f1s


def main():
    grupos = generar()
    t0 = time.time()
    cv, ycv_p, pcv = validacion_cruzada(grupos)
    ycv = [l for l, _ in cv]
    acc = sum(a == b for a, b in zip(ycv, ycv_p)) / len(ycv)
    f1, f1s = f1_macro(ycv, ycv_p)
    acc_g = sum(grueso(a) == grueso(b) for a, b in zip(ycv, ycv_p)) / len(ycv)
    for nombre, quiero in (("limpias", True), ("con ruido", False)):
        yy = [a for a, l in zip(ycv, LIMPIOS) if l == quiero]
        pp = [b for b, l in zip(ycv_p, LIMPIOS) if l == quiero]
        print(f"  CV {nombre}: n={len(yy)} accuracy {sum(a == b for a, b in zip(yy, pp))/len(yy):.3f} macro-F1 {f1_macro(yy, pp)[0]:.3f}")
    # modelo final: todos los datos generados (realista.py nunca se usa para entrenar)
    tr = [(g[0], t) for g in grupos for t in g[1]]
    reales = {normalizar(t) for _, t in REALISTA}
    fuga = sorted({normalizar(t) for _, t in tr} & reales)
    if fuga:  # frases canónicas que también están en el entrenamiento: no cuentan para el examen honesto
        print(f"realista: {len(fuga)} frases idénticas a alguna del entrenamiento quedan fuera de la medición: {fuga}")
    REAL = [(l, t) for l, t in REALISTA if normalizar(t) not in set(fuga)]
    ruta_tr = os.path.join(TMP, "rosa-tr.txt")
    escribir(ruta_tr, tr)
    m = fasttext.train_supervised(input=ruta_tr, verbose=0, **PARAMS)
    acc_r, f1_r, f1s_r, yr, ypr, psr = metricas(m, REAL)
    acc_rg = sum(grueso(a) == grueso(b) for a, b in zip(yr, ypr)) / len(yr)
    print(f"entrenamiento final: {len(tr)} ejemplos; validación cruzada 5 pliegues por grupo: {len(cv)}; realista {len(REAL)} de {len(REALISTA)} ({time.time()-t0:.1f} s)")
    print(f"held-out (CV): accuracy {acc:.3f}  macro-F1 {f1:.3f}  · accuracy por grupo de acto {acc_g:.3f}")
    print(f"realista:      accuracy {acc_r:.3f}  macro-F1 {f1_r:.3f}  · accuracy por grupo de acto {acc_rg:.3f}")
    print("F1 por etiqueta (held-out CV / realista):")
    for lab in ETIQUETAS:
        print(f"  {lab:12s} {f1s[lab]:.2f} / {f1s_r[lab]:.2f}")
    errs = [(a, b, t) for (a, t), b in zip(REAL, ypr) if a != b]
    if errs:
        print("errores en realista:")
        for a, b, t in errs:
            print(f"  {a} → {b}: {t}")
    print("curva del umbral (held-out CV: % al respaldo, precisión aceptada, precisión por grupo | realista: idem):")
    for u in (0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9):
        a1 = [(a == b, grueso(a) == grueso(b)) for a, b, p in zip(ycv, ycv_p, pcv) if p >= u]
        a2 = [(a == b, grueso(a) == grueso(b)) for a, b, p in zip(yr, ypr, psr) if p >= u]
        print(f"  {u:.1f}: {1-len(a1)/len(pcv):5.1%} {sum(x for x, _ in a1)/max(1,len(a1)):.3f} {sum(x for _, x in a1)/max(1,len(a1)):.3f}"
              f" | {1-len(a2)/len(psr):5.1%} {sum(x for x, _ in a2)/max(1,len(a2)):.3f} {sum(x for _, x in a2)/max(1,len(a2)):.3f}")
    # umbral: el más bajo con el que, en el held-out (CV), ≥ 90 % de los turnos aceptados caen en el acto correcto
    # (confundir «porque» con «sentimiento» no cambia lo que hace Rosa; confundir «cerrada» con «abierta», sí).
    # El held-out CV trae ruido artificial (dobles errores de tipeo, muletillas); en el conjunto realista ese mismo
    # umbral da ~100 % de precisión aceptada. Subirlo manda más turnos a DeepSeek (más lento).
    umbral = 0.9
    for u in [i / 100 for i in range(20, 91)]:
        acept = [grueso(a) == grueso(b) for a, b, p in zip(ycv, ycv_p, pcv) if p >= u]
        if acept and sum(acept) / len(acept) >= 0.90:
            umbral = u
            break
    bajo_te = sum(p < umbral for p in pcv) / len(pcv)
    bajo_r = sum(p < umbral for p in psr) / len(psr)
    print(f"umbral {umbral:.2f}: al respaldo held-out {bajo_te:.1%}, realista {bajo_r:.1%}")
    te = cv
    y, yp, ps = ycv, ycv_p, pcv

    # exportar
    words = m.get_words()
    labels = [l.replace("__label__", "") for l in m.get_labels()]
    A = m.get_input_matrix().astype(np.float32)
    B = m.get_output_matrix().astype(np.float32)
    nwords = len(words)
    assert A.shape[0] == nwords + PARAMS["bucket"], (A.shape, nwords)
    escala = np.abs(A).max(axis=1) / 127.0
    escala[escala == 0] = 1e-12
    Q = np.clip(np.rint(A / escala[:, None]), -127, 127).astype(np.int8)
    enc = json.dumps({"dim": PARAMS["dim"], "minn": PARAMS["minn"], "maxn": PARAMS["maxn"],
                      "wordNgrams": PARAMS["wordNgrams"], "bucket": PARAMS["bucket"], "nwords": nwords,
                      "labels": labels, "words": words, "quant": "int8", "umbral": umbral},
                     ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    partes = [b"FTJS", struct.pack("<I", len(enc)), enc]
    filas = bytearray()
    for i in range(A.shape[0]):
        filas += struct.pack("<f", float(escala[i])) + Q[i].tobytes()
    partes.append(bytes(filas))
    partes.append(B.astype("<f4").tobytes())
    salida = os.environ.get("SALIDA") or os.path.join(WEB, "modelo.bin")
    with open(salida, "wb") as f:
        f.write(b"".join(partes))
    print(f"modelo.bin: {os.path.getsize(salida)/1024:.0f} KB ({nwords} palabras, {len(labels)} etiquetas)")

    # predicciones de Python para la paridad con JS
    casos = []
    for conj, filas_ in (("cv-visto-por-el-final", te), ("realista", REALISTA)):
        for lab, t in filas_:
            ls, pps = m.predict(normalizar(t), k=-1)
            casos.append({"conj": conj, "esperado": lab, "texto": t, "norm": normalizar(t),
                          "py": [[l.replace("__label__", ""), float(p)] for l, p in zip(ls, pps)]})
    with open(os.path.join(TMP, "rosa-paridad.json"), "w") as f:
        json.dump({"umbral": umbral, "casos": casos}, f, ensure_ascii=False)
    with open(os.path.join(AQUI, "metricas.json"), "w") as f:
        json.dump({"heldout_cv": {"n": len(te), "accuracy": round(acc, 4), "macro_f1": round(f1, 4), "accuracy_acto": round(acc_g, 4), "respaldo": round(bajo_te, 4)},
                   "realista": {"n": len(REAL), "accuracy": round(acc_r, 4), "macro_f1": round(f1_r, 4), "accuracy_acto": round(acc_rg, 4), "respaldo": round(bajo_r, 4)},
                   "entrenamiento": len(tr), "umbral": umbral, "params": PARAMS}, f, indent=1)


if __name__ == "__main__":
    main()
