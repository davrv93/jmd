// Cola de voz · Taller de clonación de voz (09-12-2026).
// Cada alumno graba su muestra en el navegador (sin cuenta: su identidad es un id guardado en ese navegador) y pide un texto.
// El trabajador que corre en la laptop del instructor (trabajador.mjs, Laboratorio de voz en 127.0.0.1:18820) toma cada
// encargo, clona la voz y devuelve el WAV. Node sin dependencias. Datos en COLA_DATOS (encargos.json + entradas/ + salidas/).
//   COLA_CLAVE_TRABAJADOR  clave del trabajador (Authorization: Bearer …)
//   COLA_CLAVE             clave del instructor (pausar)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { iniciarEntrenos, manejarEntrenos } from './entrenos.mjs';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(RAIZ, 'web');
const DATOS = process.env.COLA_DATOS || path.join(RAIZ, 'datos');
const PUERTO = Number(process.env.PORT || 18834);
const CLAVE_TRAB = process.env.COLA_CLAVE_TRABAJADOR || '';
const CLAVE_ADMIN = process.env.COLA_CLAVE || '';
export const MAX_AUDIO = 6 * 1024 * 1024;     // muestra del alumno, ya decodificada (25 s de webm pesan ~400 KB)
const MAX_SALIDA = 12 * 1024 * 1024;           // WAV que devuelve el trabajador
export const MAX_TEXTO = 300;
export const MAX_LECTURA = 5000;          // «Lee con tu voz»: el trabajador lo genera por tramos
const FUENTES = { mia: '', hombre: 'profesor', mujer: 'narradora' };   // voz de la lectura
const ABANDONO_MS = 3 * 60 * 1000;             // un encargo «procesando» más de esto vuelve a la cola
const ABIERTOS_POR_ALUMNO = 2;
const TOTAL_POR_ALUMNO = 20;
const IDIOMAS = new Set(['es', 'en']);
// Modos del Laboratorio: «clonar» (muestra del alumno) y dos de texto a voz sin grabar: «voces» (nueve voces listas) y
// «describir» (la voz sale de una descripción).
const MODOS = new Set(['clonar', 'voces', 'describir', 'lectura']);
// En inglés, las nueve voces del modelo CustomVoice. En español esas suenan a extranjero: ahí van voces nativas diseñadas
// con VoiceDesign y clonadas con el 1.7B Base (referencias en la Mac del instructor, voces-es.mjs).
export const VOCES = { serena: 'Serena', vivian: 'Vivian', uncle_fu: 'Fu', ryan: 'Ryan', aiden: 'Aiden', ono_anna: 'Anna',
  sohee: 'Sohee', eric: 'Eric', dylan: 'Dylan' };
export const VOCES_ES = { locutor: 'Locutor deportivo', narradora: 'Narradora', presentadora: 'Presentadora', abuelo: 'Abuelo',
  joven: 'Joven', profesor: 'Profesor' };
const vocesDe = (idioma) => (idioma === 'es' ? VOCES_ES : VOCES);
// Los pedidos de antes del selector de idioma usaban las voces del modelo también en español.
const nombreVoz = (e) => vocesDe(e.idioma)[e.voz] || VOCES[e.voz] || VOCES_ES[e.voz] || '';
// Modelo que usará el Laboratorio: las voces en español se clonan, así que comparten modelo con «clonar».
const modeloDe = (e) => ((e.modo === 'voces' && e.idioma === 'es') || e.modo === 'lectura' ? 'clonar' : e.modo || 'clonar');
const nombreCorto = (n) => { const [a, b] = String(n || '').split(/\s+/); return b ? `${a} ${b[0].toUpperCase()}.` : a || 'Alumno'; };
const MAX_DESCRIPCION = 300;
const VETADAS = /\b(desnud\w*|sexy|sensual|nsfw|porn\w*|er[oó]tic\w*|sangr\w*|gore|cad[aá]ver\w*|zombi\w*|terror\w*|demon\w*|diab[oó]lic\w*|pistola\w*|cuchill\w*|cerdo\w*|chancho\w*)\b/i;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.wav': 'audio/wav', '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg' };
const EXT_AUDIO = { webm: 'webm', ogg: 'ogg', mp4: 'm4a', 'x-m4a': 'm4a', m4a: 'm4a', aac: 'm4a', mpeg: 'mp3', mp3: 'mp3', wav: 'wav', 'x-wav': 'wav', wave: 'wav' };

fs.mkdirSync(path.join(DATOS, 'entradas'), { recursive: true });
fs.mkdirSync(path.join(DATOS, 'salidas'), { recursive: true });
const ARCHIVO = path.join(DATOS, 'encargos.json');
let estado = { encargos: [], pausado: false };
try { estado = { ...estado, ...JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) }; } catch {}
let trabajadorVisto = 0;
let trabajadorInfo = '';
let ultimoModo = 'clonar';
const porIP = new Map();

function guardar() {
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
  const b = Buffer.from(JSON.stringify(cuerpo));
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': b.length, 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff' });
  res.end(b);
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
export function limpiarTexto(s, max, lineas = false) {
  let t = String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, ' ');
  t = lineas ? t.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n') : t.replace(/\s+/g, ' ');
  return t.trim().slice(0, max);
}
function recuperarAbandonados(ahora) {
  let cambio = false;
  for (const e of estado.encargos) {
    if (e.estado === 'procesando' && ahora - e.tomado > ABANDONO_MS) { e.estado = 'en_cola'; e.tomado = 0; cambio = true; }
  }
  if (cambio) guardar();
}
function estadoTrabajador(ahora = Date.now()) {
  return { conectado: ahora - trabajadorVisto < 30_000, visto: trabajadorVisto };
}
function posiciones() {
  const m = new Map();
  estado.encargos.filter((e) => e.estado === 'en_cola').forEach((e, i) => m.set(e.id, i + 1));
  return m;
}
function publico(e, pos) {
  return { id: e.id, nombre: e.nombre, texto: e.texto, idioma: e.idioma, estado: e.estado, creado: e.creado,
    modo: e.modo || 'clonar', voz: nombreVoz(e), compartir: !!e.compartir, descripcion: e.descripcion || '', estilo: e.estilo || '',
    puesto: pos.get(e.id) || 0, dur: e.dur || 0, error: e.error || '', referencia: e.referencia || '',
    audio: e.estado === 'listo' ? `archivos/salidas/${e.id}.${e.formato || 'wav'}` : '', avance: e.avance || 0, fuente: e.fuente || '' };
}
export function audioDe(dataURL) {
  const m = /^data:audio\/([a-z0-9.+-]+)(?:;[a-z0-9=._+-]+)*;base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataURL || ''));
  if (!m) return null;
  const ext = EXT_AUDIO[m[1].toLowerCase()];
  if (!ext) return null;
  return { ext, buf: Buffer.from(m[2], 'base64') };
}
function servirArchivo(res, base, rel, cache, req, extra = {}) {
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) { res.writeHead(404); res.end(); return; }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
    const cab = { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', ...extra };
    const r = /^bytes=(\d*)-(\d*)$/.exec(req?.headers.range || '');
    if (r && (r[1] || r[2])) {
      let ini = r[1] ? Number(r[1]) : st.size - Number(r[2]);
      const fin = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
      if (ini < 0) ini = 0;
      if (ini > fin || ini >= st.size) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
      res.writeHead(206, { ...cab, 'Content-Length': fin - ini + 1, 'Content-Range': `bytes ${ini}-${fin}/${st.size}` });
      fs.createReadStream(p, { start: ini, end: fin }).pipe(res);
      return;
    }
    res.writeHead(200, { ...cab, 'Content-Length': st.size });
    fs.createReadStream(p).pipe(res);
  });
}
function permitidoIP(ip, ahora) {
  const l = (porIP.get(ip) || []).filter((t) => ahora - t < 10 * 60_000);
  if (l.length >= 60) { porIP.set(ip, l); return false; }   // un salón entero sale por la misma IP: tope generoso
  l.push(ahora); porIP.set(ip, l);
  return true;
}
function borrarArchivos(e) {
  for (const p of [e.ext && path.join(DATOS, 'entradas', `${e.id}.${e.ext}`), path.join(DATOS, 'salidas', `${e.id}.wav`),
    path.join(DATOS, 'salidas', `${e.id}.m4a`)].filter(Boolean)) {
    try { fs.unlinkSync(p); } catch {}
  }
}

async function crear(req, res) {
  if (estado.pausado) return json(res, 503, { error: 'La cola está en pausa. El instructor la abrirá en un momento.' });
  let d;
  try { d = JSON.parse((await leerCuerpo(req, MAX_AUDIO * 1.4 + 8192)).toString('utf8')); }
  catch (e) { return json(res, e.codigo || 400, { error: e.codigo === 413 ? 'La grabación pesa demasiado. Graba de 10 a 15 segundos.' : 'Pedido inválido.' }); }
  const clase = limpiarTexto(d.clase || 'cdv-01', 20).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'cdv-01';
  const nombre = limpiarTexto(d.nombre, 40);
  const cliente = limpiarTexto(d.cliente, 40).replace(/[^a-zA-Z0-9-]/g, '');
  const idioma = IDIOMAS.has(d.idioma) ? d.idioma : 'es';
  const modo = MODOS.has(d.modo) ? d.modo : 'clonar';
  const texto = limpiarTexto(d.texto, modo === 'lectura' ? MAX_LECTURA : MAX_TEXTO, true);
  const frase = limpiarTexto(d.frase, 400);
  const fuente = modo === 'lectura' && Object.hasOwn(FUENTES, d.fuente) ? d.fuente : '';
  const conMuestra = modo === 'clonar' || fuente === 'mia';
  const voz = modo === 'voces' ? String(d.voz || '') : modo === 'lectura' ? FUENTES[fuente] || '' : '';
  const estilo = modo === 'voces' && idioma === 'en' ? limpiarTexto(d.estilo, 150) : '';
  const descripcion = modo === 'describir' ? limpiarTexto(d.descripcion, MAX_DESCRIPCION) : '';
  if (!nombre) return json(res, 400, { error: 'Escribe tu nombre.' });
  if (cliente.length < 8) return json(res, 400, { error: 'Recarga la página e inténtalo otra vez.' });
  if (modo === 'lectura' && !fuente) return json(res, 400, { error: 'Elige con qué voz se lee: la tuya, una de hombre o una de mujer.' });
  if (modo === 'lectura' && idioma !== 'es') return json(res, 400, { error: 'La lectura larga por ahora es solo en español.' });
  if (modo === 'lectura' && texto.length < 20) return json(res, 400, { error: 'Pega el texto que quieres leer (al menos una frase).' });
  if (conMuestra && d.permiso !== true) return json(res, 400, { error: 'Marca la casilla de permiso: solo tu voz, o una con permiso de su dueño.' });
  if (modo === 'voces' && !Object.hasOwn(vocesDe(idioma), voz)) return json(res, 400, { error: 'Elige una de las voces.' });
  if (modo === 'describir' && descripcion.length < 10) return json(res, 400, { error: 'Describe cómo suena la voz (por ejemplo: «mujer adulta, voz cálida y pausada»).' });
  if (texto.length < 3) return json(res, 400, { error: 'Escribe lo que quieres que diga la voz.' });
  if ([texto, nombre, estilo, descripcion].some((x) => VETADAS.test(x))) return json(res, 400, { error: 'Ese texto no va en este taller. Prueba con otro.' });
  let a = null;
  if (conMuestra) {
    a = audioDe(d.audio);
    if (!a) return json(res, 400, { error: 'Graba tu muestra o sube un audio (webm, m4a, mp3, ogg o wav).' });
    if (a.buf.length < 4000) return json(res, 400, { error: 'La grabación salió vacía. Revisa el micrófono y graba otra vez.' });
    if (a.buf.length > MAX_AUDIO) return json(res, 413, { error: 'La grabación pesa demasiado. Graba de 10 a 15 segundos.' });
  }
  const ahora = Date.now();
  recuperarAbandonados(ahora);
  const mios = estado.encargos.filter((e) => e.cliente === cliente);
  const abiertos = mios.filter((e) => e.estado === 'en_cola' || e.estado === 'procesando').length;
  if (modo === 'lectura' && mios.some((e) => e.modo === 'lectura' && (e.estado === 'en_cola' || e.estado === 'procesando')))
    return json(res, 429, { error: 'Ya tienes una lectura en camino. Espera a que salga para pedir otra.' });
  if (abiertos >= ABIERTOS_POR_ALUMNO) return json(res, 429, { error: `Ya tienes ${ABIERTOS_POR_ALUMNO} audios esperando. Espera a que salga uno.` });
  if (mios.length >= TOTAL_POR_ALUMNO) return json(res, 429, { error: `Llegaste al tope de ${TOTAL_POR_ALUMNO} audios.` });
  if (!permitidoIP(String(req.headers['x-real-ip'] || req.socket.remoteAddress || ''), ahora)) return json(res, 429, { error: 'Demasiados pedidos desde tu red. Espera unos minutos.' });
  const id = crypto.randomBytes(12).toString('base64url');
  if (a) fs.writeFileSync(path.join(DATOS, 'entradas', `${id}.${a.ext}`), a.buf);
  const e = { id, clase, nombre, cliente, idioma, texto, frase: a ? frase : '', ext: a ? a.ext : '', modo, voz, estilo, descripcion, fuente,
    compartir: d.compartir === true,
    estado: 'en_cola', creado: ahora, tomado: 0 };
  estado.encargos.push(e);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

// Lo que todos ven de la cola: nombre corto, modo, voz y estado. El texto nunca; el audio, solo si su dueño lo compartió.
function colaDeLaClase(cliente, ahora = Date.now()) {
  const fila = (e) => ({ nombre: nombreCorto(e.nombre), modo: e.modo || 'clonar', voz: nombreVoz(e), idioma: e.idioma,
    estado: e.estado, dur: e.dur || 0, mio: !!cliente && e.cliente === cliente,
    audio: e.estado === 'listo' && e.compartir ? `archivos/salidas/${e.id}.${e.formato || 'wav'}` : '', fuente: e.fuente || '' });
  const activos = estado.encargos.filter((e) => e.estado === 'procesando').concat(estado.encargos.filter((e) => e.estado === 'en_cola'));
  const hechos = estado.encargos.filter((e) => (e.estado === 'listo' || e.estado === 'error') && ahora - (e.terminado || 0) < 3 * 3600_000)
    .sort((a, b) => b.terminado - a.terminado).slice(0, 20);
  return { activos: activos.map(fila), hechos: hechos.map(fila) };
}

function listar(res, url) {
  recuperarAbandonados(Date.now());
  const cliente = String(url.searchParams.get('cliente') || '').replace(/[^a-zA-Z0-9-]/g, '');
  const pos = posiciones();
  const mios = cliente.length >= 8 ? estado.encargos.filter((e) => e.cliente === cliente && !e.borrado).slice(-30).map((e) => publico(e, pos)) : [];
  json(res, 200, { encargos: mios, cola: pos.size, clase: colaDeLaClase(cliente), pausado: estado.pausado,
    trabajador: { ...estadoTrabajador(), info: trabajadorInfo } });
}

async function compartir(req, res, id) {
  let d = {};
  try { d = JSON.parse((await leerCuerpo(req, 4096)).toString('utf8') || '{}'); } catch {}
  const e = estado.encargos.find((x) => x.id === id);
  if (!e || e.cliente !== String(d.cliente || '')) return json(res, 404, { error: 'No existe.' });
  e.compartir = d.compartir === true; guardar();
  json(res, 200, { ok: true, compartir: e.compartir });
}

async function borrar(req, res, id) {
  let d = {};
  try { d = JSON.parse((await leerCuerpo(req, 4096)).toString('utf8') || '{}'); } catch {}
  const e = estado.encargos.find((x) => x.id === id);
  if (!e || e.cliente !== String(d.cliente || '')) return json(res, 404, { error: 'No existe.' });
  if (e.estado === 'procesando') return json(res, 409, { error: 'Se está generando. Bórralo cuando termine.' });
  borrarArchivos(e);
  estado.encargos = estado.encargos.filter((x) => x !== e);
  guardar();
  json(res, 200, { ok: true });
}

async function trabajador(req, res, partes) {
  if (!CLAVE_TRAB || !iguales(portador(req), CLAVE_TRAB)) return json(res, 401, { error: 'clave' });
  const ahora = Date.now();
  trabajadorVisto = ahora;
  if (partes[0] === 'tomar') {
    trabajadorInfo = limpiarTexto(req.headers['x-trabajador'], 80);
    recuperarAbandonados(ahora);
    if (estado.pausado) return json(res, 200, { encargo: null });
    // Cambiar de modo obliga al Laboratorio a cargar otro modelo (tiene uno solo en memoria): entre los tres primeros
    // de la cola se adelanta el del mismo modo que el último, sin saltarse a nadie más allá.
    const enCola = estado.encargos.filter((x) => x.estado === 'en_cola');
    const e = enCola.slice(0, 3).find((x) => modeloDe(x) === ultimoModo) || enCola[0];
    if (!e) return json(res, 200, { encargo: null });
    e.estado = 'procesando'; e.tomado = ahora; ultimoModo = modeloDe(e); guardar();
    return json(res, 200, { encargo: { id: e.id, nombre: e.nombre, idioma: e.idioma, texto: e.texto, frase: e.frase, ext: e.ext,
      modo: e.modo || 'clonar', voz: e.voz || '', estilo: e.estilo || '', descripcion: e.descripcion || '', fuente: e.fuente || '' } });
  }
  const e = estado.encargos.find((x) => x.id === partes[0]);
  if (!e) return json(res, 404, { error: 'No existe.' });
  if (partes[1] === 'entrada' && !e.ext) return json(res, 404, { error: 'Sin muestra.' });
  if (partes[1] === 'entrada') return servirArchivo(res, path.join(DATOS, 'entradas'), `${e.id}.${e.ext}`, 'no-store', req);
  if (partes[1] === 'latido') {
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 1024)).toString('utf8') || '{}'); } catch {}
    if (e.estado === 'procesando') { e.tomado = ahora; if (d.avance >= 0 && d.avance <= 1) e.avance = Number(d.avance); }
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'listo') {
    let d;
    try { d = JSON.parse((await leerCuerpo(req, MAX_SALIDA * 1.4 + 8192)).toString('utf8')); } catch { return json(res, 400, { error: 'cuerpo' }); }
    const m4a = d.m4a ? Buffer.from(String(d.m4a), 'base64') : null;
    const wav = m4a || Buffer.from(String(d.wav || ''), 'base64');
    if (m4a ? m4a.length < 1000 || m4a.subarray(4, 8).toString() !== 'ftyp' : wav.length < 1000 || wav.subarray(0, 4).toString() !== 'RIFF')
      return json(res, 400, { error: 'audio' });
    e.formato = m4a ? 'm4a' : 'wav';
    fs.writeFileSync(path.join(DATOS, 'salidas', `${e.id}.${e.formato}`), wav);
    if (e.ext) try { fs.unlinkSync(path.join(DATOS, 'entradas', `${e.id}.${e.ext}`)); } catch {}   // la muestra de voz no se guarda
    e.estado = 'listo'; e.dur = Number(d.dur) || 0; e.referencia = limpiarTexto(d.referencia, 400); e.terminado = ahora;
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'error') {
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 8192)).toString('utf8')); } catch {}
    e.estado = 'error'; e.error = limpiarTexto(d.error, 200) || 'No se pudo generar.'; e.terminado = ahora;
    if (e.ext) try { fs.unlinkSync(path.join(DATOS, 'entradas', `${e.id}.${e.ext}`)); } catch {}
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'soltar') { if (e.estado === 'procesando') { e.estado = 'en_cola'; e.tomado = 0; guardar(); } return json(res, 200, { ok: true }); }
  json(res, 404, { error: 'No existe.' });
}

async function admin(req, res, partes) {
  if (!CLAVE_ADMIN || !iguales(portador(req), CLAVE_ADMIN)) return json(res, 401, { error: 'clave' });
  if (partes[0] === 'pausa') {
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 1024)).toString('utf8')); } catch {}
    estado.pausado = !!d.pausado; guardar();
    return json(res, 200, { pausado: estado.pausado });
  }
  if (partes[0] === 'encargos') {
    // Vista del instructor: todo, con nombre completo y texto. El audio va por su URL de siempre (id imposible de adivinar).
    recuperarAbandonados(Date.now());
    const pos = posiciones();
    return json(res, 200, { pausado: estado.pausado, trabajador: { ...estadoTrabajador(), info: trabajadorInfo },
      encargos: estado.encargos.map((e) => ({ ...publico(e, pos), clase: e.clase, alumno: e.cliente.slice(0, 6), terminado: e.terminado || 0 })).reverse() });
  }
  if (partes[0] === 'borrar' && partes[1]) {
    const e = estado.encargos.find((x) => x.id === partes[1]);
    if (!e) return json(res, 404, { error: 'No existe.' });
    if (e.estado === 'procesando') return json(res, 409, { error: 'Se está generando. Bórralo cuando termine.' });
    borrarArchivos(e); estado.encargos = estado.encargos.filter((x) => x !== e); guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[0] === 'resumen') {
    const c = {};
    for (const e of estado.encargos) c[e.estado] = (c[e.estado] || 0) + 1;
    return json(res, 200, { estados: c, alumnos: new Set(estado.encargos.map((e) => e.cliente)).size, trabajador: estadoTrabajador() });
  }
  json(res, 404, { error: 'No existe.' });
}

iniciarEntrenos({ DATOS, CLAVE_TRAB, CLAVE_ADMIN, VETADAS, json, leerCuerpo, iguales, portador, servirArchivo, limpiarTexto, permitidoIP });

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; " +
  "base-uri 'none'; form-action 'none'; frame-ancestors 'self'";

export const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return servirArchivo(res, WEB, 'index.html', 'no-cache', req, { 'Content-Security-Policy': CSP, 'Permissions-Policy': 'microphone=(self)', 'Referrer-Policy': 'no-referrer' });
    }
    if (req.method === 'GET' && p === '/instructor') return servirArchivo(res, WEB, 'instructor.html', 'no-cache', req,
      { 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' });
    if (req.method === 'GET' && (p === '/lectura' || p === '/lectura.html')) return servirArchivo(res, WEB, 'lectura.html', 'no-cache', req,
      { 'Content-Security-Policy': CSP, 'Permissions-Policy': 'microphone=(self)', 'Referrer-Policy': 'no-referrer' });
    if (req.method === 'GET' && (p === '/entrena' || p === '/entrena.html')) return servirArchivo(res, WEB, 'entrena.html', 'no-cache', req,
      { 'Content-Security-Policy': CSP, 'Permissions-Policy': 'microphone=(self)', 'Referrer-Policy': 'no-referrer' });
    if (req.method === 'GET' && (p === '/teoria' || p === '/teoria.html')) return servirArchivo(res, WEB, 'teoria.html', 'no-cache', req,
      { 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer' });
    if (req.method === 'GET' && (p === '/habla' || p === '/habla.html')) return servirArchivo(res, WEB, 'habla.html', 'no-cache', req,
      { 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer' });
    if (await manejarEntrenos(req, res, url)) return;
    if (req.method === 'GET' && p.startsWith('/web/muestras/')) return servirArchivo(res, WEB, p.slice(5), 'public, max-age=86400', req);
    if (req.method === 'GET' && p.startsWith('/web/')) return servirArchivo(res, WEB, p.slice(5), 'no-cache', req);
    if (req.method === 'GET' && p.startsWith('/archivos/salidas/')) return servirArchivo(res, path.join(DATOS, 'salidas'), p.slice(18), 'private, max-age=86400', req);
    if (req.method === 'GET' && p === '/api/estado') return json(res, 200, { ok: true, cola: posiciones().size, pausado: estado.pausado, trabajador: estadoTrabajador() });
    if (req.method === 'GET' && p === '/api/encargos') return listar(res, url);
    if (req.method === 'POST' && p === '/api/encargos') return await crear(req, res);
    const mb = req.method === 'POST' && p.match(/^\/api\/encargos\/([A-Za-z0-9_-]{8,24})\/borrar$/);
    if (mb) return await borrar(req, res, mb[1]);
    const mc = req.method === 'POST' && p.match(/^\/api\/encargos\/([A-Za-z0-9_-]{8,24})\/compartir$/);
    if (mc) return await compartir(req, res, mc[1]);
    if (p.startsWith('/api/trabajador/')) return await trabajador(req, res, p.slice(16).split('/'));
    if (req.method === 'POST' && p.startsWith('/api/admin/')) return await admin(req, res, p.slice(11).split('/'));
    json(res, 404, { error: 'No existe.' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: 'Error del servidor.' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  servidor.listen(PUERTO, () => console.log(`cola de voz en :${PUERTO}`));
}
