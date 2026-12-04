#!/usr/bin/env node
'use strict';
/**
 * Hook Stop (opcional, para cuando pases del plan al código): si las pruebas
 * fallan, no deja que Claude termine el turno y le dice por qué.
 *
 * Responde con JSON en stdout: {"decision": "block", "reason": "..."}.
 * Revisa stop_hook_active: si Claude ya está continuando por este mismo hook,
 * lo deja terminar, para no entrar en un bucle.
 */
const { spawnSync } = require('node:child_process');

let entrada = '';
process.stdin.on('data', (c) => { entrada += c; });
process.stdin.on('end', () => {
  let ev = {};
  try { ev = JSON.parse(entrada); } catch { /* sin datos */ }
  if (ev.stop_hook_active) process.exit(0);
  const raiz = process.env.CLAUDE_PROJECT_DIR || ev.cwd || process.cwd();
  const r = spawnSync(process.execPath, ['--test'], { cwd: raiz, encoding: 'utf8', timeout: 90000 });
  if (r.status === 0) process.exit(0);
  const resumen = `${r.stdout || ''}${r.stderr || ''}`.split(/\r?\n/).filter((l) => /^(not ok|# fail|✖)/.test(l.trim())).slice(0, 8).join('\n');
  process.stdout.write(JSON.stringify({
    decision: 'block',
    reason: `Las pruebas no están en verde. Corrígelas, o explica por qué siguen en rojo, antes de terminar.\n${resumen}`,
  }));
  process.exit(0);
});
