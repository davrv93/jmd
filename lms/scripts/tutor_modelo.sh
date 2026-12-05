#!/usr/bin/env bash
# Arma el modelo vectorial OPCIONAL del tutor (<datos>/tutor/modelo.pjge). Sin él, el tutor funciona
# igual con BM25 + sinónimos; el modelo suma ~1 acierto de cada 50 preguntas (ver internal/tutor).
#
# Uso:
#   DESTILAR=/ruta/a/destilar.py PYTHON=/ruta/venv/bin/python \
#     lms/scripts/tutor_modelo.sh <carpeta-transcripciones> <carpeta-salida>
#
#   DESTILAR  destilar.py (model2vec → formato PJGE). Necesita model2vec, tokenizers y numpy.
#   PYTHON    intérprete con esas dependencias (por defecto python3).
#
# Toma el vocabulario del contenido de lms/content/courses (y del texto de las transcripciones
# limpias, que nunca entran a git) y recorta potion-multilingual-128M (MIT) a esas piezas: ~6 MB int8.
# Todo se escribe en <carpeta-salida>; copia después modelo.pjge a <LMS_DATA_DIR>/tutor/modelo.pjge.
set -euo pipefail

trans="${1:?falta la carpeta de transcripciones limpias}"
salida="${2:?falta la carpeta de salida}"
: "${DESTILAR:?define DESTILAR con la ruta a destilar.py}"
py="${PYTHON:-python3}"
raiz="$(cd "$(dirname "$0")/.." && pwd)"

case "$(cd "$salida" 2>/dev/null && pwd)/" in
  "$raiz"/*) echo "La salida no puede estar dentro del repo (el corpus lleva texto de las grabaciones)." >&2; exit 1 ;;
esac
mkdir -p "$salida"
umask 077

"$py" -I - "$raiz/content/courses" "$trans" "$salida/corpus.txt" <<'EOF'
import glob, html, os, re, sys
cursos, trans, destino = sys.argv[1:4]
n = 0
with open(destino, "w", encoding="utf-8") as out:
    for ruta in glob.glob(cursos + "/**/*", recursive=True):
        if not (ruta.endswith((".md", ".yaml")) or ruta.endswith("escena.html")):
            continue
        if os.path.basename(ruta) == "juego.yaml":  # trae la clave de respuestas
            continue
        t = open(ruta, encoding="utf-8", errors="replace").read()
        if ruta.endswith(".html"):
            t = re.sub(r"(?is)<(style|script|head)\b.*?</\1>|<!--.*?-->", " ", t)
            t = html.unescape(re.sub(r"<[^>]+>", "\n", t))
        for l in t.splitlines():
            l = l.strip()
            if len(l) > 3:
                out.write(l + "\n"); n += 1
    for ruta in glob.glob(os.path.join(trans, "*.vtt")):
        for l in open(ruta, encoding="utf-8"):
            if l.startswith(("Instructor:", "Alumno:")):
                out.write(l.split(":", 1)[1].strip() + "\n"); n += 1
print(f"corpus: {n} líneas")
EOF

d="$(dirname "$DESTILAR")"
paridad=()
[ -f "$d/frases_paridad.txt" ] && paridad=(--paridad "$d/frases_paridad.txt" --paridad-salida "$salida/paridad.jsonl")
"$py" -I "$DESTILAR" --base minishlab/potion-multilingual-128M \
  --procedencia "minishlab/potion-multilingual-128M (MIT)" --modo tomar \
  --corpus "$salida/corpus.txt" --salida "$salida/modelo.pjge" --cuant int8 "${paridad[@]}"
ls -la "$salida/modelo.pjge"
