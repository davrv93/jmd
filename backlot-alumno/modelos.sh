#!/usr/bin/env bash
# Downloads the models the image needs into <contexto>/opt and checks each one by SHA-256 (fails on any mismatch).
#   ./modelos.sh contexto
# Two Spanish Piper voices (rhasspy/piper-voices v1.0.0) and multilingual-e5-small int8 (Xenova, MIT), pinned revisions.
set -euo pipefail
CTX=${1:?carpeta de contexto}
P=https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es
E=https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78
mkdir -p "$CTX/opt/piper" "$CTX/opt/modelos/multilingual-e5-small"
while read -r sha destino url; do
  if [ -f "$destino" ] && echo "$sha  $destino" | sha256sum -c --status; then continue; fi
  curl -fsSL --retry 3 -o "$destino.parcial" "$url"
  echo "$sha  $destino.parcial" | sha256sum -c --quiet
  mv "$destino.parcial" "$destino"
done <<EOF
3ef40a71ea63852cd8ab7e6fa7d2ecdcfa67a0b47c9c48e3f10e02ee02083ea0 $CTX/opt/piper/es_MX-claude-high.onnx $P/es_MX/claude/high/es_MX-claude-high.onnx
1afc81f703c0e4cb3b4d7c0dca096b8b54a98806807f0170cf5eb5557723c12d $CTX/opt/piper/es_MX-claude-high.onnx.json $P/es_MX/claude/high/es_MX-claude-high.onnx.json
7ceb1fc0dab349418c5b54a639ae9ee595212d7c9ea422220d8419163d5cc985 $CTX/opt/piper/es_AR-daniela-high.onnx $P/es_AR/daniela/high/es_AR-daniela-high.onnx
aedbf69647e1d754c62ecf8e0366ca5f16af3e768e3c6b5329af6eb6bde3852b $CTX/opt/piper/es_AR-daniela-high.onnx.json $P/es_AR/daniela/high/es_AR-daniela-high.onnx.json
f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193 $CTX/opt/modelos/multilingual-e5-small/model_quantized.onnx $E/onnx/model_quantized.onnx
0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39 $CTX/opt/modelos/multilingual-e5-small/tokenizer.json $E/tokenizer.json
cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1 $CTX/opt/modelos/multilingual-e5-small/config.json $E/config.json
EOF
printf 'multilingual-e5-small: MIT License, Copyright (c) Microsoft Corporation (intfloat/multilingual-e5-small).\nONNX int8 export: Xenova/multilingual-e5-small.\n' \
  > "$CTX/opt/modelos/multilingual-e5-small/LICENSE"
echo "modelos verificados: $(du -sh "$CTX/opt" | cut -f1)"
