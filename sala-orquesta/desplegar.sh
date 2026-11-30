#!/usr/bin/env bash
# Despliega el contenedor sala-orquesta en el EC2 3.151.56.55 (https://jmd-learn.online/sala-orquesta/, puerto 18797).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# La sala vive en memoria: redesplegar la vacía (puntajes y encargos). No lo hagas en plena ronda.
# nginx: /etc/nginx/snippets/sala-orquesta.conf, incluido en /etc/nginx/sites-enabled/jmd-learn (archivo, no symlink)
# antes de tienda-sol.conf, con nginx -t antes de recargar. Solo se registra la primera vez.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./... && go test ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sala-orquesta-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sala-orquesta/build'
scp -i "$LLAVE" /tmp/sala-orquesta-linux $H:sala-orquesta/build/sala
scp -i "$LLAVE" Dockerfile nginx.conf $H:sala-orquesta/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
cd ~/sala-orquesta/build && chmod 755 sala
sudo docker build -q -t sala-orquesta:1 . >/dev/null
sudo docker rm -f sala-orquesta >/dev/null 2>&1 || true
sudo docker run -d --name sala-orquesta --restart unless-stopped --memory 64m --memory-swap 96m --pids-limit 64 \
  --read-only --security-opt no-new-privileges --cap-drop ALL \
  -e SALA_LMS=https://jmd-learn.online -p 127.0.0.1:18797:18797 sala-orquesta:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/sala-orquesta.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sala-orquesta.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-sala-orquesta-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/tienda-sol.conf;'
assert marca in s and 'sala-orquesta.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/sala-orquesta.conf;\n' + marca, 1))
PY
  sudo nginx -t && sudo systemctl reload nginx && sleep 3   # la recarga tarda un instante: sin la pausa, la comprobación da 404
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18797/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Sala de Orquesta HTTPS: %{http_code}\n' https://jmd-learn.online/sala-orquesta/
curl -s https://jmd-learn.online/sala-orquesta/api/salud; echo
sudo docker ps --filter name=sala-orquesta --format '{{.Names}} {{.Status}}'
REMOTO
