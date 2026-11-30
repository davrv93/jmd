#!/usr/bin/env bash
# Laboratorio de la etapa 3 (productividad): worktree wt-productividad, puerto 3013, base canvix_prod_local.
# (El puerto 3003 lo ocupa un «hyperframes preview» ajeno desde el 27-11; no se toca.)
#   ./lab.sh build | start | stop | status | ia (configura Gemini en el espacio de texto, sin imprimir la clave)
set -euo pipefail
WT=$HOME/Documents/jmd/canvix-jmd/wt-productividad
LOGS=$HOME/Documents/jmd/canvix-jmd/pruebas/productividad/logs; mkdir -p "$LOGS"
PIDF=$LOGS/canvix-3013.pid
export PATH=$HOME/.nvm/versions/node/v22.23.1/bin:$PATH
export NEXT_TELEMETRY_DISABLED=1 CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
export NEXT_PUBLIC_BASE_PATH=/canvix NEXT_PUBLIC_CANVIX_PLUGINS=0
export SITE_URL=http://localhost:3013/canvix
export DATABASE_URL='postgresql://canvix:canvix_local@127.0.0.1:55432/canvix_prod_local?sslmode=disable'
export CANVIX_MAX_IMAGE_MB=10 CANVIX_MAX_MEDIA_MB=20 CANVIX_UPLOAD_QUOTA_MB=150
export CANVIX_AI_POR_HORA=${CANVIX_AI_POR_HORA:-30} CANVIX_AI_VISION_POR_HORA=6 CANVIX_AI_GLOBAL_POR_HORA=300
case "${1:-status}" in
  build)
    cd "$WT"
    npx prisma generate >/dev/null && node scripts/patch-prisma-wasm.mjs >/dev/null
    NODE_OPTIONS=--max-old-space-size=4096 npm run build >"$LOGS/build.log" 2>&1 || { tail -40 "$LOGS/build.log"; exit 1; }
    test -f .next/standalone/server.js && echo "compilado $(git rev-parse --short HEAD) + cambios sin commit" ;;
  start)
    docker start canvix-local-db >/dev/null 2>&1 || true
    for _ in $(seq 1 30); do docker exec canvix-local-db pg_isready -q -U canvix && break; sleep 1; done
    (cd "$WT" && npx prisma migrate deploy >/dev/null && echo "migraciones al día")
    [ -f "$PIDF" ] && kill -0 "$(cat "$PIDF")" 2>/dev/null && { echo "ya corre (pid $(cat "$PIDF"))"; exit 0; }
    cd "$WT/.next/standalone"
    NODE_ENV=production HOSTNAME=127.0.0.1 PORT=3013 NODE_OPTIONS=--max-old-space-size=1024 nohup node server.js >"$LOGS/canvix-3013.log" 2>&1 &
    echo $! >"$PIDF"
    for _ in $(seq 1 90); do curl -fs -o /dev/null http://127.0.0.1:3013/canvix/api/health 2>/dev/null && break; sleep 1; done
    curl -s -o /dev/null -w "Canvix etapa 3: %{http_code} → http://localhost:3013/canvix\n" http://127.0.0.1:3013/canvix/api/health ;;
  stop)
    [ -f "$PIDF" ] && { kill "$(cat "$PIDF")" 2>/dev/null || true; rm -f "$PIDF"; echo detenido; } || echo "no corría" ;;
  status)
    curl -s -o /dev/null -w "app 3013: %{http_code}\n" -m 3 http://127.0.0.1:3013/canvix/api/health || echo "app 3013: apagada" ;;
  ia)
    # Gemini (API compatible con OpenAI) en el espacio de TEXTO de la base local; la clave se lee del archivo y va por stdin.
    MODELO=${MODELO:-gemini-2.5-flash} python3 -I - <<'PY'
import json, os, re, subprocess, sys
txt = open(os.path.expanduser('~/.config/jmd/gemini.env')).read()
m = re.search(r'^\s*(?:export\s+)?GEMINI_API_KEY\s*=\s*["\']?([^"\'\s]+)', txt, re.M)
if not m: sys.exit('no hay GEMINI_API_KEY en ~/.config/jmd/gemini.env')
key = m.group(1)
prov = {'providers': [{'id': 'pgemini', 'label': 'Gemini', 'baseUrl': 'https://generativelanguage.googleapis.com/v1beta/openai', 'apiKey': key}],
        'slots': {'text': {'providerId': 'pgemini', 'model': os.environ['MODELO']}}}
j = json.dumps(prov)
assert '$cfg$' not in j
sql = ('INSERT INTO "AppConfig"(key, value, "updatedAt") VALUES (\'ai.providers\', $cfg$' + j + '$cfg$::jsonb, now()) '
       'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now();\n')
r = subprocess.run(['docker', 'exec', '-i', 'canvix-local-db', 'psql', '-U', 'canvix', '-d', 'canvix_prod_local', '-q', '-v', 'ON_ERROR_STOP=1'], input=sql, capture_output=True, text=True)
if r.returncode: sys.exit('psql falló: ' + r.stderr.replace(key, '***')[:300])
print('espacio de texto → Gemini', os.environ['MODELO'], '(clave presente:', bool(key), ')')
PY
    ;;
esac
