// Adaptador Messages API (compatible con Anthropic) para que DeepSeek Harness (dsh) del aula use la cola como proveedor.
//
//   dsh (aula) → relé del LMS (/api/v1/ia/anthropic, autentica al alumno) → /cola-claude/anthropic/v1/messages
//
// Cada mensaje que escribe el alumno en dsh es UN encargo: el instructor lo aprueba, Claude Code lo ejecuta en su laptop
// y el instructor lo audita y publica. Mientras tanto la respuesta va contando el avance (puesto en la cola, herramientas
// que usa Claude). Al publicarse, el texto llega como respuesta y cada archivo de texto se escribe en el proyecto del
// alumno con la propia herramienta «write» de dsh (en claude/<n>-<id>/, carpeta nueva por encargo: nada se pisa).
// Los turnos internos de dsh (título del chat, resúmenes) se contestan aquí mismo, sin encargo ni Claude.
//
// El relé manda: x-api-key = COLA_CLAVE_RELE (nunca la clave de DeepSeek), X-Cola-Sub y X-Cola-Alumno (URL-encoded).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { nuevoEncargo, encargoPorId, posiciones, estadoTrabajador, guardar, estado } from './servidor.mjs';

const CLAVE_RELE = () => process.env.COLA_CLAVE_RELE || '';
const URL_PUBLICA = () => (process.env.COLA_URL_PUBLICA || 'https://jmd-learn.online/cola-claude').replace(/\/$/, '');
const DATOS = () => process.env.COLA_DATOS || path.join(path.dirname(new URL(import.meta.url).pathname), 'datos');
const ESPERA_STREAM_MS = () => Number(process.env.COLA_ESPERA_STREAM_MS || 8 * 60 * 1000);
const ESPERA_JSON_MS = () => Number(process.env.COLA_ESPERA_JSON_MS || 4 * 60 * 1000);
const PING_MS = 15_000;
const MAX_TEXTO_ARCHIVO = 200 * 1024;
const TEXTO = /\.(html?|css|m?js|cjs|ts|tsx|jsx|json|md|txt|csv|py|sql|xml|svg|ya?ml|sh|go|php|java|env\.example)$/i;
const ABIERTOS = ['en_cola', 'procesando', 'revision'];

function iguales(a, b) {
  if (!a || !b) return false;
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}
function error(res, codigo, tipo, mensaje) {
  res.writeHead(codigo, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ type: 'error', error: { type: tipo, message: mensaje } }));
}
function leer(req, max) {
  return new Promise((ok, mal) => {
    const partes = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > max) { mal(new Error('grande')); req.destroy(); } else partes.push(c); });
    req.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    req.on('error', mal);
  });
}

// ── lectura de la conversación ──
const bloques = (c) => typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
// Texto que escribió el alumno: sin los recordatorios y contextos que dsh agrega entre etiquetas.
export function textoAlumno(c) {
  return bloques(c).filter((b) => b.type === 'text').map((b) => String(b.text || ''))
    .join('\n').replace(/<([a-z_-]+)(\s[^>]*)?>[\s\S]*?<\/\1>/gi, '').trim();
}
const resultadosNuestros = (c) => bloques(c).filter((b) => b.type === 'tool_result' && String(b.tool_use_id || '').startsWith('cola_'));

export function claveConversacion(sub, mensajes) {
  const primero = mensajes.find((m) => m.role === 'user');
  return sub + ':' + crypto.createHash('sha1').update(JSON.stringify(primero?.content ?? '')).digest('hex').slice(0, 20);
}
function conversacion(clave) {
  estado.conversaciones ||= {};
  return (estado.conversaciones[clave] ||= { ids: [], pendiente: '', creado: Date.now() });
}

// ── respuesta: SSE o JSON, con la misma secuencia de bloques ──
class Respuesta {
  constructor(res, { stream, modelo, entrada }) {
    Object.assign(this, { res, stream, modelo, entrada, bloques: [], i: -1, texto: '', salida: 0, cerrada: false });
    if (stream) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
      this.evento('message_start', { type: 'message_start', message: { id: 'msg_cola_' + crypto.randomBytes(8).toString('hex'), type: 'message',
        role: 'assistant', model: modelo, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: entrada, output_tokens: 1 } } });
      this.ping = setInterval(() => this.evento('ping', { type: 'ping' }), PING_MS);
      res.on('close', () => { this.cerrada = true; clearInterval(this.ping); });
    }
  }
  evento(tipo, datos) { if (!this.cerrada) this.res.write(`event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`); }
  escribir(t) {
    if (!t) return;
    this.salida += Math.ceil(t.length / 4);
    if (this.i < 0 || this.bloques[this.i].type !== 'text') {
      this.bloques.push({ type: 'text', text: '' }); this.i++;
      if (this.stream) this.evento('content_block_start', { type: 'content_block_start', index: this.i, content_block: { type: 'text', text: '' } });
    }
    this.bloques[this.i].text += t;
    if (this.stream) this.evento('content_block_delta', { type: 'content_block_delta', index: this.i, delta: { type: 'text_delta', text: t } });
  }
  cerrarBloque() {
    if (this.stream && this.i >= 0 && !this.bloques[this.i].cerrado) this.evento('content_block_stop', { type: 'content_block_stop', index: this.i });
    if (this.i >= 0) this.bloques[this.i].cerrado = true;
  }
  herramienta(id, name, input) {
    this.cerrarBloque();
    this.bloques.push({ type: 'tool_use', id, name, input }); this.i++;
    const j = JSON.stringify(input);
    this.salida += Math.ceil(j.length / 4);
    if (this.stream) {
      this.evento('content_block_start', { type: 'content_block_start', index: this.i, content_block: { type: 'tool_use', id, name, input: {} } });
      this.evento('content_block_delta', { type: 'content_block_delta', index: this.i, delta: { type: 'input_json_delta', partial_json: j } });
    }
  }
  terminar(stop) {
    this.cerrarBloque();
    clearInterval(this.ping);
    if (this.stream) {
      this.evento('message_delta', { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: this.salida } });
      this.evento('message_stop', { type: 'message_stop' });
      if (!this.cerrada) this.res.end();
      return;
    }
    const content = this.bloques.map(({ cerrado, ...b }) => b);
    this.res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    this.res.end(JSON.stringify({ id: 'msg_cola_' + crypto.randomBytes(8).toString('hex'), type: 'message', role: 'assistant', model: this.modelo,
      content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: this.entrada, output_tokens: this.salida } }));
  }
}

const MODELO_DE = (m) => /opus/i.test(m) ? 'opus' : /haiku|flash|chat/i.test(m) ? 'haiku' : 'sonnet';
const carpetaDe = (conv, e) => `claude/${String(conv.ids.indexOf(e.id) + 1).padStart(2, '0')}-${e.id}`;
const visor = (e) => `${URL_PUBLICA()}/archivos/${e.id}/`;

function estadoEnTexto(e) {
  if (e.estado === 'en_cola') {
    const pos = posiciones().get(e.id) || 0, t = estadoTrabajador();
    return `En la cola del instructor${pos ? ` · puesto ${pos}` : ''}${t.activo ? '' : ' · su laptop está desconectada'}`;
  }
  if (e.estado === 'procesando') return 'El instructor lo está ejecutando con Claude Code';
  if (e.estado === 'revision') return 'Claude terminó; el instructor está revisando el resultado';
  return '';
}

// Espera el encargo contando el avance. Devuelve el encargo al terminar o null si se acabó el tiempo / se cortó.
async function esperar(e, r, limite) {
  let ultimo = '', pasos = 0;
  const fin = Date.now() + limite;
  while (!r.cerrada && Date.now() < fin) {
    const x = encargoPorId(e.id);
    if (!x) return null;
    const t = estadoEnTexto(x);
    if (t && t !== ultimo) { r.escribir(`\n_${t}…_\n`); ultimo = t; }
    for (; pasos < (x.pasos || []).length; pasos++) r.escribir(`- \`${x.pasos[pasos].h}\` ${x.pasos[pasos].d}\n`);
    if (!ABIERTOS.includes(x.estado)) return x;
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  return null;
}

function archivosTexto(e) {
  const out = [], binarios = [];
  for (const a of e.resultado?.archivos || []) {
    const p = path.join(DATOS(), 'salidas', e.id, a.ruta);
    let buf; try { buf = fs.readFileSync(p); } catch { continue; }
    if (TEXTO.test(a.ruta) && buf.length <= MAX_TEXTO_ARCHIVO && !buf.includes(0)) out.push({ ruta: a.ruta, contenido: buf.toString('utf8') });
    else binarios.push(a.ruta);
  }
  return { out, binarios };
}

function cierre(e, conv) {
  const r = e.resultado || {};
  const partes = [`Listo. Los archivos quedaron en \`${carpetaDe(conv, e)}/\` y en el visor: ${visor(e)}`];
  if (e.nota) partes.push(`**Nota del instructor:** ${e.nota}`);
  if (r.acciones?.length) partes.push('**Próximas acciones** (escríbeme una para seguir):\n' + r.acciones.map((a) => `- ${a}`).join('\n'));
  return partes.join('\n\n');
}

// Turnos internos de dsh (título del chat, resumen para compactar): respuesta local, sin encargo.
function respuestaInterna(cuerpo) {
  const sistema = JSON.stringify(cuerpo.system || '').toLowerCase();
  const usuario = textoAlumno(cuerpo.messages?.at(-1)?.content);
  if (/title|título|titulo/.test(sistema) || /title|título/.test(usuario.slice(0, 200).toLowerCase())) {
    const prompts = (cuerpo.messages || []).filter((m) => m.role === 'user').map((m) => textoAlumno(m.content)).filter(Boolean);
    const base = (prompts[0] || usuario).replace(/\s+/g, ' ').split(' ').slice(0, 6).join(' ');
    return base || 'Encargo a Claude';
  }
  const prompts = (cuerpo.messages || []).filter((m) => m.role === 'user').map((m) => textoAlumno(m.content)).filter(Boolean);
  return 'Conversación con Claude Code en la laptop del instructor. Pedidos del alumno:\n' + prompts.map((p) => `- ${p.slice(0, 300)}`).join('\n');
}

export async function anthropic(req, res, ruta) {
  if (!CLAVE_RELE() || !iguales(String(req.headers['x-api-key'] || ''), CLAVE_RELE()))
    return error(res, 401, 'authentication_error', 'Esta ruta sólo la usa el relé del LMS.');
  if (req.method !== 'POST') return error(res, 404, 'not_found_error', 'ruta');
  let cuerpo;
  try { cuerpo = JSON.parse(await leer(req, 48 << 20)); } catch { return error(res, 400, 'invalid_request_error', 'JSON inválido'); }
  const mensajes = Array.isArray(cuerpo.messages) ? cuerpo.messages : [];
  const entrada = Math.ceil(JSON.stringify(cuerpo).length / 4);
  if (ruta === '/v1/messages/count_tokens') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ input_tokens: entrada }));
  }
  if (ruta !== '/v1/messages') return error(res, 404, 'not_found_error', 'La cola sólo atiende /v1/messages.');
  const sub = String(req.headers['x-cola-sub'] || '').replace(/[^\w.-]/g, '').slice(0, 64);
  let nombre = 'Alumno de dsh';
  try { nombre = decodeURIComponent(String(req.headers['x-cola-alumno'] || '')).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40) || nombre; } catch {}
  if (!sub) return error(res, 400, 'invalid_request_error', 'Falta el alumno (X-Cola-Sub).');
  const modelo = String(cuerpo.model || 'claude');
  const r = new Respuesta(res, { stream: !!cuerpo.stream, modelo, entrada });
  const ultimo = mensajes.at(-1) || {};
  const conv = conversacion(claveConversacion(sub, mensajes));

  // 1) dsh devuelve el resultado de nuestras escrituras: cerramos el turno con el resumen.
  const nuestros = ultimo.role === 'user' ? resultadosNuestros(ultimo.content) : [];
  if (nuestros.length) {
    const id = String(nuestros[0].tool_use_id).split('_').slice(2).join('_');   // cola_<n>_<id> (el id puede llevar «_»)
    const e = encargoPorId(id);
    const fallos = nuestros.filter((b) => b.is_error).length;
    r.escribir(e ? cierre(e, conv) : 'Listo.');
    if (fallos) r.escribir(`\n\n(${fallos} archivo${fallos > 1 ? 's' : ''} no se pudo escribir; descárgalo${fallos > 1 ? 's' : ''} del visor.)`);
    return r.terminar('end_turn');
  }
  // 2) Turno interno (sin herramientas): título o resumen, sin encargo.
  if (!Array.isArray(cuerpo.tools) || !cuerpo.tools.length) { r.escribir(respuestaInterna(cuerpo)); return r.terminar('end_turn'); }
  // Un tool_result que no es nuestro (no debería pasar: nunca pedimos otras herramientas) cierra el turno.
  if (ultimo.role !== 'user' || bloques(ultimo.content).some((b) => b.type === 'tool_result')) { r.escribir('Listo.'); return r.terminar('end_turn'); }

  // 3) Mensaje del alumno: si hay un encargo suyo sin terminar en esta conversación, se sigue esperando ese.
  // Si ya terminó mientras dsh no esperaba (se acabó el tiempo), se entrega ahora sin crear otro.
  let e = conv.pendiente && encargoPorId(conv.pendiente);
  if (e && ABIERTOS.includes(e.estado)) r.escribir('Sigo esperando tu encargo anterior.\n');
  else if (e) r.escribir('Tu encargo anterior ya salió:\n');
  else {
    const prompt = textoAlumno(ultimo.content);
    if (prompt.length < 4) { r.escribir('Escríbeme qué quieres que haga Claude Code: el instructor lo ejecuta en su laptop.'); return r.terminar('end_turn'); }
    const previo = [...conv.ids].reverse().map(encargoPorId).find((x) => x && x.estado === 'publicado');
    const hecho = nuevoEncargo({ nombre, cliente: 'dsh-' + crypto.createHash('sha1').update(sub).digest('hex').slice(0, 24),
      prompt: prompt.slice(0, 4000), modelo: MODELO_DE(modelo), sigue: previo?.id || '', origen: 'dsh' }, '');
    if (hecho.error) { r.escribir(`No pude encolar tu pedido: ${hecho.error}`); return r.terminar('end_turn'); }
    e = hecho.e;
    conv.ids.push(e.id); conv.pendiente = e.id; guardar();
    r.escribir(`Le pasé tu pedido a Claude Code en la laptop del instructor. Él lo revisa, lo ejecuta y lo audita antes de devolvértelo.${previo ? ' Continúa tu encargo anterior.' : ''}\n`);
  }

  const x = await esperar(e, r, cuerpo.stream ? ESPERA_STREAM_MS() : ESPERA_JSON_MS());
  if (r.cerrada) return;
  if (!x) {
    r.escribir('\nTu encargo sigue en curso. Escríbeme «sigue» en un rato y te traigo el resultado apenas el instructor lo publique.');
    return r.terminar('end_turn');
  }
  conv.pendiente = ''; guardar();
  if (x.estado !== 'publicado') {
    r.escribir(`\n**El instructor no lo ejecutó.**${x.nota ? ` Nota: ${x.nota}` : ''}\n\nMejora el pedido y escríbemelo otra vez.`);
    return r.terminar('end_turn');
  }
  const res2 = x.resultado || {};
  if (res2.promptEjecutado) r.escribir(`\n> El instructor ajustó tu pedido antes de ejecutarlo:\n> ${res2.promptEjecutado.replace(/\n/g, '\n> ')}\n`);
  r.escribir('\n' + (res2.texto || '') + '\n');
  const escribir = cuerpo.tools.find((t) => t.name === 'write');
  const { out, binarios } = archivosTexto(x);
  if (binarios.length) r.escribir(`\nArchivos que sólo están en el visor (${visor(x)}): ${binarios.join(', ')}\n`);
  if (!escribir || !out.length) { r.escribir('\n' + cierre(x, conv)); return r.terminar('end_turn'); }
  out.forEach((a, n) => r.herramienta(`cola_${n}_${x.id}`, 'write', { file_path: `${carpetaDe(conv, x)}/${a.ruta}`, content: a.contenido }));
  r.terminar('tool_use');
}
