#!/usr/bin/env bash
# Reentrena el clasificador: crea el venv (Python 3.12 + fasttext) si falta, genera los datos de datos.py, mide
# (validación cruzada por grupo + realista.py), exporta ../web/modelo.bin y comprueba la paridad JS ↔ Python.
#   ./entrenar.sh          (VENV=… y NODE=… para cambiar rutas)
set -euo pipefail
cd "$(dirname "$0")"
VENV=${VENV:-/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/venv-ft}
NODE=${NODE:-$HOME/.nvm/versions/node/v24.2.0/bin/node}
if [ ! -x "$VENV/bin/python" ]; then uv venv -q -p 3.12 "$VENV" && VIRTUAL_ENV="$VENV" uv pip install -q fasttext-wheel "numpy<2"; fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
TMPDIR_FT="$T" "$VENV/bin/python" -I entrenar.py 2>&1 | grep -v Warning
"$NODE" paridad.mjs "$T/rosa-paridad.json"
