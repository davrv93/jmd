---
id: ev-ej-rabbitmq
title: "Productor y consumidor con RabbitMQ: exchange fanout, colas durables y ACK manual"
summary: Un exchange fanout copia cada evento a varias colas; los consumidores de una misma cola compiten; sin ACK, RabbitMQ reentrega el mensaje con redelivered=True.
tags: [rabbitmq, amqp, ack, colas, python]
level: intermedio
lesson: ev-01
phase: experimentacion
order: 3
---
Usa el mismo entorno de Python del ejemplo de Redis (`pip install -r requirements.txt` instala `pika`).

## 1. Lo que vas a probar

1. Terminal A: `python rabbit_consumidor.py --cola facturacion` (crea y enlaza la cola).
2. Terminal B: `python rabbit_productor.py --n 5` → A imprime los 5 pedidos.
3. Terminal C: otro `--cola facturacion`: **compiten** por los mensajes (cola de trabajo).
4. `python rabbit_consumidor.py --cola inventario`, y publica otra vez: **cada cola recibe su copia**.
   Lo publicado antes de crear `inventario` no le llega: la cola no tiene historial.
5. Caída: `--cola facturacion --caer-en 3`. Abre <http://localhost:15672> → *Queues* y mira
   *Unacked*; al caer el proceso, el mensaje vuelve a *Ready* y otro consumidor lo recibe como reentrega.

## 2. El productor

```python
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
import sys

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
```

## 3. El consumidor

```python
"""Consumidor mínimo para RabbitMQ con ACK manual.

Uso:
    python rabbit_consumidor.py --cola facturacion
    python rabbit_consumidor.py --cola facturacion        # otra terminal: compiten por los mensajes
    python rabbit_consumidor.py --cola inventario         # otra cola: recibe su propia copia
    python rabbit_consumidor.py --cola facturacion --caer-en 3   # cae antes del ACK

La cola es durable y está enlazada al exchange fanout «pedidos.eventos».
Con auto_ack=False, RabbitMQ espera nuestro basic_ack. Si la conexión se
corta antes, devuelve el mensaje a la cola y lo entrega otra vez con
redelivered=True. A diferencia de Redis Streams, tras el ACK el mensaje se
borra de la cola: no hay historial que releer.
"""
import argparse
import os
import sys
import time

import pika

from evento import de_json

AMQP_URL = os.getenv("AMQP_URL", "amqp://curso:curso@localhost:5672/%2F")
EXCHANGE = "pedidos.eventos"


def main():
    ap = argparse.ArgumentParser(description="Consume eventos de RabbitMQ con ACK manual")
    ap.add_argument("--cola", default="facturacion")
    ap.add_argument("--caer-en", type=int, default=0, help="cae (sin ACK) al llegar al mensaje N")
    args = ap.parse_args()

    con = pika.BlockingConnection(pika.URLParameters(AMQP_URL))
    canal = con.channel()
    canal.exchange_declare(exchange=EXCHANGE, exchange_type="fanout", durable=True)
    canal.queue_declare(queue=args.cola, durable=True)
    canal.queue_bind(queue=args.cola, exchange=EXCHANGE)
    canal.basic_qos(prefetch_count=10)  # como máximo 10 mensajes sin ACK a la vez

    vistos = set()  # idempotencia en memoria (solo para la demo; en la sesión 2 va a la base)
    leidos = 0

    def al_recibir(ch, metodo, props, cuerpo):
        nonlocal leidos
        leidos += 1
        ev = de_json(cuerpo)
        if args.caer_en and leidos == args.caer_en:
            print(f"  ¡Caída simulada! {ev['datos']['pedido']} vuelve a la cola, sin ACK.")
            sys.stdout.flush()
            os._exit(1)
        marca = " (reentrega)" if metodo.redelivered else ""
        if ev["evento_id"] in vistos:
            print(f"  duplicado {ev['datos']['pedido']}: ya procesado, solo confirmo")
        else:
            d = ev["datos"]
            print(f"  [{args.cola}] {ev['tipo']} {d['pedido']} {d['cliente']} S/ {d['monto']}{marca}")
            time.sleep(0.2)  # trabajo real
            vistos.add(ev["evento_id"])
        ch.basic_ack(delivery_tag=metodo.delivery_tag)

    canal.basic_consume(queue=args.cola, on_message_callback=al_recibir, auto_ack=False)
    print(f"Esperando eventos en la cola «{args.cola}» (Ctrl+C para salir)…")
    try:
        canal.start_consuming()
    except KeyboardInterrupt:
        canal.stop_consuming()
        con.close()
        print("\nHasta luego.")


if __name__ == "__main__":
    main()
```

Referencias: [AMQP 0-9-1 Model Explained](https://www.rabbitmq.com/tutorials/amqp-concepts) y
[Consumer Acknowledgements and Publisher Confirms](https://www.rabbitmq.com/docs/confirms).
