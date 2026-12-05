#!/usr/bin/env bash
# Publica el front del LMS en segundos, sin reconstruir la imagen ni reiniciar el contenedor.
#
#   lms/scripts/desplegar-web.sh            compila lms/web, sube el build y lo activa
#   lms/scripts/desplegar-web.sh --volver   vuelve al build anterior (instantáneo)
#   lms/scripts/desplegar-web.sh --lista    muestra los builds del servidor
#
# Cómo funciona: el contenedor lms monta ~/jmd-web del servidor en /web (solo lectura) y sirve
# el front desde /web/actual, un enlace simbólico a releases/<id>. Publicar es copiar el build
# nuevo a releases/<id> (rsync reutiliza los archivos que no cambiaron) y mover el enlace de un
# golpe con `mv -T`. Los LIVE no se cortan. Si /web/actual no tiene index.html, el LMS usa el
# front incrustado en la imagen.
#
# Solo el front (lms/web). Un cambio del API Go sigue necesitando ~/desplegar-lms.sh.
set -euo pipefail

SERVIDOR=${LMS_SERVIDOR:-ubuntu@3.151.56.55}
LLAVE=${LLAVE:-$HOME/Downloads/curdilmer.pem}
REMOTO=jmd-web
GUARDAR=6 # builds que se conservan en el servidor

RAIZ=$(cd "$(dirname "$0")/../.." && pwd)
ssh_() { ssh -o ConnectTimeout=10 -i "$LLAVE" "$SERVIDOR" "$@"; }

activar() { # $1 = id del build
  ssh_ "set -e; cd ~/$REMOTO; test -f releases/$1/index.html
    ln -sfn releases/$1 actual.tmp && mv -T actual.tmp actual
    ls -1dt releases/*/ | tail -n +$((GUARDAR + 1)) | xargs -r rm -rf
    for i in 1 2 3 4 5; do
      w=\$(curl -s http://127.0.0.1:8080/api/v1/health | sed -n 's/.*\"web\":\"\\([^\"]*\\)\".*/\\1/p')
      [ \"\$w\" = disco:$1 ] && break; sleep 1
    done
    echo \"web=\$w\"
    [ \"\$w\" = disco:$1 ] || { echo 'el LMS no está sirviendo el build nuevo: ¿falta LMS_WEB_DIR en compose.yaml?' >&2; exit 1; }
    c=\$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8080/); echo \"inicio=\$c\"; [ \"\$c\" = 200 ]"
}

case "${1:-}" in
  --lista)
    ssh_ "cd ~/$REMOTO 2>/dev/null && ls -1t releases && echo && readlink actual" ;;
  --volver)
    previo=$(ssh_ "cd ~/$REMOTO && a=\$(basename \$(readlink actual)); ls -1t releases | grep -vx \"\$a\" | head -1")
    [ -n "$previo" ] || { echo "no hay build anterior" >&2; exit 1; }
    echo "volviendo a $previo"; activar "$previo" ;;
  ""|--forzar)
    cd "$RAIZ"
    if [ "${1:-}" != --forzar ] && [ -n "$(git status --porcelain -- lms/web)" ]; then
      echo "lms/web tiene cambios sin commit; publica desde un árbol limpio o usa --forzar:" >&2
      git status --short -- lms/web >&2; exit 1
    fi
    id=$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD)
    t0=$(date +%s)
    (cd lms/web && npm run build --silent >/tmp/desplegar-web-build.log 2>&1) || { tail -30 /tmp/desplegar-web-build.log; exit 1; }
    t1=$(date +%s)
    previo=$(ssh_ "mkdir -p ~/$REMOTO/releases; cd ~/$REMOTO; [ -L actual ] && basename \$(readlink actual) || true")
    reusar=(); [ -n "$previo" ] && reusar=(--link-dest="../$previo")
    rsync -az --delete --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r -e "ssh -i $LLAVE" ${reusar[@]+"${reusar[@]}"} \
      lms/web/dist/ "$SERVIDOR:$REMOTO/releases/$id/"
    t2=$(date +%s)
    activar "$id"
    echo "publicado $id · build $((t1 - t0)) s · subida $((t2 - t1)) s · total $(($(date +%s) - t0)) s"
    echo "vuelta atrás: lms/scripts/desplegar-web.sh --volver" ;;
  *) sed -n '2,8p' "$0"; exit 1 ;;
esac
