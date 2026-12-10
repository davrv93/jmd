// Trabajador de la cola de voz: corre en la laptop del instructor. Toma cada encargo de https://jmd-learn.online/cola-voz,
// lo genera con el Laboratorio de voz local (http://127.0.0.1:18820): «clonar» pasa por /api/referencia; «voces» y
// «describir» (texto a voz sin muestra) van directo a /api/generar. Devuelve el WAV. Node 18+ sin dependencias.
//   set -a; . ~/.cola-voz.env; set +a; node trabajador.mjs
// Variables: COLA_CLAVE_TRABAJADOR (obligatoria), COLA_URL, LAB_URL, COLA_CARPETA (copias locales de los audios).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const URL_COLA = (process.env.COLA_URL || 'https://jmd-learn.online/cola-voz').replace(/\/$/, '');
const LAB = (process.env.LAB_URL || 'http://127.0.0.1:18820').replace(/\/$/, '');
const CLAVE = process.env.COLA_CLAVE_TRABAJADOR || '';
const CARPETA = process.env.COLA_CARPETA || path.join(os.homedir(), 'Downloads', 'cola-voz');
if (!CLAVE) { console.error('Falta COLA_CLAVE_TRABAJADOR (set -a; . ~/.cola-voz.env; set +a).'); process.exit(1); }
fs.mkdirSync(CARPETA, { recursive: true });
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const hora = () => new Date().toLocaleTimeString('es-PE', { hour12: false });
const cab = { Authorization: `Bearer ${CLAVE}`, 'X-Trabajador': `${os.hostname()} · Laboratorio de voz` };

async function cola(ruta, cuerpo) {
  const r = await fetch(`${URL_COLA}/api/trabajador/${ruta}`, { method: 'POST', headers: { ...cab, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo || {}) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`cola ${ruta}: ${r.status} ${d.error || ''}`);
  return d;
}
async function lab(ruta, cuerpo) {
  for (let i = 0; i < 20; i++) {
    const r = await fetch(`${LAB}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
    if (r.status === 429) { await dormir(3000); continue; }
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(d.error || `Laboratorio ${r.status}`), { alumno: true }); }
    return r;
  }
  throw new Error('El laboratorio sigue ocupado.');
}

async function procesar(e) {
  const t0 = Date.now();
  const latido = setInterval(() => cola(`${e.id}/latido`).catch(() => {}), 30_000);
  try {
    const modo = e.modo || 'clonar';
    let g, refTexto = '';
    if (modo === 'voces') {
      g = await lab('/api/generar', { modo, idioma: e.idioma || 'es', texto: e.texto, voz: e.voz, estilo: e.estilo || '' });
    } else if (modo === 'describir') {
      g = await lab('/api/generar', { modo, idioma: e.idioma || 'es', texto: e.texto, descripcion: e.descripcion });
    } else {
      const r = await fetch(`${URL_COLA}/api/trabajador/${e.id}/entrada`, { headers: cab });
      if (!r.ok) throw new Error(`entrada ${r.status}`);
      const muestra = Buffer.from(await r.arrayBuffer());
      const ref = await (await lab('/api/referencia', { audio: muestra.toString('base64'), idioma: e.idioma || 'es' })).json();
      refTexto = (ref.texto || '').trim() || e.frase || '';
      g = await lab('/api/generar', { modo: 'clonar', idioma: e.idioma || 'es', texto: e.texto, referencia: ref.referencia, referencia_texto: refTexto });
    }
    const wav = Buffer.from(await g.arrayBuffer());
    const dur = Number(g.headers.get('x-duracion')) || 0;
    const nombre = `${new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16).replace(/[:T]/g, '-')}-${(e.nombre || 'alumno').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30)}-${e.id.slice(0, 6)}.wav`;
    fs.writeFileSync(path.join(CARPETA, nombre), wav);
    await cola(`${e.id}/listo`, { wav: wav.toString('base64'), dur, referencia: refTexto });
    console.log(`${hora()}  listo  ${e.nombre} [${modo}] · ${dur.toFixed(1)} s de audio en ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (x) {
    console.log(`${hora()}  error  ${e.nombre}: ${x.message}`);
    const msg = x.alumno ? x.message : (e.modo && e.modo !== 'clonar' ? 'No se pudo generar. Vuelve a pedirlo en un momento.' : 'No se pudo generar. Graba otra vez en un lugar más callado y vuelve a pedirlo.');
    await cola(`${e.id}/error`, { error: msg }).catch(() => {});
  } finally { clearInterval(latido); }
}

async function principal() {
  try { const r = await fetch(`${LAB}/api/estado`); const d = await r.json(); console.log(`Laboratorio de voz: ${d.motor} · clonar instalado: ${d.modelos?.clonar?.instalado}`); }
  catch { console.log(`No encuentro el Laboratorio de voz en ${LAB}. Ábrelo (iniciar.sh) y deja este trabajador corriendo.`); }
  console.log(`Cola de voz: ${URL_COLA} · copias en ${CARPETA} · Ctrl+C para salir`);
  let fallos = 0;
  for (;;) {
    try {
      const d = await cola('tomar');
      fallos = 0;
      if (d.encargo) { console.log(`${hora()}  toma   ${d.encargo.nombre} [${d.encargo.modo || 'clonar'}]: «${d.encargo.texto.slice(0, 60)}»`); await procesar(d.encargo); continue; }
    } catch (x) { if (++fallos % 10 === 1) console.log(`${hora()}  sin conexión con la cola (${x.message}); reintento…`); }
    await dormir(2000);
  }
}
principal();
