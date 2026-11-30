"""Record real token arrival times (stream) for base vs ngram-simple on one rewrite task, llama.cpp, greedy.
The answer is pre-filled past the reasoning (</think> + ```python) so the stream is the code itself."""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
M = Path.home() / "llm-models" / "DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf"
CODE = Path(sys.argv[1]).read_text()[:3500]
USER = f"Reescribe este archivo completo cambiando el nombre de la función `sampling_probs` por `sampling_probs_v2` en todas partes. Devuelve solo el código.\n\n```python\n{CODE}\n```"
PROMPT = f"<｜begin▁of▁sentence｜><｜User｜>{USER}<｜Assistant｜><think>\n\n</think>\n\n```python\n"
out = {}
for name, extra in {"base": [], "ngram": ["--spec-type", "ngram-simple", "--spec-draft-n-max", "16"]}.items():
    p = subprocess.Popen(["llama-server", "-m", str(M), "--host", "127.0.0.1", "--port", "18124", "-c", "8192", "-ngl", "99", *extra],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(120):
        try: urllib.request.urlopen("http://127.0.0.1:18124/health", timeout=2); break
        except Exception: time.sleep(1)
    runs = []
    for rep in range(3):                      # rep 0 warms up; keep the median of reps 1-2 by tok/s
        body = json.dumps({"prompt": PROMPT, "n_predict": 600, "temperature": 0, "stream": True, "cache_prompt": False}).encode()
        req = urllib.request.Request("http://127.0.0.1:18124/completion", body, {"Content-Type": "application/json"})
        ev, t0, timings = [], None, None
        with urllib.request.urlopen(req, timeout=600) as r:
            for raw in r:
                line = raw.decode().strip()
                if not line.startswith("data:"): continue
                d = json.loads(line[5:])
                now = time.perf_counter()
                if d.get("content"):
                    t0 = t0 or now
                    ev.append([round(now - t0, 4), d["content"]])
                if d.get("stop"): timings = d.get("timings")
        runs.append({"eventos": ev, "timings": timings, "texto": "".join(c for _, c in ev)})
        print(name, rep, round(timings["predicted_per_second"], 1), "tok/s", len(ev), "eventos", flush=True)
    p.terminate(); p.wait()
    out[name] = runs
same = out["base"][1]["texto"] == out["ngram"][1]["texto"]
print("misma salida base vs ngram:", same)
Path("carrera.json").write_text(json.dumps({"misma_salida": same, **out}, ensure_ascii=False))
