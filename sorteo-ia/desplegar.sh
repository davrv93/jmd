#!/usr/bin/env bash
# Redespliega el contenedor sorteo-ia en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Público: https://jmd-learn.online/sorteo-ia/ · contenedor en 127.0.0.1:18746 · snippet /etc/nginx/snippets/sorteo-ia.conf
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-ia-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-ia/build ~/sorteo-ia/datos'
scp -q -i "$LLAVE" /tmp/sorteo-ia-linux $H:sorteo-ia/build/sorteo
scp -q -i "$LLAVE" Dockerfile $H:sorteo-ia/build/Dockerfile
ssh -i "$LLAVE" $H 'set -e; cd ~/sorteo-ia
  [ -f .env ] || { umask 077; printf "SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nPORT=18746\n" "$(openssl rand -hex 16)" > .env; }
  chmod 600 .env
  chmod 755 build/sorteo && sudo chown 65534:65534 datos && sudo docker build -q -t sorteo-ia:1 build >/dev/null
  sudo docker rm -f sorteo-ia >/dev/null 2>&1 || true
  sudo docker run -d --name sorteo-ia --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
    --env-file /home/ubuntu/sorteo-ia/.env -v /home/ubuntu/sorteo-ia/datos:/datos -p 127.0.0.1:18746:18746 sorteo-ia:1 >/dev/null
  sleep 1; curl -fsS 127.0.0.1:18746/api/estado; echo'
