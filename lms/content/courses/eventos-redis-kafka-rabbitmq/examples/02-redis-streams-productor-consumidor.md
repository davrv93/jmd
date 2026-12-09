---
id: ev-ej-redis-streams
title: "Productor y consumidor con Redis Streams y consumer groups"
summary: XADD para publicar, XREADGROUP para leer en grupo, XACK para confirmar y la lista de pendientes (PEL) para recuperar lo que quedó a medias tras una caída.
tags: [redis, streams, consumer-groups, ack, python]
level: intermedio
lesson: ev-01
phase: experimentacion
order: 2
---
Tres archivos de Python: `evento.py` (el formato del evento), `redis_productor.py` y
`redis_consumidor.py`. Están en `ev-lab.zip`.

## 1. Entorno de Python

**macOS y Linux:**

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

**Windows (PowerShell):**

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2. Lo que vas a probar

1. Terminal A: `python redis_consumidor.py --grupo facturacion --nombre c1`
2. Terminal B: `python redis_productor.py --n 5` → A imprime los 5 pedidos.
3. Terminal C: `python redis_consumidor.py --grupo facturacion --nombre c2` y publica 10 más:
   **c1 y c2 se reparten** los mensajes (mismo grupo).
4. `python redis_consumidor.py --grupo inventario --nombre i1`: un grupo nuevo **lee todo el historial**,
   porque el stream es un log y no se borra al leer.
5. Caída: `python redis_consumidor.py --grupo facturacion --nombre c1 --caer-en 3` y publica 5.
   Mira los pendientes con `docker exec ev-redis redis-cli XPENDING pedidos facturacion`.
   Vuelve a arrancar `c1` sin `--caer-en`: primero procesa su pendiente.

## 3. El evento

```python
"""Formato común de los eventos del laboratorio.

Un evento cuenta un hecho que ya pasó (PedidoCreado), en pasado y con su
propio identificador. Ese identificador es el que permite al consumidor
reconocer un duplicado cuando el broker lo entrega dos veces.
"""
import json
import random
import time
import uuid

CLIENTES = ["Botica Lima", "Ferretería Sol", "Bodega Rosa", "Taller Andino"]


def nuevo_pedido(numero):
    """Devuelve un evento PedidoCreado como diccionario."""
    return {
        "evento_id": str(uuid.uuid4()),
        "tipo": "PedidoCreado",
        "ocurrio_en": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "datos": {
            "pedido": f"P-{numero:04d}",
            "cliente": random.choice(CLIENTES),
            "monto": round(random.uniform(10, 500), 2),
            "moneda": "PEN",
        },
    }


def a_json(evento):
    return json.dumps(evento, ensure_ascii=False)


def de_json(texto):
    return json.loads(texto)
```

## 4. El productor

```python
"""Productor mínimo para Redis Streams.

Uso:
    python redis_productor.py            # publica 5 eventos
    python redis_productor.py --n 20     # publica 20

Cada XADD agrega una entrada al final del stream «pedidos». Redis le asigna
un ID con forma <milisegundos>-<secuencia>, que también fija el orden.
"""
import argparse
import os
import sys

import redis

from evento import a_json, nuevo_pedido

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")


def main():
    ap = argparse.ArgumentParser(description="Publica eventos PedidoCreado en Redis Streams")
    ap.add_argument("--n", type=int, default=5, help="cuántos eventos publicar")
    ap.add_argument("--stream", default="pedidos")
    args = ap.parse_args()

    r = redis.Redis.from_url(REDIS_URL, decode_responses=True)
    inicio = r.xlen(args.stream)
    for i in range(1, args.n + 1):
        ev = nuevo_pedido(inicio + i)
        # Guardamos el evento_id aparte para poder verlo con XRANGE sin abrir el JSON.
        entrada_id = r.xadd(args.stream, {"evento_id": ev["evento_id"], "tipo": ev["tipo"], "json": a_json(ev)})
        print(f"XADD {args.stream} -> {entrada_id}  {ev['tipo']} {ev['datos']['pedido']} S/ {ev['datos']['monto']}")
    print(f"Listo: el stream «{args.stream}» tiene {r.xlen(args.stream)} entradas.")


if __name__ == "__main__":
    main()
```

## 5. El consumidor

```python
"""Consumidor mínimo con consumer groups de Redis Streams.

Uso:
    python redis_consumidor.py --grupo facturacion --nombre c1
    python redis_consumidor.py --grupo facturacion --nombre c2          # en otra terminal: se reparten
    python redis_consumidor.py --grupo inventario  --nombre i1          # otro grupo: recibe TODO de nuevo
    python redis_consumidor.py --grupo facturacion --nombre c1 --caer-en 3   # simula una caída sin ACK

Ciclo de cada mensaje:
    XREADGROUP  -> el mensaje queda «pendiente» (PEL) a nombre de este consumidor
    procesar    -> tu lógica
    XACK        -> recién ahí sale de la lista de pendientes

Si el proceso cae entre XREADGROUP y XACK, el mensaje sigue pendiente. Al volver
a arrancar, este consumidor lee primero sus pendientes (ID «0») y luego los
nuevos (ID «>»): eso es entrega al-menos-una-vez. Para no cobrar dos veces,
marcamos cada evento_id como procesado (SET NX) antes de hacer el trabajo.
"""
import argparse
import os
import sys
import time

import redis

from evento import de_json

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")


def crear_grupo(r, stream, grupo):
    try:
        # «0» = el grupo empieza desde el primer evento guardado; «$» = solo los nuevos.
        r.xgroup_create(stream, grupo, id="0", mkstream=True)
        print(f"Grupo «{grupo}» creado en «{stream}».")
    except redis.ResponseError as e:
        if "BUSYGROUP" not in str(e):
            raise


def procesar(r, grupo, entrada_id, campos):
    ev = de_json(campos["json"])
    clave = f"procesado:{grupo}:{ev['evento_id']}"
    # SET NX devuelve None si la clave ya existía: es un duplicado.
    if not r.set(clave, entrada_id, nx=True, ex=7 * 24 * 3600):
        print(f"  {entrada_id} duplicado de {ev['datos']['pedido']}: ya estaba procesado, solo confirmo")
        return
    d = ev["datos"]
    print(f"  {entrada_id} {ev['tipo']} {d['pedido']} {d['cliente']} S/ {d['monto']}")
    time.sleep(0.2)  # aquí iría el trabajo real: facturar, descontar stock, avisar…


def main():
    ap = argparse.ArgumentParser(description="Consume eventos de Redis Streams con consumer groups")
    ap.add_argument("--stream", default="pedidos")
    ap.add_argument("--grupo", default="facturacion")
    ap.add_argument("--nombre", default="c1", help="nombre de este consumidor dentro del grupo")
    ap.add_argument("--caer-en", type=int, default=0, help="cae (sin XACK) al llegar al mensaje N")
    args = ap.parse_args()

    # socket_timeout mayor que el block de XREADGROUP: si no, la espera corta la conexión
    r = redis.Redis.from_url(REDIS_URL, decode_responses=True, socket_timeout=30)
    crear_grupo(r, args.stream, args.grupo)
    print(f"Consumidor «{args.nombre}» del grupo «{args.grupo}» esperando eventos (Ctrl+C para salir)…")

    leidos = 0
    desde = "0"  # primero, mis pendientes; cuando se acaben, los nuevos
    while True:
        resp = r.xreadgroup(args.grupo, args.nombre, {args.stream: desde}, count=10, block=2000)
        lote = resp[0][1] if resp else []
        if desde == "0" and not lote:
            desde = ">"
            continue
        for entrada_id, campos in lote:
            leidos += 1
            if args.caer_en and leidos == args.caer_en:
                print(f"  ¡Caída simulada! {entrada_id} queda pendiente, sin XACK.")
                sys.stdout.flush()
                os._exit(1)
            procesar(r, args.grupo, entrada_id, campos)
            r.xack(args.stream, args.grupo, entrada_id)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nHasta luego.")
```

## 6. Comandos útiles en `redis-cli`

```bash
docker exec -it ev-redis redis-cli
XLEN pedidos
XRANGE pedidos - + COUNT 3
XINFO GROUPS pedidos
XPENDING pedidos facturacion
```

Referencia: [Redis Streams](https://redis.io/docs/latest/develop/data-types/streams/) y
[XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/).
