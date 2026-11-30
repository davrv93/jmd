#!/usr/bin/env bash
# Redespliega el contenedor sorteo-openrouter en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-openrouter-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-openrouter/build ~/sorteo-openrouter/datos'
scp -q -i "$LLAVE" /tmp/sorteo-openrouter-linux $H:sorteo-openrouter/build/sorteo
scp -q -i "$LLAVE" Dockerfile $H:sorteo-openrouter/build/Dockerfile
ssh -i "$LLAVE" $H 'set -e; cd ~/sorteo-openrouter
  [ -f .env ] || { umask 077; printf "SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nSORTEO_TOTAL=12\nPORT=18715\n" "$(head -c 18 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 22)" > .env; }
  chmod 755 build/sorteo && sudo chown 65534:65534 datos && sudo docker build -q -t sorteo-openrouter:1 build >/dev/null
  sudo docker rm -f sorteo-openrouter >/dev/null 2>&1 || true
  sudo docker run -d --name sorteo-openrouter --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
    --env-file /home/ubuntu/sorteo-openrouter/.env -v /home/ubuntu/sorteo-openrouter/datos:/datos -p 127.0.0.1:18715:18715 sorteo-openrouter:1 >/dev/null
  sleep 1; curl -fsS 127.0.0.1:18715/api/estado; echo'
