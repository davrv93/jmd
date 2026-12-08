#!/usr/bin/env bash
# Despliega la cola de personajes en el EC2 3.151.56.55 → https://jmd-learn.online/cola-personajes/
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Primera vez: genera en el servidor las claves (trabajador e instructor) en ~/cola-personajes/.env sin imprimirlas
# y copia las dos a ~/.cola-personajes.env de esta Mac (modo 600).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
node --test >/dev/null && echo "pruebas OK"
ssh -i "$LLAVE" $H 'mkdir -p ~/cola-personajes/src ~/cola-personajes/datos'
rsync -az --delete --exclude /datos --exclude .git --exclude __pycache__ -e "ssh -i $LLAVE" ./ $H:cola-personajes/src/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx cola-personajes && sudo ss -ltn | grep -q ':18831 '; then echo "puerto 18831 ocupado"; exit 1; fi
if [ ! -f ~/cola-personajes/.env ]; then
  (umask 077; printf 'COLA_CLAVE_TRABAJADOR=%s\nCOLA_CLAVE=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 8)" > ~/cola-personajes/.env)
fi
sudo chown 65534:65534 ~/cola-personajes/datos
cd ~/cola-personajes/src
sudo docker build -q -t cola-personajes:1 . >/dev/null
sudo docker rm -f cola-personajes >/dev/null 2>&1 || true
sudo docker run -d --name cola-personajes --restart unless-stopped --memory 256m --memory-swap 256m --cpus 0.5 \
  --env-file /home/ubuntu/cola-personajes/.env -v /home/ubuntu/cola-personajes/datos:/datos \
  -p 127.0.0.1:18831:18831 cola-personajes:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/cola-personajes.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/cola-personajes.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-cola-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/forja.conf;'
assert marca in s and 'cola-personajes.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/cola-personajes.conf;\n' + marca, 1))
PY
  if sudo nginx -t 2>/dev/null; then sudo systemctl reload nginx; else
    echo "nginx -t falló: se deja la configuración como estaba"; sudo rm /etc/nginx/snippets/cola-personajes.conf
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-cola-* | head -1)" /etc/nginx/sites-enabled/jmd-learn; exit 1
  fi
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18831/api/estado 2>/dev/null && break; sleep 1; done
curl -s -m 5 http://127.0.0.1:18831/api/estado; echo
REMOTO
if [ ! -f ~/.cola-personajes.env ]; then
  (umask 077; ssh -i "$LLAVE" $H "grep '^COLA_' ~/cola-personajes/.env" > ~/.cola-personajes.env)
  echo "claves (trabajador e instructor) guardadas en ~/.cola-personajes.env"
fi
curl -s -o /dev/null -w 'HTTPS: %{http_code}\n' https://jmd-learn.online/cola-personajes/
