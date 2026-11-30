#!/usr/bin/env bash
# Despliega Lluvia de ideas en el EC2 3.151.56.55. La tabla vive en ~/lluvia-de-ideas/datos/marcas.json (bind-mount):
# el deploy no la toca, pero antes deja una copia en ~/lluvia-de-ideas-respaldos/<fecha> (se guardan las últimas 10).
# La clave del admin (CLAVE_ADMIN) se crea en el servidor la primera vez, en ~/lluvia-de-ideas/.env (modo 600); nunca se imprime.
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Admin: https://jmd-learn.online/lluvia-de-ideas/admin?k=<CLAVE_ADMIN>
# nginx: /etc/nginx/snippets/lluvia-de-ideas.conf → 127.0.0.1:18738, incluido en /etc/nginx/sites-enabled/jmd-learn
# justo después de mi-reto.conf; todo dentro de «flock /tmp/jmd-nginx.lock», con nginx -t y vuelta atrás si falla.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
PUERTO=18738
gofmt -l . | (! grep .) && go vet ./... && go test -count=1 ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/lluvia-de-ideas-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/lluvia-de-ideas/build ~/lluvia-de-ideas/datos'
scp -q -i "$LLAVE" /tmp/lluvia-de-ideas-linux $H:lluvia-de-ideas/build/lluvia-de-ideas
scp -q -i "$LLAVE" Dockerfile nginx.conf nginx-instalar.sh $H:lluvia-de-ideas/build/
ssh -i "$LLAVE" $H PUERTO=$PUERTO bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx lluvia-de-ideas && sudo ss -ltn | grep -q ":$PUERTO "; then echo "puerto $PUERTO ocupado"; exit 1; fi
if [ ! -f ~/lluvia-de-ideas/.env ]; then (umask 077; echo "CLAVE_ADMIN=$(openssl rand -hex 20)" > ~/lluvia-de-ideas/.env); echo "clave del admin creada en ~/lluvia-de-ideas/.env"; fi
chmod 600 ~/lluvia-de-ideas/.env
F=$(date +%Y%m%d-%H%M%S); mkdir -p ~/lluvia-de-ideas-respaldos
if [ -n "$(sudo ls -A ~/lluvia-de-ideas/datos 2>/dev/null)" ]; then sudo cp -a ~/lluvia-de-ideas/datos ~/lluvia-de-ideas-respaldos/$F; fi
(ls -1dt ~/lluvia-de-ideas-respaldos/* 2>/dev/null || true) | tail -n +11 | xargs -r sudo rm -rf
sudo chown -R 65534:65534 ~/lluvia-de-ideas/datos
cd ~/lluvia-de-ideas/build && chmod 755 lluvia-de-ideas
sudo docker build -q -t lluvia-de-ideas:1 . >/dev/null
sudo docker rm -f lluvia-de-ideas >/dev/null 2>&1 || true
sudo docker run -d --name lluvia-de-ideas --restart unless-stopped --memory 48m --memory-swap 64m --pids-limit 64 \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --env-file ~/lluvia-de-ideas/.env -e PORT=$PUERTO -e DATOS=/datos -v ~/lluvia-de-ideas/datos:/datos \
  -p 127.0.0.1:$PUERTO:$PUERTO lluvia-de-ideas:1 >/dev/null
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:$PUERTO/api/salud && break; sleep 1; done
curl -fsS http://127.0.0.1:$PUERTO/api/salud >/dev/null || { echo "el contenedor no responde"; sudo docker logs --tail 20 lluvia-de-ideas; exit 1; }
sudo flock -w 120 /tmp/jmd-nginx.lock bash ~/lluvia-de-ideas/build/nginx-instalar.sh ~/lluvia-de-ideas/build/nginx.conf
sleep 1
for u in https://jmd-learn.online/ https://jmd-learn.online/mi-reto/ https://jmd-learn.online/lluvia-de-ideas/ https://jmd-learn.online/lluvia-de-ideas/api/salud; do
  curl -s -o /dev/null -w "%{http_code} $u\n" "$u"
done
if grep -q 'snippets/canvix.conf' /etc/nginx/sites-enabled/jmd-learn; then curl -s -o /dev/null -w "%{http_code} https://jmd-learn.online/canvix/\n" https://jmd-learn.online/canvix/; fi
sudo docker ps --filter name=lluvia-de-ideas --format '{{.Names}} {{.Status}} {{.Ports}}'
REMOTO
