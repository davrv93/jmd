"""Productor mínimo para RabbitMQ (AMQP 0-9-1).

Uso:
    python rabbit_productor.py           # publica 5 eventos
    python rabbit_productor.py --n 20

Publica en el exchange «pedidos.eventos» de tipo fanout: el exchange copia
cada mensaje a todas las colas enlazadas (facturacion, inventario…). Si
todavía no hay ninguna cola enlazada, el mensaje se descarta: arranca antes
al menos un consumidor.
"""
import argparse
import os

import pika

from evento import a_json, nuevo_pedido

AMQP_URL = os.getenv("AMQP_URL", "amqp://curso:curso@localhost:5672/%2F")
EXCHANGE = "pedidos.eventos"


def main():
    ap = argparse.ArgumentParser(description="Publica eventos PedidoCreado en RabbitMQ")
    ap.add_argument("--n", type=int, default=5)
    args = ap.parse_args()

    con = pika.BlockingConnection(pika.URLParameters(AMQP_URL))
    canal = con.channel()
    canal.exchange_declare(exchange=EXCHANGE, exchange_type="fanout", durable=True)
    canal.confirm_delivery()  # el broker confirma cada publicación (publisher confirms)

    for i in range(1, args.n + 1):
        ev = nuevo_pedido(i)
        canal.basic_publish(
            exchange=EXCHANGE,
            routing_key="",
            body=a_json(ev).encode("utf-8"),
            properties=pika.BasicProperties(
                content_type="application/json",
                delivery_mode=pika.DeliveryMode.Persistent,  # se guarda en disco si la cola es durable
                message_id=ev["evento_id"],
                type=ev["tipo"],
            ),
        )
        print(f"publicado en {EXCHANGE}: {ev['tipo']} {ev['datos']['pedido']} S/ {ev['datos']['monto']}")
    con.close()


if __name__ == "__main__":
    main()
