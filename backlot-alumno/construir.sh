#!/usr/bin/env bash
# Builds the image of Backlot Local for students (BACKLOT_MODO=alumno) from ~/Downloads/OpenMontage.
#
#   ./construir.sh                 # image for this machine (arm64 on the Mac): backlot-alumno:local
#   PLATAFORMA=linux/amd64 ./construir.sh   # image for the server (x86_64): backlot-alumno:amd64 + backlot-alumno-amd64.tar.gz
#
# Only the files in LISTA go into the image (whitelist): the student service, Backlot Local's code, the realistic 3D
# template, the stylized templates (estilos-comun + estilo-*: OFL fonts and GSAP only), the pipeline/schema files the
# checkpoints use, and the licence. No projects/, no .venv, no editorial template (Apple fonts and brand photos), no
# other OpenMontage tools. The voices (2 Piper) and the E5 model are copied apart.
set -euo pipefail
cd "$(dirname "$0")"
OM=${OM:-$HOME/Downloads/OpenMontage}
PLATAFORMA=${PLATAFORMA:-}
CTX=${CTX:-contexto}
rm -rf "$CTX"
mkdir -p "$CTX/app"

LISTA=(
  LICENSE
  backlot/__init__.py
  backlot/__main__.py
  backlot/local
  backlot/ui/local.html
  backlot/ui/local.js
  backlot/ui/local.css
  backlot/ui/local-fuentes
  lib/__init__.py
  lib/paths.py
  lib/checkpoint.py
  lib/events.py
  lib/pipeline_loader.py
  schemas
  pipeline_defs/estudio-local.yaml
  tools/video/templates/estudio-local
  tools/video/templates/estilos-comun
  tools/video/templates/estilo-realista
  tools/video/templates/estilo-compas
  tools/video/templates/estilo-pulso
  tools/video/templates/estilo-laminas
)
(cd "$OM" && rsync -aR --exclude '__pycache__' --exclude '*.pyc' --exclude '.DS_Store' \
  --exclude 'backlot/local/capas_js' "${LISTA[@]}" "$OLDPWD/$CTX/app/")

# The packaging itself travels inside the image too, so the source tarball rebuilds it exactly.
mkdir -p "$CTX/app/empaque"
cp Dockerfile construir.sh modelos.sh nginx.conf desplegar.sh "$CTX/app/empaque/"

cp Dockerfile modelos.sh "$CTX/"

VERSION=$(date -u +%Y%m%d-%H%M)
echo "$VERSION" > "$CTX/VERSION"
echo "contexto: $(du -sh "$CTX" | cut -f1)  versión $VERSION"
# SOLO_CONTEXTO=1: only the folder (desplegar.sh uploads it and builds on the server, where the downloads are fast).
[ "${SOLO_CONTEXTO:-0}" = 1 ] && exit 0
./modelos.sh "$CTX"
if [ -n "$PLATAFORMA" ]; then
  docker buildx build --platform "$PLATAFORMA" --build-arg VERSION="$VERSION" -t backlot-alumno:amd64 --load "$CTX"
else
  docker build --build-arg VERSION="$VERSION" -t backlot-alumno:local "$CTX"
fi
docker image ls backlot-alumno
