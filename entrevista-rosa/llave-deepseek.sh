#!/usr/bin/env bash
# Corre EN EL SERVIDOR (ubuntu@3.151.56.55). Copia la llave de DeepSeek que el usuario ya guardó en la configuración de
# Canvix (tabla AppConfig, clave «ai.providers», proveedor con id «pdeepseek») a ~/entrevista/.env (modo 600) como
# DEEPSEEK_API_KEY. NUNCA imprime la llave: solo dice si la encontró y su largo.
#   bash llave-deepseek.sh <contenedor-postgres> <usuario> <base> <tabla> <col-clave> <col-valor>
set -euo pipefail
PG=${1:?contenedor de Postgres de Canvix}; U=${2:?usuario}; DB=${3:?base}; T=${4:-AppConfig}; CK=${5:-key}; CV=${6:-value}
mkdir -p ~/entrevista
JSON=$(sudo docker exec "$PG" psql -U "$U" -d "$DB" -At -c "SELECT \"$CV\"::text FROM \"$T\" WHERE \"$CK\" = 'ai.providers' LIMIT 1")
LLAVE=$(printf '%s' "$JSON" | python3 -c '
import json, sys
d = json.load(sys.stdin)
if isinstance(d, str): d = json.loads(d)
provs = d.get("providers", d) if isinstance(d, dict) else d
if isinstance(provs, dict): provs = [dict(v, id=v.get("id", k)) if isinstance(v, dict) else {"id": k} for k, v in provs.items()]
for p in provs:
    if isinstance(p, dict) and p.get("id") == "pdeepseek":
        for k in ("apiKey", "api_key", "key", "token", "secret"):
            v = p.get(k)
            if isinstance(v, str) and v.strip():
                print(v.strip()); sys.exit(0)
sys.exit(1)
') || { echo "no encontré la llave de pdeepseek"; exit 1; }
case "$LLAVE" in sk-*) ;; *) echo "la llave no parece de DeepSeek (no empieza con sk-): ¿está cifrada?"; exit 1;; esac
umask 077
grep -v '^DEEPSEEK_API_KEY=' ~/entrevista/.env 2>/dev/null > ~/entrevista/.env.nuevo || true
printf 'DEEPSEEK_API_KEY=%s\n' "$LLAVE" >> ~/entrevista/.env.nuevo
mv ~/entrevista/.env.nuevo ~/entrevista/.env && chmod 600 ~/entrevista/.env
echo "llave copiada: sí (largo ${#LLAVE})"
