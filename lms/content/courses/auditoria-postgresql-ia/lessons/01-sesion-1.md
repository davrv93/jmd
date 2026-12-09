---
id: apg-01
title: "Sesión 1 · Diagnóstico del rendimiento y EXPLAIN ANALYZE"
starts_at: 2026-12-09T18:00:00-05:00
published: true
duration: 120
objectives:
  - {id: apg-01-o1, title: "Explicar cómo el optimizador de PostgreSQL elige un plan a partir de costos y estadísticas"}
  - {id: apg-01-o2, title: "Leer EXPLAIN y EXPLAIN (ANALYZE, BUFFERS): costo, filas estimadas y reales, tiempo y páginas"}
  - {id: apg-01-o3, title: "Crear un índice y medir el antes y el después en una tabla de un millón de filas"}
  - {id: apg-01-o4, title: "Detectar una estimación de filas equivocada y corregirla con ANALYZE y estadísticas extendidas"}
materials:
  - {id: apg-01-practica, title: "SQL de la práctica · tabla de 1 000 000 de pedidos, EXPLAIN, índices y estadísticas", kind: file, file: materials/apg-01-practica.sql}
---
**Miércoles 9 de diciembre, 6:00 p. m. – 8:00 p. m. (hora de Lima).** En vivo por Zoom.

Hoy no adivinamos por qué una consulta está lenta: lo medimos. Creas en tu base una tabla de un millón de pedidos, lees su plan con `EXPLAIN` y `EXPLAIN (ANALYZE, BUFFERS)`, creas un índice y comparas el antes y el después con números: tiempo, filas y páginas leídas.

- **Teoría:** el optimizador por costos (Selinger y otros, 1979), por qué sus estimaciones fallan (Leis y otros, 2015) y cómo un índice B-tree reduce la búsqueda a unos pocos saltos (Bayer y McCreight, 1972).
- **Práctica:** seq scan frente a index scan, costo estimado frente a tiempo real, filas estimadas mal por columnas que dependen entre sí y cómo corregirlo con `ANALYZE` y `CREATE STATISTICS`.
- **pg_stat_statements:** cómo encontrar las consultas que más tiempo suman.
- **Puente a la sesión 2:** sacas el plan en JSON para que DeepSeek lo lea contigo.

**Qué necesitas**

- La laptop con tu cuenta de jmd-learn.online. La práctica se hace en el **aula del LMS**: en el LIVE abres la terminal del aula y escribes `aula db`; entras con `psql` a tu propia base PostgreSQL 16. No instalas nada.
- Opcional: **Docker** en tu PC (Docker Desktop en Windows y macOS, Docker Engine en Linux) para probar `pg_stat_statements`, que el aula no trae activada. El comando está en la práctica 5 y en el SQL de la sesión.
- El archivo `apg-01-practica.sql` de los materiales: tiene todo el SQL de la clase, en orden.
