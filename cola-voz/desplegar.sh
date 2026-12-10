#!/usr/bin/env bash
# Despliega la cola de voz en el EC2 3.151.56.55 → https://jmd-learn.online/cola-voz/
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh
# Primera vez: genera en el servidor las claves (trabajador e instructor) en ~/cola-voz/.env sin imprimirlas
# y copia las dos a ~/.cola-voz.env de esta Mac (modo 600).
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
node --test >/dev/null && echo "pruebas OK"
ssh -i "$LLAVE" $H 'mkdir -p ~/cola-voz/src ~/cola-voz/datos'
rsync -az --delete --exclude /datos --exclude .git --exclude __pycache__ -e "ssh -i $LLAVE" ./ $H:cola-voz/src/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx cola-voz && sudo ss -ltn | grep -q ':18834 '; then echo "puerto 18834 ocupado"; exit 1; fi
if [ ! -f ~/cola-voz/.env ]; then
  (umask 077; printf 'COLA_CLAVE_TRABAJADOR=%s\nCOLA_CLAVE=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 8)" > ~/cola-voz/.env)
fi
sudo chown 65534:65534 ~/cola-voz/datos
cd ~/cola-voz/src
sudo docker build -q -t cola-voz:1 . >/dev/null
sudo docker rm -f cola-voz >/dev/null 2>&1 || true
sudo docker run -d --name cola-voz --restart unless-stopped --memory 256m --memory-swap 256m --cpus 0.5 \
  --env-file /home/ubuntu/cola-voz/.env -v /home/ubuntu/cola-voz/datos:/datos \
  -p 127.0.0.1:18834:18834 cola-voz:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/cola-voz.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/cola-voz.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-cola-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/forja.conf;'
assert marca in s and 'cola-voz.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/cola-voz.conf;\n' + marca, 1))
PY
  if sudo nginx -t 2>/dev/null; then sudo systemctl reload nginx; else
    echo "nginx -t falló: se deja la configuración como estaba"; sudo rm /etc/nginx/snippets/cola-voz.conf
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-cola-* | head -1)" /etc/nginx/sites-enabled/jmd-learn; exit 1
  fi
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18834/api/estado 2>/dev/null && break; sleep 1; done
curl -s -m 5 http://127.0.0.1:18834/api/estado; echo
REMOTO
if [ ! -f ~/.cola-voz.env ]; then
  (umask 077; ssh -i "$LLAVE" $H "grep '^COLA_' ~/cola-voz/.env" > ~/.cola-voz.env)
  echo "claves (trabajador e instructor) guardadas en ~/.cola-voz.env"
fi
curl -s -o /dev/null -w 'HTTPS: %{http_code}\n' https://jmd-learn.online/cola-voz/
