#!/usr/bin/env bash
# Publica dist/ (lo que deja construir.sh) en https://jmd-learn.online/openmontage/app/ (EC2 3.151.56.55).
#   LLAVE=~/Downloads/curdilmer.pem ./publicar.sh
# Solo copia archivos estáticos a /var/www/openmontage/app/, que nginx ya sirve con el snippet de la página del curso
# (openmontage-web.conf): no toca nginx ni reinicia nada. El paquete pesa ~180 MB; con la subida del Mac tarda varios
# minutos. Se suben primero el paquete y los instaladores, y al final version.txt: hasta ese momento los instaladores
# siguen bajando la versión anterior completa. Deja las dos últimas versiones del paquete.
set -euo pipefail
cd "$(dirname "$0")"
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
H=${H:-ubuntu@3.151.56.55}
[ -s dist/version.txt ] || { echo "No hay dist/: corre ./construir.sh primero" >&2; exit 1; }
read -r VERSION SHA ARCHIVO < dist/version.txt
[ "$(shasum -a 256 "dist/$ARCHIVO" | cut -d' ' -f1)" = "$SHA" ] || { echo "dist/$ARCHIVO no coincide con version.txt" >&2; exit 1; }
ssh -i "$LLAVE" "$H" 'mkdir -p ~/backlot-escritorio'
rsync -az --partial --progress -e "ssh -i $LLAVE" "dist/$ARCHIVO" dist/instalar.sh dist/instalar.ps1 dist/index.html "$H:backlot-escritorio/"
scp -q -i "$LLAVE" dist/version.txt "$H:backlot-escritorio/version.txt"
ssh -i "$LLAVE" "$H" bash -s <<'REMOTO'
set -euo pipefail
cd ~/backlot-escritorio
read -r VERSION SHA ARCHIVO < version.txt
echo "$SHA  $ARCHIVO" | sha256sum -c --quiet
ls -t backlot-jmd-*.tar.gz | tail -n +3 | xargs -r rm -f
sudo mkdir -p /var/www/openmontage/app
sudo rsync -a --delete --exclude version.txt ./ /var/www/openmontage/app/
sudo install -m 644 version.txt /var/www/openmontage/app/version.txt
REMOTO
for f in version.txt instalar.sh instalar.ps1 ""; do curl -s -o /dev/null -w "%{http_code}  /openmontage/app/$f\n" "https://jmd-learn.online/openmontage/app/$f"; done
curl -sI "https://jmd-learn.online/openmontage/app/$ARCHIVO" | grep -iE "^HTTP|content-length"
