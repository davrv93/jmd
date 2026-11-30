"""llama.cpp speculative check (same binary family as Windows builds): baseline vs ngram-simple vs draft 1.5B.
Greedy (temperature 0), 3 editing prompts, tok/s from the server's own timings."""
import json, subprocess, sys, time, urllib.request
from pathlib import Path
M = Path.home() / "llm-models"
TARGET, DRAFT = M / "DeepSeek-R1-Distill-Qwen-7B-Q4_K_M.gguf", M / "DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf"
CODE = Path(sys.argv[1]).read_text()[:3500]
PROMPTS = [f"Reescribe este archivo completo cambiando el nombre de la función `{n}` por `{n}_v2` en todas partes. Devuelve solo el código.\n\n```python\n{CODE}\n```" for n in ("sampling_probs", "speculative_sample")]
PROMPTS.append("Explica en 5 pasos cómo funciona la decodificación especulativa.")
CONFIGS = {"base": [], "ngram-simple": ["--spec-type", "ngram-simple", "--spec-draft-n-max", "16"],
           "draft-1.5B": ["-md", str(DRAFT), "--spec-type", "draft-simple", "--spec-draft-n-max", "8"]}
out = []
for name, extra in CONFIGS.items():
    p = subprocess.Popen(["llama-server", "-m", str(TARGET), "--host", "127.0.0.1", "--port", "18123", "-c", "8192", "-ngl", "99", *extra],
                         stdout=subprocess.DEVNULL, stderr=open(f"server-{name}.log", "w"))
    for _ in range(120):
        try:
            urllib.request.urlopen("http://127.0.0.1:18123/health", timeout=2); break
        except Exception:
            time.sleep(1)
    for i, pr in enumerate(PROMPTS):
        body = json.dumps({"messages": [{"role": "user", "content": pr}], "max_tokens": 700, "temperature": 0, "seed": 1}).encode()
        r = json.load(urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:18123/v1/chat/completions", body, {"Content-Type": "application/json"}), timeout=900))
        t = r.get("timings", {})
        row = {"config": name, "prompt": i, "n": t.get("predicted_n"), "tok_s": round(t.get("predicted_per_second", 0), 1),
               "draft_n": t.get("draft_n"), "draft_accepted": t.get("draft_n_accepted")}
        out.append(row); print(json.dumps(row), flush=True)
    p.terminate(); p.wait()
Path("resultados.jsonl").write_text("\n".join(json.dumps(r) for r in out) + "\n")
