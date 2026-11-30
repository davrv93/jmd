#!/usr/bin/env bash
# Despliega Canvix (editor de diseño libre, MIT — github.com/mir-ashiq/canvix) en
# https://jmd-learn.online/canvix/ — EC2 3.151.56.55.
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
#
# Qué hace
#   1. En la Mac: clona el repo en un directorio temporal, fija el commit SHA (tag v0.31.0),
#      aplica canvix-subpath.patch (basePath /canvix + shim de URLs), canvix-es.patch (interfaz
#      en español) y canvix-ajustes.patch (topes de subida por tipo, no sondear plugins apagados,
#      Compartir/Descargar visibles en celular) y sube un .tgz.
#   2. En el servidor: compila (npm ci --ignore-scripts + prisma generate + next build) dentro de
#      un contenedor node:22-slim con tope de RAM/CPU y prioridad baja; arma la imagen de
#      ejecución (Dockerfile.runtime) y reemplaza SOLO el contenedor canvix.
#      Si el código no cambió (misma huella: SHA + los tres parches), se salta la compilación.
#   3. nginx (nginx-paso.sh, bajo `flock /tmp/jmd-nginx.lock`): /etc/nginx/snippets/canvix.conf incluido en
#      /etc/nginx/sites-enabled/jmd-learn justo después de mi-reto.conf, y /etc/nginx/conf.d/canvix-cache.conf;
#      copia del sitio en /tmp, nginx -t antes de recargar (si falla, restaura) y verifica que no falte ningún include.
#
# Contenedores (todo se llama canvix*):
#   canvix     app Next.js, 127.0.0.1:18733 → 3000, --memory 1g (reposo ~120-180 MB; los picos vienen de
#              subir/servir video: la app carga el archivo entero desde Postgres), no root, rootfs de solo lectura
#   canvix-db  Postgres 17 (alpine), --memory 256m, SOLO en la red interna canvix_db, sin puertos
#   redes canvix_web (bridge, para publicar el puerto) y canvix_db (--internal)
#   ~/canvix/pgdata (bind-mount): diseños, cuentas y TODOS los archivos subidos — Canvix guarda
#   imágenes, audio y video como bytea en la tabla "Media" de Postgres (no en disco del contenedor)
#   Límites: imagen 10 MB, audio/video 20 MB por archivo, 150 MB por persona (o cookie anónima).
#   nginx guarda en caché (disco, /var/cache/nginx/canvix, conf.d/canvix-cache.conf) los GET de cada archivo.
# Secretos: ~/canvix/.env (modo 600) se genera en el servidor la primera vez; nunca se imprime.
# IA (desde 27-11-2026): texto → DeepSeek (deepseek-chat), visión/Capas mágicas → Gemini (API compatible
#   con OpenAI). Imagen, edición de imagen y video: APAGADOS. La configuración vive en la tabla AppConfig
#   de Postgres (filas ai.providers y ai.features, en ~/canvix/pgdata), así que un redeploy NO la toca.
#   Las claves se copian en el servidor desde el contenedor lms con ./configurar-ia.sh (nunca pasan por
#   la Mac). Topes por persona (IP) y hora: 30 de IA en total, 6 de Capas mágicas; 300/h para toda la
#   instancia (CANVIX_AI_* abajo), además de los topes por minuto de cada función.
# Stock (Pexels/Pixabay/Freesound), plugins y MCP quedan apagados (sin claves).
#
# Variables opcionales: FORZAR_BUILD=1 (recompila aunque el código no cambie), FORZAR_HORARIO=1.
# Para quitarlo del todo: ver el final de este archivo.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
REPO=https://github.com/mir-ashiq/canvix.git
SHA=5f3948926c04c5a685ad9fc0f9ab2afa57aeaf29   # tag v0.31.0 (2026-11-25)
PUERTO=18733

# Guardia de horario (hora de Lima): nada pesado en el servidor durante el sábado bíblico
# (viernes desde las 17:30 hasta el sábado 18:30). FORZAR_HORARIO=1 la salta.
if [ "${FORZAR_HORARIO:-0}" != 1 ]; then
  dia=$(TZ=America/Lima date +%u); hm=$(TZ=America/Lima date +%H%M)
  if { [ "$dia" = 5 ] && [ "$hm" -ge 1730 ]; } || { [ "$dia" = 6 ] && [ "$hm" -lt 1830 ]; }; then
    echo "Es sábado (viernes 17:30 – sábado 18:30, Lima): no se despliega."; exit 1
  fi
fi

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
git clone --quiet "$REPO" "$TMP/src"
git -C "$TMP/src" -c advice.detachedHead=false checkout -q "$SHA"
test "$(git -C "$TMP/src" rev-parse HEAD)" = "$SHA"
# 1) sub-ruta /canvix  2) interfaz en español  3) ajustes — siempre en este orden
for P in canvix-subpath.patch canvix-es.patch canvix-ajustes.patch; do
  git -C "$TMP/src" apply --check "$PWD/$P"
  git -C "$TMP/src" apply "$PWD/$P"
done
grep -rqi principiantes "$TMP/src/src" && { echo "texto prohibido «principiantes» en la interfaz"; exit 1; } || true
COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata --exclude=.git --exclude=./tests --exclude=./research --exclude=./docs \
  --uid 0 --gid 0 --numeric-owner -cf "$TMP/canvix-src.tar" -C "$TMP/src" .
gzip -n -9 "$TMP/canvix-src.tar"

ssh -i "$LLAVE" $H 'mkdir -p ~/canvix/build'
scp -q -i "$LLAVE" "$TMP/canvix-src.tar.gz" Dockerfile.runtime nginx.conf nginx-cache.conf nginx-paso.sh $H:canvix/build/
HUELLA=$( { echo "$SHA"; cat canvix-subpath.patch canvix-es.patch canvix-ajustes.patch; } | shasum -a 256 | cut -c1-16)
ssh -i "$LLAVE" $H "SHA=$SHA PUERTO=$PUERTO FORZAR_BUILD=${FORZAR_BUILD:-0} HUELLA=$HUELLA bash -s" <<'REMOTO'
set -euo pipefail
B=~/canvix/build
cd $B
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx canvix && sudo ss -ltn | grep -q ":$PUERTO "; then
  echo "puerto $PUERTO ocupado por otro servicio"; exit 1
fi
echo "disco libre: $(df -h / | awk 'NR==2{print $4}')   RAM disponible: $(free -m | awk '/Mem:/{print $7}') MB"

# ── secretos (una sola vez) ─────────────────────────────────────────
if [ ! -f ~/canvix/.env ]; then
  ( umask 077
    PW=$(openssl rand -hex 24)
    printf 'POSTGRES_USER=canvix\nPOSTGRES_DB=canvix\nPOSTGRES_PASSWORD=%s\nDATABASE_URL=postgresql://canvix:%s@canvix-db:5432/canvix?sslmode=disable\n' "$PW" "$PW" > ~/canvix/.env )
  echo "secretos creados en ~/canvix/.env (600)"
fi
chmod 600 ~/canvix/.env

# ── redes, volumen y Postgres ───────────────────────────────────────
sudo docker network inspect canvix_web >/dev/null 2>&1 || sudo docker network create canvix_web >/dev/null
sudo docker network inspect canvix_db  >/dev/null 2>&1 || sudo docker network create --internal canvix_db >/dev/null
# Datos de Postgres (diseños, cuentas y archivos subidos) en ~/canvix/pgdata (bind-mount, dueño uid 70).
# Migración única: la primera versión usó el volumen con nombre canvix_pgdata.
mkdir -p ~/canvix/pgdata
if sudo docker inspect canvix-db --format '{{range .Mounts}}{{.Name}} {{end}}' 2>/dev/null | grep -qw canvix_pgdata; then
  echo "moviendo los datos de Postgres del volumen canvix_pgdata a ~/canvix/pgdata…"
  sudo docker stop canvix >/dev/null 2>&1 || true
  sudo docker stop -t 30 canvix-db >/dev/null
  if [ -z "$(sudo ls -A ~/canvix/pgdata)" ]; then
    sudo docker run --rm --network none -v canvix_pgdata:/de:ro -v ~/canvix/pgdata:/a postgres:17-alpine sh -c 'cp -a /de/. /a/'
  fi
  sudo docker rm canvix-db >/dev/null
fi
sudo chown 70:70 ~/canvix/pgdata && sudo chmod 700 ~/canvix/pgdata
if ! sudo docker ps --format '{{.Names}}' | grep -qx canvix-db; then
  sudo docker image inspect postgres:17-alpine >/dev/null 2>&1 || sudo docker pull -q postgres:17-alpine >/dev/null
  sudo docker rm -f canvix-db >/dev/null 2>&1 || true
  sudo docker run -d --name canvix-db --restart unless-stopped \
    --network canvix_db --memory 256m --memory-swap 384m --shm-size 64m --pids-limit 100 \
    --user 70:70 --cap-drop ALL --security-opt no-new-privileges --read-only \
    --tmpfs /var/run/postgresql:uid=70,gid=70,mode=0775 --tmpfs /tmp:uid=70,gid=70,mode=1777 \
    --env-file ~/canvix/.env -v ~/canvix/pgdata:/var/lib/postgresql/data \
    postgres:17-alpine \
    -c shared_buffers=48MB -c max_connections=40 -c work_mem=4MB -c maintenance_work_mem=32MB \
    -c effective_cache_size=128MB -c wal_buffers=4MB >/dev/null
  echo "canvix-db iniciado"
fi

# ── compilación (solo si el código cambió) ──────────────────────────
NUEVO=$HUELLA   # SHA + parches: mismo código → se salta la compilación
if [ "$FORZAR_BUILD" = 1 ] || [ "$(cat src/.canvix-stamp 2>/dev/null)" != "$NUEVO" ] || [ ! -f src/.next/standalone/server.js ]; then
  rm -rf src && mkdir -p src npm-cache && tar --warning=no-unknown-keyword -xzf canvix-src.tar.gz -C src --no-same-owner
  echo "compilando (contenedor canvix-build: 3 GB, 1,5 CPU, prioridad baja)…"
  T0=$(date +%s)
  sudo docker run --rm --name canvix-build --user "$(id -u):$(id -g)" \
    --memory 3g --memory-swap 4g --cpus 1.5 --cpu-shares 128 --pids-limit 512 \
    --security-opt no-new-privileges \
    -e HOME=/tmp -e npm_config_cache=/npm-cache -e NEXT_TELEMETRY_DISABLED=1 -e CHECKPOINT_DISABLE=1 \
    -e PRISMA_HIDE_UPDATE_MESSAGE=1 -e WORKERS_CI= -e NEXT_PUBLIC_BASE_PATH=/canvix -e NEXT_PUBLIC_CANVIX_PLUGINS=0 \
    -e SITE_URL=https://jmd-learn.online/canvix -e NODE_OPTIONS=--max-old-space-size=2560 \
    -v $B/src:/app -v $B/npm-cache:/npm-cache -w /app node:22-slim sh -ec '
      npm ci --ignore-scripts --no-audit --no-fund --loglevel=error
      npx prisma generate
      node scripts/patch-prisma-wasm.mjs
      grep -q "WebAssembly.compile" src/generated/prisma/internal/class.ts
      npm run build
      test -f .next/standalone/server.js' 2>&1 | grep -vE '^\s*$' | tail -40
  test -f src/.next/standalone/server.js
  echo "$NUEVO" > src/.canvix-stamp
  rm -rf src/node_modules   # ~1,4 GB: el árbol standalone ya trae sus propias copias
  echo "compilado en $(( $(date +%s) - T0 )) s"
else
  echo "código sin cambios ($NUEVO): se reutiliza la compilación"
fi

# ── imagen de ejecución ─────────────────────────────────────────────
rm -rf ctx && mkdir ctx
cp -a src/.next/standalone ctx/standalone
cp -a src/prisma ctx/prisma
cp -a src/docker-entrypoint.sh ctx/
cp Dockerfile.runtime ctx/Dockerfile
ETQ=canvix:${SHA:0:7}-$(date +%Y%m%d%H%M)
nice -n 10 sudo docker build -q -t "$ETQ" ctx >/dev/null
if sudo docker image inspect canvix:actual >/dev/null 2>&1; then sudo docker tag canvix:actual canvix:anterior; fi
sudo docker tag "$ETQ" canvix:actual

# ── contenedor de la app (solo canvix) ──────────────────────────────
sudo docker rm -f canvix >/dev/null 2>&1 || true
sudo docker create --name canvix --restart unless-stopped --init \
  --network canvix_web -p 127.0.0.1:$PUERTO:3000 \
  --memory 1g --memory-swap 1200m --cpus 1.0 --pids-limit 200 \
  --cap-drop ALL --security-opt no-new-privileges --read-only \
  --tmpfs /tmp:size=64m,mode=1777 --tmpfs /app/.next/cache:size=128m,uid=1001,gid=1001 \
  --env-file ~/canvix/.env \
  -e NODE_OPTIONS=--max-old-space-size=640 -e NEXT_TELEMETRY_DISABLED=1 -e CHECKPOINT_DISABLE=1 \
  -e SITE_URL=https://jmd-learn.online/canvix \
  -e CANVIX_MAX_IMAGE_MB=10 -e CANVIX_MAX_MEDIA_MB=20 -e CANVIX_UPLOAD_QUOTA_MB=150 \
  -e CANVIX_AI_POR_HORA=30 -e CANVIX_AI_VISION_POR_HORA=6 -e CANVIX_AI_GLOBAL_POR_HORA=300 \
  canvix:actual >/dev/null
sudo docker network connect canvix_db canvix
sudo docker start canvix >/dev/null
for i in $(seq 1 60); do curl -fsS -o /dev/null http://127.0.0.1:$PUERTO/canvix/api/health && break; sleep 2; done
curl -s -o /dev/null -w "Canvix local: %{http_code}\n" http://127.0.0.1:$PUERTO/canvix/api/health

# ── nginx (con candado: otros deploys editan el mismo sitio) ─────────
chmod 755 nginx-paso.sh
sudo flock -w 180 /tmp/jmd-nginx.lock bash ~/canvix/build/nginx-paso.sh

curl -s -o /dev/null -w 'Canvix HTTPS: %{http_code}\n' https://jmd-learn.online/canvix
curl -s -o /dev/null -w 'LMS HTTPS: %{http_code}\n' https://jmd-learn.online/
curl -s -o /dev/null -w 'Mi reto HTTPS: %{http_code}\n' https://jmd-learn.online/mi-reto/
sudo docker ps --filter name=canvix --format '{{.Names}} {{.Status}} {{.Ports}}'
sudo docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' canvix canvix-db
# imágenes viejas: se quedan actual y anterior
sudo docker images canvix --format '{{.Repository}}:{{.Tag}} {{.ID}}' \
  | grep -vE ':(actual|anterior) ' | awk '{print $2}' | sort -u \
  | while read id; do sudo docker images canvix --format '{{.ID}} {{.Tag}}' | grep -q "^$id \(actual\|anterior\)$" || sudo docker rmi "$id" >/dev/null 2>&1 || true; done
REMOTO

# ── Volver a la versión anterior ────────────────────────────────────
#   ssh … 'sudo docker tag canvix:anterior canvix:actual' y re-crear el contenedor como arriba
#   (o simplemente volver a correr este script con el SHA/patch anteriores).
#
# ── Quitarlo del todo (borra los diseños y archivos de los alumnos) ─
#   Respaldo previo de la base:
#     ssh … 'sudo docker exec canvix-db pg_dump -U canvix canvix | gzip > ~/canvix-$(date +%F).sql.gz'
#   ssh -i ~/Downloads/curdilmer.pem ubuntu@3.151.56.55 '
#     sudo flock -w 180 /tmp/jmd-nginx.lock bash -c "
#       cp -p /etc/nginx/sites-enabled/jmd-learn /tmp/jmd-learn.antes-quitar-canvix-\$(date +%s)
#       sed -i \"\\#include /etc/nginx/snippets/canvix.conf;#d\" /etc/nginx/sites-enabled/jmd-learn
#       rm -f /etc/nginx/snippets/canvix.conf /etc/nginx/conf.d/canvix-cache.conf
#       nginx -t && systemctl reload nginx"
#     sudo rm -rf /var/cache/nginx/canvix
#     sudo docker rm -f canvix canvix-db
#     sudo docker network rm canvix_web canvix_db
#     sudo docker rmi $(sudo docker images canvix -q | sort -u) postgres:17-alpine
#     sudo rm -rf ~/canvix          # ← incluye pgdata (datos) y .env (secretos)'
