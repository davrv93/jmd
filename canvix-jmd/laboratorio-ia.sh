#!/usr/bin/env bash
# Laboratorio de la rama etapa-ia (IA de imagen en el navegador) — SOLO en la Mac, sin tocar a otros agentes.
#   ./laboratorio-ia.sh build    npm run build en wt-ia/ (prebuild: scripts/ia-preparar.mjs copia ORT y verifica modelos)
#   ./laboratorio-ia.sh start    migra canvix_ia y levanta `next start` (standalone) en http://localhost:3001/canvix
#   ./laboratorio-ia.sh stop     detiene SOLO esta instancia (por su PID)
#   ./laboratorio-ia.sh status
# Base propia: canvix_ia en el contenedor canvix-local-db (127.0.0.1:55432). Motor de imagen por defecto: este equipo.
set -euo pipefail
cd "$(dirname "$0")"
RAIZ=$PWD
WT=$RAIZ/wt-ia
export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH
LOGS=$RAIZ/pruebas/logs; mkdir -p "$LOGS"
PIDF=$LOGS/canvix-ia.pid
PUERTO=3001
export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
export NEXT_PUBLIC_BASE_PATH=/canvix NEXT_PUBLIC_CANVIX_PLUGINS=0 NEXT_PUBLIC_CANVIX_MOTOR_IMAGEN=device
export SITE_URL=http://localhost:$PUERTO/canvix
export DATABASE_URL='postgresql://canvix:canvix_local@127.0.0.1:55432/canvix_ia?sslmode=disable'
export CANVIX_MAX_IMAGE_MB=10 CANVIX_MAX_MEDIA_MB=20 CANVIX_UPLOAD_QUOTA_MB=150
export CANVIX_AI_POR_HORA=30 CANVIX_AI_VISION_POR_HORA=6 CANVIX_AI_GLOBAL_POR_HORA=300

build() {
  cd "$WT"
  npx prisma generate >/dev/null
  node scripts/patch-prisma-wasm.mjs >/dev/null
  NODE_OPTIONS=--max-old-space-size=4096 npm run build
  test -f .next/standalone/server.js
  echo "compilado: $(git rev-parse --short HEAD) ($(git branch --show-current))"
}

start() {
  [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && { echo "ya corre (pid $(cat "$PIDF"))"; return; }
  (cd "$WT" && npx prisma migrate deploy >/dev/null)
  test -f "$WT/.next/standalone/server.js" || build
  cd "$WT/.next/standalone"
  NODE_ENV=production HOSTNAME=127.0.0.1 PORT=$PUERTO NODE_OPTIONS=--max-old-space-size=1024 nohup node server.js >"$LOGS/canvix-ia.log" 2>&1 &
  echo $! >"$PIDF"
  for _ in $(seq 1 90); do curl -fs -o /dev/null http://127.0.0.1:$PUERTO/canvix/api/health 2>/dev/null && break; sleep 1; done
  curl -s -o /dev/null -w "Canvix etapa-ia: %{http_code} → http://localhost:$PUERTO/canvix\n" http://127.0.0.1:$PUERTO/canvix/api/health
}

stop() {
  [ -f "$PIDF" ] || { echo "no corre"; return; }
  pid=$(cat "$PIDF"); kill "$pid" 2>/dev/null || true; rm -f "$PIDF"; echo "detenido (pid $pid)"
}

status() { curl -s -o /dev/null -w "app: %{http_code}\n" -m 3 http://127.0.0.1:$PUERTO/canvix/api/health || echo "app: apagada"; }

case "${1:-status}" in build) build ;; start) start ;; stop) stop ;; status) status ;; *) sed -n 2,7p "$0"; exit 1 ;; esac
