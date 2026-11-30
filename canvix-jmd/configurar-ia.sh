#!/usr/bin/env bash
# Configura la IA de Canvix (https://jmd-learn.online/canvix/) en el EC2 3.151.56.55.
#   LLAVE=~/Downloads/curdilmer.pem ./configurar-ia.sh
#
#   texto  (Escritura mágica, Asistente, Traducir, notas, temas, plan) → DeepSeek  deepseek-chat
#   visión (Capas mágicas, texto alternativo)                          → Gemini    gemini-3.5-flash-lite
#          (API compatible con OpenAI: https://generativelanguage.googleapis.com/v1beta/openai)
#   imagen, edición de imagen, video, DesignAgent, fotos de stock → APAGADOS; sonidos de Freesound → ENCENDIDO
#
# Las claves NO pasan por la Mac: el script corre en el servidor, las lee de donde las tiene el LMS
#   · Gemini:   variable GEMINI_API_KEY del contenedor lms
#   · DeepSeek: variable LMS_DEEPSEEK_API_KEY del contenedor lms (el 27-11-2026 estaba VACÍA: el LMS guarda
#               su clave de DeepSeek en su base, y leerla de ahí no estaba autorizado → texto sin proveedor)
# y las escribe en la tabla AppConfig de Postgres de Canvix (filas ai.providers y ai.features) por stdin
# de psql. Nunca se imprimen. Esa tabla vive en ~/canvix/pgdata: un redeploy no la toca. Si el LMS
# rota una clave, basta volver a correr este script (Canvix relee la configuración cada 10 s).
set -euo pipefail
LLAVE=${LLAVE:?LLAVE=ruta de la llave}
VISION_MODELO=${VISION_MODELO:-gemini-3.5-flash-lite}
TEXTO_MODELO=${TEXTO_MODELO:-deepseek-chat}
ssh -i "$LLAVE" ubuntu@3.151.56.55 "VISION_MODELO=$VISION_MODELO TEXTO_MODELO=$TEXTO_MODELO python3 -I -" <<'PY'
import json, os, subprocess, sys

def env_lms(nombre):
    r = subprocess.run(['sudo', 'docker', 'exec', 'lms', 'printenv', nombre], capture_output=True, text=True)
    return r.stdout.strip()

gemini = env_lms('GEMINI_API_KEY')
deepseek = env_lms('LMS_DEEPSEEK_API_KEY')
if not deepseek:
    # 27-11: la clave de DeepSeek de Canvix la dio el usuario y vive solo en la base de Canvix (ai.providers,
    # proveedor pdeepseek). Si el LMS no la tiene en su entorno, se conserva la que ya está guardada.
    r = subprocess.run(['sudo', 'docker', 'exec', '-i', 'canvix-db', 'sh', '-c', 'psql -tA -U "$POSTGRES_USER" -d "$POSTGRES_DB"'],
                       input='SELECT value FROM "AppConfig" WHERE key = \'ai.providers\';', capture_output=True, text=True)
    try:
        deepseek = next((p['apiKey'] for p in json.loads(r.stdout.strip() or '{}').get('providers', []) if p.get('id') == 'pdeepseek'), '')
    except ValueError:
        deepseek = ''
print(f'clave Gemini presente: {bool(gemini)} · clave DeepSeek (LMS_DEEPSEEK_API_KEY) presente: {bool(deepseek)}')
if not gemini:
    sys.exit('falta GEMINI_API_KEY en el contenedor lms: no se cambia nada')

proveedores = {'providers': [
    {'id': 'pgemini', 'label': 'Gemini', 'baseUrl': 'https://generativelanguage.googleapis.com/v1beta/openai', 'apiKey': gemini},
], 'slots': {'vision': {'providerId': 'pgemini', 'model': os.environ['VISION_MODELO']}}}
if deepseek:
    proveedores['providers'].insert(0, {'id': 'pdeepseek', 'label': 'DeepSeek', 'baseUrl': 'https://api.deepseek.com/v1', 'apiKey': deepseek})
    proveedores['slots']['text'] = {'providerId': 'pdeepseek', 'model': os.environ['TEXTO_MODELO']}
else:
    print('AVISO: sin clave de DeepSeek → el espacio «texto» queda SIN proveedor (Escritura mágica, Asistente y '
          'Traducir responden «no disponible»). Pon la clave en LMS_DEEPSEEK_API_KEY del contenedor lms y vuelve a correr esto.')
funciones = {
    'magicWrite': True, 'translation': True, 'assistant': True, 'vision': True, 'altText': True,
    'agenticPlanning': True, 'notesGeneration': True, 'themeGeneration': True,
    'imageGeneration': False, 'imageEditing': False, 'videoGeneration': False, 'designAgent': False,
    'photoSearch': False, 'soundSearch': True,   # Freesound: clave en AppConfig stock.providers (27-11)
}

def fila(clave, valor):
    j = json.dumps(valor, ensure_ascii=False)
    assert '$cfg$' not in j
    return (f'INSERT INTO "AppConfig"(key, value, "updatedAt") VALUES (\'{clave}\', $cfg${j}$cfg$::jsonb, now()) '
            f'ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now();\n')

sql = 'BEGIN;\n' + fila('ai.providers', proveedores) + fila('ai.features', funciones) + 'COMMIT;\n'
r = subprocess.run(['sudo', 'docker', 'exec', '-i', 'canvix-db', 'psql', '-U', 'canvix', '-d', 'canvix', '-q', '-v', 'ON_ERROR_STOP=1'],
                   input=sql, capture_output=True, text=True)
if r.returncode != 0:
    err = r.stderr
    for k in (gemini, deepseek):
        if k: err = err.replace(k, '***')
    sys.exit('psql falló: ' + err[:300])

ver = subprocess.run(['sudo', 'docker', 'exec', 'canvix-db', 'psql', '-U', 'canvix', '-d', 'canvix', '-At', '-c',
    "SELECT key, jsonb_path_query_array(value, '$.slots') || jsonb_path_query_array(value, '$.providers[*].label') FROM \"AppConfig\" WHERE key = 'ai.providers' "
    "UNION ALL SELECT key, value FROM \"AppConfig\" WHERE key = 'ai.features'"], capture_output=True, text=True).stdout
for k in (gemini, deepseek):
    if k: ver = ver.replace(k, '***')
print(ver.strip())
PY
