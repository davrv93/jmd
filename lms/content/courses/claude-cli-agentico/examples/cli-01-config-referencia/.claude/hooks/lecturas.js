#!/usr/bin/env node
'use strict';
/**
 * Hook PostToolUse (Read|Grep|Glob): anota cada lectura o búsqueda en
 * .claude/metricas/lecturas.log para medir «archivos leídos» también en
 * sesiones interactivas. No escribe nada a stdout: no gasta contexto.
 */
const fs = require('node:fs');
const path = require('node:path');

let entrada = '';
process.stdin.on('data', (c) => { entrada += c; });
process.stdin.on('end', () => {
  try {
    const ev = JSON.parse(entrada);
    const raiz = process.env.CLAUDE_PROJECT_DIR || ev.cwd || process.cwd();
    const i = ev.tool_input || {};
    const que = i.file_path ? path.relative(raiz, i.file_path) || i.file_path : `${i.pattern || ''} ${i.path || ''}`.trim();
    const dir = path.join(raiz, '.claude', 'metricas');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'lecturas.log'), `${new Date().toISOString()}\t${ev.tool_name}\t${que}\n`);
  } catch { /* una métrica nunca debe romper la sesión */ }
  process.exit(0);
});
