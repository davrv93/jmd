---
id: ev-ej-laboratorio
title: "El laboratorio: Redis, RabbitMQ y Kafka con un solo docker compose"
summary: Un compose.yaml que levanta Redis 7.4, RabbitMQ 4.0 con consola web y Kafka 4.0 en modo KRaft (sin ZooKeeper), con límites de memoria para laptops de 8 GB.
tags: [docker, redis, rabbitmq, kafka, kraft]
level: intermedio
lesson: ev-01
phase: experimentacion
order: 1
---
Los tres brokers del curso en contenedores, para que nadie instale nada en su sistema
salvo Docker. Kafka va en un **perfil** aparte: en la sesión 1 solo arrancan Redis y RabbitMQ
(unos 512 MB de RAM); Kafka entra en la sesión 2.

## 1. Antes de clase

- **macOS y Windows:** instala [Docker Desktop](https://docs.docker.com/desktop/) y ábrelo una vez.
  En Windows deja activado el motor WSL 2 que propone el instalador.
- **Linux:** instala Docker Engine y el plugin Compose ([guía oficial](https://docs.docker.com/engine/install/)).
- **Python 3.10 o superior** en los tres sistemas ([python.org](https://www.python.org/downloads/)).
- Comprueba: `docker compose version` y `python3 --version` (en Windows, `py --version`).

## 2. Descarga y arranca

Descarga `ev-lab.zip` de los materiales de la sesión 1, descomprímelo y entra a la carpeta:

```bash
cd ev-lab
docker compose up -d          # Redis + RabbitMQ
docker compose ps             # los dos deben decir «healthy»
```

La primera vez baja unos 250 MB de imágenes. Hazlo **antes** de la clase si tu conexión es lenta:
`docker compose pull redis rabbitmq`.

Consola web de RabbitMQ: <http://localhost:15672> (usuario `curso`, clave `curso`).

## 3. El archivo

```yaml
# Laboratorio de eventos · Redis Streams, RabbitMQ y Kafka (KRaft, sin ZooKeeper)
# Curso «Arquitectura basada en eventos: Redis vs. Kafka vs. RabbitMQ» · JMD Learning
#
# Sesión 1 (Redis + RabbitMQ, ~512 MB de RAM en total):
#   docker compose up -d
# Sesión 2 (añade Kafka, ~768 MB más):
#   docker compose --profile kafka up -d
# Apagar y borrar los datos del laboratorio:
#   docker compose --profile kafka down -v
#
# Límites pensados para una laptop con 8 GB de RAM. Si tu equipo tiene 4 GB,
# levanta un broker por vez: docker compose up -d redis

name: ev-lab

services:
  redis:
    image: redis:7.4-alpine
    container_name: ev-redis
    # AOF activado: los eventos sobreviven a un reinicio del contenedor.
    command: ["redis-server", "--appendonly", "yes", "--maxmemory", "96mb", "--maxmemory-policy", "noeviction"]
    ports:
      - "6379:6379"
    volumes:
      - redis-datos:/data
    mem_limit: 128m
    cpus: 0.5
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 5s
      timeout: 3s
      retries: 10
    restart: unless-stopped

  rabbitmq:
    image: rabbitmq:4.0-management-alpine
    container_name: ev-rabbitmq
    hostname: ev-rabbitmq   # RabbitMQ guarda sus datos por nombre de nodo
    environment:
      RABBITMQ_DEFAULT_USER: curso
      RABBITMQ_DEFAULT_PASS: curso
    ports:
      - "5672:5672"     # AMQP 0-9-1 (los programas)
      - "15672:15672"   # consola web: http://localhost:15672 (curso / curso)
    volumes:
      - rabbitmq-datos:/var/lib/rabbitmq
    mem_limit: 384m
    cpus: 0.75
    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "-q", "ping"]
      interval: 10s
      timeout: 5s
      retries: 12
    restart: unless-stopped

  kafka:
    image: apache/kafka:4.0.0
    container_name: ev-kafka
    profiles: ["kafka"]   # no arranca con «docker compose up -d»; pide --profile kafka
    environment:
      # Un solo nodo que es broker y controlador a la vez (KRaft, sin ZooKeeper).
      CLUSTER_ID: MkU3OEVBNTcwNTJENDM2Qk   # identificador fijo del clúster (22 caracteres)
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
      KAFKA_NUM_PARTITIONS: 3
      KAFKA_HEAP_OPTS: "-Xms256m -Xmx384m"
    ports:
      - "9092:9092"
    # Sin volumen: los datos de Kafka viven en el contenedor y se borran con «down».
    mem_limit: 768m
    cpus: 1.0
    restart: unless-stopped

volumes:
  redis-datos:
  rabbitmq-datos:
```

## 4. Si algo falla

| Síntoma | Causa probable | Arreglo |
|---|---|---|
| `port is already allocated` | Ya tienes un Redis o RabbitMQ local | Detenlo o cambia el puerto de la izquierda (`"6380:6379"`) y exporta `REDIS_URL=redis://localhost:6380/0` |
| RabbitMQ no llega a `healthy` | Tarda 20–40 s la primera vez | Espera y repite `docker compose ps` |
| Windows: `docker` no se reconoce | Docker Desktop cerrado | Ábrelo y espera a que diga «Engine running» |
| Poca RAM (4 GB) | Dos brokers a la vez | `docker compose up -d redis` y trabaja uno por vez |

Para apagar y borrar todo lo del laboratorio: `docker compose --profile kafka down -v`.
