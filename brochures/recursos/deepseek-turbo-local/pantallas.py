"""Tres pantallas 1600×900 para el brochure y el video de DeepSeek Turbo Local, hechas SOLO con datos medidos:
  carrera.json      flujo real de tokens (llama.cpp, base vs ngram-simple, ronda mediana de 3, misma salida)
  resultados.jsonl  bench.py: chat con razonamiento, 700 tokens, base / ngram-simple / borrador 1.5B
  el log de entrenamiento LoRA y las cifras del dataset (construir_dataset.py)
Uso: python3 pantallas.py  ->  pantallas.html ; luego node capturar-pantallas.mjs
"""
import html, json, re
from pathlib import Path
AQUI = Path(__file__).parent
d = json.load(open(AQUI / "carrera.json"))
r = d["rondas"][d["elegida"]]
fin = r["ngram"]["eventos"][-1][0]                       # segundos que tardó n-gramas en terminar
def hasta(ev, t): return "".join(c for s, c in ev if s <= t)
base_txt, ng_txt = hasta(r["base"]["eventos"], fin), r["ngram"]["texto"]
tb, tn = r["base"]["timings"]["predicted_per_second"], r["ngram"]["timings"]["predicted_per_second"]
nb = sum(1 for s, _ in r["base"]["eventos"] if s <= fin)
fmt = lambda x: f"{x:.0f}"
bench = [json.loads(l) for l in open(AQUI / "resultados.jsonl")]
tps = {(b["config"], b["prompt"]): b["tok_s"] for b in bench}
log = Path.home() / "Downloads/deepseek-turbo-local/logs/entrenar-pjg-r1q3-v1.log"
lineas_log = [re.sub(r"\x1b\[[0-9;]*m", "", l.rstrip()) for l in open(log)]
lineas_log = [l for l in lineas_log if re.match(r"^(Trainable|\s+iter|\s+\d+\s)", l)]

def codigo(txt, n=34):
    ls = txt.split("\n")[:n]
    return "\n".join(html.escape(l[:74]) for l in ls)

CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{background:#888;font-family:-apple-system,"Helvetica Neue",Arial,sans-serif}
.p{width:1600px;height:900px;position:relative;overflow:hidden;background:#0f1330;color:#eef0ff;margin-bottom:20px;padding:46px 56px}
h1{font-size:44px;font-weight:800;letter-spacing:-.01em}
.sub{font-size:22px;color:#aab0dd;margin-top:8px}
.mono{font-family:Menlo,"SF Mono",monospace}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:26px}
.panel{background:#070a1f;border-radius:16px;border:2px solid #2a3170;height:640px;overflow:hidden;position:relative}
.panel.rapido{border-color:#e2b84a}
.cab{display:flex;justify-content:space-between;align-items:baseline;padding:16px 22px;background:#161b45}
.cab b{font-size:26px}.cab span{font-size:34px;font-weight:800}
.rapido .cab span{color:#e2b84a}
pre{font-size:13.5px;line-height:1.38;color:#c9d0ff;padding:14px 22px;white-space:pre}
.cursor{display:inline-block;width:9px;height:17px;background:#e2b84a;vertical-align:-3px}
.pie{position:absolute;left:56px;right:56px;bottom:26px;font-size:19px;color:#aab0dd}
.barras{margin-top:44px;display:grid;grid-template-columns:1fr 1fr;gap:40px}
.grupo h2{font-size:34px;margin-bottom:22px}
.fila{display:grid;grid-template-columns:210px 1fr 90px;align-items:center;gap:14px;margin:22px 0;font-size:27px}
.barra{height:58px;border-radius:8px;background:#5a49d6}
.barra.oro{background:#e2b84a}.barra.gris{background:#4a4f78}
.fila b{font-size:36px;text-align:right}
.term{background:#070a1f;border-radius:14px;border:2px solid #2a3170;padding:24px 30px;font-size:24px;line-height:1.6;color:#c9d0ff;margin-top:40px;white-space:pre-wrap}
.term .c{color:#e2b84a}.term .k{color:#8f86ff}
.nota{position:absolute;left:56px;right:56px;bottom:34px;font-size:23px;color:#aab0dd}
"""
p1 = f"""<section class="p" id="carrera">
<h1>Mismo modelo, misma respuesta, otra velocidad</h1>
<div class="sub">Reescribir un archivo de 600 tokens · DeepSeek-R1-Distill-Qwen 7B · llama.cpp · lo que salió en los primeros {str(round(fin, 1)).replace('.', ',')} s</div>
<div class="dos">
 <div class="panel"><div class="cab"><b>Sin acelerar</b><span>{fmt(tb)} tok/s</span></div><pre class="mono">{codigo(base_txt)}<i class="cursor"></i></pre></div>
 <div class="panel rapido"><div class="cab"><b>Con n-gramas</b><span>{fmt(tn)} tok/s</span></div><pre class="mono">{codigo(ng_txt)}</pre></div>
</div>
<div class="pie">Medido en Mac M4 Pro, en alternancia (ronda mediana de 3). A los {str(round(fin, 1)).replace('.', ',')} s, n-gramas terminó los 600 tokens y la base iba en {nb}. La salida final es idéntica.</div>
</section>"""
def fila(nombre, v, mx, cls=""):
    return f'<div class="fila"><span>{nombre}</span><div class="barra {cls}" style="width:{v / mx * 100:.1f}%"></div><b>{v:.0f}</b></div>'
mx = max(tps.values())
p2 = f"""<section class="p" id="medicion">
<h1>Se mide, no se supone</h1>
<div class="sub">Tokens por segundo, razonamiento incluido · 700 tokens por corrida · DeepSeek 7B en llama.cpp · Mac M4 Pro</div>
<div class="barras">
 <div class="grupo"><h2>Reescribir código</h2>{fila("Sin acelerar", tps[("base", 0)], mx, "gris")}{fila("Con n-gramas", tps[("ngram-simple", 0)], mx, "oro")}{fila("Borrador 1,5B", tps[("draft-1.5B", 0)], mx)}</div>
 <div class="grupo"><h2>Explicar con texto libre</h2>{fila("Sin acelerar", tps[("base", 2)], mx, "gris")}{fila("Con n-gramas", tps[("ngram-simple", 2)], mx, "oro")}{fila("Borrador 1,5B", tps[("draft-1.5B", 2)], mx)}</div>
</div>
<div class="term mono"><span class="k">Windows</span>  <span class="c">winget install llama.cpp</span><br/><span class="k">Mac/Win</span>  <span class="c">llama-server -m deepseek-7b.gguf --spec-type ngram-simple --spec-draft-n-max 16</span></div>
<div class="nota">Los n-gramas ganan cuando la respuesta repite lo que ya está en la conversación (código que se edita). El modelo borrador, en este equipo, frena.</div>
</section>"""
p3 = f"""<section class="p" id="entrenamiento">
<h1>Entrena el modelo con tu propio historial de git</h1>
<div class="sub">Cada commit es un ejemplo: el requerimiento y el código de antes → el cambio que hiciste tú</div>
<div class="term mono" style="font-size:25px;margin-top:30px"><span class="k">$</span> python construir_dataset.py --repo tu-proyecto<br/>875 commits leídos · 224 ejemplos útiles · 1 descartado por parecer un secreto<br/>train 189 · valid 10 · test 25 (los 25 más nuevos, que el modelo no ve)<br/><br/><span class="k">$</span> python entrenar.py --nombre mi-adaptador   <span class="c"># LoRA, Mac M4 Pro, 5,9 GB de RAM</span><br/>{chr(10).join(html.escape(l) for l in lineas_log)}
</div>
<div class="nota">Después se compara con el modelo sin entrenar sobre los 25 commits nuevos: ¿los cambios aplican, compilan y se parecen a los tuyos? · En Windows: Unsloth con GPU NVIDIA o Google Colab.</div>
</section>"""
(AQUI / "pantallas.html").write_text(f"<!doctype html><html lang='es'><head><meta charset='utf-8'><style>{CSS}</style></head><body>{p1}{p2}{p3}</body></html>", encoding="utf-8")
print("ok", fin, tb, tn, nb)
