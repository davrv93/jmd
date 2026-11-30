#!/usr/bin/env bash
# Despliega el sorteo «Orquestación con Qwen Coder» en el EC2 3.151.56.55 (no toca el estado ni la clave).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Público: https://jmd-learn.online/sorteo-qwen/   Panel: https://jmd-learn.online/sorteo-qwen/admin?k=<clave>
# Clave: /home/ubuntu/sorteo-qwen/.env (modo 600, SORTEO_CLAVE=...). Si no existe, se genera y NO se imprime.
# Datos: /home/ubuntu/sorteo-qwen/datos/estado.json (volumen /datos, dueño 65534): redesplegar no borra nada.
# nginx: /etc/nginx/snippets/sorteo-qwen.conf → 127.0.0.1:18730, incluido en /etc/nginx/sites-enabled/jmd-learn
# después de pizarra-duo.conf, con copia previa del sitio en /tmp y nginx -t antes de recargar (si falla, se restaura).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-qwen-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-qwen/build ~/sorteo-qwen/datos'
scp -q -i "$LLAVE" /tmp/sorteo-qwen-linux $H:sorteo-qwen/build/sorteo-qwen
scp -q -i "$LLAVE" Dockerfile nginx.conf $H:sorteo-qwen/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
cd ~/sorteo-qwen
if [ ! -f .env ]; then
  (umask 077; printf 'SORTEO_CLAVE=%s\nSORTEO_DATOS=/datos\nPORT=18730\n' "$(openssl rand -hex 16)" > .env)
  echo "clave nueva guardada en ~/sorteo-qwen/.env"
fi
chmod 600 .env
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx sorteo-qwen && sudo ss -ltn | grep -q ':18730 '; then echo "puerto 18730 ocupado"; exit 1; fi
sudo chown 65534:65534 datos && sudo chmod 700 datos
cd build && chmod 755 sorteo-qwen
sudo docker build -q -t sorteo-qwen:1 . >/dev/null
sudo docker rm -f sorteo-qwen >/dev/null 2>&1 || true
sudo docker run -d --name sorteo-qwen --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
  --security-opt no-new-privileges --env-file /home/ubuntu/sorteo-qwen/.env -v /home/ubuntu/sorteo-qwen/datos:/datos \
  -p 127.0.0.1:18730:18730 sorteo-qwen:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/sorteo-qwen.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-qwen.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-sorteo-qwen-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/pizarra-duo.conf;'
assert s.count(marca) == 1 and 'sorteo-qwen.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/sorteo-qwen.conf;', 1))
PY
  if ! sudo nginx -t 2>/dev/null; then
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-sorteo-qwen-* | head -1)" /etc/nginx/sites-enabled/jmd-learn
    sudo rm -f /etc/nginx/snippets/sorteo-qwen.conf; echo "nginx -t falló: se restauró el sitio"; exit 1
  fi
  sudo systemctl reload nginx
else
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-qwen.conf && sudo nginx -t 2>/dev/null && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18730/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Sorteo Qwen HTTPS: %{http_code}\n' https://jmd-learn.online/sorteo-qwen/
sudo docker ps --filter name=sorteo-qwen --format '{{.Names}} {{.Status}}'
REMOTO
