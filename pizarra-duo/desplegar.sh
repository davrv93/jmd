#!/usr/bin/env bash
# Despliega Pizarra Dúo en el EC2 3.151.56.55 (salas en memoria: redesplegar cierra las salas abiertas).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# nginx: /etc/nginx/snippets/pizarra-duo.conf → 127.0.0.1:18725, incluido en /etc/nginx/sites-enabled/jmd-learn
# después de rsg-ingreso.conf, con nginx -t antes de recargar (copia previa del sitio en /tmp).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/pizarra-duo-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/pizarra-duo/build'
scp -q -i "$LLAVE" /tmp/pizarra-duo-linux $H:pizarra-duo/build/pizarra-duo
scp -q -i "$LLAVE" Dockerfile nginx.conf $H:pizarra-duo/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx pizarra-duo && sudo ss -ltn | grep -q ':18725 '; then echo "puerto 18725 ocupado"; exit 1; fi
cd ~/pizarra-duo/build && chmod 755 pizarra-duo
sudo docker build -q -t pizarra-duo:1 . >/dev/null
sudo docker rm -f pizarra-duo >/dev/null 2>&1 || true
sudo docker run -d --name pizarra-duo --restart unless-stopped --memory 48m --memory-swap 64m --read-only --cap-drop ALL \
  -e PORT=18725 -p 127.0.0.1:18725:18725 pizarra-duo:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/pizarra-duo.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/pizarra-duo.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-pizarra-duo-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/rsg-ingreso.conf;'
assert s.count(marca) == 1 and 'pizarra-duo.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/pizarra-duo.conf;', 1))
PY
  if ! sudo nginx -t 2>/dev/null; then
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-pizarra-duo-* | head -1)" /etc/nginx/sites-enabled/jmd-learn
    sudo rm -f /etc/nginx/snippets/pizarra-duo.conf; echo "nginx -t falló: se restauró el sitio"; exit 1
  fi
  sudo systemctl reload nginx
else
  sudo install -m 644 nginx.conf /etc/nginx/snippets/pizarra-duo.conf && sudo nginx -t 2>/dev/null && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18725/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Pizarra Dúo HTTPS: %{http_code}\n' https://jmd-learn.online/pizarra-duo/
sudo docker ps --filter name=pizarra-duo --format '{{.Names}} {{.Status}}'
REMOTO
