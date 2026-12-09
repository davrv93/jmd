-- Auditoría de PostgreSQL con IA · Sesión 1 · Práctica
-- Diagnóstico del rendimiento con EXPLAIN y EXPLAIN (ANALYZE, BUFFERS)
--
-- Dónde correrlo:
--   · En el aula del LMS: abre la terminal del aula y escribe  aula db   (tu propia base, solo tú entras).
--   · En tu PC (Windows, macOS o Linux) con Docker:
--       docker run -d --name pg-auditoria -e POSTGRES_PASSWORD=clase -p 5432:5432 postgres:16 \
--         -c shared_preload_libraries=pg_stat_statements
--       docker exec -it pg-auditoria psql -U postgres
--
-- Corre cada bloque por separado y compara lo que ves con las láminas.
-- Tus tiempos serán distintos a los de la clase: lo que importa es la forma del plan,
-- las filas estimadas frente a las reales y las páginas leídas.

------------------------------------------------------------------------
-- 0. Ajustes de la sesión (solo duran mientras estés conectado)
------------------------------------------------------------------------
\timing on
-- Hoy leemos planes sin trabajadores en paralelo: el plan queda más corto.
-- Los planes con «Gather» y «Parallel Seq Scan» los vemos en la sesión 2.
SET max_parallel_workers_per_gather = 0;

------------------------------------------------------------------------
-- 1. La tabla de práctica: 1 000 000 de pedidos
------------------------------------------------------------------------
DROP TABLE IF EXISTS pedidos;

CREATE TABLE pedidos (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  cliente_id  int           NOT NULL,
  ciudad      text          NOT NULL,
  distrito    text          NOT NULL,
  estado      text          NOT NULL,
  total       numeric(10,2) NOT NULL,
  creado_en   timestamptz   NOT NULL
);

-- 50 000 clientes; 5 ciudades con 8 distritos cada una (el distrito decide la ciudad);
-- 70 % de pedidos pagados. setseed hace que todos tengan los mismos datos.
SELECT setseed(0.42);

INSERT INTO pedidos (cliente_id, ciudad, distrito, estado, total, creado_en)
SELECT 1 + (random() * 49999)::int,
       (ARRAY['Lima','Arequipa','Trujillo','Cusco','Piura'])[1 + d / 8],
       (ARRAY['Lima','Arequipa','Trujillo','Cusco','Piura'])[1 + d / 8]
         || ' ' || lpad((d % 8 + 1)::text, 2, '0'),
       CASE WHEN r < 0.70 THEN 'pagado'
            WHEN r < 0.90 THEN 'enviado'
            WHEN r < 0.98 THEN 'pendiente'
            ELSE 'anulado' END,
       round((5 + random() * 995)::numeric, 2),
       timestamptz '2025-01-01' + random() * interval '700 days'
FROM (SELECT g, floor(random() * 40)::int AS d, random() AS r
      FROM generate_series(1, 1000000) AS g) AS s;

-- Estadísticas frescas para el optimizador
ANALYZE pedidos;

-- ¿Cuánto pesa? (tabla + índices)
SELECT pg_size_pretty(pg_total_relation_size('pedidos')) AS tamano,
       (SELECT count(*) FROM pedidos) AS filas;

------------------------------------------------------------------------
-- 2. EXPLAIN: el plan que el optimizador ELIGE (no ejecuta la consulta)
------------------------------------------------------------------------
EXPLAIN
SELECT * FROM pedidos WHERE cliente_id = 4242;

------------------------------------------------------------------------
-- 3. EXPLAIN (ANALYZE, BUFFERS): ejecuta y mide
--    ¡Ojo! ANALYZE ejecuta de verdad. Con UPDATE o DELETE, envuélvelo:
--    BEGIN; EXPLAIN (ANALYZE) UPDATE ...; ROLLBACK;
------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM pedidos WHERE cliente_id = 4242;

------------------------------------------------------------------------
-- 4. Crea el índice y mide otra vez (antes / después)
------------------------------------------------------------------------
CREATE INDEX pedidos_cliente_idx ON pedidos (cliente_id);

EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM pedidos WHERE cliente_id = 4242;

-- El índice NO sirve para todo: el 70 % de las filas está pagado.
CREATE INDEX pedidos_estado_idx ON pedidos (estado);

EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*) FROM pedidos WHERE estado = 'pagado';

EXPLAIN (ANALYZE, BUFFERS)
SELECT count(*) FROM pedidos WHERE estado = 'anulado';

------------------------------------------------------------------------
-- 5. Filas estimadas frente a reales: columnas que dependen entre sí
------------------------------------------------------------------------
-- El optimizador supone que ciudad y distrito son independientes
-- y multiplica sus selectividades: 0,2 × 0,025 × 1 000 000 = 5 000 filas.
EXPLAIN (ANALYZE)
SELECT * FROM pedidos WHERE ciudad = 'Lima' AND distrito = 'Lima 03';

-- Lo que PostgreSQL guardó de cada columna
SELECT attname, n_distinct, most_common_freqs[1] AS frecuencia_top
FROM pg_stats
WHERE tablename = 'pedidos' AND attname IN ('ciudad', 'distrito', 'estado');

-- Estadística extendida: le cuenta que el distrito decide la ciudad
CREATE STATISTICS pedidos_geo_dep (dependencies) ON ciudad, distrito FROM pedidos;
ANALYZE pedidos;

EXPLAIN (ANALYZE)
SELECT * FROM pedidos WHERE ciudad = 'Lima' AND distrito = 'Lima 03';

------------------------------------------------------------------------
-- 6. El plan en JSON: es lo que le pasarás a DeepSeek en la sesión 2
------------------------------------------------------------------------
EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT * FROM pedidos WHERE cliente_id = 4242;

------------------------------------------------------------------------
-- 7. pg_stat_statements (solo en tu PC con Docker; el aula no lo trae activado)
------------------------------------------------------------------------
-- CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
-- SELECT pg_stat_statements_reset();
-- ... corre varias consultas de arriba ...
-- SELECT calls,
--        round(total_exec_time::numeric, 1) AS total_ms,
--        round(mean_exec_time::numeric, 2)  AS prom_ms,
--        rows,
--        left(query, 70)                    AS consulta
-- FROM pg_stat_statements
-- ORDER BY total_exec_time DESC
-- LIMIT 5;

------------------------------------------------------------------------
-- 8. Limpieza (opcional, libera espacio en tu base)
------------------------------------------------------------------------
-- DROP TABLE pedidos;
