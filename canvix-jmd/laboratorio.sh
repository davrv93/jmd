#!/usr/bin/env bash
# Laboratorio local de Canvix (etapa 0 del plan) — SOLO en la Mac, nunca toca el servidor.
#
#   ./laboratorio.sh db        crea/arranca Postgres 17 (canvix-local-db, 127.0.0.1:55432, volumen canvix-local-pgdata)
#   ./laboratorio.sh build     npm ci + prisma generate + next build del fork (rama actual de fork/)
#   ./laboratorio.sh start     migra la base y levanta `next start` (standalone) en http://localhost:3000/canvix
#   ./laboratorio.sh dev       igual, pero `next dev` (recarga en caliente; más lento la primera vez)
#   ./laboratorio.sh stop      detiene la app y el contenedor de Postgres (los datos quedan en el volumen)
#   ./laboratorio.sh status    estado de la app y de la base
#   ./laboratorio.sh ia        levanta el respaldo ia-local en Node (onnxruntime-node) en http://127.0.0.1:8770
#   ./laboratorio.sh ia-py     levanta el prototipo de referencia en Python (FastAPI + rembg) en el mismo puerto
#   ./laboratorio.sh ia-web    sirve la demo «quitar fondo en el navegador» en http://127.0.0.1:8771/ (COOP/COEP)
#   ./laboratorio.sh limpiar   borra TODOS los diseños de la base local (solo hay datos de prueba del arnés)
#   ./laboratorio.sh borrar-db borra el contenedor Y el volumen (pierde los diseños locales)
#
# Mismos pasos de compilación que desplegar.sh (npm ci --ignore-scripts, prisma generate,
# patch-prisma-wasm, NEXT_PUBLIC_BASE_PATH=/canvix, telemetría apagada) y los mismos topes de subida.
# Docker Desktop se abre oculto (open -g -j -a Docker); no se detiene ningún otro contenedor.
set -euo pipefail
cd "$(dirname "$0")"
RAIZ=$PWD
FORK=$RAIZ/fork
NODE_BIN=$HOME/.nvm/versions/node/v22.23.1/bin   # misma rama mayor que producción (node:22-slim)
export PATH=$NODE_BIN:$PATH
LOGS=$RAIZ/pruebas/logs; mkdir -p "$LOGS"
PIDF=$LOGS/canvix.pid
IAPIDF=$LOGS/ia-local.pid
DB_URL='postgresql://canvix:canvix_local@127.0.0.1:55432/canvix?sslmode=disable'   # base local de pruebas

export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
export NEXT_PUBLIC_BASE_PATH=/canvix NEXT_PUBLIC_CANVIX_PLUGINS=0
export SITE_URL=http://localhost:3000/canvix
export DATABASE_URL=$DB_URL
export CANVIX_MAX_IMAGE_MB=10 CANVIX_MAX_MEDIA_MB=20 CANVIX_UPLOAD_QUOTA_MB=150
export CANVIX_AI_POR_HORA=30 CANVIX_AI_VISION_POR_HORA=6 CANVIX_AI_GLOBAL_POR_HORA=300

docker_listo() { curl -s -m 3 --unix-socket "$HOME/.docker/run/docker.sock" http://localhost/_ping >/dev/null 2>&1; }

db() {
  if ! docker_listo; then
    open -g -j -a Docker
    for _ in $(seq 1 60); do docker_listo && break; sleep 2; done
  fi
  if ! docker ps -a --format '{{.Names}}' | grep -qx canvix-local-db; then
    docker volume create canvix-local-pgdata >/dev/null
    docker run -d --name canvix-local-db --restart no -p 127.0.0.1:55432:5432 \
      -e POSTGRES_USER=canvix -e POSTGRES_DB=canvix -e POSTGRES_PASSWORD=canvix_local \
      --memory 512m -v canvix-local-pgdata:/var/lib/postgresql/data postgres:17-alpine >/dev/null
  else
    docker start canvix-local-db >/dev/null
  fi
  for _ in $(seq 1 30); do docker exec canvix-local-db pg_isready -q -U canvix && break; sleep 1; done
  echo "Postgres 17: 127.0.0.1:55432 (canvix-local-db)"
}

build() {
  cd "$FORK"
  [ -d node_modules ] || npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
  npx prisma generate >/dev/null
  node scripts/patch-prisma-wasm.mjs >/dev/null
  grep -q "WebAssembly.compile" src/generated/prisma/internal/class.ts
  NODE_OPTIONS=--max-old-space-size=4096 npm run build
  test -f .next/standalone/server.js
  echo "compilado: $(git rev-parse --short HEAD) ($(git branch --show-current))"
}

migrar() { (cd "$FORK" && npx prisma migrate deploy >/dev/null && echo "migraciones al día"); }

esperar() {
  for _ in $(seq 1 90); do curl -fs -o /dev/null http://127.0.0.1:3000/canvix/api/health 2>/dev/null && break; sleep 1; done
  curl -s -o /dev/null -w "Canvix local: %{http_code} → http://localhost:3000/canvix\n" http://127.0.0.1:3000/canvix/api/health
}

start() {
  db; migrar
  [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && { echo "ya está corriendo (pid $(cat "$PIDF"))"; return; }
  test -f "$FORK/.next/standalone/server.js" || build
  cd "$FORK/.next/standalone"
  NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3000 NODE_OPTIONS=--max-old-space-size=1024 \
    nohup node server.js >"$LOGS/canvix.log" 2>&1 &
  echo $! >"$PIDF"
  esperar
}

dev() {
  db; migrar
  cd "$FORK"
  HOSTNAME=127.0.0.1 nohup npx next dev -p 3000 -H 127.0.0.1 >"$LOGS/canvix-dev.log" 2>&1 &
  echo $! >"$PIDF"
  esperar
}

stop() {
  if [ -f "$PIDF" ]; then
    pid=$(cat "$PIDF"); pkill -TERM -P "$pid" 2>/dev/null || true; kill "$pid" 2>/dev/null || true; rm -f "$PIDF"
  fi
  # por si quedó un next huérfano escuchando en 3000 (solo procesos node de este fork)
  for p in $(lsof -nP -tiTCP:3000 -sTCP:LISTEN 2>/dev/null); do
    ps -o command= -p "$p" | grep -q "canvix-jmd/fork" && kill "$p" || true
  done
  if [ -f "$IAPIDF" ]; then pkill -TERM -P "$(cat "$IAPIDF")" 2>/dev/null || true; kill "$(cat "$IAPIDF")" 2>/dev/null || true; rm -f "$IAPIDF"; fi
  if [ -f "$LOGS/ia-web.pid" ]; then kill "$(cat "$LOGS/ia-web.pid")" 2>/dev/null || true; rm -f "$LOGS/ia-web.pid"; fi
  docker_listo && docker stop canvix-local-db >/dev/null 2>&1 || true
  echo "detenido (los datos siguen en el volumen canvix-local-pgdata)"
}

status() {
  c=$(curl -s -o /dev/null -w "%{http_code}" -m 3 http://127.0.0.1:3000/canvix/api/health || true)
  [ "$c" = 200 ] && echo "app: 200 → http://localhost:3000/canvix" || echo "app: apagada"
  curl -s -m 3 http://127.0.0.1:8770/salud || echo "ia-local: apagado"; echo
  docker_listo && docker ps -a --filter name=canvix-local-db --format 'base: {{.Status}}' || echo "Docker apagado"
}

esperar_ia() {
  for _ in $(seq 1 60); do curl -fs -o /dev/null http://127.0.0.1:8770/salud 2>/dev/null && break; sleep 1; done
  curl -s http://127.0.0.1:8770/salud | head -c 400; echo
}

ia() {   # respaldo en Node: el mismo núcleo que corre en el navegador
  [ -f "$IAPIDF" ] && kill -0 "$(cat "$IAPIDF")" 2>/dev/null && { echo "ia-local ya corre"; return; }
  cd "$RAIZ/ia-local/nodo"
  [ -d node_modules ] || npm ci --no-audit --no-fund --loglevel=error
  PUERTO=8770 MODELOS_DIR="$RAIZ/ia-local/modelos/models" nohup node servidor.mjs >"$LOGS/ia-local.log" 2>&1 &
  echo $! >"$IAPIDF"
  esperar_ia
}

ia_py() {   # prototipo de referencia (calidad y medidas); no va al paquete de los alumnos
  [ -f "$IAPIDF" ] && kill -0 "$(cat "$IAPIDF")" 2>/dev/null && { echo "ia-local ya corre"; return; }
  cd "$RAIZ/ia-local"
  REMBG_HOME="$RAIZ/ia-local/modelos" nohup uv run --frozen uvicorn app.main:app --host 127.0.0.1 --port 8770 >"$LOGS/ia-local.log" 2>&1 &
  echo $! >"$IAPIDF"
  esperar_ia
}

ia_web() {
  nohup node "$RAIZ/ia-navegador/servidor.mjs" >"$LOGS/ia-web.log" 2>&1 &
  echo $! >"$LOGS/ia-web.pid"; sleep 1; echo "demo: http://127.0.0.1:8771/ (ábrela tú; el arnés es ia-navegador/medir.mjs)"
}

limpiar() { docker exec canvix-local-db psql -U canvix -d canvix -Atc 'delete from "Design";' ; }

borrar_db() { docker rm -f canvix-local-db >/dev/null 2>&1 || true; docker volume rm canvix-local-pgdata >/dev/null 2>&1 || true; echo "base local borrada"; }

case "${1:-status}" in
  db) db ;; build) build ;; start) start ;; dev) dev ;; stop) stop ;; status) status ;;
  ia) ia ;; ia-py) ia_py ;; ia-web) ia_web ;;
  limpiar) limpiar ;;
  borrar-db) borrar_db ;;
  *) sed -n '2,16p' "$0"; exit 1 ;;
esac
