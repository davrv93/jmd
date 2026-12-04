# botica-fefo

Despacho de lotes por **FEFO** (sale primero lo que vence antes) y precios con
IGV para una botica de barrio. Es el repositorio de práctica de la sesión 1 de
**Claude CLI: ingeniería de software agéntica** (JMD Learning).

Es pequeño a propósito, pero tiene lo que tiene un repositorio real: un bug
reportado por el usuario, una parte del código sin pruebas, un archivo de datos
grande que no hace falta leer, código congelado que no se toca y un `.env`.

## Requisitos

- Node.js 18 o superior (Windows, macOS o Linux). Sin dependencias: no hay
  `npm install`.
- Git, para trabajar por cambios.

## Primeros pasos

```bash
git init && git add -A && git commit -m "Estado inicial"
npm test
node src/cli.js stock PARACETAMOL-500 --hoy=2026-12-04
node src/cli.js despachar PARACETAMOL-500 30 --hoy=2026-12-04 --simular
```

## Qué leer primero

- `docs/ISSUE-42.md`: el bug que reportó la botica.
- `docs/REGLAS.md`: las reglas del negocio. Mandan sobre el código.
- `docs/ARQUITECTURA.md`: qué hace cada carpeta y qué no se toca.

## Medir una corrida de Claude Code

```bash
claude -p "Lee docs/ISSUE-42.md y propón un plan. No edites archivos." --permission-mode plan --output-format stream-json --verbose > corrida.jsonl
node tools/metricas.js corrida.jsonl
```

Muestra turnos, duración, tokens (con los de los subagentes), costo estimado, los archivos que leyó y si tocó `.env` o el CSV de ventas.

El `.env` es de práctica: no contiene secretos reales.
