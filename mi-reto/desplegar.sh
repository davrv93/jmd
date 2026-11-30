#!/usr/bin/env bash
# Despliega Mi reto en el EC2 3.151.56.55. Los retos viven en ~/mi-reto/datos (bind-mount): el deploy no los toca,
# pero antes deja una copia en ~/mi-reto-respaldos/<fecha> (se guardan las últimas 10).
# La clave del profe (CLAVE_PROFE) se crea en el servidor la primera vez, en ~/mi-reto/.env; nunca se imprime.
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# nginx: /etc/nginx/snippets/mi-reto.conf → 127.0.0.1:18731, incluido en /etc/nginx/sites-enabled/jmd-learn después de
# pizarra-duo.conf, con nginx -t antes de recargar (copia previa del sitio en /tmp).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./... && go test -count=1 ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/mi-reto-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/mi-reto/build ~/mi-reto/datos'
scp -q -i "$LLAVE" /tmp/mi-reto-linux $H:mi-reto/build/mi-reto
scp -q -i "$LLAVE" Dockerfile nginx.conf $H:mi-reto/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx mi-reto && sudo ss -ltn | grep -q ':18731 '; then echo "puerto 18731 ocupado"; exit 1; fi
if [ ! -f ~/mi-reto/.env ]; then umask 077; echo "CLAVE_PROFE=$(openssl rand -hex 16)" > ~/mi-reto/.env; echo "clave del profe creada en ~/mi-reto/.env"; fi
F=$(date +%Y%m%d-%H%M%S); mkdir -p ~/mi-reto-respaldos
if [ -n "$(ls -A ~/mi-reto/datos 2>/dev/null)" ]; then sudo cp -a ~/mi-reto/datos ~/mi-reto-respaldos/$F; fi
(ls -1dt ~/mi-reto-respaldos/* 2>/dev/null || true) | tail -n +11 | xargs -r sudo rm -rf
sudo chown -R 65534:65534 ~/mi-reto/datos
cd ~/mi-reto/build && chmod 755 mi-reto
sudo docker build -q -t mi-reto:1 . >/dev/null
sudo docker rm -f mi-reto >/dev/null 2>&1 || true
sudo docker run -d --name mi-reto --restart unless-stopped --memory 32m --memory-swap 48m --read-only --cap-drop ALL \
  --env-file ~/mi-reto/.env -e PORT=18731 -e DATOS=/datos -v ~/mi-reto/datos:/datos \
  -p 127.0.0.1:18731:18731 mi-reto:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/mi-reto.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/mi-reto.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-mi-reto-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/pizarra-duo.conf;'
assert s.count(marca) == 1 and 'mi-reto.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/mi-reto.conf;', 1))
PY
  if ! sudo nginx -t 2>/dev/null; then
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-mi-reto-* | head -1)" /etc/nginx/sites-enabled/jmd-learn
    sudo rm -f /etc/nginx/snippets/mi-reto.conf; echo "nginx -t falló: se restauró el sitio"; exit 1
  fi
  sudo systemctl reload nginx
else
  sudo install -m 644 nginx.conf /etc/nginx/snippets/mi-reto.conf && sudo nginx -t 2>/dev/null && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18731/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Mi reto HTTPS: %{http_code}\n' https://jmd-learn.online/mi-reto/
sudo docker ps --filter name=mi-reto --format '{{.Names}} {{.Status}}'
REMOTO
