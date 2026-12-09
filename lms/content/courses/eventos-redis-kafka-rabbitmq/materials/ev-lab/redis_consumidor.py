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
