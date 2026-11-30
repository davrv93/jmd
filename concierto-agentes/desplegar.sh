#!/usr/bin/env bash
# Despliega el contenedor concierto-agentes en el EC2 3.151.56.55 (https://jmd-learn.online/concierto-agentes/, puerto 18798).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# La tabla vive en memoria: redesplegar la vacía.
# nginx: /etc/nginx/snippets/concierto-agentes.conf, incluido en /etc/nginx/sites-enabled/jmd-learn (archivo, no symlink)
# antes de tienda-sol.conf, con nginx -t antes de recargar. Solo se registra la primera vez.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./... && go test ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/concierto-agentes-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/concierto-agentes/build'
scp -i "$LLAVE" /tmp/concierto-agentes-linux $H:concierto-agentes/build/concierto
scp -i "$LLAVE" Dockerfile nginx.conf $H:concierto-agentes/build/
# La canción (fragmento de 44 s y su partitura) va a una carpeta montada solo lectura, nunca dentro de la imagen.
ssh -i "$LLAVE" $H 'mkdir -p ~/concierto-agentes/medios'
scp -i "$LLAVE" medios/cancion.mp3 medios/cancion.json $H:concierto-agentes/medios/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
cd ~/concierto-agentes/build && chmod 755 concierto
chmod 644 ~/concierto-agentes/medios/*
sudo docker build -q -t concierto-agentes:1 . >/dev/null
sudo docker rm -f concierto-agentes >/dev/null 2>&1 || true
sudo docker run -d --name concierto-agentes --restart unless-stopped --memory 64m --memory-swap 96m --pids-limit 64 \
  --read-only --security-opt no-new-privileges --cap-drop ALL \
  -e SALA_LMS=https://jmd-learn.online -e SALA_MEDIOS=/medios -v /home/ubuntu/concierto-agentes/medios:/medios:ro -p 127.0.0.1:18798:18798 concierto-agentes:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/concierto-agentes.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/concierto-agentes.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-concierto-agentes-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/tienda-sol.conf;'
assert marca in s and 'concierto-agentes.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/concierto-agentes.conf;\n' + marca, 1))
PY
  sudo nginx -t && sudo systemctl reload nginx && sleep 3   # la recarga tarda un instante: sin la pausa, la comprobación da 404
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18798/api/salud && break; sleep 1; done
curl -s -o /dev/null -w 'Concierto de Agentes HTTPS: %{http_code}\n' https://jmd-learn.online/concierto-agentes/
curl -s https://jmd-learn.online/concierto-agentes/api/salud; echo
sudo docker ps --filter name=concierto-agentes --format '{{.Names}} {{.Status}}'
REMOTO
