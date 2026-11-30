#!/usr/bin/env bash
# Despliega el sorteo «La carta 10» (contenedor sorteo-cartas) en el EC2 3.151.56.55.
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# No toca la ronda en curso: el mazo y los participantes viven en ~/sorteo-cartas/datos/cartas.json.
# Premio y número de cartas: config.json (va dentro del binario; edítalo y vuelve a correr este script).
# Clave del panel: /home/ubuntu/sorteo-cartas/.env (modo 600, CARTAS_CLAVE=...). Si no existe se genera y NO se imprime.
#   Para verla: ssh -i "$LLAVE" ubuntu@3.151.56.55 'cat ~/sorteo-cartas/.env'  → panel en https://jmd-learn.online/sorteo-cartas/admin
# nginx: /etc/nginx/snippets/sorteo-cartas.conf → 127.0.0.1:18780, incluido en /etc/nginx/sites-enabled/jmd-learn
# (archivo, no symlink) antes de tienda-sol.conf, con nginx -t antes de recargar.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
gofmt -l . | (! grep .) && go vet ./... && go test ./...
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /tmp/sorteo-cartas-linux .
ssh -i "$LLAVE" $H 'mkdir -p ~/sorteo-cartas/build ~/sorteo-cartas/datos'
scp -i "$LLAVE" /tmp/sorteo-cartas-linux $H:sorteo-cartas/build/sorteo-cartas
scp -i "$LLAVE" Dockerfile nginx.conf $H:sorteo-cartas/build/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if [ ! -f ~/sorteo-cartas/.env ]; then (umask 077; echo "CARTAS_CLAVE=$(openssl rand -hex 16)" > ~/sorteo-cartas/.env); echo "clave nueva guardada en ~/sorteo-cartas/.env"; fi
cd ~/sorteo-cartas/build && chmod 755 sorteo-cartas && sudo chown 65534:65534 ~/sorteo-cartas/datos
sudo docker build -q -t sorteo-cartas:1 . >/dev/null
sudo docker rm -f sorteo-cartas >/dev/null 2>&1 || true
sudo docker run -d --name sorteo-cartas --restart unless-stopped --memory 64m --memory-swap 96m \
  --env-file /home/ubuntu/sorteo-cartas/.env -v /home/ubuntu/sorteo-cartas/datos:/datos \
  -p 127.0.0.1:18780:18780 sorteo-cartas:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/sorteo-cartas.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/sorteo-cartas.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/home/ubuntu/jmd-learn.nginx.antes-sorteo-cartas"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/tienda-sol.conf;'
assert marca in s and 'sorteo-cartas.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/sorteo-cartas.conf;\n' + marca, 1))
PY
  sudo nginx -t && sudo systemctl reload nginx
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18780/api/estado && break; sleep 1; done
curl -s -o /dev/null -w 'La carta 10 HTTPS: %{http_code}\n' https://jmd-learn.online/sorteo-cartas/
curl -s -o /dev/null -w 'Portada jmd-learn HTTPS: %{http_code}\n' https://jmd-learn.online/
sudo docker ps --filter name=sorteo-cartas --format '{{.Names}} {{.Status}}'
REMOTO
