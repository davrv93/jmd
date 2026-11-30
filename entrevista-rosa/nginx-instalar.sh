#!/usr/bin/env bash
# Corre en el servidor como root DENTRO de «flock /tmp/jmd-nginx.lock» (otros agentes editan el mismo sitio).
# Relee el sitio dentro del candado, lo respalda en /tmp, agrega el include después de lluvia-de-ideas.conf si falta,
# y si «nginx -t» falla restaura el sitio y el snippet anteriores.
set -euo pipefail
SITIO=/etc/nginx/sites-enabled/jmd-learn
SNIP=/etc/nginx/snippets/entrevista-rosa.conf
NUEVO=${1:?ruta del nginx.conf nuevo}
T=$(date +%s)
cp -p "$SITIO" "/tmp/jmd-learn.antes-entrevista-rosa-$T"
if [ -e "$SNIP" ]; then cp -p "$SNIP" "/tmp/entrevista-rosa.conf.antes-$T"; fi
install -m 644 "$NUEVO" "$SNIP"
python3 - "$SITIO" <<'PY'
import sys
from pathlib import Path
p = Path(sys.argv[1]); assert p.is_file() and not p.is_symlink()
s = p.read_text()
inc = '    include /etc/nginx/snippets/entrevista-rosa.conf;'
if inc not in s:
    marca = '    include /etc/nginx/snippets/lluvia-de-ideas.conf;'
    assert s.count(marca) == 1, 'no encuentro la línea de lluvia-de-ideas.conf'
    p.write_text(s.replace(marca, marca + '\n' + inc, 1))
    print('include agregado después de lluvia-de-ideas.conf')
else:
    print('include ya estaba')
PY
if ! nginx -t 2>/tmp/entrevista-nginx-t.log; then
  cp -p "/tmp/jmd-learn.antes-entrevista-rosa-$T" "$SITIO"
  if [ -e "/tmp/entrevista-rosa.conf.antes-$T" ]; then cp -p "/tmp/entrevista-rosa.conf.antes-$T" "$SNIP"; else rm -f "$SNIP"; fi
  echo "nginx -t falló: se restauró el sitio"; tail -5 /tmp/entrevista-nginx-t.log; exit 1
fi
systemctl reload nginx
echo "nginx recargado"
