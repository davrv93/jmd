#!/usr/bin/env bash
# Paso nginx de Canvix. desplegar.sh lo ejecuta en el servidor, como root y DENTRO del candado
#   flock /tmp/jmd-nginx.lock
# porque otros deploys (p. ej. /lluvia-de-ideas/) editan el mismo /etc/nginx/sites-enabled/jmd-learn.
# Dentro del candado: relee el sitio, agrega el include solo si falta (después de mi-reto.conf),
# instala snippet + caché, nginx -t, recarga, y comprueba que no se perdió ningún include previo.
# Si nginx -t falla, restaura los tres archivos.
set -euo pipefail
cd "$(dirname "$0")"
SITIO=/etc/nginx/sites-enabled/jmd-learn
T=$(date +%s)
test -f "$SITIO" && test ! -L "$SITIO"

grep -E '^\s*include ' "$SITIO" | sort > "/tmp/canvix-includes.antes-$T"
cp -p "$SITIO" "/tmp/jmd-learn.antes-canvix-$T"
cp -p /etc/nginx/snippets/canvix.conf "/tmp/canvix.conf.antes-$T" 2>/dev/null || true
cp -p /etc/nginx/conf.d/canvix-cache.conf "/tmp/canvix-cache.conf.antes-$T" 2>/dev/null || true

restaurar() {
  cp -p "/tmp/jmd-learn.antes-canvix-$T" "$SITIO"
  if [ -f "/tmp/canvix.conf.antes-$T" ]; then install -m 644 "/tmp/canvix.conf.antes-$T" /etc/nginx/snippets/canvix.conf; else rm -f /etc/nginx/snippets/canvix.conf; fi
  if [ -f "/tmp/canvix-cache.conf.antes-$T" ]; then install -m 644 "/tmp/canvix-cache.conf.antes-$T" /etc/nginx/conf.d/canvix-cache.conf; else rm -f /etc/nginx/conf.d/canvix-cache.conf; fi
}

mkdir -p /var/cache/nginx/canvix && chown www-data:www-data /var/cache/nginx/canvix
install -m 644 nginx-cache.conf /etc/nginx/conf.d/canvix-cache.conf
install -m 644 nginx.conf /etc/nginx/snippets/canvix.conf
python3 - "$SITIO" <<'PY'
import sys
from pathlib import Path
p = Path(sys.argv[1]); s = p.read_text()
inc = '    include /etc/nginx/snippets/canvix.conf;'
if 'snippets/canvix.conf' in s:
    sys.exit(0)                      # ya estaba: nada que hacer
marca = '    include /etc/nginx/snippets/mi-reto.conf;'
assert s.count(marca) == 1, 'no encuentro la línea de mi-reto.conf'
p.write_text(s.replace(marca, marca + '\n' + inc, 1))
print('include de canvix agregado después de mi-reto.conf')
PY

if ! nginx -t 2>/dev/null; then restaurar; echo "nginx -t falló: se restauró todo"; exit 1; fi
systemctl reload nginx

grep -E '^\s*include ' "$SITIO" | sort > "/tmp/canvix-includes.despues-$T"
FALTAN=$(comm -23 "/tmp/canvix-includes.antes-$T" "/tmp/canvix-includes.despues-$T" || true)
if [ -n "$FALTAN" ]; then echo "¡se perdieron includes!: $FALTAN"; exit 1; fi
echo "nginx recargado; includes: $(wc -l < "/tmp/canvix-includes.despues-$T") (antes $(wc -l < "/tmp/canvix-includes.antes-$T"))"
rm -f "/tmp/canvix-includes.antes-$T" "/tmp/canvix-includes.despues-$T"
