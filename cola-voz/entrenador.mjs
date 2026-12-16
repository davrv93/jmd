// Entrenador de voces: corre en la laptop del instructor, junto al trabajador de la cola de voz (o solo).
// Toma de https://jmd-learn.online/cola-voz cada «Entrena tu voz», baja las muestras, corre entrenar.py con el Python
// del modo Cantar (Seed-VC, ~50 min por voz) y sube el antes/después con la medida de parecido. Node 18+ sin dependencias.
// Cada modelo se queda comprimido (~185 MB) en COLA_CARPETA/modelos/<id> para que el alumno convierta otros audios a su
// voz: eso va en una segunda cola que corre en paralelo, por la GPU. En esa misma cola, y antes, van las «frases»: texto
// corto que VoiceDesign (Laboratorio de voz, LAB_URL) dice con el estilo pedido y Seed-VC pasa a la voz del alumno o a
// una voz publicada en /habla. Las dos usan vc_residente.py, que deja Seed-VC cargado (frase de 5 s: ~15–30 s).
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
const RESIDENTE = path.join(AQUI, 'vc_residente.py');
const PAQUETE = path.join(AQUI, 'paquete.py');
const LAB = (process.env.LAB_URL || 'http://127.0.0.1:18820').replace(/\/$/, '');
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
// Textos con la voz: VoiceDesign dice la frase con el estilo pedido y Seed-VC la pasa a la voz del alumno (conserva la
// entonación y cambia el timbre). Sin esto VoiceDesign suena con acento extranjero.
const NATIVO = 'Habla español latinoamericano como hablante nativo, con dicción perfecta y sin acento extranjero.';
const ESTILO = {
  natural: 'habla con tono natural y cercano, como en una conversación',
  entusiasmo: 'muy entusiasmado y lleno de energía, sonríe al hablar, ritmo ágil',
  alegre: 'alegre y cálido, con una sonrisa en la voz',
  motivador: 'motivador e inspirador, como un coach que anima a su equipo, con fuerza',
  serio: 'serio y firme, como quien da una noticia importante',
  calmado: 'calmado y suave, ritmo pausado, transmite paz',
  narrador: 'narrador de cuentos expresivo, con pausas dramáticas',
  profesor: 'profesor que explica con claridad y paciencia',
  triste: 'triste y melancólico, voz apagada y lenta',
};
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

// Seed-VC residente (vc_residente.py): un proceso que deja los modelos cargados. Un encargo a la vez, en orden.
let residente = null, colaRes = Promise.resolve();
function arrancarResidente() {
  const env = { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH}` };
  const py = spawn(PYTHON, [RESIDENTE], { env, stdio: ['pipe', 'pipe', 'pipe'] });
  const r = { py, esperando: null, resto: '', err: '', listo: null };
  r.listo = new Promise((ok) => { r.alListo = ok; });
  py.stdout.on('data', (b) => {
    r.resto += b; const lineas = r.resto.split('\n'); r.resto = lineas.pop();
    for (const l of lineas) {
      if (l === 'LISTO-PROCESO') r.alListo();
      const m = /^(OK|ERROR|FALLO) ?(.*)/.exec(l);
      if (m && r.esperando) { const f = r.esperando; r.esperando = null; f(m[1], m[2]); }
    }
  });
  py.stderr.on('data', (b) => { r.err = (r.err + b).slice(-2000); });
  py.on('close', (codigo) => {
    if (residente === r) residente = null;
    if (r.esperando) { const f = r.esperando; r.esperando = null; f('FALLO', `el proceso de Seed-VC se cerró (${codigo}): ${r.err.trim().split('\n').pop() || ''}`); }
  });
  return r;
}
// Devuelve { ok, error (para el alumno), fallo (detalle), info }.
function vc(pedido) {
  const turno = colaRes.then(async () => {
    if (!residente) { residente = arrancarResidente(); }
    const r = residente;
    await Promise.race([r.listo, dormir(120_000)]);
    return new Promise((ok) => {
      const limite = setTimeout(() => { if (r.esperando) { r.esperando = null; r.py.kill('SIGKILL'); ok({ fallo: 'Seed-VC tardó demasiado' }); } }, 10 * 60_000);
      r.esperando = (tipo, txt) => {
        clearTimeout(limite);
        if (tipo === 'OK') { let info = {}; try { info = JSON.parse(txt); } catch {} ok({ ok: true, info }); }
        else ok(tipo === 'ERROR' ? { error: txt } : { fallo: txt });
      };
      r.py.stdin.write(JSON.stringify(pedido) + '\n');
    });
  });
  colaRes = turno.catch(() => {});
  return turno;
}

// Lo que dice ref.wav (12 s del alumno), para clonar su voz: whisper una vez y queda en ref.txt junto al modelo.
async function textoReferencia(dir) {
  const f = path.join(dir, 'ref.txt');
  try { const t = fs.readFileSync(f, 'utf8').trim(); if (t) return t; } catch {}
  const tmp = path.join(os.tmpdir(), `ref16-${path.basename(dir)}.wav`);
  const corre = (cmd, args) => new Promise((ok) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    let out = ''; p.stdout.on('data', (b) => { out += b; }); p.on('close', (c) => ok(c === 0 ? out : ''));
    p.on('error', () => ok(''));
  });
  await corre('/opt/homebrew/bin/ffmpeg', ['-v', 'error', '-y', '-i', path.join(dir, 'ref.wav'), '-ar', '16000', '-ac', '1', tmp]);
  // ~/.cache se vacía al liberar disco (pasó el 16-12): primero el modelo propio de la cola.
  const modelo = [path.join(BASE, 'whisper', 'ggml-small.bin'), path.join(os.homedir(), '.cache/hyperframes/whisper/models/ggml-small.bin')]
    .find((m) => fs.existsSync(m));
  const texto = modelo ? (await corre('/opt/homebrew/bin/whisper-cli', ['-m', modelo, '-l', 'es', '-nt', '-np', '-f', tmp])).replace(/\s+/g, ' ').trim() : '';
  fs.rmSync(tmp, { force: true });
  if (texto) fs.writeFileSync(f, texto + '\n');
  return texto;
}

async function decir(t) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `texto-${t.id}-`));
  const base = `${t.id}/texto/${t.n}`;
  const latir = (avance) => cola(`${base}/latido`, { avance }).catch(() => {});
  try {
    const dir = path.join(MODELOS, t.id);
    if (!fs.existsSync(path.join(dir, 'delta.pt'))) {
      await cola(`${base}/error`, { error: 'El modelo de esta voz ya no está guardado en la laptop del instructor.' });
      await cola(`${t.id}/sin-modelo`).catch(() => {});
      return;
    }
    let tono = 0;
    try { tono = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')).tono_hz || 0; } catch {}
    const persona = tono && tono < 165 ? 'Hombre adulto de voz grave' : 'Mujer adulta de voz clara';
    const estilo = (t.describe || '').trim() || ESTILO[t.estilo] || ESTILO.natural;
    const descripcion = `${persona}, ${estilo.replace(/[.\s]+$/, '')}. ${NATIVO}`;
    await latir(0.1);
    // «Natural»: la frase la dice un clon de la grabación del propio alumno (su acento y su forma de hablar) y después
    // pasa por su modelo. Medido el 16-12 con la voz del instructor contra una grabación suya que el modelo no vio:
    // clon + modelo 0,69; voz inventada + modelo 0,65. Los demás estilos necesitan VoiceDesign, que sí sigue
    // indicaciones de emoción pero inventa la forma de hablar.
    const refTexto = t.estilo === 'natural' && !(t.describe || '').trim() ? await textoReferencia(dir) : '';
    const clonar = !!refTexto;   // sin saber qué dice la grabación no se puede clonar bien: va por VoiceDesign
    let cuerpo = { modo: 'describir', idioma: 'es', texto: t.texto, descripcion };
    if (clonar) {
      const r = await fetch(`${LAB}/api/referencia`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio: fs.readFileSync(path.join(dir, 'ref.wav')).toString('base64'), idioma: 'es' }) }).catch(() => null);
      if (!r || !r.ok) throw Object.assign(new Error(`Laboratorio de voz ${r ? r.status : 'apagado'} (referencia)`), { soltar: !r });
      const x = await r.json();
      cuerpo = { modo: 'clonar', idioma: 'es', texto: t.texto, referencia: x.referencia, referencia_texto: refTexto };
    }
    let g;
    for (let i = 0; i < 40; i++) {
      g = await fetch(`${LAB}/api/generar`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo) }).catch(() => null);
      if (g && g.status !== 429) break;
      await dormir(3000);
    }
    if (!g || !g.ok) {
      const d = g ? await g.json().catch(() => ({})) : {};
      throw Object.assign(new Error(d.error || `Laboratorio de voz ${g ? g.status : 'apagado'}`), { soltar: !g });
    }
    const fuente = path.join(tmp, 'frase.wav');
    fs.writeFileSync(fuente, Buffer.from(await g.arrayBuffer()));
    await latir(0.35);
    const salida = path.join(tmp, 'voz.m4a');
    const late = setInterval(() => latir(0.6), 20_000);
    const r = await vc({ modelo: dir, fuente, salida, pasos: 15, max: 30 }).finally(() => clearInterval(late));
    if (!r.ok) {
      if (r.fallo) console.log(`${hora()}  texto  ${t.nombre}: ${r.fallo}`);
      await cola(`${base}/error`, { error: r.error || 'No se pudo pasar la frase a la voz. Vuelve a pedirla en un momento.' });
      return;
    }
    await cola(`${base}/archivo`, fs.readFileSync(salida), 'audio/mp4');
    await cola(`${base}/listo`, { dur: r.info.dur });
    try { fs.utimesSync(dir, new Date(), new Date()); } catch {}
    console.log(`${hora()}  texto  ${t.nombre} [${t.describe ? 'descrito' : t.estilo}] · ${r.info.dur} s de audio · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (x) {
    console.log(`${hora()}  texto  ${t.nombre}: ${x.message}`);
    if (x.soltar) { await cola(`${base}/soltar`).catch(() => {}); await dormir(30_000); }
    else await cola(`${base}/error`, { error: 'No se pudo generar esa frase. Vuelve a pedirla en un momento.' }).catch(() => {});
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function convertir(c) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `conv-${c.id}-`));
  const base = `${c.id}/conv/${c.n}`;
  let avance = 0, desde = 0;
  // La inferencia no informa su avance: entre el 25 % y el 92 % se estima por tiempo (~8 s por segundo de audio).
  const estimado = () => (desde && avance < 0.92 ? Math.max(avance, Math.min(0.92, 0.25 + 0.67 * (Date.now() - desde) / (3500 * (c.dur || 30)))) : avance);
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
    avance = 0.25; desde = Date.now();
    const rv = await vc({ modelo: dir, fuente, salida, pasos: 25, max: c.max_seg || 60 });
    if (!rv.ok) {
      const msg = rv.error || 'No se pudo convertir ese audio por un problema en la laptop del instructor. Prueba con otro o más tarde.';
      console.log(`${hora()}  conv   ${c.nombre}: ${rv.fallo || msg}`);
      await cola(`${base}/error`, { error: msg });
      return;
    }
    await cola(`${base}/archivo`, fs.readFileSync(salida), 'audio/mp4');
    const info = { dur: rv.info.dur, recortado: (c.dur || 0) > rv.info.dur + 0.5 };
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

// «Descargar mi voz»: paquete.py arma el zip (~185 MB) y se sube por partes de 12 MB (nginx deja 18 MB por pedido).
async function empaquetar(q) {
  const t0 = Date.now();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `paquete-${q.id}-`));
  const base = `${q.id}/paquete`;
  try {
    const dir = path.join(MODELOS, q.id);
    if (!fs.existsSync(path.join(dir, 'delta.pt'))) {
      await cola(`${base}/error`, { error: 'Tu modelo ya no está guardado en la laptop del instructor.' });
      await cola(`${q.id}/sin-modelo`).catch(() => {});
      return;
    }
    const zip = path.join(tmp, 'mi-voz.zip');
    const { codigo, error } = await correr([PAQUETE, '--modelo', dir, '--salida', zip, '--nombre', q.nombre || 'alumno'],
      (l) => { const m = /^AVANCE ([\d.]+)/.exec(l); if (m) cola(`${base}/latido`, { avance: 0.1 * Number(m[1]) }).catch(() => {}); });
    if (codigo !== 0 || !fs.existsSync(zip)) {
      await cola(`${base}/error`, { error: error || 'No se pudo preparar tu descarga. Vuelve a pedirla más tarde.' });
      return;
    }
    const datos = fs.readFileSync(zip);
    const sha256 = (await import('node:crypto')).createHash('sha256').update(datos).digest('hex');
    const TROZO = Math.min(12 * 1024 * 1024, q.parte || Infinity);
    const n = Math.ceil(datos.length / TROZO);
    for (let i = 0; i < n; i++) {
      const trozo = datos.subarray(i * TROZO, (i + 1) * TROZO);
      for (let intento = 1; ; intento++) {
        try { await cola(`${base}/parte?i=${i}`, trozo, 'application/octet-stream'); break; }
        catch (x) { if (intento >= 4) throw x; await dormir(5000 * intento); }
      }
      cola(`${base}/latido`, { avance: 0.1 + 0.9 * (i + 1) / n }).catch(() => {});
    }
    await cola(`${base}/listo`, { bytes: datos.length, sha256 });
    console.log(`${hora()}  zip    ${q.nombre} · ${(datos.length / 1048576).toFixed(0)} MB subidos en ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  } catch (x) {
    console.log(`${hora()}  zip    ${q.nombre}: ${x.message}`);
    await cola(`${base}/soltar`).catch(() => {});
    await dormir(60_000);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
async function buclePaquetes() {
  while (!parar) {
    try {
      const d = await cola('tomar-paquete');
      if (d.paquete) { console.log(`${hora()}  zip    ${d.paquete.nombre}: preparando su descarga`); await empaquetar(d.paquete); continue; }
    } catch {}
    await dormir(10_000);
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
        const tx = await cola('tomar-texto');   // las frases cortas van primero: tardan segundos
        if (tx.texto) {
          console.log(`${hora()}  texto  ${tx.texto.nombre} · «${tx.texto.texto.slice(0, 50)}»`);
          await decir(tx.texto);
          continue;
        }
        const d = await cola('tomar-conversion');
        fallos = 0;
        if (d.conversion) {
          console.log(`${hora()}  conv   ${d.conversion.nombre} · ${d.conversion.archivo}`);
          await convertir(d.conversion);
          continue;
        }
      } catch (x) { if (++fallos % 10 === 1) console.log(`${hora()}  conversiones sin conexión (${x.message})`); }
    }
    await dormir(4_000);
  }
}

async function principal() {
  console.log(`Entrenador de voces: ${URL_COLA} · copias en ${CARPETA} · modelos en ${MODELOS} (tope ${MODELOS_BYTES / 1024 ** 3} GB)` +
    `${HORARIO ? ` · entrena de ${HORARIO[1]} a ${HORARIO[2]} h` : ''}${HORARIO_CONV ? ` · convierte de ${HORARIO_CONV[1]} a ${HORARIO_CONV[2]} h` : ''} · Ctrl+C para salir`);
  bucleConversiones();
  buclePaquetes();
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
