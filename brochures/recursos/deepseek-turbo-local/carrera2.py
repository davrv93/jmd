"""Interleaved, fair version: both servers loaded, requests alternate base/ngram (never concurrent), 4 rounds.
Round 0 is warm-up. Saves every round with real token arrival times."""
import json, subprocess, sys, time, urllib.request, statistics
from pathlib import Path
exec(open("carrera.py").read().split("out = {}")[0])
cfg = {"base": (18126, []), "ngram": (18127, ["--spec-type", "ngram-simple", "--spec-draft-n-max", "16"])}
procs = [subprocess.Popen(["llama-server", "-m", str(M), "--host", "127.0.0.1", "--port", str(port), "-c", "8192", "-ngl", "99", *x],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for port, x in cfg.values()]
for port, _ in cfg.values():
    for _ in range(120):
        try: urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2); break
        except Exception: time.sleep(1)
def stream(port):
    body = json.dumps({"prompt": PROMPT, "n_predict": 600, "temperature": 0, "stream": True, "cache_prompt": False}).encode()
    ev, t0, timings = [], None, None
    with urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/completion", body, {"Content-Type": "application/json"}), timeout=600) as r:
        for raw in r:
            l = raw.decode().strip()
            if not l.startswith("data:"): continue
            d = json.loads(l[5:]); now = time.perf_counter()
            if d.get("content"):
                t0 = t0 or now; ev.append([round(now - t0, 4), d["content"]])
            if d.get("stop"): timings = d["timings"]
    return {"eventos": ev, "timings": timings, "texto": "".join(c for _, c in ev)}
rounds = []
for k in range(4):
    rnd = {}
    for name in (("base", "ngram") if k % 2 == 0 else ("ngram", "base")):
        rnd[name] = stream(cfg[name][0])
    print(k, {n: round(v["timings"]["predicted_per_second"], 1) for n, v in rnd.items()}, "misma salida:", rnd["base"]["texto"] == rnd["ngram"]["texto"], flush=True)
    rounds.append(rnd)
for p in procs: p.terminate()
meas = rounds[1:]
ratios = [r["ngram"]["timings"]["predicted_per_second"] / r["base"]["timings"]["predicted_per_second"] for r in meas]
med = sorted(range(len(meas)), key=lambda i: ratios[i])[len(meas) // 2]
print("aceleración por ronda:", [round(x, 2) for x in ratios], "mediana ronda", med + 1)
Path("carrera.json").write_text(json.dumps({"rondas": rounds, "elegida": med + 1, "aceleraciones": ratios}, ensure_ascii=False))
