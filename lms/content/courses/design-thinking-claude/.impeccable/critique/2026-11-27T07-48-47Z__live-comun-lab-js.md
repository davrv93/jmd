---
target: Laboratorio de ideas (lab.js, lab.css, escenas dtc-01..03)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 4
target_identity: "file:/Users/david.roncal/Documents/jmd/lms/content/courses/design-thinking-claude/live/_comun/lab.js"
target_fingerprint: "sha256:54fcf91c71ead3c848a216b490b2d8a96dddf0c8f52d10bed88b1271e5f60678"
target_path: /Users/david.roncal/Documents/jmd/lms/content/courses/design-thinking-claude/live/_comun/lab.js
timestamp: 2026-11-27T07-48-47Z
slug: live-comun-lab-js
---
# Crítica · Laboratorio de ideas (dtc-01..03) · 27-11-2026

Method: dual-agent (A: revisión de diseño · B: detector + navegador)

| # | Heurística | Nota | Problema clave |
|---|---|---|---|
| 1 | Estado del sistema | 3 | «Guardado» 1,3 s y oculto en móvil |
| 2 | Lenguaje real | 3 | jerga sin explicar; timecodes del profe al alumno |
| 3 | Control | 3 | revelar sin deshacer; sin recuperar trabajo |
| 4 | Consistencia | 2 | «primero tú» roto en 6/11 estaciones; acento Claude = todo |
| 5 | Prevención | 2 | «Guardado» miente con almacenamiento bloqueado |
| 6 | Reconocer | 3 | pedidos encadenados, ficha |
| 7 | Flexibilidad | 2 | sin atajos |
| 8 | Minimalismo | 2 | Tu pregunta 10 bloques; citas/timecodes compiten |
| 9 | Recuperación | 2 | .md no importable; «(500)» al alumno |
| 10 | Ayuda | 3 | ejemplos, trampa, consejos, explicaciones |
| Total | | 25/40 | Aceptable |

Especificidad: armazón tipo Notion + tokens de apple.com (estilo, no principios de Ive). Propio: panel Claude/tuyo, pedidos con marcas, ficha viva, Semilla→Concreta. Falta cultura material del DT.
Detector: 18 CLI (14 falsos positivos por CSS no resuelto `../../comun` vs `_comun`; reales: saltos h1→h3/h4, líneas ~108 car.). Navegador: overlay en 7 cargas; foco .boton 1,13:1; cuadrantes 1,06:1; placeholder 3,1; cuenta 3,4; rail 2,9; consejo 4,27; boton.sec 4,1; boton.hecho oscuro 1,88; punto Idear 2,8; objetivos <24 px.

## Problemas prioritarios
1. [P1] Quién hizo qué: acento Claude pinta acciones humanas; humano en gris; Claude antes que el campo en 6 estaciones. → colorize, clarify
2. [P1] «Guardado» falso y sin recuperación. → harden
3. [P1] Sesión 1 termina en déficit (10 «Completar», «Todavía no»). → onboard, delight
4. [P1] Foco invisible y contrastes. → audit
5. [P2] Ritmo vertical roto, 10 bloques, 6 esquemas, timecodes al alumno. → layout, distill

## Personas
Jordan: 4 esquemas + 2 láminas densas antes de actuar; botón de Claude antes de sus preguntas; marcas naranjas parecen error.
Casey: 125 px fijos; riel no centra la estación; botones 38 px.
Sam: foco invisible; Ficha sin nombre en móvil; estado solo por color; muro re-anunciado; revelar leído antes.

## Preguntas
¿Humano en tinta y Claude como anotación? ¿Una interacción DT propia por estación? ¿Qué 2 de los 6 esquemas sobran?
