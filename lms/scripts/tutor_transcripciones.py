#!/usr/bin/env python3
"""Baja las transcripciones (VTT) de Zoom de las clases de un curso y las LIMPIA para el tutor IA.

    python3 lms/scripts/tutor_transcripciones.py --curso programacion-agentica --salida ~/Documents/jmd-tutor-datos/transcripciones

Empareja cada grabación con su lección por el enlace que ya está en `recording.url` (lo puso
zoom_grabaciones.py), así que no adivina por la hora. Por cada lección con grabación escribe
`<salida>/<lección>.vtt` ya limpia:

  - quien habla: el anfitrión de la cuenta → «Instructor»; cualquier otra persona → «Alumno»;
  - los nombres de los participantes (los que hablan y los que escriben en el chat) se borran
    también dentro del texto;
  - correos, teléfonos y todo lo que tenga forma de clave (sk-…, ghp_…, AKIA…, JWT, tokens largos)
    se cambian por [correo] / [teléfono] / [clave].

Las transcripciones limpias NO van al repositorio (es público): la salida debe quedar fuera de él,
p. ej. en el directorio de datos del LMS (LMS_DATA_DIR/tutor/transcripciones). El script se niega a
escribir dentro de un repo git.

Credenciales en ~/.zoom-jmd.env (las mismas de zoom_grabaciones.py). Nunca imprime secretos.
"""
from __future__ import annotations

import argparse
import datetime as dt
import glob
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zoom_grabaciones as zg  # noqa: E402  (credenciales, token, grabaciones, pedir)

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "content", "courses"))

# --- limpieza --------------------------------------------------------------------------------

RE_CORREO = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Teléfonos: 9 dígitos que empiezan en 9 (Perú), con o sin +51 y separadores; o 7+ dígitos con separadores.
RE_TELEFONO = re.compile(r"(?:\+?51[\s.-]?)?\b9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b|\+\d{1,3}[\s.-]?\d{3,4}[\s.-]?\d{3,4}[\s.-]?\d{0,4}")
RE_CLAVES = [
    re.compile(r"\bsk-[A-Za-z0-9_\-]{8,}"),            # OpenAI, DeepSeek, Anthropic (sk-ant-…), OpenRouter (sk-or-…)
    re.compile(r"\b(?:ghp|gho|ghs|github_pat|glpat|xox[abp])[_-][A-Za-z0-9_\-]{10,}"),
    re.compile(r"\bAKIA[0-9A-Z]{12,}"),
    re.compile(r"\bAIza[0-9A-Za-z_\-]{20,}"),          # Google
    re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}(?:\.[A-Za-z0-9_\-]+)?"),  # JWT
    # Token largo genérico: 24+ caracteres sin espacios con letras Y dígitos.
    re.compile(r"\b(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{24,}\b"),
]
# Palabras que pueden aparecer como nombre de pantalla y no son nombres de persona.
NO_NOMBRES = {
    "iphone", "ipad", "android", "samsung", "galaxy", "laptop", "zoom", "user", "usuario", "invitado", "guest",
    "de", "del", "la", "las", "los", "el", "y", "pc", "admin", "jmd", "learning", "hp", "lenovo", "dell",
}


# Nombres de pila frecuentes en Perú y Latinoamérica. Cubren a quien el instructor nombra en voz alta
# («Hola, Diego») sin haber hablado ni escrito en el chat. Se borran solo con mayúscula inicial, así
# «la luz» o «una rosa» no se tocan. Sin nombres que choquen con el temario (Alexa, Siri, Claude…).
NOMBRES_COMUNES = set("""
Aarón Abel Abigail Adolfo Adrián Adriana Agustín Aída Alan Alba Alberto Alejandra Alejandro Alex Alexander Alexandra
Alfonso Alfredo Alicia Alison Alonso Álvaro Amanda Amelia América Ana Anabel Andrea Andrés Ángel Ángela Angélica
Angie Aníbal Antonella Antonio Anthony Ariana Ariel Armando Arturo Astrid Augusto Aurora Axel Beatriz Belén Benjamín
Bernardo Bertha Blanca Brandon Brenda Brian Bruno Camila Carla Carlos Carlota Carmen Carolina Catalina Cecilia César
Christian Christopher Cinthia Clara Claudia Cristian Cristina Cynthia Dafne Daniel Daniela Danilo Dante Darío Dayana
Débora Diana Diego Dina Domingo Edgar Edith Eduardo Edwin Elena Eliana Elías Elizabeth Elmer Elsa Emilia Emilio
Emma Enrique Erick Erika Ernesto Esteban Estefanía Esther Eva Evelyn Fabián Fabiola Fabricio Fátima Federico Felipe
Fernanda Fernando Fiorella Flavio Francisco Franco Frank Freddy Gabriel Gabriela Gerardo Germán Gianella Gilberto
Giovanna Gisela Gonzalo Graciela Gregorio Guadalupe Guillermo Gustavo Héctor Henry Hernán Hilda Hugo Ignacio Inés
Irene Iris Isaac Isabel Isabella Ismael Iván Jaime Javier Jazmín Jean Jennifer Jessica Jesús Jhon Jimena Joaquín Joel
Johan Johanna John Jonathan Jorge José Josefina Josué Juan Juana Judith Julia Julián Juliana Julio Karen Karina Karla
Katherine Kevin Laura Leonardo Leticia Liliana Lisset Liset Lizbeth Lorena Lourdes Lucas Lucía Luciana Luis Luisa
Manuel Marcela Marcelo Marco Marcos Margarita María Mariana Mariela Marisol Marta Martha Martín Mateo Matías Mauricio
Maximiliano Melissa Mercedes Micaela Miguel Milagros Miriam Mirian Mónica Nadia Natalia Néstor Nicolás Noemí Norma
Óscar Oswaldo Pablo Pamela Patricia Patricio Paola Paula Pedro Percy Rafael Ramiro Ramón Raúl Rebeca Renato Ricardo
Roberto Rocío Rodolfo Rodrigo Rolando Romina Rosario Rubén Ruth Samuel Sandra Santiago Sara Sebastián Sergio Silvia
Sofía Sonia Stefany Susana Tatiana Teresa Tomás Valentina Valeria Vanessa Verónica Vicente Víctor Viviana Walter
Wilmer Ximena Yanet Yesenia Yolanda Yuri Zoila
Álex Santi Dani Gabo Pepe Nico Seba Caro Vale Lucho Toño Pancho Paco Kike Juanca Mari Gaby Andy Johnny Jhonny Fercho
""".split())


def tokens_de_nombre(nombre: str) -> set[str]:
    """Partes de un nombre de pantalla que sirven para borrarlo del texto («Juan Pérez (iPhone)» → Juan, Pérez)."""
    nombre = re.sub(r"\(.*?\)", " ", nombre)
    out = set()
    for t in re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{3,}", nombre):
        if t.lower() not in NO_NOMBRES:
            out.add(t)
    return out


def limpiar_texto(t: str, nombres: set[str], comunes: set[str] = frozenset()) -> str:
    t = RE_CORREO.sub("[correo]", t)
    for r in RE_CLAVES:
        t = r.sub("[clave]", t)
    t = RE_TELEFONO.sub("[teléfono]", t)
    if nombres:
        patron = r"\b(?:" + "|".join(sorted((re.escape(n) for n in nombres), key=len, reverse=True)) + r")\b"
        t = re.sub(patron, "Alumno", t, flags=re.IGNORECASE)
    if comunes:
        patron = r"(?<![\w])(?:" + "|".join(sorted((re.escape(n) for n in comunes), key=len, reverse=True)) + r")(?![\w])"
        t = re.sub(patron, "Alumno", t)
    t = re.sub(r"\bAlumno(?:\s+Alumno)+\b", "Alumno", t)
    return t


def limpiar_vtt(vtt: str, anfitrion: set[str], extra: set[str]) -> tuple[str, dict]:
    """Devuelve el VTT limpio y estadísticas. `anfitrion`: tokens del nombre del instructor."""
    bloques = re.split(r"\n\s*\n", vtt.replace("\r\n", "\n").strip())
    hablantes: dict[str, int] = {}
    cues = []
    for b in bloques:
        lineas = b.strip().split("\n")
        i = next((k for k, l in enumerate(lineas) if "-->" in l), None)
        if i is None:
            continue
        tiempo = lineas[i].strip()
        texto = " ".join(l.strip() for l in lineas[i + 1:]).strip()
        quien = ""
        m = re.match(r"^([^:]{1,60}):\s+(.*)$", texto)
        if m:
            quien, texto = m.group(1).strip(), m.group(2)
        hablantes[quien] = hablantes.get(quien, 0) + len(texto.split())
        cues.append((tiempo, quien, texto))

    def es_anfitrion(q: str) -> bool:
        return bool(anfitrion) and len(tokens_de_nombre(q) & anfitrion) >= min(2, len(anfitrion))

    if not any(es_anfitrion(q) for q in hablantes if q):
        # Respaldo: si el nombre de la cuenta no aparece, el instructor es quien más habla.
        mayor = max((q for q in hablantes if q), key=lambda q: hablantes[q], default="")
        anfitrion = tokens_de_nombre(mayor)
    nombres = set(extra)
    for q in hablantes:
        if q and not es_anfitrion(q):
            nombres |= tokens_de_nombre(q)
    nombres -= anfitrion  # el nombre del instructor puede quedarse
    comunes = NOMBRES_COMUNES - anfitrion
    out = ["WEBVTT", ""]
    for n, (tiempo, quien, texto) in enumerate(cues, 1):
        rol = "Instructor" if (quien and es_anfitrion(quien)) else ("Alumno" if quien else "")
        texto = limpiar_texto(texto, nombres, comunes)
        out += [str(n), tiempo, f"{rol}: {texto}" if rol else texto, ""]
    stats = {"cues": len(cues), "hablantes": len([q for q in hablantes if q]), "nombres_borrados": len(nombres)}
    return "\n".join(out), stats


def nombres_del_chat(txt: str) -> set[str]:
    """CHAT de Zoom: «00:12:01 De Juan Pérez a Todos: hola» o «00:12:01\tJuan Pérez:\thola»."""
    out = set()
    for l in txt.splitlines():
        m = re.match(r"^\d{2}:\d{2}:\d{2}\s+(?:De|From)\s+(.+?)\s+(?:a|to)\s+", l)
        if not m:
            m = re.match(r"^\d{2}:\d{2}:\d{2}\t([^\t:]+):", l)
        if m:
            out |= tokens_de_nombre(m.group(1))
    return out


# --- Zoom ------------------------------------------------------------------------------------

def bajar(url: str, tok: str) -> str:
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + tok})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError:
        # Algunos redireccionamientos pierden la cabecera: Zoom acepta también el token en la URL.
        sep = "&" if "?" in url else "?"
        with urllib.request.urlopen(url + sep + "access_token=" + urllib.parse.quote(tok), timeout=120) as r:
            return r.read().decode("utf-8", "replace")


def lecciones(curso: str):
    out = []
    for f in sorted(glob.glob(os.path.join(RAIZ, curso + "*", "lessons", "*.md"))):
        t = open(f, encoding="utf-8").read()
        mid = re.search(r"^id:\s*(\S+)", t, re.M)
        mu = re.search(r"^recording:\s*\n\s+url:\s*\"?([^\"\n]*)", t, re.M)
        if mid and mu and mu.group(1).strip():
            out.append({"id": mid.group(1), "curso": os.path.basename(os.path.dirname(os.path.dirname(f))),
                        "url": mu.group(1).strip()})
    return out


def base_share(u: str) -> str:
    return u.split("?")[0].rstrip("/")


def dentro_de_git(ruta: str) -> bool:
    try:
        r = subprocess.run(["git", "-C", ruta, "rev-parse", "--is-inside-work-tree"], capture_output=True, text=True)
        return r.returncode == 0 and r.stdout.strip() == "true"
    except FileNotFoundError:
        return False


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--curso", required=True, help="prefijo de curso, p. ej. programacion-agentica (toma todos sus grupos)")
    ap.add_argument("--salida", required=True, help="carpeta FUERA del repositorio")
    ap.add_argument("--desde", default="2026-10-01")
    args = ap.parse_args()

    salida = os.path.abspath(os.path.expanduser(args.salida))
    os.makedirs(salida, exist_ok=True)
    if dentro_de_git(salida):
        sys.exit(f"{salida} está dentro de un repositorio git: las transcripciones no deben ir a git.")

    ls = lecciones(args.curso)
    por_url = {base_share(l["url"]): l for l in ls}
    print(f"{len(ls)} lecciones con grabación en {args.curso}*")

    c = zg.credenciales()
    tok, _ = zg.token(c)
    estado, yo = zg.pedir("https://api.zoom.us/v2/users/me", {"Authorization": "Bearer " + tok})
    anfitrion = tokens_de_nombre(f"{yo.get('first_name', '')} {yo.get('last_name', '')}") if estado == 200 else set()
    _, reuniones = zg.grabaciones(tok, c.get("ZOOM_USER", ""), dt.date.fromisoformat(args.desde), dt.date.today())

    # Primero por el enlace ya escrito en la lección; si Zoom cambió el enlace, por la hora (mismo
    # emparejado que zoom_grabaciones.py, contra TODAS las lecciones para no robar la de otro curso).
    pares, _ = zg.emparejar(reuniones, zg.clases(""))
    por_hora = {id(r): l for _, (r, _, _, l) in pares.items()}
    ids = {l["id"] for l in ls}
    hechas = 0
    for r in reuniones:
        l = por_url.get(base_share(r.get("share_url", "")))
        if not l and id(r) in por_hora and por_hora[id(r)]["id"] in ids:
            l = por_hora[id(r)]
        if not l:
            continue
        archivos = r.get("recording_files", [])
        vtt = next((a for a in archivos if a.get("file_type") == "TRANSCRIPT" and a.get("download_url")), None)
        chat = next((a for a in archivos if a.get("file_type") == "CHAT" and a.get("download_url")), None)
        if not vtt:
            print(f"  {l['id']}: sin transcripción en Zoom")
            continue
        extra = nombres_del_chat(bajar(chat["download_url"], tok)) - anfitrion if chat else set()
        limpio, st = limpiar_vtt(bajar(vtt["download_url"], tok), anfitrion, extra)
        destino = os.path.join(salida, l["id"] + ".vtt")
        with open(destino, "w", encoding="utf-8") as f:
            f.write(limpio)
        os.chmod(destino, 0o600)
        hechas += 1
        print(f"  {l['id']}: {st['cues']} cues, {st['hablantes']} hablantes, {st['nombres_borrados']} nombres borrados")
    print(f"{hechas} transcripciones limpias en {salida}")


if __name__ == "__main__":
    main()
