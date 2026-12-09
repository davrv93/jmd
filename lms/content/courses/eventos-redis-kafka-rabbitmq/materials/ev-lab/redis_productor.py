"""Productor mínimo para Redis Streams.

Uso:
    python redis_productor.py            # publica 5 eventos
    python redis_productor.py --n 20     # publica 20

Cada XADD agrega una entrada al final del stream «pedidos». Redis le asigna
un ID con forma <milisegundos>-<secuencia>, que también fija el orden.
"""
import argparse
import os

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
