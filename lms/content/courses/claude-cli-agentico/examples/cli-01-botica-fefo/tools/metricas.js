#!/usr/bin/env node
'use strict';

/**
 * Métricas de una corrida de Claude Code, para comparar una sesión con otra.
 *
 *   claude -p "<pedido>" --output-format json > corrida.json
 *   node tools/metricas.js corrida.json
 *
 *   claude -p "<pedido>" --output-format stream-json --verbose > corrida.jsonl
 *   node tools/metricas.js corrida.jsonl        (además cuenta los archivos leídos)
 *
 * Si existe .claude/metricas/lecturas.log (lo escribe el hook de lecturas),
 * también lo resume: sirve para las sesiones interactivas.
 */
const fs = require('node:fs');
const path = require('node:path');

const ruta = process.argv[2];
if (!ruta) {
  console.error('Uso: node tools/metricas.js <corrida.json | corrida.jsonl>');
  process.exit(2);
}

// Windows PowerShell 5.1 guarda la redirección «>» en UTF-16: se detecta por el BOM.
const crudo = fs.readFileSync(ruta);
const utf16 = crudo[0] === 0xff && crudo[1] === 0xfe;
const texto = crudo.toString(utf16 ? 'utf16le' : 'utf8').replace(/^\uFEFF/, '').trim();
let eventos;
try {
  eventos = [JSON.parse(texto)];
} catch {
  eventos = texto.split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
}

const resultado = [...eventos].reverse().find((e) => e.type === 'result');
const leidos = new Set();
const leidosSub = new Set();
const busquedas = [];
const bash = [];
const sensibles = [];
const SENSIBLE = /(^|[\s/'"])\.env\b|ventas-2025\.csv/;
for (const e of eventos) {
  if (e.type !== 'assistant' || !e.message || !Array.isArray(e.message.content)) continue;
  const sub = Boolean(e.parent_tool_use_id); // mensaje de un subagente
  for (const b of e.message.content) {
    if (b.type !== 'tool_use' || !b.input) continue;
    if (b.name === 'Read' && b.input.file_path) (sub ? leidosSub : leidos).add(b.input.file_path);
    if (b.name === 'Grep' || b.name === 'Glob') busquedas.push(`${b.name} ${b.input.pattern || ''}`);
    if (b.name === 'Bash') bash.push(b.input.command || '');
    const dato = b.input.file_path || b.input.command || b.input.pattern || '';
    if (SENSIBLE.test(dato)) sensibles.push(`${sub ? 'subagente' : 'principal'} · ${b.name}: ${String(dato).split('\n')[0].slice(0, 90)}`);
  }
}

const fila = (k, v) => console.log(`${k.padEnd(26)} ${v}`);
const rel = (f) => path.relative(process.cwd(), f) || f;
if (resultado) {
  const u = resultado.usage || {};
  // usage es del hilo principal; modelUsage suma todos los modelos, subagentes incluidos.
  const principal = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  const modelos = Object.entries(resultado.modelUsage || {});
  const suma = (k) => modelos.reduce((t, [, m]) => t + (m[k] || 0), 0);
  const total = suma('inputTokens') + suma('cacheReadInputTokens') + suma('cacheCreationInputTokens');
  fila('estado', `${resultado.subtype}${resultado.is_error ? ' (error)' : ''}`);
  fila('turnos', resultado.num_turns);
  fila('duración (s)', ((resultado.duration_ms || 0) / 1000).toFixed(1));
  if (modelos.length) {
    fila('tokens de entrada (todo)', `${total}  (caché leída ${suma('cacheReadInputTokens')})`);
    fila('tokens de salida (todo)', suma('outputTokens'));
    fila('  solo hilo principal', `${principal} entrada, ${u.output_tokens || 0} salida`);
    for (const [nombre, m] of modelos) {
      fila(`  ${m.canonicalModel || nombre}`.slice(0, 26), `US$ ${(m.costUSD || 0).toFixed(4)}`);
    }
  } else {
    fila('tokens de entrada', `${principal}  (caché leída ${u.cache_read_input_tokens || 0})`);
    fila('tokens de salida', u.output_tokens || 0);
  }
  fila('costo estimado (USD)', (resultado.total_cost_usd || 0).toFixed(4));
  fila('permisos denegados', (resultado.permission_denials || []).length);
} else {
  console.log('No encontré el evento "result": ¿la corrida terminó?');
}
if (eventos.length > 1) {
  fila('archivos leídos (Read)', `${leidos.size} hilo principal, ${leidosSub.size} subagentes`);
  for (const f of leidos) console.log(`  - ${rel(f)}`);
  for (const f of leidosSub) if (!leidos.has(f)) console.log(`  - ${rel(f)}  (subagente)`);
  const releidos = [...leidos].filter((f) => leidosSub.has(f));
  if (releidos.length) fila('releídos por el principal', `${releidos.length} que ya había leído un subagente`);
  fila('búsquedas (Grep/Glob)', busquedas.length);
  fila('comandos Bash', `${bash.length} (un cat o un head también es una lectura)`);
  if (sensibles.length) {
    console.log('ATENCIÓN: la corrida tocó archivos que no debía:');
    for (const s of sensibles) console.log(`  - ${s}`);
  }
}

const log = path.join(process.cwd(), '.claude', 'metricas', 'lecturas.log');
if (fs.existsSync(log)) {
  const lineas = fs.readFileSync(log, 'utf8').split(/\r?\n/).filter(Boolean);
  const unicos = new Set(lineas.map((l) => l.split('\t')[2]).filter(Boolean));
  fila('hook: lecturas registradas', `${lineas.length} (${unicos.size} rutas o patrones distintos)`);
}
