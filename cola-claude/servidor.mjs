// Cola de Claude · instrucciones remotas desde el simulador claude-web (08-12-2026).
// El alumno diseña el prompt en jmd-learn.online/claude-web/ y lo encola aquí. El trabajador corre en la laptop del
// instructor (trabajador.mjs): el instructor lo aprueba, lo ejecuta con Claude Code en una carpeta aislada, lo audita y
// recién entonces publica el resultado. El alumno ve el estado en vivo, los pasos que dio Claude Code y los archivos.
// Node sin dependencias. Datos en COLA_DATOS (encargos.json + salidas/<id>/).
//   COLA_CLAVE_TRABAJADOR  clave del trabajador (Authorization: Bearer …)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { anthropic } from './anthropic.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const DATOS = process.env.COLA_DATOS || path.join(RAIZ, 'datos');
const PUERTO = Number(process.env.PORT || 18832);
const CLAVE_TRAB = process.env.COLA_CLAVE_TRABAJADOR || '';
const MAX_PROMPT = 4000;
const MAX_PUBLICAR = 9 * 1024 * 1024;     // JSON con los archivos en base64
const MAX_ARCHIVO = 2 * 1024 * 1024;
const MAX_ARCHIVOS = 30;
const MAX_PASOS = 200;
const ABANDONO_MS = 5 * 60 * 1000;        // sin latido del trabajador en este tiempo, el encargo vuelve a la cola
const ABIERTOS_POR_ALUMNO = 2;
const POR_DIA_POR_ALUMNO = 15;
export const MODELOS = ['haiku', 'sonnet', 'opus'];

fs.mkdirSync(path.join(DATOS, 'salidas'), { recursive: true });
const ARCHIVO = path.join(DATOS, 'encargos.json');
let estado = { encargos: [], pausado: false };
try { estado = { ...estado, ...JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) }; } catch {}
let trabajadorVisto = 0;

function guardar() {
  if (estado.encargos.length > 3000) estado.encargos = estado.encargos.slice(-3000);
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(estado));
  fs.renameSync(tmp, ARCHIVO);
}

function iguales(a, b) {
  if (!a || !b) return false;
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}
function portador(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

function json(res, codigo, cuerpo) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(cuerpo));
}

function leerCuerpo(req, max) {
  return new Promise((ok, mal) => {
    const partes = [];
    let n = 0;
    req.on('data', (c) => {
      n += c.length;
      if (n > max) { mal(Object.assign(new Error('demasiado grande'), { codigo: 413 })); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => ok(Buffer.concat(partes)));
    req.on('error', mal);
  });
}
async function leerJSON(req, max) {
  return JSON.parse((await leerCuerpo(req, max)).toString('utf8') || '{}');
}

const linea = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// El prompt conserva los saltos de línea: es lo que el alumno diseñó.
const bloque = (s, max) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);

function recuperarAbandonados(ahora) {
  let cambio = false;
  for (const e of estado.encargos) {
    if ((e.estado === 'procesando' || e.estado === 'revision') && ahora - e.tomado > ABANDONO_MS) {
      e.estado = 'en_cola'; e.tomado = 0; e.pasos = []; cambio = true;
    }
  }
  if (cambio) guardar();
}

function estadoTrabajador(ahora = Date.now()) {
  const trabajando = estado.encargos.some((e) => (e.estado === 'procesando' || e.estado === 'revision') && ahora - e.tomado < ABANDONO_MS);
  return { activo: trabajando || ahora - trabajadorVisto < 30_000, trabajando };
}

function enCola() { return estado.encargos.filter((e) => e.estado === 'en_cola'); }
function posiciones() {
  const pos = new Map();
  enCola().forEach((e, i) => pos.set(e.id, i + 1));
  return pos;
}

// Lo que ve el alumno. Mientras corre, sólo el nombre de cada herramienta y su archivo; el contenido completo y la
// respuesta salen recién cuando el instructor publica.
function publico(e, pos) {
  const r = {
    id: e.id, nombre: e.nombre, prompt: e.prompt, modelo: e.modelo, sigue: e.sigue || '', estado: e.estado,
    nota: e.nota || '', posicion: pos.get(e.id) || 0, creado: e.creado,
    pasos: (e.pasos || []).map((p) => ({ h: p.h, d: p.d })),
  };
  if (e.estado === 'publicado') Object.assign(r, { resultado: e.resultado, publicado: e.publicado });
  return r;
}

function hoyLima(t) { return new Date(t - 5 * 3600_000).toISOString().slice(0, 10); }

const porIP = new Map();
function permitidoIP(ip, ahora) {
  const v = (porIP.get(ip) || []).filter((t) => ahora - t < 3600_000);
  if (v.length >= 40) { porIP.set(ip, v); return false; }
  v.push(ahora); porIP.set(ip, v); return true;
}

async function crear(req, res) {
  let d;
  try { d = await leerJSON(req, 16 * 1024); } catch (e) { return json(res, e.codigo || 400, { error: 'Pedido inválido.' }); }
  const nombre = linea(d.nombre, 40);
  const cliente = linea(d.cliente, 40).replace(/[^a-zA-Z0-9-]/g, '');
  const prompt = bloque(d.prompt, MAX_PROMPT);
  const modelo = MODELOS.includes(d.modelo) ? d.modelo : 'sonnet';
  if (nombre.length < 2) return json(res, 400, { error: 'Escribe tu nombre.' });
  if (cliente.length < 12) return json(res, 400, { error: 'Recarga la página e inténtalo otra vez.' });
  if (prompt.length < 8) return json(res, 400, { error: 'El prompt es muy corto. Explica qué quieres que haga Claude.' });
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
  const r = nuevoEncargo({ nombre, cliente, prompt, modelo, sigue: d.sigue, origen: 'claude-web' }, ip);
  if (r.error) return json(res, r.codigo, { error: r.error });
  json(res, 201, publico(r.e, posiciones()));
}

// Crea un encargo con los mismos topes para el simulador y para dsh. Devuelve { e } o { error, codigo }.
export function nuevoEncargo({ nombre, cliente, prompt, modelo, sigue, origen }, ip) {
  if (estado.pausado) return { codigo: 503, error: 'La cola está en pausa. El instructor la abrirá en un momento.' };
  let sigueId = '';
  if (sigue) {
    const ant = estado.encargos.find((e) => e.id === String(sigue) && e.cliente === cliente);
    if (!ant || ant.estado !== 'publicado') return { codigo: 400, error: 'Sólo puedes continuar un encargo tuyo ya publicado.' };
    sigueId = ant.id;
  }
  const ahora = Date.now();
  const mios = estado.encargos.filter((e) => e.cliente === cliente);
  if (mios.filter((e) => ['en_cola', 'procesando', 'revision'].includes(e.estado)).length >= ABIERTOS_POR_ALUMNO)
    return { codigo: 429, error: `Ya tienes ${ABIERTOS_POR_ALUMNO} encargos esperando. Espera a que el instructor publique uno.` };
  if (mios.filter((e) => hoyLima(e.creado) === hoyLima(ahora)).length >= POR_DIA_POR_ALUMNO)
    return { codigo: 429, error: `Llegaste al tope de ${POR_DIA_POR_ALUMNO} encargos por día.` };
  if (ip && !permitidoIP(ip, ahora)) return { codigo: 429, error: 'Demasiados encargos desde tu red. Espera unos minutos.' };
  const e = { id: crypto.randomBytes(9).toString('base64url'), nombre, cliente, prompt, modelo: MODELOS.includes(modelo) ? modelo : 'sonnet',
    sigue: sigueId, origen: origen || 'claude-web', estado: 'en_cola', creado: ahora, tomado: 0, pasos: [] };
  estado.encargos.push(e);
  guardar();
  return { e };
}
export const encargoPorId = (id) => estado.encargos.find((e) => e.id === id);
export { posiciones, estadoTrabajador, guardar, estado };

function mios(req, res, url) {
  recuperarAbandonados(Date.now());
  const cliente = linea(url.searchParams.get('cliente'), 40).replace(/[^a-zA-Z0-9-]/g, '');
  if (cliente.length < 12) return json(res, 400, { error: 'cliente' });
  const pos = posiciones();
  json(res, 200, {
    encargos: estado.encargos.filter((e) => e.cliente === cliente).slice(-50).map((e) => publico(e, pos)),
    cola: pos.size, pausado: estado.pausado, trabajador: estadoTrabajador(),
  });
}

// Ruta relativa segura para un archivo que devuelve el trabajador: sin «..», sin ruta absoluta, sin archivos ocultos.
export function rutaSegura(r) {
  const s = String(r || '').replace(/\\/g, '/');
  if (!s || s.length > 160 || s.startsWith('/') || !/^[\w.\- /]+$/.test(s)) return '';
  const partes = s.split('/');
  if (partes.some((p) => !p || p === '.' || p === '..' || p.startsWith('.'))) return '';
  return partes.join('/');
}

function limpiarPasos(lista) {
  return (Array.isArray(lista) ? lista : []).slice(0, MAX_PASOS).map((p) => ({
    tipo: p.tipo === 'texto' ? 'texto' : 'herramienta',
    h: linea(p.h, 30), d: linea(p.d, 200), t: bloque(p.t, 12000), ok: p.ok !== false,
  }));
}

async function publicar(req, res, e) {
  let d;
  try { d = await leerJSON(req, MAX_PUBLICAR); } catch (err) { return json(res, err.codigo || 400, { error: 'cuerpo' }); }
  const dir = path.join(DATOS, 'salidas', e.id);
  fs.rmSync(dir, { recursive: true, force: true });
  const archivos = [];
  for (const a of (Array.isArray(d.archivos) ? d.archivos : []).slice(0, MAX_ARCHIVOS)) {
    const ruta = rutaSegura(a.ruta);
    if (!ruta) continue;
    const buf = Buffer.from(String(a.b64 || ''), 'base64');
    if (buf.length > MAX_ARCHIVO) continue;
    const destino = path.join(dir, ruta);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, buf);
    archivos.push({ ruta, bytes: buf.length });
  }
  e.resultado = {
    texto: bloque(d.texto, 20000), pasos: limpiarPasos(d.pasos), archivos,
    acciones: (Array.isArray(d.acciones) ? d.acciones : []).map((a) => linea(a, 240)).filter((a) => a.length > 3).slice(0, 4),
    segundos: Number(d.segundos) || 0, turnos: Number(d.turnos) || 0, costo: Number(d.costo) || 0,
    modelo: MODELOS.includes(d.modelo) ? d.modelo : e.modelo,
    promptEjecutado: bloque(d.promptEjecutado, MAX_PROMPT) === e.prompt ? '' : bloque(d.promptEjecutado, MAX_PROMPT),
  };
  e.nota = linea(d.nota, 300);
  e.estado = 'publicado'; e.publicado = Date.now();
  guardar();
  json(res, 200, { ok: true, archivos: archivos.length });
}

async function trabajador(req, res, partes) {
  if (!CLAVE_TRAB || !iguales(portador(req), CLAVE_TRAB)) return json(res, 401, { error: 'clave' });
  const ahora = Date.now();
  trabajadorVisto = ahora;
  recuperarAbandonados(ahora);
  if (partes[0] === 'siguiente') {          // mira el primero de la cola sin tomarlo: el instructor decide
    let d = {};
    try { d = await leerJSON(req, 8192); } catch {}
    const saltar = new Set(Array.isArray(d.saltar) ? d.saltar.map(String) : []);
    const cola = enCola();
    const e = cola.find((x) => !saltar.has(x.id));
    return json(res, 200, { pausado: estado.pausado, cola: cola.length,
      encargo: e ? { id: e.id, nombre: e.nombre, prompt: e.prompt, modelo: e.modelo, sigue: e.sigue || '', origen: e.origen || 'claude-web', creado: e.creado } : null });
  }
  if (partes[0] === 'pausa') {
    let d = {};
    try { d = await leerJSON(req, 1024); } catch {}
    estado.pausado = !!d.pausado; guardar();
    return json(res, 200, { pausado: estado.pausado });
  }
  const e = estado.encargos.find((x) => x.id === partes[0]);
  if (!e) return json(res, 404, { error: 'no existe' });
  const accion = partes[1];
  const enCurso = e.estado === 'procesando' || e.estado === 'revision';
  if (accion === 'tomar') {
    if (e.estado !== 'en_cola') return json(res, 409, { error: e.estado });
    e.estado = 'procesando'; e.tomado = ahora; e.pasos = []; guardar();
    return json(res, 200, { ok: true });
  }
  if (accion === 'rechazar') {
    if (!['en_cola', 'procesando', 'revision'].includes(e.estado)) return json(res, 409, { error: e.estado });
    let d = {};
    try { d = await leerJSON(req, 4096); } catch {}
    e.estado = 'rechazado'; e.nota = linea(d.nota, 300) || 'El instructor no ejecutó este encargo.'; guardar();
    return json(res, 200, { ok: true });
  }
  if (!enCurso) return json(res, 409, { error: e.estado });
  e.tomado = ahora;                          // cualquier llamada sobre un encargo en curso es un latido
  if (accion === 'latido') return json(res, 200, { ok: true });
  if (accion === 'paso') {
    let d = {};
    try { d = await leerJSON(req, 4096); } catch {}
    if ((e.pasos || []).length < MAX_PASOS) (e.pasos ||= []).push({ h: linea(d.h, 30), d: linea(d.d, 200) });
    guardar();
    return json(res, 200, { ok: true });
  }
  if (accion === 'revision') { e.estado = 'revision'; guardar(); return json(res, 200, { ok: true }); }
  if (accion === 'soltar') { e.estado = 'en_cola'; e.tomado = 0; e.pasos = []; guardar(); return json(res, 200, { ok: true }); }
  if (accion === 'publicar') return publicar(req, res, e);
  if (accion === 'error') {
    let d = {};
    try { d = await leerJSON(req, 4096); } catch {}
    e.estado = 'error'; e.nota = linea(d.nota, 300) || 'No se pudo ejecutar.'; guardar();
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'ruta' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.csv': 'text/plain; charset=utf-8',
  '.py': 'text/plain; charset=utf-8', '.sql': 'text/plain; charset=utf-8', '.ts': 'text/plain; charset=utf-8' };

// Archivos de un encargo publicado. Lo que escribió Claude es contenido ajeno al LMS: se sirve con la cabecera
// «CSP: sandbox» (origen opaco), así un HTML o SVG no puede leer cookies ni el almacenamiento de jmd-learn.online.
function servirSalida(res, url, rel) {
  const [id, ...resto] = rel.split('/');
  const e = estado.encargos.find((x) => x.id === id);
  const ruta = rutaSegura(decodeURIComponent(resto.join('/')));
  if (!e || e.estado !== 'publicado' || !ruta || !e.resultado?.archivos?.some((a) => a.ruta === ruta)) {
    res.writeHead(404); res.end(); return;
  }
  const p = path.join(DATOS, 'salidas', id, ruta);
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
    const cab = { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size,
      'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox allow-scripts; default-src 'self' 'unsafe-inline' data: blob: https:" };
    if (url.searchParams.has('bajar')) cab['Content-Disposition'] = `attachment; filename="${path.basename(ruta)}"`;
    res.writeHead(200, cab);
    fs.createReadStream(p).pipe(res);
  });
}

export const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method === 'GET' && p === '/api/estado') {
      recuperarAbandonados(Date.now());
      return json(res, 200, { ok: true, pausado: estado.pausado, cola: enCola().length, trabajador: estadoTrabajador() });
    }
    if (req.method === 'GET' && p === '/api/mios') return mios(req, res, url);
    if (req.method === 'POST' && p === '/api/encargos') return await crear(req, res);
    if (req.method === 'POST' && p.startsWith('/api/trabajador/')) return await trabajador(req, res, p.slice(16).split('/'));
    if (req.method === 'GET' && p.startsWith('/archivos/')) return servirSalida(res, url, p.slice(10));
    if (p.startsWith('/anthropic/')) return await anthropic(req, res, p.slice(10));
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('no encontrado');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'Error del servidor.' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  servidor.listen(PUERTO, () => console.log(`cola-claude en :${PUERTO} · datos ${DATOS}`));
}
