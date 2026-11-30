#!/usr/bin/env bash
# Despliega el sorteo basket con viento (en vivo, WebSocket: 6 encestes en 25 s) en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Público: https://jmd-learn.online/sorteo-basket-viento/   Panel: https://jmd-learn.online/sorteo-basket-viento/admin?k=<clave>
# Clave: /home/ubuntu/sorteo-basket-viento/.env (modo 600, SORTEO_CLAVE=...). Si no existe, se genera y NO se imprime.
# Datos: /home/ubuntu/sorteo-basket-viento/datos/estado.json (volumen /datos, dueño 65534): redesplegar no borra nada.
# nginx: /etc/nginx/snippets/sorteo-basket-viento.conf → 127.0.0.1:18751, incluido en /etc/nginx/sites-enabled/jmd-learn
# después de sorteo-basket.conf (con cabeceras de WebSocket y proxy_read_timeout largo), con copia previa del sitio en /tmp y nginx -t antes de recargar (si falla, se restaura).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-basket-viento-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-basket-viento/build ~/sorteo-basket-viento/datos'
scp -q -i "$LLAVE" /tmp/sorteo-basket-viento-linux $H:sorteo-basket-viento/build/sorteo-basket-viento
scp -q -i "$LLAVE" Dockerfile nginx.conf $H:sorteo-basket-viento/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
cd ~/sorteo-basket-viento
if [ ! -f .env ]; then
  (umask 077; printf 'SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nPORT=18751\n' "$(openssl rand -hex 16)" > .env)
  echo "clave nueva guardada en ~/sorteo-basket-viento/.env"
fi
chmod 600 .env
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx sorteo-basket-viento && sudo ss -ltn | grep -q ':18751 '; then echo "puerto 18751 ocupado"; exit 1; fi
sudo chown 65534:65534 datos && sudo chmod 700 datos
cd build && chmod 755 sorteo-basket-viento
sudo docker build -q -t sorteo-basket-viento:1 . >/dev/null
sudo docker rm -f sorteo-basket-viento >/dev/null 2>&1 || true
sudo docker run -d --name sorteo-basket-viento --restart unless-stopped --memory 64m --memory-swap 96m --read-only --cap-drop ALL \
  --security-opt no-new-privileges --env-file /home/ubuntu/sorteo-basket-viento/.env -v /home/ubuntu/sorteo-basket-viento/datos:/datos \
  -p 127.0.0.1:18751:18751 sorteo-basket-viento:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/sorteo-basket-viento.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-basket-viento.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-sorteo-basket-viento-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/sorteo-basket.conf;'
assert s.count(marca) == 1 and 'sorteo-basket-viento.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/sorteo-basket-viento.conf;', 1))
PY
  if ! sudo nginx -t 2>/dev/null; then
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-sorteo-basket-viento-* | head -1)" /etc/nginx/sites-enabled/jmd-learn
    sudo rm -f /etc/nginx/snippets/sorteo-basket-viento.conf; echo "nginx -t falló: se restauró el sitio"; exit 1
  fi
  sudo systemctl reload nginx
else
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-basket-viento.conf && sudo nginx -t 2>/dev/null && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18751/api/salud && break; sleep 1; done
sleep 2  # el reload de nginx es asíncrono: sin esta pausa la primera petición puede dar 404
curl -s -o /dev/null -w 'Sorteo basket con viento HTTPS: %{http_code}\n' https://jmd-learn.online/sorteo-basket-viento/
curl --http1.1 -s -o /dev/null -m 3 -w 'WebSocket (101 = bien): %{http_code}\n' -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' -H 'Origin: https://jmd-learn.online' \
  https://jmd-learn.online/sorteo-basket-viento/ws || true
sudo docker ps --filter name=sorteo-basket-viento --format '{{.Names}} {{.Status}}'
REMOTO
