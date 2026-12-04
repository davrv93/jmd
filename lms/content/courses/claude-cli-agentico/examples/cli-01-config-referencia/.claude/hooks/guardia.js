#!/usr/bin/env node
'use strict';
/**
 * Hook PreToolUse (Edit|Write): «primero el plan, y solo lo que el plan dice».
 *
 * - Sin PLAN.md en la raíz, bloquea cualquier edición en src/ y test/.
 * - Con PLAN.md, solo deja editar los archivos listados en la sección
 *   «Archivos que se tocan» (uno por línea, entre comillas invertidas).
 * - PLAN.md siempre se puede editar.
 *
 * Bloquea con exit 2: Claude Code cancela la llamada y le pasa a Claude el
 * texto de stderr como motivo. Exit 0 no aprueba nada: sigue el flujo normal
 * de permisos (las reglas deny, ask y allow se evalúan igual).
 */
const fs = require('node:fs');
const path = require('node:path');

let entrada = '';
process.stdin.on('data', (c) => { entrada += c; });
process.stdin.on('end', () => {
  let ev;
  try { ev = JSON.parse(entrada); } catch { process.exit(0); }
  const raiz = process.env.CLAUDE_PROJECT_DIR || ev.cwd || process.cwd();
  const destino = ev.tool_input && ev.tool_input.file_path;
  if (!destino) process.exit(0);

  const rel = path.relative(raiz, path.resolve(raiz, destino)).split(path.sep).join('/');
  if (rel === 'PLAN.md') process.exit(0);
  if (!/^(src|test)\//.test(rel)) process.exit(0);

  const plan = path.join(raiz, 'PLAN.md');
  if (!fs.existsSync(plan)) {
    console.error(`Bloqueado: ${rel} se edita después del plan. Ejecuta /plan-de-cambios y escribe PLAN.md primero.`);
    process.exit(2);
  }
  const texto = fs.readFileSync(plan, 'utf8');
  const seccion = texto.split(/^## /m).find((s) => /^\s*\d*\.?\s*Archivos que se tocan/i.test(s)) || '';
  const permitidos = [...seccion.matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/^\.\//, ''));
  if (!permitidos.includes(rel)) {
    console.error(`Bloqueado: ${rel} no está en «Archivos que se tocan» de PLAN.md (permitidos: ${permitidos.join(', ') || 'ninguno'}). Si hace falta, actualiza el plan y explica por qué.`);
    process.exit(2);
  }
  process.exit(0);
});
