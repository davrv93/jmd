#!/usr/bin/env bash
# Deja los modelos de «quitar fondo» como ARCHIVOS REALES en ia-local/modelos/models/ (docker build no sigue
# enlaces que salen del contexto) y verifica sus sumas md5 contra las publicadas por rembg.
#   ./preparar.sh            → baja lo que falte (o lo copia de ~/.rembg si ya está ahí) y genera el int8
# Licencias: U²-Net/u2netp y DIS/IS-Net → Apache-2.0 (xuebinqin). Origen: github.com/danielgatis/rembg/releases/v0.0.0
set -euo pipefail
cd "$(dirname "$0")"
M=models
md5_de() { case $1 in u2netp) echo 8e83ca70e441ab06c318d82300c84806;; isnet-general-use) echo fc16ebd8b0c10d971d3513d564d01e29;; esac; }   # bash 3 (macOS): sin arreglos asociativos
for n in u2netp isnet-general-use; do
  f="$M/$n/$n.onnx"; mkdir -p "$M/$n"
  if [ -L "$f" ]; then t=$(readlink "$f"); rm "$f"; cp "$t" "$f"; fi
  if [ ! -f "$f" ]; then
    if [ -f "$HOME/.rembg/models/$n/$n.onnx" ]; then cp "$HOME/.rembg/models/$n/$n.onnx" "$f"
    else curl -fL --retry 3 -o "$f" "https://github.com/danielgatis/rembg/releases/download/v0.0.0/$n.onnx"; fi
  fi
  got=$(md5 -q "$f" 2>/dev/null || md5sum "$f" | cut -d' ' -f1)
  [ "$got" = "$(md5_de "$n")" ] || { echo "md5 incorrecto en $f ($got)"; exit 1; }
  echo "ok $f"
done
[ -f "$M/isnet-general-use-int8/isnet-general-use-int8.onnx" ] || (cd .. && uv run --frozen python -I herramientas/cuantizar.py isnet-general-use)
ls -l "$M"/*/*.onnx
