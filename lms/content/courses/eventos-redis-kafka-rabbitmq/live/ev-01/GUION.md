# Arquitectura basada en eventos · Sesión 1

Miércoles 9 de diciembre, 8:30 p. m. – 10:30 p. m. Lima · 120 minutos.

## Agenda

| Escena | Min | Qué pasa |
|---|---|---|
| 00-bienvenida | 8 | Agenda, comprobar `docker compose version` y Python, descargar `ev-lab.zip` |
| 00a-un-evento-es-un-hecho | 7 | Teoría 1 · evento vs. comando, publicar-suscribir |
| 00b-cola-o-log | 8 | Teoría 2 · cola vs. log, offsets, consumer groups, orden por partición |
| 00c-al-menos-una-vez | 7 | Teoría 3 · ACK, reentrega, al-menos-una-vez, receptor idempotente |
| 01-levanta-el-laboratorio | 15 | `docker compose up -d` (Redis + RabbitMQ) y entorno de Python |
| 02-redis-streams | 30 | XADD, XREADGROUP, XACK, dos consumidores, otro grupo, caída y XPENDING |
| 03-rabbitmq | 27 | Exchange fanout, dos colas, consumidores que compiten, caída y reentrega |
| 04-tarea-y-cierre | 18 | Tarea, preguntas y adelanto de la sesión 2 (Kafka) |

8 + 7 + 8 + 7 + 15 + 30 + 27 + 18 = 120 minutos. Kafka queda para la sesión 2: el compose
ya lo trae en el perfil `kafka` (`docker compose --profile kafka up -d`), modo KRaft, sin ZooKeeper.

## Un evento cuenta un hecho; un comando pide algo

| Paso | Figura | Relato |
|---|---|---|
| 1 | Flecha punteada Tienda → Facturación, nota «FacturarPedido» | Command Message: pide una acción a un receptor concreto; puede rechazarse. |
| 2 | Comando atenuado; flecha Tienda → broker, nota «PedidoCreado» | Event Message: avisa un hecho en pasado; no sabe quién escucha. |
| 3 | Broker y tres flechas a Facturación, Inventario y Avisos; punto viaja | Publish-Subscribe Channel: una copia por interesado; sumar consumidores no toca al productor. |
| 4 | Sello CAÍDO sobre Inventario | Asincronía: el evento espera en el broker. Precio: consistencia eventual. |
| 5 | Pastilla con los campos del evento | Puente: publicaremos PedidoCreado con `evento_id`. |

Hohpe, G. y Woolf, B. (2003). *Enterprise Integration Patterns*. Addison-Wesley.
https://www.enterpriseintegrationpatterns.com/patterns/messaging/EventMessage.html

## Una cola se vacía; un log se recuerda

| Paso | Figura | Relato |
|---|---|---|
| 1 | Cola de 5 mensajes; dos salen hacia el consumidor y desaparecen | RabbitMQ entrega y borra tras el ACK; consumidores de una cola compiten. |
| 2 | Log P0 con offsets 0–6 | Solo se agrega; leer no borra; retención por tiempo (7 días en el paper). |
| 3 | Marcadores de dos grupos en offsets 5 y 2 | Cada grupo guarda su posición; un grupo nuevo puede leer desde el inicio. |
| 4 | Partición P1 con los eventos de la clave P-7 | Orden garantizado solo dentro de una partición. |
| 5 | Todo el log | Nació en LinkedIn; Redis Streams (5.0) adoptó los consumer groups. |

Kreps, J., Narkhede, N. y Rao, J. (2011). Kafka: a Distributed Messaging System for Log Processing. NetDB ’11.
https://www.microsoft.com/en-us/research/wp-content/uploads/2017/09/Kafka.pdf

## Sin ACK, el broker vuelve a entregar

| Paso | Figura | Relato |
|---|---|---|
| 1 | Arco de entrega, ficha «pendiente» | unacked en RabbitMQ, PEL en Redis. |
| 2 | Arco de ACK | `basic.ack` / `XACK`; ack antes de procesar = a-lo-sumo-una-vez. |
| 3 | Sello SIN ACK, arco de reentrega con punto rojo | AMQP 0-9-1 reencola; `redelivered=true`; Redis deja el mensaje en la PEL. |
| 4 | La nota de reentrega tiembla | Kafka 2011: solo al-menos-una-vez; deduplicar es de la aplicación. |
| 5 | Nota «SET procesado:<id> NX» | Idempotent Receiver; lo provocamos con `--caer-en`. |

AMQP 0-9-1 (2008) · Kreps et al. (2011) §5 · Hohpe y Woolf (2003), Idempotent Receiver.

## Material

- `materials/ev-lab.zip` (y la carpeta `materials/ev-lab/`): `compose.yaml`, `requirements.txt`, `evento.py`,
  `redis_productor.py`, `redis_consumidor.py`, `rabbit_productor.py`, `rabbit_consumidor.py`.
- Ejemplos del curso: `examples/01-…`, `02-…`, `03-…` con el código completo.

## Notas para el instructor

- No se probó contra brokers reales en la Mac del instructor (sin imágenes descargadas): corre una vez
  `docker compose up -d` y las tres prácticas antes de las 8:30 p. m.
- Equipos con 4 GB: un broker por vez (`docker compose up -d redis`).
