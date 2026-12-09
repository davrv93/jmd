---
id: ev-01
title: "Sesión 1 · Event-Driven: productores, consumidores y brokers"
starts_at: 2026-12-09T20:30:00-05:00
published: true
duration: 120
objectives:
  - {id: ev-01-o1, title: "Distinguir evento de comando y cola de log"}
  - {id: ev-01-o2, title: "Levantar Redis y RabbitMQ con Docker Compose en tu equipo"}
  - {id: ev-01-o3, title: "Escribir un productor y un consumidor con Redis Streams y consumer groups"}
  - {id: ev-01-o4, title: "Usar ACK manual en RabbitMQ y explicar la entrega al-menos-una-vez"}
materials:
  - {id: ev-01-lab, title: "ev-lab.zip · compose.yaml (Redis, RabbitMQ y Kafka KRaft) y los scripts de Python de la práctica", kind: file, file: materials/ev-lab.zip, objective_ids: [ev-01-o2, ev-01-o3, ev-01-o4]}
  - {id: ev-01-compose, title: "compose.yaml · el laboratorio, para leerlo sin descomprimir", kind: file, file: materials/ev-lab/compose.yaml, objective_ids: [ev-01-o2]}
  - {id: ev-01-docker, title: "Docker Desktop (macOS y Windows) · descargar e instalar", kind: link, url: "https://docs.docker.com/desktop/", objective_ids: [ev-01-o2]}
  - {id: ev-01-docker-linux, title: "Docker Engine en Linux · guía oficial", kind: link, url: "https://docs.docker.com/engine/install/", objective_ids: [ev-01-o2]}
  - {id: ev-01-python, title: "Python 3.10 o superior · python.org", kind: link, url: "https://www.python.org/downloads/", objective_ids: [ev-01-o3]}
recording:
  url: ""
  passcode: ""
---

**Miércoles 9 de diciembre, 8:30 p. m. – 10:30 p. m. (hora de Lima).** En vivo por Zoom.

Un pedido se registra una vez y tres sistemas reaccionan sin llamarse entre sí. Primero, tres láminas de teoría: evento frente a comando (Hohpe y Woolf, 2003), cola frente a log (Kreps, Narkhede y Rao, 2011) y qué pasa cuando falta el ACK. Después levantas Redis y RabbitMQ con Docker y escribes un productor y un consumidor en Python para cada uno: consumer groups, ACK manual, una caída provocada y el mensaje que vuelve.

### Qué se hace

1. Teoría: evento vs. comando, cola vs. log, consumer groups, ACK, entrega al-menos-una-vez, idempotencia y orden por partición.
2. Práctica 1: `docker compose up -d` levanta Redis y RabbitMQ con límites de memoria (unos 512 MB entre los dos).
3. Práctica 2: Redis Streams con `XADD`, `XREADGROUP`, `XACK` y `XPENDING`.
4. Práctica 3: RabbitMQ con exchange fanout, dos colas, ACK manual y reentrega.
5. Kafka (modo KRaft, sin ZooKeeper) ya viene en el mismo `compose.yaml`; lo usamos en la sesión 2.

### Qué instalar antes de la clase

- **macOS y Windows:** [Docker Desktop](https://docs.docker.com/desktop/). En Windows acepta el motor WSL 2 que propone el instalador.
- **Linux:** [Docker Engine y el plugin Compose](https://docs.docker.com/engine/install/).
- **Python 3.10 o superior** en los tres sistemas ([python.org](https://www.python.org/downloads/)).
- Descarga `ev-lab.zip` (materiales de esta sesión), descomprímelo y, dentro de la carpeta, corre `docker compose pull redis rabbitmq` para bajar las imágenes con calma.
- Comprueba: `docker compose version` y `python3 --version` (en Windows, `py --version`).

Con 8 GB de RAM alcanza. Con 4 GB, levanta un broker por vez: `docker compose up -d redis`.
