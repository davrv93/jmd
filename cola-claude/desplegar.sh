#!/usr/bin/env bash
# Despliega la cola de Claude en el EC2 3.151.56.55 → https://jmd-learn.online/cola-claude/
# y la versión del simulador /claude-web/ que la usa (botón «Laptop del instructor»).
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh            # servicio + simulador
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh servicio   # sólo el servicio
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh web        # sólo el simulador
# Primera vez: genera la clave del trabajador en el servidor (~/cola-claude/.env), sin imprimirla,
# y la copia a ~/.cola-claude.env de esta Mac (modo 600), que es de donde la lee trabajador.mjs.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=ubuntu@3.151.56.55
QUE=${1:-todo}
WEB=${CLAUDE_WEB:-$HOME/Documents/deepseek-harness/default-workspace/claude-web}

if [ "$QUE" = todo ] || [ "$QUE" = servicio ]; then
node --test >/dev/null && echo "pruebas OK"
ssh -i "$LLAVE" $H 'mkdir -p ~/cola-claude/src ~/cola-claude/datos'
rsync -az --delete --exclude /datos --exclude .git -e "ssh -i $LLAVE" ./ $H:cola-claude/src/
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
if ! sudo docker ps -a --format '{{.Names}}' | grep -qx cola-claude && sudo ss -ltn | grep -q ':18832 '; then echo "puerto 18832 ocupado"; exit 1; fi
if [ ! -f ~/cola-claude/.env ]; then
  (umask 077; printf 'COLA_CLAVE_TRABAJADOR=%s\n' "$(openssl rand -hex 24)" > ~/cola-claude/.env)
fi
# Clave compartida con el relé del LMS (dsh → relé → /cola-claude/anthropic). El LMS la lee de <datos>/cola-clave
# al arrancar; la cola, de su .env. Nunca se imprime.
if ! grep -q '^COLA_CLAVE_RELE=' ~/cola-claude/.env; then
  (umask 077; printf 'COLA_CLAVE_RELE=%s\n' "$(openssl rand -hex 24)" >> ~/cola-claude/.env)
fi
LMSD=/var/lib/docker/volumes/jmd_lms_data/_data
if sudo test -d "$LMSD"; then
  CR=$(sed -n 's/^COLA_CLAVE_RELE=//p' ~/cola-claude/.env)
  if ! sudo test -f "$LMSD/cola-clave" || [ "$(sudo cat "$LMSD/cola-clave")" != "$CR" ]; then
    printf '%s' "$CR" | sudo tee "$LMSD/cola-clave" >/dev/null; sudo chmod 600 "$LMSD/cola-clave"
    echo "cola-clave escrita en los datos del LMS (la toma al reiniciar el LMS)"
  fi
  unset CR
fi
sudo chown 65534:65534 ~/cola-claude/datos
cd ~/cola-claude/src
sudo docker build -q -t cola-claude:1 . >/dev/null
sudo docker rm -f cola-claude >/dev/null 2>&1 || true
sudo docker run -d --name cola-claude --restart unless-stopped --memory 192m --memory-swap 192m --cpus 0.5 \
  --env-file /home/ubuntu/cola-claude/.env -v /home/ubuntu/cola-claude/datos:/datos \
  -p 127.0.0.1:18832:18832 cola-claude:1 >/dev/null
if ! sudo test -e /etc/nginx/snippets/cola-claude.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/cola-claude.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn "/tmp/jmd-learn.antes-cola-claude-$(date +%s)"
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/cola-personajes.conf;'
assert marca in s and 'cola-claude.conf' not in s
p.write_text(s.replace(marca, '    include /etc/nginx/snippets/cola-claude.conf;\n' + marca, 1))
PY
  if sudo nginx -t 2>/dev/null; then sudo systemctl reload nginx; else
    echo "nginx -t falló: se deja la configuración como estaba"; sudo rm /etc/nginx/snippets/cola-claude.conf
    sudo cp -p "$(ls -t /tmp/jmd-learn.antes-cola-claude-* | head -1)" /etc/nginx/sites-enabled/jmd-learn; exit 1
  fi
fi
for i in $(seq 1 20); do curl -fsS -o /dev/null http://127.0.0.1:18832/api/estado 2>/dev/null && break; sleep 1; done
curl -s -m 5 http://127.0.0.1:18832/api/estado; echo
REMOTO
if [ ! -f ~/.cola-claude.env ]; then
  (umask 077; ssh -i "$LLAVE" $H "grep '^COLA_' ~/cola-claude/.env" > ~/.cola-claude.env)
  echo "clave del trabajador guardada en ~/.cola-claude.env"
fi
curl -s -o /dev/null -w 'HTTPS /cola-claude/api/estado: %{http_code}\n' https://jmd-learn.online/cola-claude/api/estado
fi

if [ "$QUE" = todo ] || [ "$QUE" = web ]; then
# Simulador: archivos sueltos en /var/www/claude-web (www-data, 600), con respaldo de la versión anterior.
ARCH="index.html app.js estilo.css adjuntos.js casos.js remoto.js"
( cd "$WEB" && for f in $ARCH; do node --check "$f" 2>/dev/null || [ "${f##*.}" != js ] || { echo "sintaxis: $f"; exit 1; }; done )
ssh -i "$LLAVE" $H 'rm -rf /tmp/claude-web-nuevo && mkdir -p /tmp/claude-web-nuevo'
( cd "$WEB" && scp -q -i "$LLAVE" $ARCH $H:/tmp/claude-web-nuevo/ )
ssh -i "$LLAVE" $H bash -s <<'REMOTO'
set -euo pipefail
R=/var/www/claude-web.antes-$(date +%Y%m%d-%H%M)
sudo cp -a /var/www/claude-web "$R"
for f in /tmp/claude-web-nuevo/*; do sudo install -o www-data -g www-data -m 600 "$f" /var/www/claude-web/; done
rm -rf /tmp/claude-web-nuevo
echo "simulador actualizado (respaldo $R)"
REMOTO
curl -s https://jmd-learn.online/claude-web/ | grep -o 'remoto.js?v=[0-9a-z]*' || echo "AVISO: index.html no carga remoto.js"
fi
