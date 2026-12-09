// Cola de personajes · Taller de personajes, sesiones 2 y 3 (08-12-2026).
// Los alumnos suben el moodboard de la sesión 1 (o un dibujo) y piden su personaje o una variación; el trabajador que corre en la laptop del
// instructor (trabajador.py, Stable Diffusion 1.5 img2img local) toma cada encargo, lo genera y devuelve la imagen.
// Node sin dependencias. Datos en COLA_DATOS (encargos.json + entradas/ + salidas/).
//   COLA_CLAVE_TRABAJADOR  clave del trabajador (Authorization: Bearer …)
//   COLA_CLAVE             clave del instructor (ocultar, pausar)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(RAIZ, 'web');
const DATOS = process.env.COLA_DATOS || path.join(RAIZ, 'datos');
const PUERTO = Number(process.env.PORT || 18831);
const CLAVE_TRAB = process.env.COLA_CLAVE_TRABAJADOR || '';
const CLAVE_ADMIN = process.env.COLA_CLAVE || '';
const MAX_IMAGEN = 5 * 1024 * 1024;       // hoja del alumno, ya decodificada
const MAX_SALIDA = 8 * 1024 * 1024;       // PNG que devuelve el trabajador
const ABANDONO_MS = 4 * 60 * 1000;        // un encargo «procesando» más de esto vuelve a la cola
const ABIERTOS_POR_ALUMNO = 3;
const TOTAL_POR_ALUMNO = 15;
const ANIMACIONES_POR_ALUMNO = 8;

export const TIPOS = {
  moodboard: 'Crear el personaje desde tu moodboard',
  estilo: 'Cambiar el estilo de dibujo',
  ropa: 'Cambiar la ropa',
  color: 'Cambiar los colores',
  escena: 'Ponerlo en un lugar',
  animar: 'Animar una versión lista',
  tablero: 'Generar un moodboard desde un texto',
};
// Animación con títere de recortes (animacion/titere.py en la laptop): sin modelo de video, segundos por clip.
export const MOVIMIENTOS = { caminar: 'Camina', correr: 'Corre', saltar: 'Salta', saludar: 'Saluda', hablar: 'Habla',
  poses: 'Hoja de poses', lado: 'Corre de lado', frente: 'Corre de frente' };
// Con Stable Diffusion (60–100 s cada uno): hoja de poses y ciclos de 6 cuadros. Se racionan.
const CON_IA = new Set(['poses', 'caminar', 'correr', 'saltar', 'saludar']);
const CON_IA_POR_ALUMNO = 4;
export const VOCES = ['serena', 'vivian', 'uncle_fu', 'ryan'];
const MAX_FRASE = 120;
// Piezas del collage del paso 1 (moodboard.py): la corrección rehace una sola, con la misma semilla.
export const PIEZAS = { mundo: 'Mundo', personaje: 'Habitantes', objetos: 'Objetos', material: 'Patrón', luz: 'Luz y color', forma: 'Stickers' };
const ANALISIS_POR_ALUMNO = 30;
const ANALISIS_VIDA_MS = 10 * 60_000;
export const ESTILOS = ['anime', 'comic', 'acuarela', 'pixel', 'plastilina', 'neon', 'libro'];
export const CAMBIOS = { poco: 0.45, medio: 0.6, mucho: 0.75 };

// Palabras que no se aceptan en el pedido (contenido del taller: sin sexual, sin terror ni violencia).
const VETADAS = /\b(desnud\w*|sexy|sensual|bikini|lencer\w*|nsfw|porn\w*|er[oó]tic\w*|sangr\w*|gore|cad[aá]ver\w*|zombi\w*|terror\w*|demon\w*|diab[oó]lic\w*|arma\w*|pistola\w*|cuchill\w*|cerdo\w*|chancho\w*)\b/i;

fs.mkdirSync(path.join(DATOS, 'entradas'), { recursive: true });
fs.mkdirSync(path.join(DATOS, 'salidas'), { recursive: true });
const ARCHIVO = path.join(DATOS, 'encargos.json');
let estado = { encargos: [], pausado: false };
try { estado = { ...estado, ...JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')) }; } catch {}
let trabajadorVisto = 0;
let trabajadorInfo = '';
// Análisis de una corrección: en memoria (no hace falta sobrevivir a un reinicio) y con prioridad en la laptop.
const analisis = new Map();
const analisisPorAlumno = new Map();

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
  const s = JSON.stringify(cuerpo);
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(s);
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

function limpiarTexto(s, max) {
  return String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function limpiarTraza(pasos) {
  if (!Array.isArray(pasos)) return [];
  return pasos.slice(0, 16).map((x) => {
    const det = {};
    if (x && typeof x.det === 'object' && x.det) {
      for (const [k, v] of Object.entries(x.det).slice(0, 14)) {
        const kk = limpiarTexto(k, 30);
        det[kk] = limpiarTexto(v, /prompt|negativo|antes/.test(kk) ? 900 : 420);   // los prompts se muestran enteros
      }
    }
    const seg = Number(x?.seg);
    return { paso: limpiarTexto(x?.paso, 60), seg: Number.isFinite(seg) && seg >= 0 ? Math.round(seg * 100) / 100 : 0, det };
  }).filter((x) => x.paso);
}

function recuperarAbandonados(ahora) {
  let cambio = false;
  for (const e of estado.encargos) {
    if (e.estado === 'procesando' && ahora - e.tomado > ABANDONO_MS) {
      e.estado = 'en_cola'; e.tomado = 0; cambio = true;
    }
  }
  if (cambio) guardar();
}

// La laptop no pregunta por pedidos mientras genera (30–60 s): un pedido «procesando» reciente también cuenta como
// señal de vida. Si la laptop muere a mitad, el pedido vuelve a la cola a los 4 min y el indicador pasa a desconectada.
function estadoTrabajador(ahora = Date.now()) {
  const trabajando = estado.encargos.some((e) => e.estado === 'procesando' && ahora - e.tomado < ABANDONO_MS);
  return { activo: trabajando || ahora - trabajadorVisto < 20_000, trabajando };
}

function posiciones() {
  const pos = new Map();
  let i = 0;
  for (const e of estado.encargos) if (e.estado === 'en_cola') pos.set(e.id, ++i);
  return pos;
}

function publico(e, pos) {
  return {
    id: e.id, clase: e.clase, nombre: e.nombre, tipo: e.tipo, estilo: e.estilo, cambio: e.cambio,
    detalle: e.detalle, estado: e.estado, nota: e.nota || '', posicion: pos.get(e.id) || 0,
    creado: e.creado, listo: e.listo || 0, segundos: e.segundos || 0, semilla: e.semilla ?? null,
    entrada: e.ext ? `archivos/entradas/${e.id}.${e.ext}` : '',
    // ?v= cambia si la laptop la rehace (reintentar): la caché de 1 día del navegador no muestra la versión vieja
    salida: e.estado === 'listo' ? `archivos/salidas/${e.id}.${e.salidaExt || 'png'}?v=${e.listo || 0}` : '',
    ...(e.estado === 'procesando' && e.progreso ? { progreso: { fase: e.progreso.fase, hecho: e.progreso.hecho, total: e.progreso.total } } : {}),
    ...(e.retoque ? { retoque: e.retoque, base: e.base } : {}),
    ...(e.tipo === 'tablero' && e.base ? { base: e.base, pieza: e.pieza, correccion: e.correccion || '', intensidad: e.intensidad || 'rehacer' } : {}),
    ...(e.tipo === 'animar' ? { movimiento: e.movimiento, punto: e.punto, frase: e.frase || '', voz: e.voz || '', origen: e.origen,
      detalleOrigen: e.detalleOrigen || '', hoja: e.hoja ? `archivos/salidas/${e.id}-hoja.png?v=${e.listo || 0}` : '' } : {}),
  };
}

// Detecta el tipo real por la firma de los bytes, no por lo que diga el navegador.
function tipoImagen(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}
const esMP4 = (buf) => buf.length > 12 && buf.toString('ascii', 4, 8) === 'ftyp';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.mp4': 'video/mp4' };

// Con soporte de Range: Safari (iPhone) no reproduce un <video> si el servidor no responde 206 por trozos.
function servirArchivo(res, base, rel, cache, req) {
  const p = path.normalize(path.join(base, rel));
  if (!p.startsWith(base + path.sep)) { res.writeHead(404); res.end(); return; }
  fs.stat(p, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end(); return; }
    const cab = { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' };
    const r = /^bytes=(\d*)-(\d*)$/.exec(req?.headers.range || '');
    if (r && (r[1] || r[2])) {
      let ini = r[1] ? Number(r[1]) : st.size - Number(r[2]);
      let fin = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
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

// Límite por IP para crear encargos: 40 por hora (un aula entera puede salir por la misma IP).
const porIP = new Map();
function permitidoIP(ip, ahora) {
  const v = (porIP.get(ip) || []).filter((t) => ahora - t < 3600_000);
  if (v.length >= 40) { porIP.set(ip, v); return false; }
  v.push(ahora); porIP.set(ip, v); return true;
}

// Límites comunes: pedidos abiertos (de cualquier tipo), tope de la clase y límite por IP.
function topes(req, cliente, clase, hechos, maximo, ahora) {
  const abiertos = estado.encargos.filter((e) => e.cliente === cliente && e.clase === clase &&
    (e.estado === 'en_cola' || e.estado === 'procesando')).length;
  if (abiertos >= ABIERTOS_POR_ALUMNO) return `Ya tienes ${ABIERTOS_POR_ALUMNO} pedidos esperando. Espera a que salga uno.`;
  if (hechos >= maximo) return `Llegaste al tope de ${maximo} en esta clase.`;
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
  if (!permitidoIP(ip, ahora)) return 'Demasiados pedidos desde tu red. Espera unos minutos.';
  return '';
}

// Anima una versión que ya salió, sin subir imagen (se copia la salida como entrada): una propia o una de la galería
// de la clase (lista y no oculta por el instructor). Los topes cuentan para quien pide la animación.
function crearAnimacion(req, res, datos, { clase, nombre, cliente }) {
  const origen = estado.encargos.find((e) => e.id === String(datos.origen || '') &&
    (e.cliente === cliente || (!e.oculto && e.clase === clase)));
  if (!origen || origen.estado !== 'listo' || origen.tipo === 'animar' || origen.tipo === 'tablero') return json(res, 400, { error: 'Elige una de tus versiones listas.' });
  const movimiento = String(datos.movimiento || '');
  if (!MOVIMIENTOS[movimiento]) return json(res, 400, { error: 'Elige cómo se mueve.' });
  const x = Number(datos.punto?.x), y = Number(datos.punto?.y);
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return json(res, 400, { error: movimiento === 'hablar' ? 'Toca la boca de tu personaje.' : 'Toca a tu personaje.' });
  const frase = movimiento === 'hablar' ? limpiarTexto(datos.frase, MAX_FRASE) : '';
  const voz = movimiento === 'hablar' ? String(datos.voz || 'serena') : '';
  if (movimiento === 'hablar' && frase.length < 2) return json(res, 400, { error: 'Escribe qué dice tu personaje.' });
  if (voz && !VOCES.includes(voz)) return json(res, 400, { error: 'Elige una voz.' });
  if (VETADAS.test(frase) || VETADAS.test(nombre)) return json(res, 400, { error: 'Esa frase no va en este taller. Prueba con otra.' });
  const ahora = Date.now();
  const anims = estado.encargos.filter((e) => e.cliente === cliente && e.clase === origen.clase && e.tipo === 'animar');
  if (CON_IA.has(movimiento) && anims.filter((e) => CON_IA.has(e.movimiento)).length >= CON_IA_POR_ALUMNO)
    return json(res, 429, { error: `Llegaste al tope de ${CON_IA_POR_ALUMNO} animaciones con IA (ciclos y hojas de poses) en esta clase.` });
  const tope = topes(req, cliente, origen.clase, anims.length, ANIMACIONES_POR_ALUMNO, ahora);
  if (tope) return json(res, 429, { error: tope.replace('en esta clase', 'animaciones en esta clase') });
  const id = crypto.randomBytes(9).toString('base64url');
  fs.copyFileSync(path.join(DATOS, 'salidas', `${origen.id}.png`), path.join(DATOS, 'entradas', `${id}.png`));
  const e = { id, clase: origen.clase, nombre, cliente, tipo: 'animar', estilo: origen.estilo, cambio: '', detalle: MOVIMIENTOS[movimiento],
    ext: 'png', movimiento, detalleOrigen: origen.detalle || '', punto: { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }, frase, voz, origen: origen.id,
    estado: 'en_cola', creado: ahora, tomado: 0 };
  estado.encargos.push(e);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

// Retoque por instrucción («quítale el sombrero», «capa violeta») de un personaje o una hoja de poses ya listos.
// La laptop edita la imagen con FLUX.2 klein: conserva el diseño y cambia sólo lo pedido. Sale como versión nueva.
function crearRetoque(req, res, datos, { nombre, cliente }) {
  const base = estado.encargos.find((e) => e.id === String(datos.base || '') && e.cliente === cliente && e.estado === 'listo');
  const esHoja = !!base && base.tipo === 'animar' && base.movimiento === 'poses';
  if (!base || base.tipo === 'tablero' || (base.tipo === 'animar' && !esHoja) || (base.salidaExt || 'png') !== 'png')
    return json(res, 400, { error: 'Elige uno de tus personajes o una hoja de poses lista.' });
  const texto = limpiarTexto(datos.texto, 160);
  if (texto.length < 3) return json(res, 400, { error: 'Cuenta qué quieres cambiar.' });
  if (VETADAS.test(texto) || VETADAS.test(nombre)) return json(res, 400, { error: 'Ese pedido no va en este taller. Prueba con otra idea.' });
  const ahora = Date.now();
  const mios = estado.encargos.filter((e) => e.cliente === cliente && e.clase === base.clase);
  const tope = esHoja
    ? topes(req, cliente, base.clase, mios.filter((e) => e.tipo === 'animar').length, ANIMACIONES_POR_ALUMNO, ahora)
    : topes(req, cliente, base.clase, mios.filter((e) => e.tipo !== 'animar').length, TOTAL_POR_ALUMNO, ahora);
  if (tope) return json(res, 429, { error: tope });
  const id = crypto.randomBytes(9).toString('base64url');
  fs.copyFileSync(path.join(DATOS, 'salidas', `${base.id}.png`), path.join(DATOS, 'entradas', `${id}.png`));
  const comun = { id, clase: base.clase, nombre, cliente, estilo: base.estilo, ext: 'png', retoque: texto, base: base.id,
    estado: 'en_cola', creado: ahora, tomado: 0 };
  const e = esHoja
    ? { ...comun, tipo: 'animar', cambio: '', detalle: MOVIMIENTOS.poses, movimiento: 'poses', detalleOrigen: base.detalleOrigen || '',
        punto: base.punto, frase: '', voz: '', origen: base.origen }
    : { ...comun, tipo: base.tipo, cambio: base.cambio, detalle: base.detalle };
  estado.encargos.push(e);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

// Paso 1 del asistente: el moodboard se genera desde un texto (sin subir imagen).
function crearTablero(req, res, datos, { clase, nombre, cliente }) {
  if (datos.analisis) return crearCorreccion(req, res, datos, { clase, nombre, cliente });
  const detalle = limpiarTexto(datos.detalle, 160);
  if (detalle.length < 3) return json(res, 400, { error: 'Cuenta de qué trata tu mundo: lugar, colores, texturas, objetos.' });
  if (VETADAS.test(detalle) || VETADAS.test(nombre)) return json(res, 400, { error: 'Ese pedido no va en este taller. Prueba con otra idea.' });
  const ahora = Date.now();
  const hechos = estado.encargos.filter((e) => e.cliente === cliente && e.clase === clase && e.tipo !== 'animar').length;
  const tope = topes(req, cliente, clase, hechos, TOTAL_POR_ALUMNO, ahora);
  if (tope) return json(res, 429, { error: tope });
  const id = crypto.randomBytes(9).toString('base64url');
  const e = { id, clase, nombre, cliente, tipo: 'tablero', estilo: '', cambio: '', detalle, ext: '', estado: 'en_cola', creado: ahora, tomado: 0 };
  estado.encargos.push(e);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

// Corrige UNA pieza de un moodboard ya listo, con el prompt que el alumno vio en el análisis (guardado aquí, no el
// que mande el navegador) y la misma semilla. Las otras cinco piezas se reutilizan tal cual.
function crearCorreccion(req, res, datos, { clase, nombre, cliente }) {
  const a = analisis.get(String(datos.analisis || ''));
  if (!a || a.cliente !== cliente || a.estado !== 'listo') return json(res, 400, { error: 'Analiza la corrección antes de enviarla.' });
  const base = estado.encargos.find((e) => e.id === a.base && e.cliente === cliente && e.tipo === 'tablero' && e.estado === 'listo');
  if (!base) return json(res, 400, { error: 'Elige uno de tus moodboards listos.' });
  const ahora = Date.now();
  const hechos = estado.encargos.filter((e) => e.cliente === cliente && e.clase === base.clase && e.tipo !== 'animar').length;
  const tope = topes(req, cliente, base.clase, hechos, TOTAL_POR_ALUMNO, ahora);
  if (tope) return json(res, 429, { error: tope });
  const intensidad = ['retoque', 'medio', 'rehacer'].includes(datos.intensidad) ? datos.intensidad : 'medio';
  const id = crypto.randomBytes(9).toString('base64url');
  const r = a.resultado;
  const e = { id, clase: base.clase, nombre, cliente, tipo: 'tablero', estilo: '', cambio: '', detalle: base.detalle, ext: '',
    base: base.id, pieza: r.pieza, correccion: a.texto, promptPieza: r.prompt, negativoPieza: r.negativo,
    intensidad, agregarPieza: r.agregar || '', evitarPieza: r.negativoExtra || '',
    estado: 'en_cola', creado: ahora, tomado: 0 };
  estado.encargos.push(e);
  analisis.delete(a.id);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

// El alumno dice qué no le gusta; la laptop (Qwen local) elige la pieza y propone el prompt nuevo. Se consulta con GET.
async function crearAnalisis(req, res) {
  let d;
  try { d = JSON.parse((await leerCuerpo(req, 4096)).toString('utf8')); } catch { return json(res, 400, { error: 'Pedido inválido.' }); }
  const cliente = limpiarTexto(d.cliente, 40).replace(/[^a-zA-Z0-9-]/g, '');
  const texto = limpiarTexto(d.texto, 160);
  const pieza = d.pieza ? String(d.pieza) : '';
  const base = estado.encargos.find((e) => e.id === String(d.base || '') && e.cliente === cliente && e.tipo === 'tablero' && e.estado === 'listo');
  if (cliente.length < 8 || !base) return json(res, 400, { error: 'Elige uno de tus moodboards listos.' });
  if (pieza && !PIEZAS[pieza]) return json(res, 400, { error: 'Esa pieza no existe.' });
  if (texto.length < 3) return json(res, 400, { error: 'Cuenta qué quieres cambiar.' });
  if (VETADAS.test(texto)) return json(res, 400, { error: 'Ese pedido no va en este taller. Prueba con otra idea.' });
  const ahora = Date.now();
  for (const [k, v] of analisis) if (ahora - v.creado > ANALISIS_VIDA_MS) analisis.delete(k);
  const n = analisisPorAlumno.get(cliente) || 0;
  if (n >= ANALISIS_POR_ALUMNO) return json(res, 429, { error: `Llegaste al tope de ${ANALISIS_POR_ALUMNO} análisis.` });
  if ([...analisis.values()].some((v) => v.cliente === cliente && v.estado !== 'listo' && v.estado !== 'error'))
    return json(res, 429, { error: 'Ya hay un análisis tuyo en curso.' });
  analisisPorAlumno.set(cliente, n + 1);
  const id = crypto.randomBytes(9).toString('base64url');
  analisis.set(id, { id, cliente, base: base.id, pieza, texto, estado: 'en_cola', creado: ahora, resultado: null, nota: '' });
  json(res, 201, { id, estado: 'en_cola' });
}

function limpiarAnalisis(r, pedida) {
  const pieza = PIEZAS[pedida] ? pedida : PIEZAS[r?.pieza] ? r.pieza : '';
  if (!pieza) return null;
  const lista = (x) => (Array.isArray(x) ? x : []).slice(0, 8).map((t) => limpiarTexto(t, 80)).filter(Boolean);
  return { pieza, original: limpiarTexto(r.original, 700), prompt: limpiarTexto(r.prompt, 700), negativo: limpiarTexto(r.negativo, 500),
    agregar: limpiarTexto(r.agregar, 200), quitar: lista(r.quitar), negativoExtra: limpiarTexto(r.negativoExtra, 200),
    notas: lista(r.notas), explicacion: limpiarTexto(r.explicacion, 300), traduccion: limpiarTexto(r.traduccion, 200),
    semilla: Number.isFinite(Number(r.semilla)) ? Number(r.semilla) : null, motivo: limpiarTexto(r.motivo, 200) };
}

async function crear(req, res) {
  if (estado.pausado) return json(res, 503, { error: 'La cola está en pausa. El instructor la abrirá en un momento.' });
  let datos;
  try { datos = JSON.parse((await leerCuerpo(req, MAX_IMAGEN * 1.4 + 4096)).toString('utf8')); }
  catch (e) { return json(res, e.codigo || 400, { error: e.codigo === 413 ? 'La imagen pesa más de 5 MB.' : 'Pedido inválido.' }); }
  const clase = limpiarTexto(datos.clase || 'tpe-02', 20).toLowerCase().replace(/[^a-z0-9-]/g, '') || 'tpe-02';
  const nombre = limpiarTexto(datos.nombre, 40);
  const cliente = limpiarTexto(datos.cliente, 40).replace(/[^a-zA-Z0-9-]/g, '');
  const tipo = String(datos.tipo || '');
  const estilo = String(datos.estilo || '');
  const cambio = String(datos.cambio || 'medio');
  const detalle = limpiarTexto(datos.detalle, 160);
  if (!nombre) return json(res, 400, { error: 'Escribe tu nombre.' });
  if (cliente.length < 8) return json(res, 400, { error: 'Recarga la página e inténtalo otra vez.' });
  if (tipo === 'animar') return crearAnimacion(req, res, datos, { clase, nombre, cliente });
  if (tipo === 'tablero') return crearTablero(req, res, datos, { clase, nombre, cliente });
  if (tipo === 'retoque') return crearRetoque(req, res, datos, { clase, nombre, cliente });
  if (!TIPOS[tipo]) return json(res, 400, { error: 'Elige qué quieres cambiar.' });
  if (!ESTILOS.includes(estilo)) return json(res, 400, { error: 'Elige un estilo.' });
  if (!CAMBIOS[cambio]) return json(res, 400, { error: 'Elige cuánto cambia.' });
  if (tipo === 'moodboard' && detalle.length < 3) return json(res, 400, { error: 'Describe a tu personaje en una frase.' });
  if (VETADAS.test(detalle) || VETADAS.test(nombre)) return json(res, 400, { error: 'Ese pedido no va en este taller. Prueba con otra idea.' });
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(datos.imagen || ''));
  if (!m) return json(res, 400, { error: 'Sube tu hoja como PNG, JPG o WEBP.' });
  const buf = Buffer.from(m[2], 'base64');
  const ext = tipoImagen(buf);
  if (!ext) return json(res, 400, { error: 'El archivo no es una imagen PNG, JPG o WEBP.' });
  if (buf.length > MAX_IMAGEN) return json(res, 413, { error: 'La imagen pesa más de 5 MB.' });
  const ahora = Date.now();
  const mios = estado.encargos.filter((e) => e.cliente === cliente && e.clase === clase && e.tipo !== 'animar');
  const tope = topes(req, cliente, clase, mios.length, TOTAL_POR_ALUMNO, ahora);
  if (tope) return json(res, 429, { error: tope });
  const id = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(path.join(DATOS, 'entradas', `${id}.${ext}`), buf);
  const e = { id, clase, nombre, cliente, tipo, estilo, cambio, detalle, ext, estado: 'en_cola', creado: ahora, tomado: 0 };
  estado.encargos.push(e);
  guardar();
  json(res, 201, publico(e, posiciones()));
}

function listar(req, res, url) {
  recuperarAbandonados(Date.now());
  const clase = (url.searchParams.get('clase') || 'tpe-02').toLowerCase();
  const pos = posiciones();
  const lista = estado.encargos.filter((e) => e.clase === clase && !e.oculto).slice(-300).map((e) => publico(e, pos));
  json(res, 200, {
    encargos: lista,
    cola: [...pos.keys()].length,
    pausado: estado.pausado,
    trabajador: { ...estadoTrabajador(), info: trabajadorInfo },
  });
}

async function trabajador(req, res, partes) {
  if (!CLAVE_TRAB || !iguales(portador(req), CLAVE_TRAB)) return json(res, 401, { error: 'clave' });
  const ahora = Date.now();
  trabajadorVisto = ahora;
  if (partes[0] === 'tomar') {
    trabajadorInfo = limpiarTexto(req.headers['x-trabajador'], 80);
    recuperarAbandonados(ahora);
    if (estado.pausado) return json(res, 200, { encargo: null });
    const a = [...analisis.values()].find((x) => x.estado === 'en_cola' || (x.estado === 'procesando' && ahora - x.tomado > 60_000));
    if (a) {   // los análisis tardan menos de un segundo: pasan antes que las imágenes
      a.estado = 'procesando'; a.tomado = ahora;
      return json(res, 200, { encargo: null, analisis: { id: a.id, base: a.base, pieza: a.pieza, texto: a.texto } });
    }
    const e = estado.encargos.find((x) => x.estado === 'en_cola' && !x.oculto);
    if (!e) return json(res, 200, { encargo: null });
    e.estado = 'procesando'; e.tomado = ahora; guardar();
    return json(res, 200, { encargo: { ...publico(e, new Map()), cliente: undefined,
      ...(e.base ? { prompt: e.promptPieza, negativo: e.negativoPieza, agregar: e.agregarPieza || '', evitar: e.evitarPieza || '' } : {}) } });
  }
  if (partes[0] === 'analisis') {
    const a = analisis.get(partes[1] || '');
    if (!a) return json(res, 404, { error: 'no existe' });
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 16_384)).toString('utf8')); } catch { return json(res, 400, { error: 'json' }); }
    const r = d.error ? null : limpiarAnalisis(d, a.pieza);
    if (!r) { a.estado = 'error'; a.nota = limpiarTexto(d.error, 200) || 'No se pudo analizar.'; return json(res, 200, { ok: true }); }
    a.estado = 'listo'; a.resultado = r;
    return json(res, 200, { ok: true });
  }
  const e = estado.encargos.find((x) => x.id === partes[0]);
  if (!e) return json(res, 404, { error: 'no existe' });
  if (partes[1] === 'listo') {
    let buf;
    try { buf = await leerCuerpo(req, MAX_SALIDA); } catch (err) { return json(res, err.codigo || 400, { error: 'cuerpo' }); }
    const video = e.tipo === 'animar' && e.movimiento !== 'poses';
    const ext = video ? (esMP4(buf) ? 'mp4' : '') : (tipoImagen(buf) === 'png' ? 'png' : '');
    if (!ext) return json(res, 400, { error: video ? 'se espera MP4' : 'se espera PNG' });
    fs.writeFileSync(path.join(DATOS, 'salidas', `${e.id}.${ext}`), buf);
    e.salidaExt = ext;
    const u = new URL(req.url, 'http://x');
    e.estado = 'listo'; e.listo = ahora; delete e.progreso;
    e.segundos = Number(u.searchParams.get('seg')) || 0;
    e.semilla = Number(u.searchParams.get('semilla')) || null;
    e.nota = '';
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'hoja') {   // la fila de cuadros de un ciclo, para descargarla como hoja de sprites
    let buf;
    try { buf = await leerCuerpo(req, MAX_SALIDA); } catch (err) { return json(res, err.codigo || 400, { error: 'cuerpo' }); }
    if (e.tipo !== 'animar' || tipoImagen(buf) !== 'png') return json(res, 400, { error: 'se espera PNG de un ciclo' });
    fs.writeFileSync(path.join(DATOS, 'salidas', `${e.id}-hoja.png`), buf);
    e.hoja = true; guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'progreso') {   // en qué va la laptop; además sirve de latido para que no vuelva a la cola
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 2048)).toString('utf8')); } catch { return json(res, 400, { error: 'json' }); }
    if (e.estado !== 'procesando') return json(res, 409, { error: 'no está en proceso' });
    const n = (v) => (Number.isInteger(v) && v >= 0 && v <= 10_000 ? v : null);
    e.progreso = { fase: limpiarTexto(d.fase, 80), hecho: n(d.hecho), total: n(d.total), t: ahora };
    e.tomado = ahora;
    return json(res, 200, { ok: true });
  }
  if (partes[1] === 'traza') {   // qué hizo la laptop, paso a paso: modelo, prompt, pesos, tiempos
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 32_768)).toString('utf8')); } catch { return json(res, 400, { error: 'json' }); }
    e.traza = limpiarTraza(d.pasos);
    guardar();
    return json(res, 200, { ok: true, pasos: e.traza.length });
  }
  if (partes[1] === 'error') {
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 4096)).toString('utf8')); } catch {}
    e.estado = 'error'; e.nota = limpiarTexto(d.nota, 200) || 'No se pudo generar.'; delete e.progreso; guardar();
    return json(res, 200, { ok: true });
  }
  json(res, 404, { error: 'ruta' });
}

async function admin(req, res, partes) {
  if (!CLAVE_ADMIN || !iguales(portador(req), CLAVE_ADMIN)) return json(res, 401, { error: 'Clave del instructor incorrecta.' });
  if (partes[0] === 'pausa') {
    let d = {};
    try { d = JSON.parse((await leerCuerpo(req, 1024)).toString('utf8')); } catch {}
    estado.pausado = !!d.pausado; guardar();
    return json(res, 200, { pausado: estado.pausado });
  }
  if (partes[0] === 'ocultar' && partes[1]) {
    const e = estado.encargos.find((x) => x.id === partes[1]);
    if (!e) return json(res, 404, { error: 'no existe' });
    e.oculto = true;
    if (e.estado === 'en_cola') e.estado = 'rechazado';
    guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[0] === 'reintentar' && partes[1]) {
    const e = estado.encargos.find((x) => x.id === partes[1]);
    if (!e) return json(res, 404, { error: 'no existe' });
    e.estado = 'en_cola'; e.tomado = 0; e.nota = ''; guardar();
    return json(res, 200, { ok: true });
  }
  if (partes[0] === 'comprobar') return json(res, 200, { ok: true });
  json(res, 404, { error: 'ruta' });
}

export const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return servirArchivo(res, WEB, 'index.html', 'no-cache');
    if (req.method === 'GET' && p.startsWith('/web/')) return servirArchivo(res, WEB, p.slice(5), 'no-cache');
    if (req.method === 'GET' && p.startsWith('/archivos/entradas/')) return servirArchivo(res, path.join(DATOS, 'entradas'), p.slice(19), 'private, max-age=86400', req);
    if (req.method === 'GET' && p.startsWith('/archivos/salidas/')) return servirArchivo(res, path.join(DATOS, 'salidas'), p.slice(18), 'private, max-age=86400', req);
    if (req.method === 'GET' && p === '/api/estado')
      return json(res, 200, { ok: true, pausado: estado.pausado, cola: posiciones().size, trabajador: estadoTrabajador().activo });
    if (req.method === 'GET' && p === '/api/encargos') return listar(req, res, url);
    const mt = req.method === 'GET' && p.match(/^\/api\/encargos\/([A-Za-z0-9_-]{6,20})\/traza$/);
    if (mt) {
      const e = estado.encargos.find((x) => x.id === mt[1] && !x.oculto);
      if (!e) return json(res, 404, { error: 'No existe.' });
      return json(res, 200, { id: e.id, tipo: e.tipo, estado: e.estado, creado: e.creado, tomado: e.tomado || 0, listo: e.listo || 0,
        segundos: e.segundos || 0, semilla: e.semilla ?? null, pasos: e.traza || [] });
    }
    if (req.method === 'POST' && p === '/api/encargos') return await crear(req, res);
    if (req.method === 'POST' && p === '/api/analisis') return await crearAnalisis(req, res);
    const ma = req.method === 'GET' && p.match(/^\/api\/analisis\/([A-Za-z0-9_-]{6,20})$/);
    if (ma) {
      const a = analisis.get(ma[1]);
      if (!a || a.cliente !== url.searchParams.get('cliente')) return json(res, 404, { error: 'No existe.' });
      return json(res, 200, { id: a.id, estado: a.estado, nota: a.nota, resultado: a.resultado });
    }
    if (req.method === 'POST' && p.startsWith('/api/trabajador/')) return await trabajador(req, res, p.slice(16).split('/'));
    if (req.method === 'POST' && p.startsWith('/api/admin/')) return await admin(req, res, p.slice(11).split('/'));
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('no encontrado');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: 'Error del servidor.' });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  servidor.listen(PUERTO, () => console.log(`cola-personajes en :${PUERTO} · datos ${DATOS}`));
}
