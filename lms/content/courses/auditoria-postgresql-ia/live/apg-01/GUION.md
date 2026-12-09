# Auditoría de PostgreSQL con IA · Sesión 1

Miércoles 9 de diciembre, 6:00 p. m. – 8:00 p. m. Lima · 120 minutos.

Práctica en el aula del LMS: `aula db` abre `psql` en la base del alumno (aula-pg, PostgreSQL 16, un rol y una base por alumno, `shared_buffers` 64 MB, `work_mem` 2 MB). Plan B: Docker en la PC (Windows, macOS, Linux). SQL completo: `materials/apg-01-practica.sql`.

Cifras de las láminas: medidas el 09-12-2026 corriendo `apg-01-practica.sql` en PostgreSQL 17 (PGlite) con `setseed(0.42)`. Los costos y páginas no dependen de la máquina; los tiempos sí. En aula-pg (16) la tabla (~80 MB) no cabe en `shared_buffers`, así que verán `read=` además de `hit=`.

## Teoría 1 · El plan es una apuesta (00a)

| Paso | Figura | Relato |
|---|---|---|
| 1 | Consulta → optimizador → plan A y plan B | System R (Selinger y otros, 1979): listar caminos, estimar el costo de cada uno, quedarse con el más barato. |
| 2 | Estadísticas (pg_stats) entran al optimizador; un punto recorre la flecha | El costo sale de las estadísticas que llena ANALYZE; si están viejas, la apuesta parte mal. |
| 3 | La cuenta del costo y el sello ELIGE | 22 683 = 10 183 páginas × 1,0 + 1 000 000 filas × 0,01 + 1 000 000 × 0,0025 (seq_page_cost, cpu_tuple_cost, cpu_operator_cost por defecto). |
| 4 | Nota roja: JOB, 113 consultas | Leis y otros (2015): todos los estimadores (PostgreSQL y otros cuatro motores) se equivocan mucho y a menudo; el modelo de costos pesa mucho menos. |
| 5 | Pastilla: estimó 5 129, eran 25 271 | EXPLAIN muestra la apuesta; EXPLAIN (ANALYZE, BUFFERS), el resultado. Puente a la práctica. |

Selinger, P. G., Astrahan, M. M., Chamberlin, D. D., Lorie, R. A. y Price, T. G. (1979). Access Path Selection in a Relational Database Management System. Proc. ACM SIGMOD, pp. 23–34. https://doi.org/10.1145/582095.582099
Leis, V., Gubichev, A., Mirchev, A., Boncz, P., Kemper, A. y Neumann, T. (2015). How Good Are Query Optimizers, Really? PVLDB 9(3), pp. 204–215. https://www.vldb.org/pvldb/vol9/p204-leis.pdf

## Teoría 2 · Un índice B-tree son tres saltos (00b)

| Paso | Figura | Relato |
|---|---|---|
| 1 | Fila de páginas de la tabla y un barrido | Seq Scan: 10 183 páginas de 8 kB para 17 filas; descarta 999 983. |
| 2 | El árbol se arma: raíz, internas, hojas | B-tree, costo proporcional a log_k I; con k = 60, altura 3 guarda hasta 1 771 560 claves (Fig. 9 del artículo). |
| 3 | Un punto baja raíz → interna → hoja → tabla | 3 páginas del índice + 17 de la tabla = 20 lecturas frente a 10 183. |
| 4 | Nota: 1972, IBM 360/44 | Índice de 15 000 claves con un promedio de 9 operaciones por segundo en un disco 2311. |
| 5 | Nota roja: «pagado», 70 % | Si el filtro devuelve la mayoría de filas, saltar página por página cuesta más (4,0 frente a 1,0): Seq Scan. |

Bayer, R. y McCreight, E. M. (1972). Organization and Maintenance of Large Ordered Indexes. Acta Informatica 1(3), pp. 173–189. https://doi.org/10.1007/BF00288683

## Práctica (VT2, terminal)

| Lámina | Estación | Momento | Medición de referencia |
|---|---|---|---|
| 01 Tu base con un millón | Tu base | `aula db`, CREATE TABLE, INSERT con generate_series, ANALYZE | 1 000 000 filas, ~101 MB con la PK |
| 02 EXPLAIN y ANALYZE | EXPLAIN | cost, rows, actual time, Rows Removed by Filter, Buffers | Seq Scan, 21 est. / 17 reales, 10 183 páginas |
| 03 Índice antes/después | Índice | CREATE INDEX, Bitmap Heap Scan; estado 'pagado' sigue en Seq Scan | 20 páginas, ~0,35 ms; 'anulado' usa el índice |
| 04 Estimado vs real | Estimado vs real | pg_stats, independencia, CREATE STATISTICS (dependencies) | 5 129 → 24 400 estimadas; 25 271 reales |
| 05 Top consultas | Top consultas | Docker con shared_preload_libraries=pg_stat_statements | Tabla ilustrativa |

pg_stat_statements no está en aula-pg (no carga `shared_preload_libraries`): la lámina 05 es demostración del instructor y práctica opcional con Docker.

## Cierre (06)

Tarea para el miércoles 16: tres planes anotados (nodo, filas estimadas, reales, tiempo, buffers) y el plan en `FORMAT JSON`. Prompt de auditoría listo para la sesión 2; no se usa clave hoy.

## Agenda

8 + 10 + 10 + 15 + 20 + 20 + 15 + 10 + 12 = 120 minutos.
