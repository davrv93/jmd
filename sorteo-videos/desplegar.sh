#!/usr/bin/env bash
# Despliega el sorteo «Videos con IA para tu negocio» · Grupo 1 en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Público: https://jmd-learn.online/sorteo-videos/   Panel: https://jmd-learn.online/sorteo-videos/admin?k=<clave>
# Clave: /home/ubuntu/sorteo-videos/.env (modo 600, SORTEO_CLAVE=...). Si no existe, se genera y NO se imprime.
# Datos: /home/ubuntu/sorteo-videos/datos/estado.json (volumen /datos, dueño 65534): redesplegar no borra nada.
# nginx: /etc/nginx/snippets/sorteo-videos.conf → 127.0.0.1:18735, incluido en /etc/nginx/sites-enabled/jmd-learn
# después de sorteo-qwen.conf, con copia previa del sitio en /tmp y nginx -t antes de recargar (si falla, se restaura).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-videos-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-videos/build ~/sorteo-videos/datos'
scp -q -i "$LLAVE" /tmp/sorteo-videos-linux $H:sorteo-videos/build/sorteo-videos
scp -q -i "$LLAVE" Dockerfile nginx.conf $H:sorteo-videos/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
cd ~/sorteo-videos
if [ ! -f .env ]; then
  (umask 077; printf 'SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nPORT=18735\n' "$(openssl rand -hex 16)" > .env)
  echo "clave nueva guardada en ~/sorteo-videos/.env"
fi
chmod 600 .env
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx sorteo-videos && sudo ss -ltn | grep -q ':18735 '; then echo "puerto 18735 ocupado"; exit 1; fi
sudo chown 65534:65534 datos && sudo chmod 700 datos
cd build && chmod 755 sorteo-videos
sudo docker build -q -t sorteo-videos:1 . >/dev/null
sudo docker rm -f sorteo-videos >/dev/null 2>&1 || true
sudo docker run -d --name sorteo-videos --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
  --security-opt no-new-privileges --env-file /home/ubuntu/sorteo-videos/.env -v /home/ubuntu/sorteo-videos/datos:/datos \
  -p 127.0.0.1:18735:18735 sorteo-videos:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/sorteo-videos.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-videos.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-sorteo-videos-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/sorteo-qwen.conf;'
assert s.count(marca) == 1 and 'sorteo-videos.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/sorteo-videos.conf;', 1))
PY
  if ! sudo nginx -t 2>/dev/null; then
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-sorteo-videos-* | head -1)" /etc/nginx/sites-enabled/jmd-learn
    sudo rm -f /etc/nginx/snippets/sorteo-videos.conf; echo "nginx -t falló: se restauró el sitio"; exit 1
  fi
  sudo systemctl reload nginx
else
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-videos.conf && sudo nginx -t 2>/dev/null && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18735/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Sorteo Videos HTTPS: %{http_code}\n' https://jmd-learn.online/sorteo-videos/
sudo docker ps --filter name=sorteo-videos --format '{{.Names}} {{.Status}}'
REMOTO
