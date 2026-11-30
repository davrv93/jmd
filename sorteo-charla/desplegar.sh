#!/usr/bin/env bash
# Redespliega el contenedor sorteo-charla en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-charla-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-charla/build ~/sorteo-charla/datos'
scp -q -i "$LLAVE" /tmp/sorteo-charla-linux $H:sorteo-charla/build/sorteo
scp -q -i "$LLAVE" Dockerfile $H:sorteo-charla/build/Dockerfile
ssh -i "$LLAVE" $H 'set -e; cd ~/sorteo-charla
  [ -f .env ] || { umask 077; printf "SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nSORTEO_TOTAL=12\nPORT=18741\n" "$(openssl rand -hex 16)" > .env; }
  chmod 755 build/sorteo && sudo chown 65534:65534 datos && sudo docker build -q -t sorteo-charla:1 build >/dev/null
  sudo docker rm -f sorteo-charla >/dev/null 2>&1 || true
  sudo docker run -d --name sorteo-charla --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
    --env-file /home/ubuntu/sorteo-charla/.env -v /home/ubuntu/sorteo-charla/datos:/datos -p 127.0.0.1:18741:18741 sorteo-charla:1 >/dev/null
  sleep 1; curl -fsS 127.0.0.1:18741/api/estado; echo'
