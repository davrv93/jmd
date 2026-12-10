// Entrenador de voces: corre en la laptop del instructor, junto al trabajador de la cola de voz (o solo).
// Toma de https://jmd-learn.online/cola-voz cada «Entrena tu voz», baja las muestras, corre entrenar.py con el Python
// del modo Cantar (Seed-VC, ~50 min por voz) y sube el antes/después con la medida de parecido. Node 18+ sin dependencias.
// Cada modelo se queda comprimido (~185 MB) en COLA_CARPETA/modelos/<id> para que el alumno convierta otros audios a su
// voz (convertir.py, ~4 min por cada 30 s): eso va en una segunda cola que corre en paralelo, por la GPU.
//   set -a; . ~/.cola-voz.env; set +a; node entrenador.mjs
// Variables: COLA_CLAVE_TRABAJADOR (obligatoria), COLA_URL, CANTAR_PYTHON, ENTRENO_PASOS (300),
//   ENTRENO_HORARIO="21-7" (solo toma voces entre esas horas, para no frenar la laptop en clase; vacío = siempre),
//   CONVERSION_HORARIO (igual, para convertir audios; vacío = siempre), MODELOS_GB (6: tope de modelos guardados; al
//   pasarlo se borran los más antiguos), ENTRENO_GUARDAR=1 (además conserva la corrida completa en seed-vc/runs/, 785 MB c/u),
//   COLA_CARPETA (copias de los resultados y modelos).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const URL_COLA = (process.env.COLA_URL || 'https://jmd-learn.online/cola-voz').replace(/\/$/, '');
const CLAVE = process.env.COLA_CLAVE_TRABAJADOR || '';
const PYTHON = process.env.CANTAR_PYTHON || path.join(os.homedir(), 'Downloads/pandora/addons/laboratorio-voz/cantar/.venv/bin/python');
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(AQUI, 'entrenar.py');
const CONVERTIR = path.join(AQUI, 'convertir.py');
const BASE = process.env.COLA_CARPETA || path.join(os.homedir(), 'Downloads', 'cola-voz');
const CARPETA = path.join(BASE, 'entrenos');
const MODELOS = path.join(BASE, 'modelos');
const MODELOS_BYTES = Number(process.env.MODELOS_GB || 6) * 1024 ** 3;
const LIBRE_MIN = 3 * 1024 ** 3;   // con menos disco libre, se entrena sin guardar el modelo
const HORARIO = /^(\d{1,2})-(\d{1,2})$/.exec(process.env.ENTRENO_HORARIO || '');
const HORARIO_CONV = /^(\d{1,2})-(\d{1,2})$/.exec(process.env.CONVERSION_HORARIO || '');
if (!CLAVE) { console.error('Falta COLA_CLAVE_TRABAJADOR (set -a; . ~/.cola-voz.env; set +a).'); process.exit(1); }
if (!fs.existsSync(PYTHON)) { console.error(`No encuentro el Python del modo Cantar: ${PYTHON}`); process.exit(1); }
fs.mkdirSync(CARPETA, { recursive: true });
fs.mkdirSync(MODELOS, { recursive: true });
const dormir = (ms) => new Promise((ok) => setTimeout(ok, ms));
const hora = () => new Date().toLocaleTimeString('es-PE', { hour12: false });
const cab = { Authorization: `Bearer ${CLAVE}`, 'X-Trabajador': `${os.hostname()} · entrenador Seed-VC` };

async function cola(ruta, cuerpo, tipo = 'application/json') {
  const r = await fetch(`${URL_COLA}/api/entrenador/${ruta}`, { method: 'POST', headers: { ...cab, 'Content-Type': tipo },
    body: tipo === 'application/json' ? JSON.stringify(cuerpo || {}) : cuerpo });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`cola ${ruta}: ${r.status} ${d.error || ''}`);
  return d;
}
function enHorario(d = new Date(), hor = HORARIO) {
  if (!hor) return true;
  const [a, b] = [Number(hor[1]), Number(hor[2])], h = d.getHours();
  return a <= b ? h >= a && h < b : h >= a || h < b;
}

const tamano = (dir) => { try { return fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0); } catch { return 0; } };
const libre = () => { try { const s = fs.statfsSync(MODELOS); return s.bavail * s.bsize; } catch { return Infinity; } };
// Modelos guardados, del más viejo al más nuevo.
const modelosLocales = () => fs.readdirSync(MODELOS, { withFileTypes: true }).filter((d) => d.isDirectory())
  .map((d) => { const dir = path.join(MODELOS, d.name); return { id: d.name, dir, t: fs.statSync(dir).mtimeMs, bytes: tamano(dir) }; })
  .sort((a, b) => a.t - b.t);

// Corre un script de Python con el protocolo FASE/AVANCE/ERROR/FALLO/LISTO.
function correr(args, alLinea) {
  const env = { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH}` };
  return new Promise((ok) => {
    const py = spawn(PYTHON, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let resto = '', err = '', error = '', listo = '';
    py.stdout.on('data', (b) => {
      resto += b; const lineas = resto.split('\n'); resto = lineas.pop();
      for (const l of lineas) {
        let m;
        if ((m = /^(ERROR|FALLO) (.*)/.exec(l))) error = m[1] === 'ERROR' ? m[2] : '';
        else if ((m = /^LISTO ?(.*)/.exec(l))) listo = m[1];
        else alLinea(l);
      }
    });
    py.stderr.on('data', (b) => { err = (err + b).slice(-3000); });
    py.on('close', (codigo) => {
      if (codigo !== 0 && codigo !== 2) console.log(`${hora()}         ${path.basename(args[0])} ${codigo}: ${err.trim().split('\n').slice(-3).join(' | ')}`);
      ok({ codigo, error, listo });
    });
  });
}

// Deja los modelos bajo el tope de disco (borra los más viejos y avisa a la cola) y borra los de voces que ya no existen.
async function ordenarModelos({ conLista = false, guardar = '' } = {}) {
  let locales = modelosLocales();
  if (conLista) {
    const r = await fetch(`${URL_COLA}/api/entrenador/modelos`, { headers: cab }).catch(() => null);
    const d = r && r.ok ? await r.json().catch(() => null) : null;
    if (d && Array.isArray(d.ids) && (d.ids.length || locales.length <= 2)) {   // una lista vacía con muchos modelos: no me fío
      const vivos = new Set(d.ids);
      for (const m of locales) {
        if (!vivos.has(m.id) && m.id !== guardar && Date.now() - m.t > 3 * 3600e3) {
          fs.rmSync(m.dir, { recursive: true, force: true });
          console.log(`${hora()}  modelo ${m.id} borrado: esa voz ya no está en la cola`);
        }
      }
      locales = modelosLocales();
    }
  }
  let total = locales.reduce((s, m) => s + m.bytes, 0);
  for (const m of locales) {
    if (total <= MODELOS_BYTES) break;
    if (m.id === guardar) continue;
    fs.rmSync(m.dir, { recursive: true, force: true });
    total -= m.bytes;
    console.log(`${hora()}  modelo ${m.id} borrado por espacio (tope ${process.env.MODELOS_GB || 6} GB)`);
    await cola(`${m.id}/sin-modelo`).catch(() => {});
  }
}

async function procesar(e) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `entreno-${e.id}-`));
  const muestras = path.join(tmp, 'muestras');
  const salida = path.join(tmp, 'salida');
  const dirModelo = path.join(MODELOS, e.id);
  fs.rmSync(dirModelo, { recursive: true, force: true });
  fs.mkdirSync(muestras);
  let fase = 'preparando', avance = 0, ultimo = 0;
  const latir = (forzar) => {
    if (!forzar && Date.now() - ultimo < 15_000) return;
    ultimo = Date.now();
    cola(`${e.id}/latido`, { fase, avance }).catch(() => {});
  };
  const latido = setInterval(() => latir(true), 30_000);
  try {
    for (const m of e.muestras) {
      const r = await fetch(`${URL_COLA}/api/entrenador/${e.id}/muestra/${m.n}`, { headers: cab });
      if (!r.ok) throw new Error(`muestra ${m.n}: ${r.status}`);
      fs.writeFileSync(path.join(muestras, `m${String(m.n).padStart(2, '0')}.${m.ext}`), Buffer.from(await r.arrayBuffer()));
    }
    const args = [SCRIPT, '--muestras', muestras, '--salida', salida, '--nombre', `alumno-${e.id}`];
    if (process.env.ENTRENO_GUARDAR === '1') args.push('--guardar');
    if (libre() > LIBRE_MIN) args.push('--modelo', dirModelo);
    else console.log(`${hora()}         poco disco libre: entreno sin guardar el modelo`);
    const { codigo, error } = await correr(args, (l) => {
      let m;
      if ((m = /^FASE (\w+)/.exec(l))) { fase = m[1]; avance = 0; console.log(`${hora()}         ${e.nombre}: ${fase}`); latir(true); }
      else if ((m = /^AVANCE ([\d.]+)/.exec(l))) { avance = Math.min(1, Number(m[1])); latir(false); }
    });
    if (codigo !== 0) {
      fs.rmSync(dirModelo, { recursive: true, force: true });
      const msg = error || 'No se pudo entrenar tu voz por un problema en la laptop del instructor. Ya está avisado; vuelve a enviarla más tarde.';
      console.log(`${hora()}  error  ${e.nombre}: ${msg}`);
      await cola(`${e.id}/error`, { error: msg });
      return;
    }
    const res = JSON.parse(fs.readFileSync(path.join(salida, 'resultado.json'), 'utf8'));
    for (const n of ['tuya', 'fuente', 'antes', 'despues']) {
      const f = path.join(salida, `${n}.m4a`);
      if (fs.existsSync(f)) await cola(`${e.id}/archivo/${n}`, fs.readFileSync(f), 'audio/mp4');
    }
    res.modelo = fs.existsSync(path.join(dirModelo, 'delta.pt'));
    await cola(`${e.id}/listo`, res);
    if (res.modelo) await ordenarModelos({ guardar: e.id }).catch((x) => console.log(`${hora()}  modelos: ${x.message}`));
    const copia = path.join(CARPETA, `${new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10)}-${(e.nombre || 'alumno').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30)}-${e.id.slice(0, 6)}`);
    fs.cpSync(salida, copia, { recursive: true });
    const s = res.similitud || {};
    console.log(`${hora()}  listo  ${e.nombre} · ${Math.round(res.voz_s)} s de voz · parecido ${s.antes} → ${s.despues} · ${((Date.now() - t0) / 60000).toFixed(0)} min`);
  } catch (x) {
    console.log(`${hora()}  error  ${e.nombre}: ${x.message}`);
    fs.rmSync(dirModelo, { recursive: true, force: true });
    await cola(`${e.id}/soltar`).catch(() => {});   // un fallo de red o de disco aquí no es culpa del alumno: vuelve a la cola
    await dormir(60_000);
  } finally {
    clearInterval(latido);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function convertir(c) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `conv-${c.id}-`));
  const base = `${c.id}/conv/${c.n}`;
  let avance = 0, desde = 0;
  // La inferencia no informa su avance: entre el 25 % y el 92 % se estima por tiempo (~8 s por segundo de audio).
  const estimado = () => (desde && avance < 0.92 ? Math.max(avance, Math.min(0.92, 0.25 + 0.67 * (Date.now() - desde) / (8000 * (c.dur || 30)))) : avance);
  const latido = setInterval(() => cola(`${base}/latido`, { avance: estimado() }).catch(() => {}), 20_000);
  try {
    const dir = path.join(MODELOS, c.id);
    if (!fs.existsSync(path.join(dir, 'delta.pt'))) {
      await cola(`${base}/error`, { error: 'Tu modelo ya no está guardado en la laptop del instructor.' });
      await cola(`${c.id}/sin-modelo`).catch(() => {});
      console.log(`${hora()}  conv   ${c.nombre}: sin modelo`);
      return;
    }
    const r = await fetch(`${URL_COLA}/api/entrenador/${base}/fuente`, { headers: cab });
    if (!r.ok) throw new Error(`fuente: ${r.status}`);
    const fuente = path.join(tmp, `fuente.${c.ext}`);
    fs.writeFileSync(fuente, Buffer.from(await r.arrayBuffer()));
    const salida = path.join(tmp, 'voz.m4a');
    const { codigo, error, listo } = await correr([CONVERTIR, '--modelo', dir, '--fuente', fuente, '--salida', salida, '--max', String(c.max_seg || 60)],
      (l) => { const m = /^AVANCE ([\d.]+)/.exec(l); if (m) { avance = Math.min(1, Number(m[1])); if (avance >= 0.25 && !desde) desde = Date.now(); } });
    if (codigo !== 0) {
      const msg = error || 'No se pudo convertir ese audio por un problema en la laptop del instructor. Prueba con otro o más tarde.';
      console.log(`${hora()}  conv   ${c.nombre}: ${msg}`);
      await cola(`${base}/error`, { error: msg });
      return;
    }
    await cola(`${base}/archivo`, fs.readFileSync(salida), 'audio/mp4');
    let info = {};
    try { info = JSON.parse(listo || '{}'); } catch {}
    await cola(`${base}/listo`, info);
    try { fs.utimesSync(dir, new Date(), new Date()); } catch {}   // un modelo que se usa no es «el más viejo»
    console.log(`${hora()}  conv   ${c.nombre} · ${c.archivo} · ${info.dur ?? '?'} s de audio · ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  } catch (x) {
    console.log(`${hora()}  conv   ${c.nombre}: ${x.message}`);
    await cola(`${base}/soltar`).catch(() => {});
    await dormir(60_000);
  } finally {
    clearInterval(latido);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

let parar = false;
process.on('SIGINT', () => {
  if (parar) process.exit(130);
  parar = true;
  console.log('\nTermino lo que está en curso y salgo (Ctrl+C otra vez para salir ya; vuelve a la cola en 15 min).');
});

async function bucleConversiones() {
  let fallos = 0, revisado = 0;
  while (!parar) {
    if (Date.now() - revisado > 10 * 60_000) { revisado = Date.now(); await ordenarModelos({ conLista: true }).catch(() => {}); }
    if (enHorario(new Date(), HORARIO_CONV)) {
      try {
        const d = await cola('tomar-conversion');
        fallos = 0;
        if (d.conversion) {
          console.log(`${hora()}  conv   ${d.conversion.nombre} · ${d.conversion.archivo}`);
          await convertir(d.conversion);
          continue;
        }
      } catch (x) { if (++fallos % 10 === 1) console.log(`${hora()}  conversiones sin conexión (${x.message})`); }
    }
    await dormir(10_000);
  }
}

async function principal() {
  console.log(`Entrenador de voces: ${URL_COLA} · copias en ${CARPETA} · modelos en ${MODELOS} (tope ${MODELOS_BYTES / 1024 ** 3} GB)` +
    `${HORARIO ? ` · entrena de ${HORARIO[1]} a ${HORARIO[2]} h` : ''}${HORARIO_CONV ? ` · convierte de ${HORARIO_CONV[1]} a ${HORARIO_CONV[2]} h` : ''} · Ctrl+C para salir`);
  bucleConversiones();
  let fallos = 0, avisado = false;
  while (!parar) {
    if (!enHorario()) {
      if (!avisado) { console.log(`${hora()}  fuera de horario: espero hasta las ${HORARIO[1]} h`); avisado = true; }
      await cola('hola').catch(() => {});   // mantiene «conectado» sin tomar nada
      await dormir(30_000); continue;
    }
    avisado = false;
    try {
      const d = await cola('tomar');
      fallos = 0;
      if (d.entreno) {
        console.log(`${hora()}  toma   ${d.entreno.nombre} · ${d.entreno.muestras.length} muestras`);
        await procesar(d.entreno);
        continue;
      }
    } catch (x) { if (++fallos % 10 === 1) console.log(`${hora()}  sin conexión con la cola (${x.message}); reintento…`); }
    await dormir(10_000);
  }
}
principal();
