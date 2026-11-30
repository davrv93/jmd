#!/usr/bin/env bash
# Despliega «Entrevista a Rosa» en el EC2 3.151.56.55 (https://jmd-learn.online/entrevista/).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Sin datos que respaldar: el contenedor no guarda nada (solo cuenta turnos en memoria).
# La llave de DeepSeek (respaldo cuando el clasificador duda) vive en ~/entrevista/.env (modo 600) como
# DEEPSEEK_API_KEY; se copia una sola vez desde la configuración de Canvix con llave-deepseek.sh y nunca se imprime.
# Si .env no tiene llave, Rosa funciona igual y, cuando no entiende, pide reformular la pregunta.
# nginx: /etc/nginx/snippets/entrevista-rosa.conf → 127.0.0.1:18742, incluido en /etc/nginx/sites-enabled/jmd-learn
# justo después de lluvia-de-ideas.conf; todo dentro de «flock /tmp/jmd-nginx.lock», con nginx -t y vuelta atrás.
# Para quitarla: ver el final de este archivo.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
PUERTO=18742
gofmt -l . | (! grep .) && go vet ./... && go test -count=1 ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/entrevista-rosa-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/entrevista/build'
scp -q -i "$LLAVE" /tmp/entrevista-rosa-linux $H:entrevista/build/entrevista-rosa
scp -q -i "$LLAVE" Dockerfile nginx.conf nginx-instalar.sh $H:entrevista/build/
ssh -i "$LLAVE" $H PUERTO=$PUERTO bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx entrevista-rosa && sudo ss -ltn | grep -q ":$PUERTO "; then echo "puerto $PUERTO ocupado"; exit 1; fi
if [ ! -f ~/entrevista/.env ]; then (umask 077; : > ~/entrevista/.env); echo "~/entrevista/.env creado vacío (sin respaldo DeepSeek)"; fi
chmod 600 ~/entrevista/.env
cd ~/entrevista/build && chmod 755 entrevista-rosa && cp /etc/ssl/certs/ca-certificates.crt .
sudo docker build -q -t entrevista-rosa:1 . >/dev/null
sudo docker rm -f entrevista-rosa >/dev/null 2>&1 || true
sudo docker run -d --name entrevista-rosa --restart unless-stopped --memory 64m --memory-swap 96m --pids-limit 64 \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --env-file ~/entrevista/.env -e PORT=$PUERTO \
  -p 127.0.0.1:$PUERTO:$PUERTO entrevista-rosa:1 >/dev/null
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:$PUERTO/api/salud && break; sleep 1; done
curl -fsS http://127.0.0.1:$PUERTO/api/salud || { echo "el contenedor no responde"; sudo docker logs --tail 20 entrevista-rosa; exit 1; }
echo
sudo flock -w 120 /tmp/jmd-nginx.lock bash ~/entrevista/build/nginx-instalar.sh ~/entrevista/build/nginx.conf
sleep 1
for u in https://jmd-learn.online/ https://jmd-learn.online/mi-reto/ https://jmd-learn.online/lluvia-de-ideas/ https://jmd-learn.online/entrevista/ https://jmd-learn.online/entrevista/api/salud https://jmd-learn.online/entrevista/rosa.glb; do
  curl -s -o /dev/null -w "%{http_code} %{size_download} B $u\n" "$u"
done
if grep -q 'snippets/canvix.conf' /etc/nginx/sites-enabled/jmd-learn; then curl -s -o /dev/null -w "%{http_code} https://jmd-learn.online/canvix\n" https://jmd-learn.online/canvix; fi
sudo docker ps --filter name=entrevista-rosa --format '{{.Names}} {{.Status}} {{.Ports}}'
REMOTO
# Quitarla del servidor (dentro del candado de nginx):
#   ssh -i "$LLAVE" ubuntu@3.151.56.55 'sudo flock /tmp/jmd-nginx.lock bash -c "cp -p /etc/nginx/sites-enabled/jmd-learn /tmp/jmd-learn.antes-quitar-entrevista-\$(date +%s) && sed -i \"\\#include /etc/nginx/snippets/entrevista-rosa.conf;#d\" /etc/nginx/sites-enabled/jmd-learn && rm -f /etc/nginx/snippets/entrevista-rosa.conf && nginx -t && systemctl reload nginx" && sudo docker rm -f entrevista-rosa && sudo docker rmi entrevista-rosa:1 && rm -rf ~/entrevista'
