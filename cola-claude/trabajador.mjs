#!/usr/bin/env node
// Trabajador de la cola de Claude · corre en la laptop del instructor (08-12-2026).
//   node ~/Documents/jmd/cola-claude/trabajador.mjs
// Muestra cada encargo que llega del simulador claude-web y espera la decisión del instructor:
// ejecutar (tal cual o con el prompt ajustado), rechazar con una nota o dejarlo para después. Ejecuta Claude Code en una
// carpeta propia del encargo, sin Bash ni red y con las herramientas de archivo confinadas a esa carpeta (--restricted).
// Al terminar, el instructor audita (abre la carpeta, ve el HTML, le pide correcciones a Claude) y recién publica.
//
// Variables (o en ~/.cola-claude.env): COLA_CLAVE_TRABAJADOR (obligatoria), COLA_URL, COLA_CARPETA, COLA_CLAUDE.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';
import { separarAcciones } from './acciones.mjs';

try {
  for (const l of fs.readFileSync(path.join(os.homedir(), '.cola-claude.env'), 'utf8').split('\n')) {
    const m = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(l);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}
const URL_BASE = (process.env.COLA_URL || 'https://jmd-learn.online/cola-claude').replace(/\/$/, '');
const CLAVE = process.env.COLA_CLAVE_TRABAJADOR || '';
const CARPETA = process.env.COLA_CARPETA || path.join(os.homedir(), 'Downloads', 'cola-claude');
const CLAUDE = process.env.COLA_CLAUDE || 'claude';
const HERRAMIENTAS = 'Read,Write,Edit,Glob,Grep';
const LIMITE_MS = 15 * 60 * 1000;
const SISTEMA = `Trabajas para un taller de JMD Learning: un alumno diseñó este prompt y el instructor lo ejecuta en vivo.
Trabaja sólo en la carpeta actual y usa rutas relativas. No tienes terminal ni internet: escribe los archivos completos.
Si el resultado es una página, haz un index.html que se abra solo (CSS y JS en archivos vecinos o dentro del HTML).
Responde en español neutro. Al final resume en pocas líneas qué archivos creaste o cambiaste y cómo abrirlos.
Cierra SIEMPRE con esta sección, la última de tu respuesta, con 3 pedidos cortos que el alumno podría enviarte después
para mejorar lo que hiciste (cada uno en una línea, escrito como lo pediría el alumno):

Próximas acciones:
- …
- …
- …`;
if (!CLAVE) { console.error('Falta COLA_CLAVE_TRABAJADOR (en el entorno o en ~/.cola-claude.env).'); process.exit(1); }
fs.mkdirSync(CARPETA, { recursive: true });

// ── terminal ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const tty = process.stdout.isTTY;
const c = (n) => (s) => tty ? `\x1b[${n}m${s}\x1b[0m` : String(s);
const gris = c(90), negrita = c(1), naranja = c('38;5;173'), verde = c(32), rojo = c(31), cian = c(36);

// Cola de líneas propia: funciona igual con teclado que con respuestas encauzadas (pruebas).
let rl, lineas = [], esperando = null, cerrado = false;
function abrirTeclado() {
  rl = readline.createInterface({ input: process.stdin, terminal: tty });
  rl.on('line', (l) => { if (esperando) { const f = esperando; esperando = null; f(l); } else lineas.push(l); });
  rl.on('close', () => { cerrado = true; if (esperando) { const f = esperando; esperando = null; f(null); } });
  rl.on('SIGINT', () => salir());
}
abrirTeclado();
const linea = () => lineas.length ? Promise.resolve(lineas.shift()) : cerrado ? Promise.resolve(null) : new Promise((ok) => { esperando = ok; });
// Espera una línea como mucho «ms»; si no llega, devuelve undefined sin dejar un lector colgado que se trague la próxima.
const lineaHasta = (ms) => {
  if (lineas.length) return Promise.resolve(lineas.shift());
  if (cerrado) return Promise.resolve(null);
  return new Promise((ok) => {
    const mio = (l) => { clearTimeout(t); ok(l); };
    const t = setTimeout(() => { if (esperando === mio) esperando = null; ok(undefined); }, ms);
    esperando = mio;
  });
};
async function preguntar(texto) {
  process.stdout.write(texto + ' ');
  const l = await linea();
  if (l === null) { console.log(); salir(); }
  return l.trim();
}
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));

function editar(texto) {
  const f = path.join(os.tmpdir(), `cola-claude-${process.pid}.md`);
  fs.writeFileSync(f, texto);
  const editor = process.env.VISUAL || process.env.EDITOR || 'nano';
  rl.close(); cerrado = false;
  const [cmd, ...args] = editor.split(' ');
  spawnSync(cmd, [...args, f], { stdio: 'inherit' });
  abrirTeclado();
  const nuevo = fs.readFileSync(f, 'utf8').trim();
  fs.rmSync(f, { force: true });
  return nuevo;
}

// ── servidor ──────────────────────────────────────────────────────────────────────────────────────────────────────────
async function api(ruta, cuerpo = {}) {
  const r = await fetch(`${URL_BASE}/api/trabajador/${ruta}`, { method: 'POST',
    headers: { Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json', 'X-Trabajador': os.hostname() },
    body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60_000) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status} ${d.error || ''}`);
  return d;
}
// Los pasos en vivo van en orden y sin frenar a Claude; si uno falla no se detiene nada.
let cadena = Promise.resolve();
const enviarPaso = (id, h, d) => { cadena = cadena.then(() => api(`${id}/paso`, { h, d })).catch(() => {}); };

// ── estado local: carpeta y sesión de cada encargo, para continuar una conversación ──────────────────────────────────
const ESTADO = path.join(CARPETA, 'estado.json');
const local = (() => { try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')); } catch { return {}; } })();
const guardarLocal = () => fs.writeFileSync(ESTADO, JSON.stringify(local, null, 1));

// ── Claude Code ───────────────────────────────────────────────────────────────────────────────────────────────────────
function relativa(dir, s) {
  let t = String(s ?? '');
  for (const d of new Set([dir, fs.realpathSync(dir)])) t = t.split(d + '/').join('').split(d).join('.');
  return t.split(os.homedir()).join('~');
}
function detalle(dir, nombre, input = {}) {
  const r = (p) => relativa(dir, p);
  switch (nombre) {
    case 'Write': return { d: r(input.file_path), t: String(input.content || '').slice(0, 12000) };
    case 'Edit': return { d: r(input.file_path), t: `- ${String(input.old_string || '').slice(0, 5000)}\n+ ${String(input.new_string || '').slice(0, 5000)}` };
    case 'Read': return { d: r(input.file_path), t: '' };
    case 'Glob': case 'Grep': return { d: String(input.pattern || ''), t: '' };
    default: return { d: r(JSON.stringify(input)).slice(0, 200), t: '' };
  }
}

function correrClaude({ id, dir, prompt, modelo, sesion }) {
  const args = ['-p', '--safe-mode', '--restricted', '--strict-mcp-config', '--disable-slash-commands',
    '--tools', HERRAMIENTAS, '--permission-mode', 'acceptEdits', '--output-format', 'stream-json', '--verbose',
    '--model', modelo, '--append-system-prompt', SISTEMA];
  if (sesion) args.push('--resume', sesion);
  const pasos = [], porUso = new Map();
  let final = null, sesionNueva = sesion;
  const t0 = Date.now();
  return new Promise((ok) => {
    const hijo = spawn(CLAUDE, args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'] });
    hijo.stdin.end(prompt);
    const reloj = setTimeout(() => hijo.kill('SIGTERM'), LIMITE_MS);
    let resto = '', err = '';
    hijo.stderr.on('data', (b) => { err += b; });
    hijo.stdout.on('data', (b) => {
      resto += b;
      let i;
      while ((i = resto.indexOf('\n')) >= 0) {
        const l = resto.slice(0, i); resto = resto.slice(i + 1);
        let ev; try { ev = JSON.parse(l); } catch { continue; }
        if (ev.session_id) sesionNueva = ev.session_id;
        if (ev.type === 'assistant') for (const b of ev.message?.content || []) {
          if (b.type === 'text' && b.text?.trim()) {
            pasos.push({ tipo: 'texto', t: relativa(dir, b.text) });
            console.log(`  ${b.text.trim().split('\n').join('\n  ')}`);
          } else if (b.type === 'tool_use') {
            const det = detalle(dir, b.name, b.input);
            const p = { tipo: 'herramienta', h: b.name, ...det, ok: true };
            pasos.push(p); porUso.set(b.id, p);
            console.log(naranja(`  ● ${b.name}`) + ` ${det.d}` + (det.t ? gris(` · ${det.t.length.toLocaleString('es')} caracteres`) : ''));
            enviarPaso(id, b.name, det.d);
          }
        } else if (ev.type === 'user') for (const b of ev.message?.content || []) {
          if (b.type === 'tool_result' && b.is_error && porUso.has(b.tool_use_id)) {
            porUso.get(b.tool_use_id).ok = false;
            console.log(rojo(`    ✗ ${relativa(dir, typeof b.content === 'string' ? b.content : JSON.stringify(b.content)).slice(0, 160)}`));
          }
        } else if (ev.type === 'result') final = ev;
      }
    });
    hijo.on('error', (x) => { clearTimeout(reloj); ok({ error: 'No pude abrir claude: ' + x.message, pasos }); });
    hijo.on('close', (code) => {
      clearTimeout(reloj);
      const segundos = Math.round((Date.now() - t0) / 100) / 10;
      if (!final) return ok({ error: `claude salió con ${code}: ${err.trim().slice(0, 200) || 'sin resultado'}`, pasos, segundos, sesion: sesionNueva });
      ok({ texto: relativa(dir, final.result || ''), error: final.is_error ? String(final.result || final.subtype).slice(0, 200) : '',
        pasos, segundos, turnos: final.num_turns || 0, costo: final.total_cost_usd || 0, sesion: sesionNueva });
    });
  });
}

// Archivos que se publican: lo visible de la carpeta, sin ocultos ni dependencias.
function archivosDe(dir) {
  const lista = [];
  const recorrer = (d, rel) => {
    for (const n of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (n.name.startsWith('.') || n.name === 'node_modules' || n.name === '__pycache__') continue;
      const p = path.join(d, n.name), r = rel ? `${rel}/${n.name}` : n.name;
      if (n.isDirectory()) recorrer(p, r);
      else if (n.isFile()) lista.push({ ruta: r, bytes: fs.statSync(p).size, p });
    }
  };
  recorrer(dir, '');
  return lista;
}
const kb = (n) => n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
const hace = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'recién' : `hace ${m} min`; };

// ── un encargo ────────────────────────────────────────────────────────────────────────────────────────────────────────
let actual = null;      // id del encargo en curso (para devolverlo a la cola si se sale con Ctrl+C)

async function atender(e, cola) {
  console.log('\n' + negrita(`━━ Encargo de ${e.nombre}`) + gris(` · ${hace(e.creado)} · ${cola} en cola · modelo sugerido ${e.modelo}`) +
    (e.sigue ? cian(' · continúa un encargo anterior') : '') + (e.origen === 'dsh' ? cian(' · desde dsh') : ''));
  console.log(gris('  │ ') + e.prompt.split('\n').join('\n' + gris('  │ ')));
  let prompt = e.prompt, modelo = e.modelo;
  for (;;) {
    const op = (await preguntar(`\n${verde('[e]')} ejecutar  ${verde('[m]')} modificar el prompt  ${verde('[o]')} modelo (${modelo})  ${verde('[r]')} rechazar  ${verde('[s]')} después  ${verde('[p]')} pausar la cola  ›`)).toLowerCase();
    if (op === 'e') break;
    if (op === 'm') { prompt = editar(prompt) || prompt; console.log(gris('  │ ') + prompt.split('\n').join('\n' + gris('  │ '))); }
    else if (op === 'o') { const m = (await preguntar('  modelo (haiku, sonnet, opus):')).toLowerCase(); if (['haiku', 'sonnet', 'opus'].includes(m)) modelo = m; }
    else if (op === 'r') { const nota = await preguntar('  nota para el alumno (por qué, cómo mejorar el prompt):'); await api(`${e.id}/rechazar`, { nota }); console.log(rojo('  rechazado')); return; }
    else if (op === 's') return 'despues';
    else if (op === 'p') { pausado = (await api('pausa', { pausado: !pausado })).pausado; console.log(gris(pausado ? '  cola en pausa: los alumnos no pueden encolar. [p] otra vez para abrirla.' : '  cola abierta')); }
  }

  await api(`${e.id}/tomar`);
  actual = e.id;
  const latido = setInterval(() => api(`${e.id}/latido`).catch(() => {}), 30_000);
  try {
    const previo = e.sigue && local[e.sigue];
    const dir = previo?.dir && fs.existsSync(previo.dir) ? previo.dir
      : path.join(CARPETA, `${new Date().toISOString().slice(0, 10)}-${e.nombre.normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase().slice(0, 24)}-${e.id}`);
    fs.mkdirSync(dir, { recursive: true });
    let sesion = previo?.dir === dir ? previo.sesion : '';
    console.log(gris(`\n  carpeta ${relativa(CARPETA, dir)} · ${modelo}${sesion ? ' · continúa la sesión anterior' : ''}\n`));

    let r = await correrClaude({ id: e.id, dir, prompt, modelo, sesion });
    const todo = { pasos: [...r.pasos], segundos: r.segundos || 0, turnos: r.turnos || 0, costo: r.costo || 0 };
    let promptEjecutado = prompt;
    for (;;) {
      if (r.sesion) { sesion = r.sesion; local[e.id] = { dir, sesion }; guardarLocal(); }
      if (r.error) console.log(rojo(`\n  error: ${r.error}`));
      const archivos = archivosDe(dir);
      console.log('\n' + negrita(`  Terminó en ${todo.segundos} s`) + gris(` · ${todo.turnos} turnos · US$ ${todo.costo.toFixed(3)} · ${archivos.length} archivos`));
      for (const a of archivos) console.log(gris(`    ${a.ruta} (${kb(a.bytes)})`) + (a.bytes > 2 * 1024 * 1024 ? rojo(' · pasa de 2 MB, no se publica') : ''));
      const sug = separarAcciones(r.texto || '').acciones;
      if (sug.length) console.log(gris('  próximas acciones para el alumno:\n') + sug.map((a) => cian(`    → ${a}`)).join('\n'));
      await api(`${e.id}/revision`).catch(() => {});
      let accion;
      for (;;) {
        const op = (await preguntar(`\n  Auditoría: ${verde('[p]')} publicar  ${verde('[n]')} publicar con nota  ${verde('[c]')} pedirle una corrección a Claude  ${verde('[a]')} abrir carpeta  ${verde('[v]')} ver en el navegador  ${verde('[t]')} ver la respuesta  ${verde('[r]')} rechazar  ${verde('[x]')} devolver a la cola  ›`)).toLowerCase();
        if (op === 'a') spawnSync('open', [dir]);
        else if (op === 'v') { const h = archivos.find((a) => /\.html?$/.test(a.ruta)); if (h) spawnSync('open', [h.p]); else console.log(gris('  no hay HTML')); }
        else if (op === 't') console.log('\n' + (r.texto || gris('(sin texto)')).split('\n').map((l) => '  ' + l).join('\n'));
        else if (['p', 'n', 'c', 'r', 'x'].includes(op)) { accion = op; break; }
      }
      if (accion === 'c') {
        const corr = editar('');
        if (!corr) continue;
        promptEjecutado += `\n\n[Corrección del instructor]\n${corr}`;
        console.log(gris('\n  corrigiendo…\n'));
        const r2 = await correrClaude({ id: e.id, dir, prompt: corr, modelo, sesion });
        todo.pasos.push({ tipo: 'texto', t: `Corrección del instructor: ${corr}` }, ...r2.pasos);
        todo.segundos = Math.round((todo.segundos + (r2.segundos || 0)) * 10) / 10;
        todo.turnos += r2.turnos || 0; todo.costo += r2.costo || 0;
        r = { ...r2, texto: r2.texto || r.texto };
        continue;
      }
      if (accion === 'x') { await api(`${e.id}/soltar`); console.log(gris('  devuelto a la cola')); return; }
      if (accion === 'r') { const nota = await preguntar('  nota para el alumno:'); await api(`${e.id}/rechazar`, { nota }); console.log(rojo('  rechazado')); return; }
      const nota = accion === 'n' ? await preguntar('  nota para el alumno:') : '';
      const { texto, acciones } = separarAcciones(r.texto || '');
      const subir = archivos.filter((a) => a.bytes <= 2 * 1024 * 1024).slice(0, 30)
        .map((a) => ({ ruta: a.ruta, b64: fs.readFileSync(a.p).toString('base64') }));
      const d = await api(`${e.id}/publicar`, { texto: texto || r.error || '', acciones, pasos: todo.pasos, archivos: subir, segundos: todo.segundos,
        turnos: todo.turnos, costo: todo.costo, modelo, promptEjecutado, nota });
      console.log(verde(`  ✓ publicado (${d.archivos} archivos)`));
      return;
    }
  } finally {
    clearInterval(latido);
    actual = null;
  }
}

async function salir() {
  if (actual) { try { await api(`${actual}/soltar`); console.log(gris('\n  el encargo volvió a la cola')); } catch {} }
  process.exit(0);
}
process.on('SIGINT', salir);

// ── bucle ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
console.log(negrita('Cola de Claude · trabajador') + gris(` · ${URL_BASE} · carpeta ${CARPETA}`));
console.log(gris('Esperando encargos. Escribe p + Enter para pausar o abrir la cola, q para salir.'));
const despues = new Map();      // encargos que el instructor dejó para después: no se vuelven a ofrecer en 2 minutos
let avisado = false, fallos = 0, pausado = false;
for (;;) {
  let s;
  const ahora = Date.now();
  for (const [id, t] of despues) if (ahora - t > 120_000) despues.delete(id);
  try { s = await api('siguiente', { saltar: [...despues.keys()] }); fallos = 0; pausado = s.pausado; }
  catch (x) { if (++fallos === 1 || fallos % 20 === 0) console.log(rojo(`sin conexión: ${x.message}`)); await dormir(5000); continue; }
  const e = s.encargo;
  if (e) {
    avisado = false;
    process.stdout.write('\x07');                              // campanita: llegó un encargo
    try { if (await atender(e, s.cola) === 'despues') despues.set(e.id, Date.now()); }
    catch (x) { console.log(rojo(`  ${x.message}`)); }
    continue;
  }
  if (!avisado) {
    const extra = (s.pausado ? ' · EN PAUSA' : '') + (s.cola ? ` · ${s.cola} aplazado${s.cola > 1 ? 's' : ''}` : '');
    console.log(gris(`\n[${new Date().toLocaleTimeString('es-PE')}] cola vacía${extra}…`)); avisado = true;
  }
  const l = await lineaHasta(3000);
  if (l === null) break;
  if (typeof l === 'string') {
    if (l.trim() === 'q') salir();
    if (l.trim() === 'p') { pausado = (await api('pausa', { pausado: !pausado })).pausado; console.log(pausado ? 'cola en pausa' : 'cola abierta'); avisado = false; }
  }
}
