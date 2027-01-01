#!/usr/bin/env python3
"""Arma las escenas LIVE de las clases que salen de un guion.

  generar.py [--seco] [--salida <carpeta courses>] [<id> …]     sin ids: todas las de contenido/

Lee guiones/<id>.json (las láminas del caso y la explicación) y contenido/<id>.json (voto, pausas, ideas, juegos,
preguntas, práctica y cierre), los revisa y escribe courses/<curso>/live/<id>/NN-nombre/{escena.yaml,escena.html}
y clase.js + clase.css en live/_comun/. Solo toca carpetas que él mismo creó (llevan la marca MARCA).
"""
import json, re, shutil, sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
CURSOS = AQUI.parent.parent / "content/courses"
MARCA = "<!-- generado por lms/scripts/live-clases/generar.py: edita contenido/ o guiones/, no este archivo -->"
TIPOS = "presentador chat terminal codigo hoja tabla comparar barras pasos formula navegador flujo mapa3d capas3d pilas3d nube3d cola3d red3d arbol".split()
MALAS = re.compile(r"\bya pe\b|principiante|cerveza|\bvino\b|\bpisco\b|\bcerdo\b|chancho|tocino|jam[oó]n|marisco|camar[oó]n|ceviche|fantasma|esp[ií]ritu|bruj|demonio|zombi|suscr[ií]bete|\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)|\b\d{1,2}:\d\d [ap]\. ?m|Roncal|986 ?149|próxima sesión|sk-[A-Za-z0-9]{12}", re.I)


def ciclo(curso, id_):
    """Pasos del ciclo de la clase: [(id, fase)], leídos del frontmatter sin depender de PyYAML."""
    for f in (CURSOS / curso / "lessons").glob("*.md"):
        fm = f.read_text().split("\n---", 1)[0]
        if not re.search(rf"^id:\s*[\"']?{re.escape(id_)}[\"']?\s*$", fm, re.M): continue
        m = re.search(r"^cycle:\s*\n((?:[ \t-].*\n?|\n)*)", fm, re.M)
        if not m: return []
        out = []
        for b in re.split(r"^\s*- ", m[1], flags=re.M)[1:]:
            i, p = re.search(r"\bid:\s*[\"']?([\w-]+)", b), re.search(r"\bphase:\s*[\"']?(\w+)", b)
            if i and p: out.append((i[1], p[1]))
        return out
    raise SystemExit(f"{id_}: no encuentro la clase en {curso}/lessons")


def revisa(d, pasos):
    E = []; x = lambda ok, m: ok or E.append(m)
    largo = lambda s, n, q: x(0 < len(str(s or "").replace("*", "")) <= n, f"{q}: {len(str(s or ''))} caracteres (1 a {n}): «{str(s)[:50]}»")
    def preg(q, n, ops=(2, 4)):
        largo(q.get("pregunta"), 190, n); o = q.get("opciones", []); x(ops[0] <= len(o) <= ops[1], f"{n}: {len(o)} opciones")
        for y in o: largo(y if isinstance(y, str) else y.get("t"), 130, n + " opción")
        if "correcta" in q or n != "pulso": x(isinstance(q.get("correcta"), int) and 0 <= q["correcta"] < len(o), f"{n}: «correcta» fuera de rango")
        if n != "pulso": largo(q.get("explica"), 330, n + " explica")
    for k in ("titulo", "pregunta", "escenas", "corte", "llevas", "pulso", "piensa", "pausas", "ideas", "juegos", "preguntas", "practicas", "cierre"): x(k in d, f"falta «{k}»")
    if E: return E
    n = len(d["escenas"]); x(1 <= d["corte"] < n, f"corte={d['corte']} con {n} láminas")
    for i, e in enumerate(d["escenas"]): x(e["tipo"] in TIPOS, f"lámina {i}: tipo {e['tipo']}"); x(e.get("voz"), f"lámina {i}: sin voz")
    x(len(d["llevas"]) == 3, "«llevas» lleva 3"); [largo(y, 110, "llevas") for y in d["llevas"]]
    preg(d["pulso"], "pulso", (3, 4)); [largo(o.get("r") if isinstance(o, dict) else "", 210, "pulso: respuesta «r»") for o in d["pulso"]["opciones"]]
    preg(d["piensa"], "piensa", (3, 4)); largo(d["piensa"].get("contexto"), 330, "piensa contexto"); largo(d["piensa"].get("muro"), 150, "piensa muro")
    x(1 <= len(d["pausas"]) <= 3, "1 a 3 pausas")
    for q in d["pausas"]: preg(q, "pausa", (2, 3)); x(d["corte"] <= q.get("tras", -1) < n, f"pausa: tras={q.get('tras')} debe ir de corte ({d['corte']}) a {n - 1}")
    x(4 <= len(d["ideas"]) <= 6, "4 a 6 ideas")
    for y in d["ideas"]: largo(y["t"], 44, "idea"); largo(y["d"], 220, "idea d"); largo(y.get("caso"), 120, "idea caso")
    x(1 <= len(d["juegos"]) <= 2, "1 o 2 juegos")
    for j in d["juegos"]:
        largo(j.get("titulo"), 90, "juego"); t = j.get("tipo"); x(t in ("ordena", "clasifica", "caza", "calcula"), f"juego «{t}»")
        if t == "ordena": x(4 <= len(j["items"]) <= 7 and len(set(j["items"])) == len(j["items"]), "ordena: 4 a 7 pasos distintos"); [largo(y, 100, "ordena paso") for y in j["items"]]
        if t == "clasifica": x(2 <= len(j["grupos"]) <= 3 and 5 <= len(j["items"]) <= 9, "clasifica: 2-3 grupos y 5-9 cartas"); [(x(0 <= y["g"] < len(j["grupos"]), "clasifica: g fuera de rango"), largo(y["t"], 120, "carta"), largo(y.get("r"), 190, "carta r")) for y in j["items"]]
        if t == "caza": m = sum(bool(y.get("mal")) for y in j["lineas"]); x(1 <= m <= 4 and m < len(j["lineas"]) <= 10, "caza: 1-4 malas, máx. 10 líneas"); [x(not y.get("mal") or y.get("r"), "caza: la línea mala lleva «r»") for y in j["lineas"]]
        if t == "calcula": x(isinstance(j.get("respuesta"), (int, float)), "calcula: respuesta numérica"); largo(j.get("instruccion"), 330, "calcula instruccion"); largo(j.get("explica"), 330, "calcula explica")
    x(3 <= len(d["preguntas"]) <= 5, "3 a 5 preguntas"); [preg(q, "reto", (3, 4)) for q in d["preguntas"]]
    x(len({q["correcta"] for q in d["preguntas"] + d["pausas"] + [d["piensa"]]}) > 1, "la correcta cae siempre en la misma posición")
    x(d["practicas"], "falta una práctica")
    for p in d["practicas"]:
        largo(p.get("titulo"), 90, "práctica"); x(2 <= len(p["pasos"]) <= 6, "práctica: 2 a 6 pasos")
        for y in p["pasos"]: largo(y["t"], 100, "práctica paso")
    if d.get("simula"): revisa_simula(d["simula"], x, largo)
    c = d["cierre"]; largo(c.get("frase"), 80, "cierre frase"); x(2 <= len(c["puntos"]) <= 4, "cierre: 2 a 4 puntos"); largo(c.get("muro"), 150, "cierre muro")
    marca = list(d.get("marca", {}).values()) + [p["paso"] for p in d["practicas"] if p.get("paso")]
    x(sorted(marca) == sorted(i for i, _ in pasos), f"pasos del ciclo marcados {sorted(marca)} ≠ {sorted(i for i, _ in pasos)}")
    fa = {"caso": "experiencia", "piensa": "reflexion", "explica": "conceptualizacion", "ideas": "conceptualizacion", "juega": "experimentacion", "reto": "experimentacion", "cierre": "reflexion", "inicio": "experiencia"}
    for k, v in d.get("marca", {}).items(): x(k in fa, f"marca: «{k}» no es una escena"); x(dict(pasos).get(v) == fa.get(k), f"marca {k}={v}: el paso es de {dict(pasos).get(v)}")
    for m in MALAS.finditer(json.dumps(d, ensure_ascii=False)): E.append(f"texto que no va: «{m[0]}»")
    return E


def revisa_simula(s, x, largo):
    """Simulador: terminal (cmd y salida por paso) o n8n (nodos, conexiones y pasos). Ver GUIA.md."""
    largo(s.get("titulo"), 90, "simula"); largo(s.get("fuente"), 260, "simula fuente"); P = s.get("pasos", []); x(3 <= len(P) <= 14, f"simula: {len(P)} pasos (3 a 14)")
    x(any(p.get("predice") for p in P), "simula: al menos un paso con «predice»")
    so = lambda v: list(v.values()) if isinstance(v, dict) else [v]
    for i, p in enumerate(P):
        for v in so(p.get("haz")): largo(v, 230, f"simula paso {i} haz")
        for v in so(p.get("mira", "-")): largo(v, 330, f"simula paso {i} mira")
        q = p.get("predice")
        if q: largo(q.get("pregunta"), 150, f"simula paso {i} predice"); x(2 <= len(q["opciones"]) <= 3 and 0 <= q.get("correcta", -1) < len(q["opciones"]), f"simula paso {i}: predice lleva 2-3 opciones y «correcta»")
    if s.get("tipo") == "terminal":
        for i, p in enumerate(P):
            x(p.get("cmd"), f"simula paso {i}: falta cmd"); x(not isinstance(p.get("cmd"), dict) or set(p["cmd"]) == {"win", "mac", "linux"}, f"simula paso {i}: cmd por sistema lleva win, mac y linux")
            x(0 <= p.get("v", 0) < len(s.get("ventanas", [""])), f"simula paso {i}: ventana fuera de rango")
            for v in so(p.get("salida", "")): x(len(v.split("\n")) <= 32, f"simula paso {i}: salida de más de 32 líneas")
    elif s.get("tipo") == "n8n":
        N = {n["id"]: n for n in s["nodos"]}; E = {(e[0], e[1]) for e in s["conex"]}; x(all(a in N and b in N for a, b in E), "simula: conexión a un nodo que no existe")
        for i, p in enumerate(P):
            clase = [k for k in ("agrega", "conecta", "campo", "abre", "corre") if p.get(k)]; x(len(clase) == 1, f"simula paso {i}: una sola acción (agrega, conecta, campo, abre o corre), tiene {clase}")
            if p.get("agrega"): x(p["agrega"] in N and 2 <= len(p.get("opciones", [])) <= 4, f"simula paso {i}: agrega un nodo que exista, con 2-4 opciones (la primera es la correcta)")
            if p.get("conecta"): x(tuple(p["conecta"]) in E, f"simula paso {i}: esa conexión no está en conex")
            if p.get("campo"): f = next((f for f in N.get(p["nodo"], {}).get("campos", []) if f.get("id") == p["campo"]), {}); x(p.get("valor") in f.get("opciones", []) and f.get("inicio") != p.get("valor"), f"simula paso {i}: el valor va en opciones y es distinto de «inicio»")
            if p.get("corre"): x(all(y in N for y in p["corre"]), f"simula paso {i}: corre pasa por un nodo que no existe")
    else: x(False, f"simula: tipo «{s.get('tipo')}»")


def junta(id_):
    c = json.loads((AQUI / f"contenido/{id_}.json").read_text())
    if c.get("igual_a"): base, _ = junta(c["igual_a"]); return {**base, **c, "id": id_}, True
    g = json.loads((AQUI / f"guiones/{id_}.json").read_text()); S = g["escenas"]; por = {e["tipo"]: e for e in S}
    lam = [e for e in S if e["tipo"] not in ("portada", "reto", "cierre")]
    d = {"titulo": por["portada"]["titulo"], "pregunta": por["portada"]["pregunta"], "pronuncia": g.get("pronuncia", {}), "escenas": lam, **c, "id": id_}
    r = por.get("reto")
    if r and not c.get("sin_reto"): d["preguntas"] = c.get("preguntas", []) + [{"pregunta": r["pregunta"], "opciones": r["opciones"], "correcta": r["correcta"], "explica": r["respuesta"]}]
    d["cierre"] = {"frase": por["cierre"].get("frase", ""), "puntos": por["cierre"]["puntos"], **c.get("cierre", {})}
    return d, False


def escenas(d, pasos):
    """[(carpeta, etiqueta, titulo, fase, vista, minutos, datos, paso, lo_logre, yaml extra)]"""
    fase = dict(pasos); m = d.get("marca", {}); R = []; lam = d["escenas"]; k = d["corte"]; limpio = lambda s: re.sub(r"[*`]", "", s)
    def pon(nom, et, tit, fa, vista, mins, datos, clave, logre=False, extra=None): R.append([nom, et, limpio(tit), fa, vista, mins, datos, m.get(clave, ""), logre or bool(m.get(clave)), extra or {}])
    def prac(p, nom, et): R.append([nom, et, limpio(p["titulo"]), fase.get(p.get("paso"), "experimentacion"), "practica", p.get("min", 8), {x: p.get(x) for x in ("titulo", "sub", "necesitas", "pasos", "listo")}, p.get("paso", ""), True, {"dsh": any(c.get("dsh") for y in p["pasos"] for c in lista(y.get("copia"))), "comandos": [(("DeepSeek Harness · " if c.get("dsh") else "") + c.get("titulo", "Copia esto"), c["texto"]) for y in p["pasos"] for c in lista(y.get("copia")) if c.get("dsh") or c.get("terminal")]}])
    pr = d["pronuncia"]; antes = [p for p in d["practicas"] if fase.get(p.get("paso")) == "experiencia"]; desp = [p for p in d["practicas"] if p not in antes]
    pon("01-empieza", "Empieza", d["titulo"], "experiencia", "inicio", 3, {"titulo": d["titulo"], "pregunta": d["pregunta"], "pulso": d["pulso"], "llevas": d["llevas"]}, "inicio")
    pon("02-el-caso", "El caso", "El caso: " + d["pregunta"], "experiencia", "visor", max(3, k * 2), {"escenas": lam[:k], "pausas": [], "pronuncia": pr}, "caso")
    for i, p in enumerate(antes): prac(p, f"02{'bcd'[i]}-tocalo", "Tócalo")
    pon("03-piensalo", "Piénsalo", "Piénsalo: " + d["piensa"]["pregunta"], "reflexion", "piensa", 4, d["piensa"], "piensa")
    pon("04-como-funciona", "Cómo funciona", "Cómo funciona, paso a paso", "conceptualizacion", "visor", max(4, (len(lam) - k) * 2), {"escenas": lam[k:], "pausas": [{**q, "tras": q["tras"] - k} for q in d["pausas"]], "pronuncia": pr}, "explica")
    pon("05-ideas-clave", "Ideas clave", "Ideas clave: ábrelas y únelas", "conceptualizacion", "ideas", 4, {"ideas": d["ideas"]}, "ideas")
    pon("06-juega", "Juega", "Juega: " + d["juegos"][0]["titulo"], "experimentacion", "juego", 5, {"juegos": d["juegos"]}, "juega")
    pon("07-reto", "Reto", "El reto: sin mirar atrás", "experimentacion", "reto", 4, {"preguntas": d["preguntas"]}, "reto")
    if d.get("simula"): pon("07b-simula", "Simula", "Simula: " + d["simula"]["titulo"], "experimentacion", "simula", 7, d["simula"], "simula")
    for i, p in enumerate(desp): prac(p, f"08{'' if len(desp) == 1 else 'abcd'[i]}-pruebalo", "Pruébalo" if len(desp) == 1 else f"Pruébalo {i + 1}")
    pon("09-cierre", "Cierre", "Para llevarte", "reflexion", "cierre", 3, d["cierre"], "cierre", logre=True)
    return R


lista = lambda c: c if isinstance(c, list) else [c] if c else []
Y = lambda s: json.dumps(str(s), ensure_ascii=False)


def escribe(d, pasos, raiz):
    live = raiz / d["curso"] / "live"; destino = live / d["id"]; S = escenas(d, pasos); ruta = [{"id": s[0], "t": s[1]} for s in S]
    if destino.exists():
        for c in destino.iterdir():
            h = c / "escena.html"
            if h.exists() and MARCA not in h.read_text(): raise SystemExit(f"{destino}/{c.name} no lo hizo este programa: no lo toco")
        shutil.rmtree(destino)
    (live / "_comun").mkdir(parents=True, exist_ok=True)
    for f in ("clase.js", "clase.css") + (("simula.js",) if d.get("simula") else ()): shutil.copy(AQUI / f, live / "_comun" / f)
    for n, (nom, et, tit, fa, vista, mins, datos, paso, logre, ex) in enumerate(S):
        c = destino / nom; c.mkdir(parents=True)
        y = [f"id: {nom}", f"titulo: {Y(tit[:110])}", f"fase: {fa}", f"paso: {Y(paso)}", f"duracion_min: {mins}", f"lo_logre: {'true' if logre else 'false'}", "evidencia: ninguna", "compuerta: ninguna"]
        if ex.get("dsh"): y.append("dsh: true")
        if ex.get("comandos"): y.append("comandos:"); [y.extend([f"  - titulo: {Y(a)}", f"    cmd: {Y(b)}"]) for a, b in ex["comandos"]]
        (c / "escena.yaml").write_text("\n".join(y) + "\n")
        J = json.dumps({"clase": d["id"], "id": nom, "n": n, "vista": vista, "ruta": ruta, **datos}, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
        sim = '<script src="../../comun/simula.js"></script>' if vista == "simula" else ""; t = tit.replace("&", "&amp;").replace("<", "&lt;")
        (c / "escena.html").write_text(f'<!doctype html>\n{MARCA}\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>{t}</title>\n<link rel="stylesheet" href="../../comun/clase.css">\n</head>\n<body>\n<noscript>{t}. Activa JavaScript para recorrer esta escena.</noscript>\n<script id="datos" type="application/json">{J}</script>\n{sim}<script src="../../comun/clase.js"></script>\n</body>\n</html>\n')
    return len(S)


if __name__ == "__main__":
    a = sys.argv[1:]; seco = "--seco" in a; raiz = CURSOS
    if "--salida" in a: i = a.index("--salida"); raiz = Path(a[i + 1]); del a[i:i + 2]
    ids = [x for x in a if not x.startswith("--")] or sorted(p.stem for p in (AQUI / "contenido").glob("*.json")); mal = 0
    for id_ in ids:
        try: d, _ = junta(id_); ps = ciclo(d["curso"], id_); E = revisa(d, ps)
        except (KeyError, TypeError, FileNotFoundError, json.JSONDecodeError) as e: E = [f"{type(e).__name__}: {e}"]
        if E: mal += 1; print(f"✗ {id_}"); [print("   ", e) for e in E]
        elif seco: print(f"✓ {id_}")
        else: print(f"✓ {id_}: {escribe(d, ps, raiz)} escenas")
    sys.exit(1 if mal else 0)
