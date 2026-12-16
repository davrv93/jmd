// Entrena tu voz (10-12-2026): cada alumno sube varias muestras de su voz (2 a 5 minutos en total) y la laptop del
// instructor afina con ellas un modelo Seed-VC (entrenador.mjs + entrenar.py, ~50 min por voz). El alumno no tiene
// cuenta: al crear su entrenamiento recibe un enlace con una clave (token) para volver y ver el resultado.
// Con la voz lista, el modelo se queda guardado (comprimido) en la laptop y el alumno puede convertir otros audios a su
// voz desde el mismo enlace: «conversiones», una cola aparte que la laptop atiende en paralelo (va por la GPU).
// Lo monta servidor.mjs: manejarEntrenos(req, res, url, ctx) devuelve true si la ruta era suya.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MAX_MUESTRA = 15 * 1024 * 1024;     // por archivo (nginx deja pasar 18 MB)
export const MAX_MUESTRAS = 12;
export const MAX_TOTAL = 60 * 1024 * 1024;       // por entrenamiento
const MAX_RESULTADO = 10 * 1024 * 1024;          // cada m4a que devuelve el entrenador
const MAX_EN_COLA = 40;
const DISCO_MUESTRAS = 2 * 1024 * 1024 * 1024;   // tope de muestras guardadas a la vez en el servidor
const ABANDONO_MS = 15 * 60 * 1000;              // sin latido del entrenador: vuelve a la cola
const BORRADOR_MS = 48 * 3600 * 1000;            // un borrador sin enviar se borra a los dos días
const RESULTADO_MS = 90 * 24 * 3600 * 1000;      // los resultados se guardan tres meses
const MIN_POR_VOZ = 55;                          // estimado hasta tener entrenamientos medidos
const RESULTADOS = new Set(['antes', 'despues', 'fuente', 'tuya']);
const EXT = { webm: 'webm', ogg: 'ogg', opus: 'ogg', mp4: 'm4a', 'x-m4a': 'm4a', m4a: 'm4a', aac: 'm4a', mpeg: 'mp3', mp3: 'mp3',
  wav: 'wav', 'x-wav': 'wav', wave: 'wav', flac: 'flac', 'x-flac': 'flac', quicktime: 'mov', mov: 'mov', '3gpp': '3gp', '3gp': '3gp', amr: 'amr' };
const RE_TOKEN = /^[A-Za-z0-9_-]{24}$/;
const MAX_CONV_SEG = 60;                         // de cada audio se convierte el primer minuto
const MAX_CONV_PENDIENTES = 3;                   // por alumno, en cola o convirtiéndose
const MAX_CONV_GUARDADAS = 12;                   // por alumno, contando las terminadas
const MAX_CONV_EN_COLA = 60;
const MIN_POR_CONV = 5;
// Textos con la voz entrenada (16-12-2026): el alumno escribe una frase corta, elige un estilo (o lo describe) y la laptop
// la dice con VoiceDesign y la pasa por su modelo de Seed-VC. El instructor puede publicar una voz (la suya) para que
// cualquiera genere frases con ella desde /habla, sin enlace: cada navegador ve solo lo suyo.
export const MAX_TEXTO_VOZ = 200;
export const MAX_DESCRIBE = 140;
export const ESTILOS = {
  natural: 'Natural', entusiasmo: 'Con entusiasmo', alegre: 'Alegre', motivador: 'Motivador', serio: 'Serio',
  calmado: 'Calmado', narrador: 'Narrador', profesor: 'Profesor', triste: 'Triste',
};
const MAX_TXT_PENDIENTES = 2;                    // por alumno o navegador, en cola o generándose
const MAX_TXT_GUARDADOS = 15;                    // por alumno o navegador
const MAX_TXT_EN_COLA = 40;
const TXT_ABANDONO_MS = 4 * 60 * 1000;           // una frase corta no tarda tanto: si no late, vuelve a la cola
const TXT_PUBLICO_MS = 7 * 24 * 3600 * 1000;     // los audios hechos con una voz publicada se guardan una semana
const SEG_POR_TEXTO = 45;
const RE_CLIENTE = /^[A-Za-z0-9_-]{12,40}$/;
const RE_SLUG = /^[a-z0-9-]{2,30}$/;
// «Descargar mi voz»: la laptop arma un zip (~185 MB: modelo + referencia + instrucciones, paquete.py) y lo sube por
// partes, porque nginx deja pasar 18 MB por pedido. Se guarda 48 h en el servidor.
const PAQ_PARTE = 16 * 1024 * 1024;
const PAQ_MAX = 400 * 1024 * 1024;
const PAQ_MS = 48 * 3600 * 1000;
const PAQ_ABANDONO_MS = 10 * 60 * 1000;
const PAQ_DISCO = 3 * 1024 * 1024 * 1024;       // tope de zips guardados a la vez

let ctx, DIR, ARCHIVO;
let estado = { entrenos: [], pausado: false };
let entrenadorVisto = 0;
let entrenadorInfo = '';

export function iniciarEntrenos(c) {
  ctx = c;
  DIR = path.join(c.DATOS, 'entrenos');
  ARCHIVO = path.join(c.DATOS, 'entrenos.json');
  fs.mkdirSync(DIR, { recursive: true });
  try { estado = { ...estado, ...JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) }; } catch {}
  limpiar();
  setInterval(limpiar, 3600_000).unref();
}

function guardar() {
  const tmp = ARCHIVO + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(estado));
  fs.renameSync(tmp, ARCHIVO);
}
const carpeta = (e) => path.join(DIR, e.id);
const bytesDe = (e) => e.muestras.reduce((s, m) => s + m.bytes, 0);
const conversiones = (e) => e.conversiones || (e.conversiones = []);
const textos = (e) => e.textos || (e.textos = []);
const ZIP = 'mi-voz.zip';
function borrarPaquete(e) {
  for (const f of [ZIP, `${ZIP}.parte`]) try { fs.unlinkSync(path.join(carpeta(e), f)); } catch {}
  e.paquete = null;
}
function borrarTexto(e, t) {
  try { fs.unlinkSync(path.join(carpeta(e), `t${t.n}.m4a`)); } catch {}
  e.textos = textos(e).filter((x) => x !== t);
}
const fuenteConv = (c) => `c${c.n}-fuente.${c.ext}`;
function borrarFuente(e, c) { try { fs.unlinkSync(path.join(carpeta(e), fuenteConv(c))); } catch {} c.fuenteBorrada = true; }
function borrarMuestras(e) {
  for (const m of e.muestras) try { fs.unlinkSync(path.join(carpeta(e), `m${m.n}.${m.ext}`)); } catch {}
  e.borradas = true;
}
function borrarTodo(e) {
  fs.rmSync(carpeta(e), { recursive: true, force: true });
  estado.entrenos = estado.entrenos.filter((x) => x !== e);
}
function limpiar(ahora = Date.now()) {
  let cambio = false;
  for (const e of [...estado.entrenos]) {
    if (e.paquete && e.paquete.estado === 'listo' && ahora - e.paquete.listo > PAQ_MS) { borrarPaquete(e); cambio = true; }
    if (e.paquete && e.paquete.estado === 'error' && ahora - (e.paquete.pedido || 0) > PAQ_MS) { e.paquete = null; cambio = true; }
    if (e.publica) {   // la voz publicada no caduca; sí los audios que la gente hizo con ella
      const antes = textos(e).length;
      for (const t of textos(e).filter((t) => t.cliente !== 'dueño' && t.terminado && ahora - t.terminado > TXT_PUBLICO_MS)) borrarTexto(e, t);
      if (textos(e).length !== antes) cambio = true;
      continue;
    }
    if ((e.estado === 'borrador' && ahora - e.creado > BORRADOR_MS) || (e.terminado && ahora - e.terminado > RESULTADO_MS)) {
      borrarTodo(e); cambio = true;
    }
  }
  if (cambio) guardar();
}
function recuperarAbandonados(ahora = Date.now()) {
  let cambio = false;
  for (const e of estado.entrenos) {
    if (e.estado === 'procesando' && ahora - e.tomado > ABANDONO_MS) { e.estado = 'en_cola'; e.fase = ''; e.avance = 0; e.tomado = 0; cambio = true; }
    for (const c of e.conversiones || [])
      if (c.estado === 'procesando' && ahora - c.tomado > ABANDONO_MS) { c.estado = 'en_cola'; c.avance = 0; c.tomado = 0; cambio = true; }
    if (e.paquete && e.paquete.estado === 'procesando' && ahora - e.paquete.tomado > PAQ_ABANDONO_MS) {
      e.paquete = { estado: 'en_cola', pedido: e.paquete.pedido, avance: 0 }; cambio = true;
    }
    for (const t of e.textos || [])
      if (t.estado === 'procesando' && ahora - t.tomado > TXT_ABANDONO_MS) { t.estado = 'en_cola'; t.avance = 0; t.tomado = 0; cambio = true; }
  }
  if (cambio) guardar();
}
const enCola = () => estado.entrenos.filter((e) => e.estado === 'en_cola').sort((a, b) => a.enviado - b.enviado);
// Minutos por voz: la mediana de los últimos entrenamientos terminados, o el estimado si aún no hay.
function minutosPorVoz() {
  const m = estado.entrenos.filter((e) => e.estado === 'listo' && e.inicio && e.terminado).map((e) => (e.terminado - e.inicio) / 60000)
    .sort((a, b) => a - b).slice(-9);
  return m.length ? Math.max(20, Math.round(m[Math.floor(m.length / 2)])) : MIN_POR_VOZ;   // una prueba corta no baja el estimado
}
const conectado = (ahora = Date.now()) => ahora - entrenadorVisto < 60_000;
// Cola de conversiones de todos los alumnos, la más antigua primero.
const colaConv = () => estado.entrenos.flatMap((e) => (e.conversiones || []).filter((c) => c.estado === 'en_cola').map((c) => ({ e, c })))
  .sort((a, b) => a.c.enviado - b.c.enviado);
function minutosPorConv() {
  const m = estado.entrenos.flatMap((e) => (e.conversiones || []).filter((c) => c.estado === 'listo' && c.inicio && c.terminado)
    .map((c) => (c.terminado - c.inicio) / 60000)).sort((a, b) => a - b).slice(-15);
  return m.length ? Math.max(2, Math.round(m[Math.floor(m.length / 2)])) : MIN_POR_CONV;
}
function publicoConv(e, cola, mpc, convirtiendo) {
  return conversiones(e).map((c) => {
    const puesto = c.estado === 'en_cola' ? cola.findIndex((x) => x.c === c) + 1 : 0;
    return { n: c.n, nombre: c.nombre, dur: c.dur, estado: c.estado, avance: c.avance || 0, error: c.error || '', puesto,
      espera_min: c.estado === 'en_cola' ? Math.round((convirtiendo ? mpc * 0.5 : 0) + puesto * mpc)
        : c.estado === 'procesando' ? Math.max(1, Math.round(mpc * (1 - (c.avance || 0)))) : 0,
      recortado: !!c.recortado, creado: c.creado, terminado: c.terminado || 0,
      audio: c.estado === 'listo' ? `archivos/entrenos/${e.token}/c${c.n}.m4a` : '' };
  });
}

function publico(e) {
  const cola = enCola();
  const puesto = e.estado === 'en_cola' ? cola.indexOf(e) + 1 : 0;
  const mpv = minutosPorVoz();
  const actual = estado.entrenos.find((x) => x.estado === 'procesando');
  const restaActual = actual ? Math.max(5, mpv * (1 - (actual.avanceTotal || 0))) : 0;
  return {
    nombre: e.nombre, estado: e.estado, fase: e.fase || '', avance: e.avance || 0, creado: e.creado, enviado: e.enviado || 0,
    terminado: e.terminado || 0, puesto, error: e.error || '',
    espera_min: e.estado === 'en_cola' ? Math.round(restaActual + (puesto - 1) * mpv + mpv) : e.estado === 'procesando' ? Math.round(mpv * (1 - (e.avanceTotal || 0))) : 0,
    muestras: e.borradas ? [] : e.muestras.map((m) => ({ n: m.n, nombre: m.nombre, bytes: m.bytes, dur: m.dur })),
    muestras_total: e.muestras.length, dur_total: Math.round(e.muestras.reduce((s, m) => s + (m.dur || 0), 0)),
    resultado: e.estado === 'listo' ? {
      ...e.resultado,
      audios: Object.fromEntries((e.archivos || []).map((n) => [n, `archivos/entrenos/${e.token}/${n}.m4a`])),
    } : null,
    entrenador: { conectado: conectado(), pausado: estado.pausado }, minutos_por_voz: mpv,
    modelo: e.estado === 'listo' && !!e.modelo, max_conv_seg: MAX_CONV_SEG,
    conversiones: publicoConv(e, colaConv(), minutosPorConv(), estado.entrenos.some((x) => (x.conversiones || []).some((c) => c.estado === 'procesando'))),
    paquete: e.paquete ? { estado: e.paquete.estado, avance: e.paquete.avance || 0, error: e.paquete.error || '', bytes: e.paquete.bytes || 0,
      caduca: e.paquete.estado === 'listo' ? e.paquete.listo + PAQ_MS : 0,
      url: e.paquete.estado === 'listo' ? `archivos/entrenos/${e.token}/${ZIP}` : '' } : null,
    textos: publicoTextos(e, 'dueño'), estilos: ESTILOS, max_texto: MAX_TEXTO_VOZ, max_describe: MAX_DESCRIBE,
    publica: e.publica ? { slug: e.publica.slug, nombre: e.publica.nombre } : null,
  };
}

// ---------- textos con la voz ----------
const colaTextos = () => estado.entrenos.flatMap((e) => (e.textos || []).filter((t) => t.estado === 'en_cola').map((t) => ({ e, t })))
  .sort((a, b) => a.t.enviado - b.t.enviado);
function segundosPorTexto() {
  const m = estado.entrenos.flatMap((e) => (e.textos || []).filter((t) => t.estado === 'listo' && t.inicio && t.terminado)
    .map((t) => (t.terminado - t.inicio) / 1000)).sort((a, b) => a - b).slice(-21);
  return m.length ? Math.max(15, Math.round(m[Math.floor(m.length / 2)])) : SEG_POR_TEXTO;
}
function publicoTextos(e, cliente) {
  const cola = colaTextos();
  const spt = segundosPorTexto();
  return textos(e).filter((t) => t.cliente === cliente).map((t) => {
    const puesto = t.estado === 'en_cola' ? cola.findIndex((x) => x.t === t) + 1 : 0;
    return { n: t.n, texto: t.texto, estilo: t.estilo, describe: t.describe || '', estado: t.estado, avance: t.avance || 0,
      error: t.error || '', puesto, creado: t.creado, terminado: t.terminado || 0, dur: t.dur || 0,
      espera_s: t.estado === 'en_cola' ? Math.round(puesto * spt) : t.estado === 'procesando' ? Math.max(5, Math.round(spt * (1 - (t.avance || 0)))) : 0,
      audio: t.estado === 'listo' ? `archivos/textos/${t.clave}.m4a` : '' };
  }).reverse();
}
async function pedirTexto(req, res, e, cliente) {
  const { json, limpiarTexto } = ctx;
  if (e.estado !== 'listo' || !e.modelo) return void json(res, 409, { error: 'Esta voz todavía no tiene su modelo listo.' });
  const d = await cuerpoJSON(req, 4096);
  const texto = limpiarTexto(d.texto, MAX_TEXTO_VOZ);
  const describe = limpiarTexto(d.describe || '', MAX_DESCRIBE);
  const estilo = Object.hasOwn(ESTILOS, d.estilo) ? d.estilo : 'natural';
  if (texto.length < 2) return void json(res, 400, { error: 'Escribe lo que quieres que diga.' });
  if (!/[\p{L}\p{N}]/u.test(texto)) return void json(res, 400, { error: 'Escribe palabras, no solo signos.' });
  if ([texto, describe].some((x) => ctx.VETADAS.test(x))) return void json(res, 400, { error: 'Ese texto no va en este taller. Prueba con otro.' });
  const mias = textos(e).filter((t) => t.cliente === cliente);
  if (mias.filter((t) => t.estado === 'en_cola' || t.estado === 'procesando').length >= MAX_TXT_PENDIENTES)
    return void json(res, 429, { error: `Ya tienes ${MAX_TXT_PENDIENTES} frases esperando. Pide otra cuando termine alguna.` });
  if (colaTextos().length >= MAX_TXT_EN_COLA) return void json(res, 429, { error: 'Hay muchas frases esperando. Vuelve a intentarlo en un rato.' });
  if (!ctx.permitidoIP(String(req.headers['x-real-ip'] || req.socket.remoteAddress || ''), Date.now()))
    return void json(res, 429, { error: 'Demasiados pedidos desde tu red. Espera unos minutos.' });
  // Al pasar el tope se va la más vieja ya terminada: así nadie se queda trabado.
  const viejas = mias.filter((t) => t.estado === 'listo' || t.estado === 'error');
  for (const t of viejas.slice(0, Math.max(0, mias.length + 1 - MAX_TXT_GUARDADOS))) borrarTexto(e, t);
  e.siguienteTexto = e.siguienteTexto || 1;
  const t = { n: e.siguienteTexto++, clave: crypto.randomBytes(12).toString('base64url'), texto, estilo, describe, cliente,
    estado: 'en_cola', avance: 0, creado: Date.now(), enviado: Date.now() };
  textos(e).push(t);
  guardar();
  return t;
}
function quitarTexto(res, e, n, cliente) {
  const t = textos(e).find((x) => x.n === n && x.cliente === cliente);
  if (!t) return ctx.json(res, 404, { error: 'Esa frase ya no está.' });
  if (t.estado === 'procesando') return ctx.json(res, 409, { error: 'Se está generando ahora mismo. Quítala cuando termine.' });
  borrarTexto(e, t);
  guardar();
  return true;
}
const vozPublica = (slug) => (RE_SLUG.test(slug) ? estado.entrenos.find((e) => e.publica && e.publica.slug === slug && e.estado === 'listo') : null);
function publicaInfo(e, cliente) {
  return { voz: { slug: e.publica.slug, nombre: e.publica.nombre, lista: !!e.modelo }, estilos: ESTILOS, max_texto: MAX_TEXTO_VOZ,
    max_describe: MAX_DESCRIBE, entrenador: { conectado: conectado(), pausado: estado.pausado }, cola: colaTextos().length,
    textos: cliente ? publicoTextos(e, cliente) : [] };
}
async function vocesPublicas(req, res, url, partes) {
  const { json } = ctx;
  recuperarAbandonados();
  if (!partes[0]) {
    return json(res, 200, { voces: estado.entrenos.filter((e) => e.publica && e.estado === 'listo' && e.modelo)
      .map((e) => ({ slug: e.publica.slug, nombre: e.publica.nombre })), entrenador: { conectado: conectado(), pausado: estado.pausado } });
  }
  const e = vozPublica(partes[0]);
  if (!e) return json(res, 404, { error: 'Esa voz ya no está publicada.' });
  const cliente = String(url.searchParams.get('c') || '');
  if (req.method === 'GET' && partes.length === 1) return json(res, 200, publicaInfo(e, RE_CLIENTE.test(cliente) ? cliente : ''));
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido.' });
  if (!RE_CLIENTE.test(cliente)) return json(res, 400, { error: 'Recarga la página.' });
  if (partes[1] === 'textos' && partes.length === 2) {
    const t = await pedirTexto(req, res, e, cliente);
    if (t) json(res, 201, publicaInfo(e, cliente));
    return;
  }
  if (partes[1] === 'textos' && partes[3] === 'borrar') {
    if (quitarTexto(res, e, Number(partes[2]), cliente) === true) json(res, 200, publicaInfo(e, cliente));
    return;
  }
  json(res, 404, { error: 'No existe.' });
}

const porToken = (t) => (RE_TOKEN.test(t) ? estado.entrenos.find((e) => e.token === t) : null);
const extDe = (tipo, nombre) => {
  const t = String(tipo || '').toLowerCase().split(';')[0].trim();
  const sub = t.startsWith('audio/') || t.startsWith('video/') ? t.split('/')[1] : '';
  return EXT[sub] || EXT[(String(nombre).toLowerCase().match(/\.([a-z0-9]{2,5})$/) || [])[1]] || '';
};
async function cuerpoJSON(req, max = 8192) {
  try { return JSON.parse((await ctx.leerCuerpo(req, max)).toString('utf8') || '{}'); } catch { return {}; }
}

async function crear(req, res) {
  const { json, limpiarTexto } = ctx;
  const d = await cuerpoJSON(req);
  const nombre = limpiarTexto(d.nombre, 40);
  if (nombre.length < 2) return json(res, 400, { error: 'Escribe tu nombre.' });
  if (ctx.VETADAS.test(nombre)) return json(res, 400, { error: 'Escribe tu nombre real.' });
  if (d.permiso !== true) return json(res, 400, { error: 'Marca la casilla: solo se entrena tu propia voz.' });
  if (!ctx.permitidoIP(String(req.headers['x-real-ip'] || req.socket.remoteAddress || ''), Date.now()))
    return json(res, 429, { error: 'Demasiados pedidos desde tu red. Espera unos minutos.' });
  const e = { id: crypto.randomBytes(9).toString('base64url'), token: crypto.randomBytes(18).toString('base64url'), nombre,
    estado: 'borrador', fase: '', avance: 0, creado: Date.now(), muestras: [], siguiente: 1 };
  fs.mkdirSync(carpeta(e), { recursive: true });
  estado.entrenos.push(e);
  guardar();
  ctx.json(res, 201, { token: e.token, ...publico(e) });
}

async function subirMuestra(req, res, e, url) {
  const { json, limpiarTexto } = ctx;
  if (e.estado !== 'borrador' && e.estado !== 'error') return json(res, 409, { error: 'Tu voz ya está en la cola: no se pueden cambiar las muestras.' });
  if (e.muestras.length >= MAX_MUESTRAS) return json(res, 400, { error: `Hasta ${MAX_MUESTRAS} archivos. Junta varios en uno o borra alguno.` });
  const nombre = limpiarTexto(url.searchParams.get('nombre') || 'grabación', 60) || 'grabación';
  const ext = extDe(req.headers['content-type'], nombre);
  if (!ext) return json(res, 400, { error: `«${nombre}» no es un audio que pueda leer. Usa mp3, m4a, wav, ogg, webm o un video corto.` });
  const ocupado = estado.entrenos.reduce((s, x) => s + (x.borradas ? 0 : bytesDe(x)), 0);
  if (ocupado > DISCO_MUESTRAS) return json(res, 507, { error: 'El espacio para muestras está lleno por hoy. Avísale al instructor.' });
  let buf;
  try { buf = await ctx.leerCuerpo(req, MAX_MUESTRA); }
  catch (x) { return json(res, x.codigo || 400, { error: x.codigo === 413 ? `«${nombre}» pesa más de 15 MB. Súbelo en partes o como mp3/m4a.` : 'La subida se cortó. Inténtalo otra vez.' }); }
  if (buf.length < 4000) return json(res, 400, { error: `«${nombre}» está vacío o es muy corto.` });
  if (bytesDe(e) + buf.length > MAX_TOTAL) return json(res, 400, { error: 'Llegaste al tope de 60 MB entre todas tus muestras. Con 5 minutos de voz basta.' });
  const dur = Math.max(0, Math.min(3600, Number(url.searchParams.get('dur')) || 0));
  const m = { n: e.siguiente++, nombre, ext, bytes: buf.length, dur: Math.round(dur * 10) / 10 };
  fs.mkdirSync(carpeta(e), { recursive: true });
  fs.writeFileSync(path.join(carpeta(e), `m${m.n}.${ext}`), buf);
  e.muestras.push(m); e.borradas = false;
  if (e.estado === 'error') { e.estado = 'borrador'; e.error = ''; }
  guardar();
  json(res, 201, publico(e));
}

function quitarMuestra(res, e, n) {
  if (e.estado !== 'borrador' && e.estado !== 'error') return ctx.json(res, 409, { error: 'Tu voz ya está en la cola: no se pueden cambiar las muestras.' });
  const m = e.muestras.find((x) => x.n === n);
  if (!m) return ctx.json(res, 404, { error: 'Esa muestra ya no está.' });
  try { fs.unlinkSync(path.join(carpeta(e), `m${m.n}.${m.ext}`)); } catch {}
  e.muestras = e.muestras.filter((x) => x !== m);
  guardar();
  ctx.json(res, 200, publico(e));
}

function enviar(res, e) {
  const { json } = ctx;
  if (e.estado === 'en_cola' || e.estado === 'procesando') return json(res, 200, publico(e));
  if (e.estado === 'listo') return json(res, 409, { error: 'Esta voz ya se entrenó.' });
  if (!e.muestras.length || e.borradas) return json(res, 400, { error: 'Sube o graba al menos una muestra de tu voz.' });
  const dur = e.muestras.reduce((s, m) => s + (m.dur || 0), 0);
  // La duración la mide el navegador; si no pudo (algunos formatos), decide el entrenador.
  if (e.muestras.every((m) => m.dur > 0) && dur < 45) return json(res, 400, { error: `Llevas ${Math.round(dur)} s de voz. Necesito al menos 1 minuto; lo ideal son 3 a 5.` });
  if (enCola().length >= MAX_EN_COLA) return json(res, 429, { error: 'La cola de entrenamiento está llena. Vuelve a intentarlo mañana.' });
  e.estado = 'en_cola'; e.enviado = Date.now(); e.error = ''; e.fase = ''; e.avance = 0; e.avanceTotal = 0;
  guardar();
  json(res, 200, publico(e));
}

async function subirConversion(req, res, e, url) {
  const { json, limpiarTexto } = ctx;
  if (e.estado !== 'listo' || !e.modelo) return json(res, 409, { error: 'Tu modelo todavía no está listo para convertir audios.' });
  const cs = conversiones(e);
  if (cs.filter((c) => c.estado === 'en_cola' || c.estado === 'procesando').length >= MAX_CONV_PENDIENTES)
    return json(res, 429, { error: `Ya tienes ${MAX_CONV_PENDIENTES} audios esperando. Sube otro cuando termine alguno.` });
  if (cs.length >= MAX_CONV_GUARDADAS) return json(res, 400, { error: `Guardas ${MAX_CONV_GUARDADAS} conversiones: quita alguna para subir otra.` });
  if (colaConv().length >= MAX_CONV_EN_COLA) return json(res, 429, { error: 'Hay muchos audios esperando. Vuelve a intentarlo en un rato.' });
  const nombre = limpiarTexto(url.searchParams.get('nombre') || 'audio', 60) || 'audio';
  const ext = extDe(req.headers['content-type'], nombre);
  if (!ext) return json(res, 400, { error: `«${nombre}» no es un audio que pueda leer. Usa mp3, m4a, wav, ogg, webm o un video corto.` });
  let buf;
  try { buf = await ctx.leerCuerpo(req, MAX_MUESTRA); }
  catch (x) { return json(res, x.codigo || 400, { error: x.codigo === 413 ? `«${nombre}» pesa más de 15 MB. Recórtalo o súbelo como mp3/m4a.` : 'La subida se cortó. Inténtalo otra vez.' }); }
  if (buf.length < 4000) return json(res, 400, { error: `«${nombre}» está vacío o es muy corto.` });
  const dur = Math.max(0, Math.min(3600, Number(url.searchParams.get('dur')) || 0));
  e.siguienteConv = e.siguienteConv || 1;
  const c = { n: e.siguienteConv++, nombre, ext, bytes: buf.length, dur: Math.round(Math.min(dur, MAX_CONV_SEG) * 10) / 10,
    estado: 'en_cola', creado: Date.now(), enviado: Date.now(), avance: 0, recortado: dur > MAX_CONV_SEG + 0.5 };
  fs.mkdirSync(carpeta(e), { recursive: true });
  fs.writeFileSync(path.join(carpeta(e), fuenteConv(c)), buf);
  cs.push(c);
  guardar();
  json(res, 201, publico(e));
}

function quitarConversion(res, e, n) {
  const c = conversiones(e).find((x) => x.n === n);
  if (!c) return ctx.json(res, 404, { error: 'Ese audio ya no está.' });
  if (c.estado === 'procesando') return ctx.json(res, 409, { error: 'Se está convirtiendo ahora mismo. Quítalo cuando termine.' });
  borrarFuente(e, c);
  try { fs.unlinkSync(path.join(carpeta(e), `c${c.n}.m4a`)); } catch {}
  e.conversiones = conversiones(e).filter((x) => x !== c);
  guardar();
  ctx.json(res, 200, publico(e));
}

async function alumno(req, res, url, partes) {
  const { json } = ctx;
  const e = porToken(partes[0]);
  if (!e) return json(res, 404, { error: 'No encuentro ese entrenamiento. Revisa que el enlace esté completo.' });
  recuperarAbandonados();
  if (req.method === 'GET' && partes.length === 1) return json(res, 200, publico(e));
  if (req.method !== 'POST') return json(res, 405, { error: 'Método no permitido.' });
  if (partes[1] === 'muestras' && partes.length === 2) return subirMuestra(req, res, e, url);
  if (partes[1] === 'muestras' && partes[3] === 'borrar') return quitarMuestra(res, e, Number(partes[2]));
  if (partes[1] === 'enviar') return enviar(res, e);
  if (partes[1] === 'conversiones' && partes.length === 2) return subirConversion(req, res, e, url);
  if (partes[1] === 'conversiones' && partes[3] === 'borrar') return quitarConversion(res, e, Number(partes[2]));
  if (partes[1] === 'paquete' && partes.length === 2) {
    if (e.estado !== 'listo' || !e.modelo) return json(res, 409, { error: 'Tu modelo no está guardado: no hay voz que descargar.' });
    if (e.paquete && ['en_cola', 'procesando'].includes(e.paquete.estado)) return json(res, 200, publico(e));
    if (e.paquete && e.paquete.estado === 'listo' && fs.existsSync(path.join(carpeta(e), ZIP))) return json(res, 200, publico(e));
    const ocupado = estado.entrenos.reduce((s, x) => s + (x.paquete && x.paquete.estado === 'listo' ? x.paquete.bytes || 0 : 0), 0);
    if (ocupado > PAQ_DISCO) return json(res, 507, { error: 'Hay muchas descargas preparadas ahora mismo. Vuelve a intentarlo mañana.' });
    e.paquete = { estado: 'en_cola', pedido: Date.now(), avance: 0 };
    guardar();
    return json(res, 200, publico(e));
  }
  if (partes[1] === 'textos' && partes.length === 2) { const t = await pedirTexto(req, res, e, 'dueño'); if (t) json(res, 201, publico(e)); return; }
  if (partes[1] === 'textos' && partes[3] === 'borrar') { if (quitarTexto(res, e, Number(partes[2]), 'dueño') === true) json(res, 200, publico(e)); return; }
  if (partes[1] === 'nombre') {
    const d = await cuerpoJSON(req);
    const nombre = ctx.limpiarTexto(d.nombre, 40);
    if (nombre.length < 2 || ctx.VETADAS.test(nombre)) return json(res, 400, { error: 'Escribe tu nombre.' });
    e.nombre = nombre; guardar();
    return json(res, 200, publico(e));
  }
  if (partes[1] === 'borrar') {
    if (e.estado === 'procesando') return json(res, 409, { error: 'Se está entrenando ahora mismo. Bórrala cuando termine.' });
    borrarTodo(e); guardar();
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'No existe.' });
}

async function entrenador(req, res, partes) {
  const { json, iguales, portador } = ctx;
  if (!ctx.CLAVE_TRAB || !iguales(portador(req), ctx.CLAVE_TRAB)) return json(res, 401, { error: 'clave' });
  const ahora = Date.now();
  entrenadorVisto = ahora;
  if (partes[0] === 'hola') return json(res, 200, { ok: true, pausado: estado.pausado });   // fuera de horario: sigue «conectado»
  if (partes[0] === 'tomar') {
    entrenadorInfo = ctx.limpiarTexto(req.headers['x-trabajador'], 80);
    recuperarAbandonados(ahora);
    if (estado.pausado) return json(res, 200, { entreno: null, pausado: true });
    const e = enCola()[0];
    if (!e) return json(res, 200, { entreno: null });
    e.estado = 'procesando'; e.tomado = ahora; e.inicio = ahora; e.fase = 'preparando'; e.avance = 0; e.avanceTotal = 0; e.archivos = [];
    guardar();
    return json(res, 200, { entreno: { id: e.id, nombre: e.nombre, muestras: e.muestras.map((m) => ({ n: m.n, ext: m.ext, nombre: m.nombre })) } });
  }
  if (partes[0] === 'tomar-conversion') {
    recuperarAbandonados(ahora);
    if (estado.pausado) return json(res, 200, { conversion: null, pausado: true });
    const sig = colaConv().find((x) => x.e.estado === 'listo' && x.e.modelo);
    if (!sig) return json(res, 200, { conversion: null });
    const { e, c } = sig;
    c.estado = 'procesando'; c.tomado = ahora; c.inicio = ahora; c.avance = 0;
    guardar();
    return json(res, 200, { conversion: { id: e.id, n: c.n, ext: c.ext, nombre: e.nombre, archivo: c.nombre, max_seg: MAX_CONV_SEG, dur: c.dur || 0 } });
  }
  if (partes[0] === 'tomar-texto') {
    recuperarAbandonados(ahora);
    if (estado.pausado) return json(res, 200, { texto: null, pausado: true });
    const sig = colaTextos().find((x) => x.e.estado === 'listo' && x.e.modelo);
    if (!sig) return json(res, 200, { texto: null });
    const { e, t } = sig;
    t.estado = 'procesando'; t.tomado = ahora; t.inicio = ahora; t.avance = 0;
    guardar();
    return json(res, 200, { texto: { id: e.id, n: t.n, texto: t.texto, estilo: t.estilo, describe: t.describe || '', nombre: e.nombre } });
  }
  if (partes[0] === 'tomar-paquete') {
    recuperarAbandonados(ahora);
    const e = estado.entrenos.filter((x) => x.paquete && x.paquete.estado === 'en_cola' && x.estado === 'listo' && x.modelo)
      .sort((a, b) => a.paquete.pedido - b.paquete.pedido)[0];
    if (!e) return json(res, 200, { paquete: null });
    e.paquete = { ...e.paquete, estado: 'procesando', tomado: ahora, avance: 0, recibidas: 0, bytes: 0 };
    guardar();
    return json(res, 200, { paquete: { id: e.id, nombre: e.nombre, parte: PAQ_PARTE } });
  }
  if (partes[0] === 'modelos') {   // para que la laptop borre los modelos de voces que ya no existen
    return json(res, 200, { ids: estado.entrenos.filter((e) => e.estado === 'listo' && e.modelo).map((e) => e.id) });
  }
  const e = estado.entrenos.find((x) => x.id === partes[0]);
  if (!e) return json(res, 404, { error: 'No existe.' });
  if (partes[1] === 'sin-modelo') {   // la laptop lo borró (falta de espacio): ya no se puede convertir
    e.modelo = false;
    for (const c of conversiones(e)) if (c.estado === 'en_cola') { c.estado = 'error'; c.error = 'Tu modelo ya no está guardado.'; borrarFuente(e, c); }
    for (const t of textos(e)) if (t.estado === 'en_cola') { t.estado = 'error'; t.error = 'El modelo de esta voz ya no está guardado.'; t.terminado = ahora; }
    if (e.paquete && e.paquete.estado === 'en_cola') e.paquete = { ...e.paquete, estado: 'error', error: 'Tu modelo ya no está guardado.' };
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'conv') return trabajoConv(req, res, e, partes, ahora);
  if (partes[1] === 'texto') return trabajoTexto(req, res, e, partes, ahora);
  if (partes[1] === 'paquete') return trabajoPaquete(req, res, e, partes, ahora);
  if (req.method === 'GET' && partes[1] === 'muestra') {
    const m = e.muestras.find((x) => x.n === Number(partes[2]));
    if (!m || e.borradas) return json(res, 404, { error: 'Sin muestra.' });
    return ctx.servirArchivo(res, carpeta(e), `m${m.n}.${m.ext}`, 'no-store', req);
  }
  if (e.estado !== 'procesando') return json(res, 409, { error: 'Ese entrenamiento ya no está en proceso.' });
  if (partes[1] === 'latido') {
    const d = await cuerpoJSON(req, 1024);
    e.tomado = ahora;
    if (['preparando', 'entrenando', 'probando'].includes(d.fase)) e.fase = d.fase;
    if (d.avance >= 0 && d.avance <= 1) e.avance = Number(d.avance);
    // Avance de todo el proceso, para el tiempo estimado: preparar ~5 %, entrenar ~85 %, probar ~10 %.
    e.avanceTotal = e.fase === 'preparando' ? 0.05 * e.avance : e.fase === 'entrenando' ? 0.05 + 0.85 * e.avance : 0.9 + 0.1 * e.avance;
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'archivo' && RESULTADOS.has(partes[2])) {
    let buf;
    try { buf = await ctx.leerCuerpo(req, MAX_RESULTADO); } catch { return json(res, 413, { error: 'grande' }); }
    if (buf.length < 1000 || buf.subarray(4, 8).toString() !== 'ftyp') return json(res, 400, { error: 'audio' });
    fs.writeFileSync(path.join(carpeta(e), `${partes[2]}.m4a`), buf);
    e.archivos = [...new Set([...(e.archivos || []), partes[2]])];
    e.tomado = ahora; guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'listo') {
    const d = await cuerpoJSON(req, 16384);
    const num = (x, a, b) => (Number.isFinite(Number(x)) ? Math.max(a, Math.min(b, Number(x))) : null);
    const s = d.similitud || {};
    e.resultado = {
      similitud: { antes: num(s.antes, -1, 1), despues: num(s.despues, -1, 1), fuente: num(s.fuente, -1, 1) },
      voz_s: num(d.voz_s, 0, 7200), clips: num(d.clips, 0, 1000), pasos: num(d.pasos, 0, 100000),
      minutos: Math.round((ahora - e.inicio) / 60000), fuente_voz: ctx.limpiarTexto(d.fuente_voz, 40),
      aviso: ctx.limpiarTexto(d.aviso, 300),
    };
    e.estado = 'listo'; e.fase = ''; e.avance = 1; e.avanceTotal = 1; e.terminado = ahora; e.modelo = d.modelo === true;
    borrarMuestras(e);          // las muestras no se guardan: queda solo el resultado
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'error') {
    const d = await cuerpoJSON(req);
    // Las muestras se quedan: el alumno puede agregar más y volver a enviarlas desde su enlace.
    e.estado = 'error'; e.fase = ''; e.error = ctx.limpiarTexto(d.error, 300) || 'No se pudo entrenar.'; e.terminado = 0;
    for (const n of e.archivos || []) try { fs.unlinkSync(path.join(carpeta(e), `${n}.m4a`)); } catch {}
    e.archivos = [];
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'soltar') { e.estado = 'en_cola'; e.fase = ''; e.avance = 0; e.avanceTotal = 0; e.tomado = 0; guardar(); return json(res, 200, { ok: true }); }
  json(res, 404, { error: 'No existe.' });
}

async function trabajoConv(req, res, e, partes, ahora) {
  const { json } = ctx;
  const c = conversiones(e).find((x) => x.n === Number(partes[2]));
  if (!c) return json(res, 404, { error: 'No existe.' });
  if (req.method === 'GET' && partes[3] === 'fuente') {
    if (c.fuenteBorrada) return json(res, 404, { error: 'Sin audio.' });
    return ctx.servirArchivo(res, carpeta(e), fuenteConv(c), 'no-store', req);
  }
  if (c.estado !== 'procesando') return json(res, 409, { error: 'Esa conversión ya no está en proceso.' });
  if (partes[3] === 'latido') {
    const d = await cuerpoJSON(req, 1024);
    c.tomado = ahora;
    if (d.avance >= 0 && d.avance <= 1) c.avance = Number(d.avance);
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'archivo') {
    let buf;
    try { buf = await ctx.leerCuerpo(req, MAX_RESULTADO); } catch { return json(res, 413, { error: 'grande' }); }
    if (buf.length < 1000 || buf.subarray(4, 8).toString() !== 'ftyp') return json(res, 400, { error: 'audio' });
    fs.writeFileSync(path.join(carpeta(e), `c${c.n}.m4a`), buf);
    c.archivo = true; c.tomado = ahora; guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'listo') {
    if (!c.archivo) return json(res, 409, { error: 'Falta el audio.' });
    const d = await cuerpoJSON(req, 4096);
    if (Number(d.dur) > 0) c.dur = Math.round(Math.min(MAX_CONV_SEG, Number(d.dur)) * 10) / 10;
    c.recortado = !!d.recortado || c.recortado;
    c.estado = 'listo'; c.avance = 1; c.terminado = ahora;
    borrarFuente(e, c);
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'error') {
    const d = await cuerpoJSON(req);
    c.estado = 'error'; c.error = ctx.limpiarTexto(d.error, 300) || 'No se pudo convertir ese audio.'; c.terminado = ahora;
    borrarFuente(e, c);
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'soltar') { c.estado = 'en_cola'; c.avance = 0; c.tomado = 0; guardar(); return json(res, 200, { ok: true }); }
  json(res, 404, { error: 'No existe.' });
}

async function trabajoPaquete(req, res, e, partes, ahora) {
  const { json } = ctx;
  const q = e.paquete;
  if (!q || q.estado !== 'procesando') return json(res, 409, { error: 'Esa descarga ya no está en proceso.' });
  const parte = path.join(carpeta(e), `${ZIP}.parte`);
  if (partes[2] === 'latido') {
    const d = await cuerpoJSON(req, 1024);
    q.tomado = ahora;
    if (d.avance >= 0 && d.avance <= 1) q.avance = Number(d.avance);
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[2] === 'parte') {   // ?i=<n>: en orden, empezando en 0; repetir la última se acepta (reintento)
    const i = Number(new URL(req.url, 'http://x').searchParams.get('i'));
    if (!Number.isInteger(i) || i < 0 || i > q.recibidas) return json(res, 409, { error: `espero la parte ${q.recibidas}` });
    let buf;
    try { buf = await ctx.leerCuerpo(req, PAQ_PARTE); } catch { return json(res, 413, { error: 'grande' }); }
    if (!buf.length) return json(res, 400, { error: 'vacía' });
    if (i === 0 && buf.subarray(0, 4).toString('latin1') !== 'PK\x03\x04') return json(res, 400, { error: 'zip' });
    fs.mkdirSync(carpeta(e), { recursive: true });
    if (i < q.recibidas) {   // reintento de la última: se descarta lo que se escribió de ella
      if (i !== q.recibidas - 1) return json(res, 409, { error: `espero la parte ${q.recibidas}` });
      fs.truncateSync(parte, q.bytes - q.ultima);
      q.bytes -= q.ultima; q.recibidas -= 1;
    }
    if (q.bytes + buf.length > PAQ_MAX) return json(res, 413, { error: 'grande' });
    if (i === 0) fs.writeFileSync(parte, buf); else fs.appendFileSync(parte, buf);
    q.bytes += buf.length; q.ultima = buf.length; q.recibidas += 1; q.tomado = ahora;
    guardar();
    return json(res, 200, { ok: true, recibidas: q.recibidas, bytes: q.bytes });
  }
  if (partes[2] === 'listo') {
    const d = await cuerpoJSON(req, 1024);
    if (Number(d.bytes) !== q.bytes || !fs.existsSync(parte)) return json(res, 409, { error: `llegaron ${q.bytes} bytes` });
    if (d.sha256) {
      const h = crypto.createHash('sha256');
      await new Promise((ok, mal) => fs.createReadStream(parte).on('data', (b) => h.update(b)).on('end', ok).on('error', mal));
      if (h.digest('hex') !== d.sha256) { borrarPaquete(e); e.paquete = { estado: 'en_cola', pedido: q.pedido, avance: 0 }; guardar(); return json(res, 409, { error: 'sha256' }); }
    }
    fs.renameSync(parte, path.join(carpeta(e), ZIP));
    e.paquete = { estado: 'listo', pedido: q.pedido, listo: ahora, bytes: q.bytes, avance: 1 };
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[2] === 'error') {
    const d = await cuerpoJSON(req);
    try { fs.unlinkSync(parte); } catch {}
    e.paquete = { estado: 'error', pedido: q.pedido, error: ctx.limpiarTexto(d.error, 300) || 'No se pudo preparar la descarga.' };
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[2] === 'soltar') {
    try { fs.unlinkSync(parte); } catch {}
    e.paquete = { estado: 'en_cola', pedido: q.pedido, avance: 0 }; guardar();
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'No existe.' });
}

async function trabajoTexto(req, res, e, partes, ahora) {
  const { json } = ctx;
  const t = textos(e).find((x) => x.n === Number(partes[2]));
  if (!t) return json(res, 404, { error: 'No existe.' });
  if (t.estado !== 'procesando') return json(res, 409, { error: 'Esa frase ya no está en proceso.' });
  if (partes[3] === 'latido') {
    const d = await cuerpoJSON(req, 1024);
    t.tomado = ahora;
    if (d.avance >= 0 && d.avance <= 1) t.avance = Number(d.avance);
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'archivo') {
    let buf;
    try { buf = await ctx.leerCuerpo(req, MAX_RESULTADO); } catch { return json(res, 413, { error: 'grande' }); }
    if (buf.length < 1000 || buf.subarray(4, 8).toString() !== 'ftyp') return json(res, 400, { error: 'audio' });
    fs.mkdirSync(carpeta(e), { recursive: true });
    fs.writeFileSync(path.join(carpeta(e), `t${t.n}.m4a`), buf);
    t.archivo = true; t.tomado = ahora; guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'listo') {
    if (!t.archivo) return json(res, 409, { error: 'Falta el audio.' });
    const d = await cuerpoJSON(req, 4096);
    if (Number(d.dur) > 0) t.dur = Math.round(Math.min(120, Number(d.dur)) * 10) / 10;
    t.estado = 'listo'; t.avance = 1; t.terminado = ahora;
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'error') {
    const d = await cuerpoJSON(req);
    t.estado = 'error'; t.error = ctx.limpiarTexto(d.error, 300) || 'No se pudo generar esa frase.'; t.terminado = ahora;
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[3] === 'soltar') { t.estado = 'en_cola'; t.avance = 0; t.tomado = 0; guardar(); return json(res, 200, { ok: true }); }
  json(res, 404, { error: 'No existe.' });
}

async function admin(req, res, partes) {
  const { json } = ctx;
  recuperarAbandonados();
  if (partes[0] === 'lista') {
    return json(res, 200, { pausado: estado.pausado, entrenador: { conectado: conectado(), visto: entrenadorVisto, info: entrenadorInfo },
      minutos_por_voz: minutosPorVoz(),
      entrenos: [...estado.entrenos].reverse().map((e) => ({ id: e.id, enlace: `entrena#t=${e.token}`, ...publico(e) })) });
  }
  if (partes[0] === 'pausa') {
    const d = await cuerpoJSON(req, 1024);
    estado.pausado = !!d.pausado; guardar();
    return json(res, 200, { pausado: estado.pausado });
  }
  const e = estado.entrenos.find((x) => x.id === partes[1]);
  if (!e) return json(res, 404, { error: 'No existe.' });
  if (partes[0] === 'publicar') {
    const d = await cuerpoJSON(req, 1024);
    if (!d.publica) { e.publica = null; guardar(); return json(res, 200, { publica: null }); }
    if (e.estado !== 'listo' || !e.modelo) return json(res, 409, { error: 'Solo se publica una voz lista y con su modelo guardado.' });
    const nombre = ctx.limpiarTexto(d.nombre || e.nombre, 40);
    const slug = String(d.slug || nombre).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
    if (!RE_SLUG.test(slug)) return json(res, 400, { error: 'Nombre no válido.' });
    if (estado.entrenos.some((x) => x !== e && x.publica && x.publica.slug === slug)) return json(res, 409, { error: 'Ya hay otra voz publicada con ese nombre.' });
    e.publica = { slug, nombre, desde: Date.now() };
    guardar();
    return json(res, 200, { publica: e.publica });
  }
  if (partes[0] === 'borrar') {
    if (e.estado === 'procesando') return json(res, 409, { error: 'Se está entrenando. Bórralo cuando termine.' });
    borrarTodo(e); guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[0] === 'reintentar') {
    if (e.estado !== 'error' || e.borradas || !e.muestras.length) return json(res, 409, { error: 'Solo se reintenta un entrenamiento con error y con muestras.' });
    e.estado = 'en_cola'; e.enviado = Date.now(); e.error = ''; guardar();
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'No existe.' });
}

export async function manejarEntrenos(req, res, url) {
  const p = url.pathname;
  if (req.method === 'GET' && p === '/api/entrenos-estado') {
    recuperarAbandonados();
    const actual = estado.entrenos.find((e) => e.estado === 'procesando');
    ctx.json(res, 200, { entrenador: { conectado: conectado(), pausado: estado.pausado }, cola: enCola().length,
      entrenando: actual ? { fase: actual.fase, avance: actual.avance } : null, minutos_por_voz: minutosPorVoz() });
    return true;
  }
  if (req.method === 'POST' && p === '/api/entrenos') { await crear(req, res); return true; }
  if (p === '/api/voces-publicas' || p.startsWith('/api/voces-publicas/')) { await vocesPublicas(req, res, url, p.slice(20).split('/')); return true; }
  const mt = req.method === 'GET' && p.match(/^\/archivos\/textos\/([A-Za-z0-9_-]{16})\.m4a$/);
  if (mt) {
    const e = estado.entrenos.find((x) => (x.textos || []).some((t) => t.clave === mt[1] && t.estado === 'listo'));
    const t = e && e.textos.find((x) => x.clave === mt[1]);
    if (!t) { res.writeHead(404); res.end(); return true; }
    ctx.servirArchivo(res, carpeta(e), `t${t.n}.m4a`, 'private, max-age=86400', req);
    return true;
  }
  if (p.startsWith('/api/entrenos/')) { await alumno(req, res, url, p.slice(14).split('/')); return true; }
  if (p.startsWith('/api/entrenador/')) { await entrenador(req, res, p.slice(16).split('/')); return true; }
  if (req.method === 'POST' && p.startsWith('/api/admin/entrenos/')) {
    if (!ctx.CLAVE_ADMIN || !ctx.iguales(ctx.portador(req), ctx.CLAVE_ADMIN)) { ctx.json(res, 401, { error: 'clave' }); return true; }
    await admin(req, res, p.slice(20).split('/'));
    return true;
  }
  const mz = req.method === 'GET' && p.match(/^\/archivos\/entrenos\/([A-Za-z0-9_-]{24})\/mi-voz\.zip$/);
  if (mz) {
    const e = porToken(mz[1]);
    if (!e || !e.paquete || e.paquete.estado !== 'listo') { res.writeHead(404); res.end(); return true; }
    const nombre = `mi-voz-${e.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'alumno'}.zip`;
    ctx.servirArchivo(res, carpeta(e), ZIP, 'private, no-store', req, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${nombre}"` });
    return true;
  }
  const ma = req.method === 'GET' && p.match(/^\/archivos\/entrenos\/([A-Za-z0-9_-]{24})\/(antes|despues|fuente|tuya|c\d{1,4})\.m4a$/);
  if (ma) {
    const e = porToken(ma[1]);
    const ok = e && (ma[2].startsWith('c') ? conversiones(e).some((c) => `c${c.n}` === ma[2] && c.estado === 'listo') : (e.archivos || []).includes(ma[2]));
    if (!ok) { res.writeHead(404); res.end(); return true; }
    ctx.servirArchivo(res, carpeta(e), `${ma[2]}.m4a`, 'private, max-age=86400', req);
    return true;
  }
  return false;
}
