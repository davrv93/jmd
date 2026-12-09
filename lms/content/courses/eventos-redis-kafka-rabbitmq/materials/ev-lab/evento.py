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
