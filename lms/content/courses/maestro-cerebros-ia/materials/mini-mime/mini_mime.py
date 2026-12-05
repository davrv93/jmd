# /// script
# requires-python = ">=3.10,<3.13"
# dependencies = [
#   "scikit-learn>=1.3",
#   "rapidocr-onnxruntime>=1.3",
#   "faster-whisper>=1.0",
#   "av>=12,<16",
# ]
# ///
"""Mini-Mime: tu tutor multimodal en local (texto, captura de pantalla y voz).

Curso «El maestro de los cerebros» · JMD Learning (jmd-learn.online).
Corre en Windows, macOS y Linux con 4 GB de RAM. Sin internet después de la primera descarga.

    uv run mini_mime.py iniciar          crea apuntes/ e intenciones.csv de ejemplo
    uv run mini_mime.py entrenar         entrena el clasificador de intenciones y lo mide
    uv run mini_mime.py preguntar "..."  pregunta por texto
    uv run mini_mime.py captura img.png  lee una captura (OCR) y responde
    uv run mini_mime.py voz audio.wav    transcribe tu voz y responde
    uv run mini_mime.py web              abre http://127.0.0.1:8765 con las tres entradas
"""
from __future__ import annotations

import csv
import io
import json
import pickle
import re
import sys
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

AQUI = Path.cwd()
APUNTES = AQUI / "apuntes"
INTENCIONES = AQUI / "intenciones.csv"
MODELO = AQUI / "modelo_intenciones.pkl"
PUERTO = 8765

# ---------------------------------------------------------------- datos de ejemplo

APUNTES_EJEMPLO = {
    "rag.md": """# RAG: buscar antes de responder
RAG (generación aumentada por recuperación) significa que el asistente primero busca en tus documentos y después responde con lo que encontró.
Sin RAG el modelo responde de memoria y puede inventar. Con RAG cita la fuente.

# Fragmentos
Los documentos se cortan en fragmentos cortos, de un párrafo. Así la búsqueda devuelve el trozo exacto y no un archivo entero.

# Umbral
Si el mejor fragmento se parece poco a la pregunta, el asistente dice que no está en sus apuntes en vez de inventar.
""",
    "embeddings.md": """# Embeddings y TF-IDF
TF-IDF da peso a las palabras raras de cada fragmento: «tesseract» pesa más que «el».
Un embedding convierte un texto en una lista de números; textos parecidos quedan cerca.
La similitud coseno mide qué tan cerca están dos textos: 1 es idéntico, 0 no tienen nada en común.
""",
    "errores.md": """# Error: command not found
Si la terminal dice «command not found» o «no se reconoce como un comando», el programa no está instalado o no está en el PATH. Instálalo y abre una terminal nueva.

# Error: KeyError en Python
KeyError: 'nombre' significa que el diccionario no tiene esa clave. Revisa cómo se escribe la clave o usa producto.get("nombre").

# Error: puerto ocupado
«Address already in use» quiere decir que otro programa usa ese puerto. Cierra el otro programa o usa otro puerto.

# Error: API key
Si dice que falta la API key, define la variable de entorno con tu clave. Nunca pegues la clave dentro del código ni la subas a GitHub.
""",
    "voz-y-captura.md": """# Captura de pantalla (OCR)
El OCR convierte la imagen en texto. Mini-Mime usa RapidOCR, que corre en la CPU. De lo leído busca la línea del error y la usa como pregunta.

# Voz
La voz se transcribe con faster-whisper en tu computadora. El modelo base pesa unos 150 MB.
Para que entienda palabras técnicas como RAG, TF-IDF u Ollama, se le pasa el vocabulario de tus apuntes como pista (initial_prompt).
""",
}

INTENCIONES_EJEMPLO = {
    "saludo": ["hola", "hola mime", "buenas noches", "buenos dias", "que tal", "hey", "holi como estas",
               "buenas tardes mime", "hola que tal", "saludos", "ola", "hola profe", "gracias mime", "muchas gracias"],
    "curso": ["que es rag", "como funciona un embedding", "para que sirve el umbral", "que es tf-idf",
              "por que me sale command not found", "que significa keyerror", "que es la similitud coseno",
              "como se cortan los fragmentos", "que hago si el puerto esta ocupado", "donde pongo mi api key",
              "como lee las capturas", "que modelo usa la voz", "explicame rag", "q es un embeding",
              "no entiendo el error de la api key", "por que inventa respuestas el modelo"],
    "codigo": ["escribeme una funcion en python que cuente palabras", "dame codigo para leer un csv",
               "hazme un script que lea un json", "como programo un bucle for en python",
               "codigo en javascript para sumar una lista", "escribe una clase en python",
               "haz una funcion que valide un correo", "dame un ejemplo de codigo con requests",
               "programa que ordene una lista", "script en bash que copie archivos",
               "funcion que calcule el igv", "codigo para conectar a sqlite", "haz un programa que lea un txt",
               "ejemplo de codigo para un chatbot"],
    "fuera": ["quien gano el mundial", "receta de arroz con pollo", "cuanto esta el dolar hoy",
              "que hora es en china", "cuentame un chiste", "quien es el presidente", "recomiendame una pelicula",
              "como esta el clima", "cuanto pesa la luna", "dame el horoscopo", "resultado del partido de ayer",
              "donde compro zapatillas", "cual es la capital de australia", "que comida me recomiendas"],
}

# ---------------------------------------------------------------- utilidades

def normalizar(t: str) -> str:
    t = t.lower()
    for a, b in zip("áéíóúüñ", "aeiouun"):
        t = t.replace(a, b)
    return re.sub(r"\s+", " ", t).strip()


def fragmentos() -> list[dict]:
    """Corta cada apunte (.md o .txt) en fragmentos: un título y su párrafo."""
    salida = []
    for archivo in sorted(APUNTES.glob("*.*")):
        if archivo.suffix.lower() not in (".md", ".txt"):
            continue
        titulo = archivo.stem
        for bloque in re.split(r"\n\s*\n", archivo.read_text(encoding="utf-8")):
            lineas = [l.strip() for l in bloque.strip().splitlines() if l.strip()]
            if not lineas:
                continue
            if lineas[0].startswith("#"):
                titulo = lineas[0].lstrip("# ").strip()
                lineas = lineas[1:]
            if lineas:
                salida.append({"archivo": archivo.name, "titulo": titulo, "texto": " ".join(lineas)})
    return salida


class Buscador:
    """TF-IDF sobre tus apuntes. Devuelve el fragmento más parecido o nada si no pasa el umbral."""

    UMBRAL = 0.12

    def __init__(self):
        from sklearn.feature_extraction.text import TfidfVectorizer
        self.frags = fragmentos()
        if not self.frags:
            sys.exit("No hay apuntes. Corre primero: uv run mini_mime.py iniciar")
        self.vec = TfidfVectorizer(preprocessor=normalizar, ngram_range=(1, 2), sublinear_tf=True)
        self.m = self.vec.fit_transform([f["titulo"] + " " + f["texto"] for f in self.frags])

    def buscar(self, pregunta: str, k: int = 3) -> list[tuple[float, dict]]:
        q = self.vec.transform([pregunta])
        sims = (self.m @ q.T).toarray().ravel()
        orden = sims.argsort()[::-1][:k]
        return [(float(sims[i]), self.frags[i]) for i in orden]

    def vocabulario(self, n: int = 40) -> str:
        """Las palabras con más peso de tus apuntes: pista para que la voz entienda términos técnicos."""
        pesos = self.m.sum(axis=0).A1
        nombres = self.vec.get_feature_names_out()
        mejores = [nombres[i] for i in pesos.argsort()[::-1] if " " not in nombres[i] and len(nombres[i]) > 3]
        return ", ".join(mejores[:n])


def cargar_clasificador():
    if not MODELO.exists():
        return None
    with open(MODELO, "rb") as f:
        return pickle.load(f)


_buscador: Buscador | None = None
_clasificador = None


def mime(pregunta: str) -> dict:
    """El cerebro: decide la intención y, si es del curso, busca en tus apuntes."""
    global _buscador, _clasificador
    if _buscador is None:
        _buscador = Buscador()
        _clasificador = cargar_clasificador()
    t0 = time.perf_counter()
    intencion = _clasificador.predict([pregunta])[0] if _clasificador else "curso"
    res = {"pregunta": pregunta, "intencion": intencion, "fuentes": []}
    if intencion == "saludo":
        res["respuesta"] = "¡Hola! Pregúntame algo de tus apuntes, mándame una captura o háblame."
    elif intencion == "fuera":
        res["respuesta"] = "Eso no está en tus apuntes. Solo respondo sobre el curso."
    elif intencion == "codigo":
        res["respuesta"] = ("Pediste código. Este Mini-Mime no genera código: para eso conecta un modelo "
                            "(por ejemplo Ollama) en la función mime().")
    else:
        hallados = _buscador.buscar(pregunta)
        if hallados and hallados[0][0] >= Buscador.UMBRAL:
            s, f = hallados[0]
            res["respuesta"] = f["texto"]
            res["fuentes"] = [{"archivo": f["archivo"], "titulo": f["titulo"], "similitud": round(s, 3)}
                              for s, f in hallados if s >= Buscador.UMBRAL]
        else:
            res["respuesta"] = "No lo encontré en tus apuntes. Agrega un apunte sobre eso y vuelve a preguntar."
    res["ms"] = round((time.perf_counter() - t0) * 1000, 1)
    return res


def imprimir(res: dict) -> None:
    print(f"\nIntención: {res['intencion']}   ({res['ms']} ms)")
    print(f"Mime: {res['respuesta']}")
    for f in res["fuentes"]:
        print(f"  fuente: {f['archivo']} › {f['titulo']}  (similitud {f['similitud']})")

# ---------------------------------------------------------------- comandos

def cmd_iniciar(_):
    APUNTES.mkdir(exist_ok=True)
    for nombre, texto in APUNTES_EJEMPLO.items():
        p = APUNTES / nombre
        if not p.exists():
            p.write_text(texto, encoding="utf-8")
    if not INTENCIONES.exists():
        with open(INTENCIONES, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["texto", "intencion"])
            for intencion, frases in INTENCIONES_EJEMPLO.items():
                for fr in frases:
                    w.writerow([fr, intencion])
    n = sum(1 for _ in open(INTENCIONES, encoding="utf-8")) - 1
    print(f"Listo. apuntes/ tiene {len(list(APUNTES.glob('*.*')))} archivos e intenciones.csv tiene {n} ejemplos.")
    print("Siguiente paso: uv run mini_mime.py entrenar")


def cmd_entrenar(_):
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import classification_report
    from sklearn.pipeline import make_pipeline

    filas = list(csv.DictReader(open(INTENCIONES, encoding="utf-8")))
    from sklearn.model_selection import train_test_split
    # 1 de cada 4 ejemplos se guarda para medir; de cada intención sale la misma proporción.
    entreno, prueba = train_test_split(filas, test_size=0.25, random_state=7,
                                       stratify=[f["intencion"] for f in filas])

    def modelo():
        # n-gramas de 2 a 4 letras: aguanta faltas de ortografía («q es un embeding»).
        return make_pipeline(TfidfVectorizer(preprocessor=normalizar, analyzer="char_wb", ngram_range=(2, 4)),
                             LogisticRegression(max_iter=2000, C=5))

    m = modelo().fit([f["texto"] for f in entreno], [f["intencion"] for f in entreno])
    pred = m.predict([f["texto"] for f in prueba])
    aciertos = sum(p == f["intencion"] for p, f in zip(pred, prueba))
    print(f"Ejemplos: {len(filas)} ({len(entreno)} para entrenar, {len(prueba)} para medir)")
    print(f"Acierto en ejemplos que el modelo NUNCA vio: {aciertos}/{len(prueba)} = {aciertos / len(prueba):.0%}\n")
    print(classification_report([f["intencion"] for f in prueba], pred, zero_division=0))
    fallos = [(f["texto"], f["intencion"], p) for p, f in zip(pred, prueba) if p != f["intencion"]]
    for texto, real, p in fallos:
        print(f"  falló: «{texto}» era {real}, dijo {p}")
    # El modelo final aprende de todos los ejemplos.
    final = modelo().fit([f["texto"] for f in filas], [f["intencion"] for f in filas])
    with open(MODELO, "wb") as f:
        pickle.dump(final, f)
    print(f"\nModelo guardado en {MODELO.name} ({MODELO.stat().st_size // 1024} KB).")


def cmd_preguntar(args):
    imprimir(mime(" ".join(args)))


_ocr = None


def leer_captura(datos: bytes) -> str:
    global _ocr
    if _ocr is None:
        from rapidocr_onnxruntime import RapidOCR
        _ocr = RapidOCR()
    resultado, _ = _ocr(datos)
    return "\n".join(r[1] for r in (resultado or []))


def consulta_de_captura(texto: str) -> str:
    """De todo lo leído, se queda con las líneas que parecen un error."""
    lineas = [l for l in texto.splitlines() if l.strip()]
    claves = re.compile(r"error|exception|not found|no se reconoce|failed|denied|keyerror|traceback|falta|missing", re.I)
    errores = [l for l in lineas if claves.search(l)]
    return " ".join(errores or lineas)


def cmd_captura(args):
    t0 = time.perf_counter()
    texto = leer_captura(Path(args[0]).read_bytes())
    print(f"Leí en {time.perf_counter() - t0:.1f} s:\n" + "\n".join("  │ " + l for l in texto.splitlines()))
    imprimir(mime(consulta_de_captura(texto) or "captura vacía"))


_whisper = None


def transcribir(audio) -> str:
    global _whisper, _buscador
    from faster_whisper import WhisperModel
    if _whisper is None:
        _whisper = WhisperModel("base", device="cpu", compute_type="int8")
    if _buscador is None:
        _buscador = Buscador()
    segs, _ = _whisper.transcribe(audio, language="es", beam_size=1,
                                  initial_prompt="Vocabulario del curso: " + _buscador.vocabulario())
    return " ".join(s.text.strip() for s in segs).strip()


def cmd_voz(args):
    t0 = time.perf_counter()
    texto = transcribir(args[0])
    print(f"Escuché en {time.perf_counter() - t0:.1f} s: «{texto}»")
    imprimir(mime(texto))

# ---------------------------------------------------------------- página local

PAGINA = """<!doctype html><html lang="es"><meta charset="utf-8"><title>Mini-Mime</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{font:16px system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;background:#14121f;color:#ece9f6}
h1{font-size:22px}small{color:#a9a3c2}#chat{display:flex;flex-direction:column;gap:10px;margin:16px 0}
.yo,.mime{padding:10px 14px;border-radius:12px;max-width:85%;white-space:pre-wrap}
.yo{align-self:flex-end;background:#6d4fd6}.mime{background:#24213a}.f{font-size:13px;color:#e3b341;margin-top:6px}
form{display:flex;gap:8px}input[type=text]{flex:1;padding:10px;border-radius:10px;border:1px solid #3b3758;background:#1c1a2c;color:inherit}
button,label.b{padding:10px 14px;border-radius:10px;border:0;background:#7c5cf0;color:#fff;cursor:pointer;font-size:15px}
.fila{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}label.b input{display:none}#mic.on{background:#c0392b}
</style>
<h1>Mini-Mime <small>· tu tutor en local</small></h1>
<div id="chat"></div>
<form id="f"><input id="q" type="text" placeholder="Pregúntale algo de tus apuntes…" autocomplete="off"><button>Enviar</button></form>
<div class="fila"><label class="b">📷 Subir captura<input id="img" type="file" accept="image/*"></label>
<button id="mic" type="button">🎙️ Hablar</button><small>También puedes pegar una captura con Ctrl+V / ⌘V</small></div>
<script>
const chat=document.getElementById('chat');
function burbuja(cls,txt){const d=document.createElement('div');d.className=cls;d.textContent=txt;chat.appendChild(d);d.scrollIntoView();return d}
function pintar(r){const d=burbuja('mime',(r.leido?'Leí: '+r.leido+'\\n\\n':'')+r.respuesta);
 const f=document.createElement('div');f.className='f';f.textContent='intención: '+r.intencion+' · '+r.ms+' ms'+(r.fuentes||[]).map(x=>'\\nfuente: '+x.archivo+' › '+x.titulo+' ('+x.similitud+')').join('');d.appendChild(f)}
async function enviar(url,cuerpo,tipo){const r=await fetch(url,{method:'POST',body:cuerpo,headers:{'Content-Type':tipo}});pintar(await r.json())}
document.getElementById('f').onsubmit=e=>{e.preventDefault();const q=document.getElementById('q');if(!q.value.trim())return;burbuja('yo',q.value);enviar('/api/texto',JSON.stringify({texto:q.value}),'application/json');q.value=''};
function imagen(file){burbuja('yo','📷 '+(file.name||'captura pegada'));enviar('/api/captura',file,file.type||'image/png')}
document.getElementById('img').onchange=e=>{if(e.target.files[0])imagen(e.target.files[0])};
document.addEventListener('paste',e=>{for(const it of e.clipboardData.items){if(it.type.startsWith('image/')){imagen(it.getAsFile());e.preventDefault()}}});
let rec=null,partes=[];const mic=document.getElementById('mic');
mic.onclick=async()=>{if(rec){rec.stop();return}
 const s=await navigator.mediaDevices.getUserMedia({audio:true});rec=new MediaRecorder(s);partes=[];
 rec.ondataavailable=e=>partes.push(e.data);
 rec.onstop=()=>{s.getTracks().forEach(t=>t.stop());mic.classList.remove('on');mic.textContent='🎙️ Hablar';
  const b=new Blob(partes,{type:rec.mimeType});rec=null;burbuja('yo','🎙️ (audio)');enviar('/api/voz',b,b.type)};
 rec.start();mic.classList.add('on');mic.textContent='⏹ Detener'};
</script>"""


class Manejador(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _json(self, obj, code=200):
        cuerpo = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        cuerpo = PAGINA.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_POST(self):
        datos = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            if self.path == "/api/texto":
                return self._json(mime(json.loads(datos)["texto"]))
            if self.path == "/api/captura":
                texto = leer_captura(datos)
                res = mime(consulta_de_captura(texto) or "captura vacía")
                res["leido"] = texto
                return self._json(res)
            if self.path == "/api/voz":
                texto = transcribir(io.BytesIO(datos))
                res = mime(texto or "audio vacío")
                res["respuesta"] = f"Escuché: «{texto}»\n\n" + res["respuesta"]
                return self._json(res)
            self._json({"error": "ruta desconocida"}, 404)
        except Exception as e:  # el alumno ve el error en la página, no solo en la terminal
            self._json({"intencion": "error", "respuesta": f"Error: {e}", "fuentes": [], "ms": 0}, 500)


def cmd_web(_):
    # Si el puerto está ocupado («Address already in use»), prueba los siguientes.
    for puerto in range(PUERTO, PUERTO + 20):
        try:
            servidor = ThreadingHTTPServer(("127.0.0.1", puerto), Manejador)
            break
        except OSError:
            print(f"El puerto {puerto} está ocupado, pruebo el {puerto + 1}…")
    else:
        sys.exit("No encontré un puerto libre entre 8765 y 8784.")
    print(f"Mini-Mime escuchando en http://127.0.0.1:{puerto}  (Ctrl+C para salir)", flush=True)
    servidor.serve_forever()


COMANDOS = {"iniciar": cmd_iniciar, "entrenar": cmd_entrenar, "preguntar": cmd_preguntar,
            "captura": cmd_captura, "voz": cmd_voz, "web": cmd_web}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMANDOS:
        print(__doc__)
        sys.exit(1)
    COMANDOS[sys.argv[1]](sys.argv[2:])
