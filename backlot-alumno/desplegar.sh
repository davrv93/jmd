#!/usr/bin/env bash
# Deploys Backlot Local for students to the LMS server: https://jmd-learn.online/backlot-local/ → 127.0.0.1:18760.
#   LLAVE=~/Downloads/curdilmer.pem ./desplegar.sh [subir|subir-rapido|construir|lanzar|todo]   (default: todo)
#   For a code change: subir-rapido (rsync of the differences), construir, lanzar.
#
# The Mac's upload is slow (~150 KB/s on 22-11-2026), so only the whitelisted code goes up (~100 MB compressed).
# The server downloads the base images, apt and pip, and the models (modelos.sh, SHA-256 checked), and builds:
#   - classic builder capped at 1 CPU and 1500 MB (--cpu-quota/--memory), so a live class keeps its CPU;
#   - needs >= 6 GB free before and stops if less than 4 GB would remain; builder cache pruned after.
# Container: host network (the LMS only listens on 127.0.0.1:8080), --cpus 1.5, low CPU weight, nice 10,
#   1800 MB + 300 MB swap, data in the volume backlot-alumno-datos (one folder per student). Never «volume prune».
# nginx: the snippet is installed only if missing; the site file is backed up to ~/backups-nginx; nginx -t, then reload.
#   /etc/nginx/snippets/backlot.conf (the instructor's /backlot/ tunnel) is not touched. The lms container is not touched.
# Rollback: sudo docker tag backlot-alumno:antes-<date> backlot-alumno:1, then «./desplegar.sh lanzar».
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=${H:-ubuntu@3.151.56.55}
PUERTO=${PUERTO:-18760}
CPUS=${CPUS:-1.5}   # 1.0 while classes run live: at 1.5 a render kept the server load above 4 (22-11-2026)
FASE=${1:-todo}
SSH=(ssh -i "$LLAVE" "$H")

subir() {
  SOLO_CONTEXTO=1 CTX=contexto-servidor ./construir.sh
  COPYFILE_DISABLE=1 tar --no-xattrs -czf contexto-servidor.tar.gz -C contexto-servidor .  # no macOS ._ files
  ls -lh contexto-servidor.tar.gz
  "${SSH[@]}" 'mkdir -p ~/backlot-alumno ~/backups-nginx'
  scp -i "$LLAVE" contexto-servidor.tar.gz nginx.conf "$H:backlot-alumno/"
  rm -f contexto-servidor.tar.gz
}

# Only the files that changed: the server's build folder starts from the code inside the running image (/app), and rsync
# sends the differences (a few KB instead of ~100 MB). --delete keeps it an exact copy of the whitelist.
subir_rapido() {
  SOLO_CONTEXTO=1 CTX=contexto-servidor ./construir.sh
  "${SSH[@]}" bash -s <<'REMOTO'
set -euo pipefail
mkdir -p ~/backlot-alumno ~/backups-nginx && cd ~/backlot-alumno
if [ ! -d contexto/app ]; then
  mkdir -p contexto && cid=$(sudo docker create backlot-alumno:1) && sudo docker cp "$cid:/app" contexto/app && sudo docker rm "$cid" >/dev/null
  sudo chown -R "$(id -u):$(id -g)" contexto
fi
REMOTO
  rsync -az --checksum --delete --exclude '/opt/' -e "ssh -i $LLAVE" --stats contexto-servidor/ "$H:backlot-alumno/contexto/" | grep -E "transferred|sent"
  scp -i "$LLAVE" nginx.conf "$H:backlot-alumno/"
}

construir() {
  "${SSH[@]}" bash -s <<'REMOTO'
set -euo pipefail
cd ~/backlot-alumno
libre() { df --output=avail -BG / | tail -1 | tr -dc 0-9; }
echo "libre antes: $(libre) GB"; [ "$(libre)" -ge 6 ] || { echo "menos de 6 GB libres: no se construye"; exit 1; }
if [ -f contexto-servidor.tar.gz ]; then
  rm -rf contexto && mkdir contexto && tar xzf contexto-servidor.tar.gz -C contexto && rm contexto-servidor.tar.gz
fi
[ -f contexto/Dockerfile ] || { echo "no hay contexto: corre subir o subir-rapido"; exit 1; }
./contexto/modelos.sh contexto
VERSION=$(cat contexto/VERSION)
time sudo env DOCKER_BUILDKIT=0 docker build -q --cpu-quota 100000 --cpu-period 100000 --memory 1500m --memory-swap 1500m \
  --build-arg VERSION="$VERSION" -t backlot-alumno:nuevo contexto
sudo docker builder prune -f >/dev/null
# Only this build's intermediate node stage (labelled in the Dockerfile); other images on the server are not touched.
sudo docker image prune -f --filter label=backlot-alumno-etapa=hf >/dev/null
rm -rf contexto
echo "libre después: $(libre) GB"; [ "$(libre)" -ge 4 ] || { echo "quedan menos de 4 GB: revisar antes de seguir"; exit 1; }
sudo docker image ls backlot-alumno
REMOTO
}

lanzar() {
  "${SSH[@]}" PUERTO="$PUERTO" CPUS="$CPUS" bash -s <<'REMOTO'
set -euo pipefail
cd ~/backlot-alumno
if sudo docker image inspect backlot-alumno:nuevo >/dev/null 2>&1; then
  if sudo docker image inspect backlot-alumno:1 >/dev/null 2>&1; then
    ETQ="antes-$(date +%Y%m%d-%H%M)"; sudo docker tag backlot-alumno:1 "backlot-alumno:$ETQ"; echo "respaldo: backlot-alumno:$ETQ"
  fi
  sudo docker tag backlot-alumno:nuevo backlot-alumno:1 && sudo docker rmi backlot-alumno:nuevo >/dev/null
fi
sudo docker rm -f backlot-alumno >/dev/null 2>&1 || true
sudo docker run -d --init --name backlot-alumno --restart unless-stopped --network host \
  --cpus "$CPUS" --cpu-shares 512 --memory 1800m --memory-swap 2100m --pids-limit 1024 --shm-size 256m \
  -v backlot-alumno-datos:/datos \
  -e BACKLOT_ORIGEN=https://jmd-learn.online -e BACKLOT_LMS_ME=http://127.0.0.1:8080/api/v1/me \
  backlot-alumno:1 nice -n 10 python -m backlot serve --port "$PUERTO" >/dev/null
for i in $(seq 1 60); do curl -fsS -o /dev/null "http://127.0.0.1:$PUERTO/api/health" && break; sleep 1; done
curl -s "http://127.0.0.1:$PUERTO/api/health"; echo
if sudo test -e /etc/nginx/snippets/backlot-local.conf && ! sudo cmp -s nginx.conf /etc/nginx/snippets/backlot-local.conf; then
  # A newer snippet: back up the live one, install, test, reload (or put the old one back).
  sudo cp -p /etc/nginx/snippets/backlot-local.conf ~/backups-nginx/backlot-local.conf.antes-$(date +%Y%m%d-%H%M%S)
  sudo install -m 644 nginx.conf /etc/nginx/snippets/backlot-local.conf
  if sudo nginx -t; then sudo systemctl reload nginx; else
    echo "nginx -t falló: vuelve el snippet anterior"
    sudo cp -p "$(ls -t ~/backups-nginx/backlot-local.conf.antes-* | head -1)" /etc/nginx/snippets/backlot-local.conf; exit 1
  fi
fi
if ! sudo test -e /etc/nginx/snippets/backlot-local.conf; then
  sudo install -m 644 nginx.conf /etc/nginx/snippets/backlot-local.conf
  sudo cp -p /etc/nginx/sites-enabled/jmd-learn ~/backups-nginx/jmd-learn.antes-backlot-local-$(date +%Y%m%d-%H%M%S)
  sudo python3 - <<'PY'
from pathlib import Path
p = Path('/etc/nginx/sites-enabled/jmd-learn'); assert p.is_file() and not p.is_symlink()
s = p.read_text(); marca = '    include /etc/nginx/snippets/forja.conf;'
assert marca in s and 'backlot-local.conf' not in s
p.write_text(s.replace(marca, marca + '\n    include /etc/nginx/snippets/backlot-local.conf;', 1))
PY
  if sudo nginx -t; then sudo systemctl reload nginx; else echo "nginx -t falló: no se recarga"; exit 1; fi
fi
curl -s -o /dev/null -w 'HTTPS /backlot-local/: %{http_code}\n' https://jmd-learn.online/backlot-local/
sudo docker ps --filter name=backlot-alumno --format '{{.Names}} {{.Status}}'
df -h / | tail -1
REMOTO
}

case "$FASE" in
  subir) subir ;; subir-rapido) subir_rapido ;; construir) construir ;; lanzar) lanzar ;;
  todo) subir; construir; lanzar ;;
  *) echo "fase: subir | subir-rapido | construir | lanzar | todo"; exit 2 ;;
esac
