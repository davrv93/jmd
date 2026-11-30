// piper-trabajador.mjs — Web Worker de módulo: texto en español → voz con una voz Piper (ONNX) y
// onnxruntime-web (WASM), todo en el navegador. Sin espeak-ng: los fonemas salen de g2p-es.mjs.
// Licencia MIT (JMD Learning, 2026). Piper (modelo VITS) y onnxruntime-web son MIT.
//
// Uso:  const w = new Worker(new URL('./piper-trabajador.mjs', import.meta.url), { type: 'module' })
// Entra:
//   { tipo: 'cargar', modeloUrl, configUrl, ortBase, trozo? = 120 }  trozo = máx. de fonemas por inferencia; ortBase = carpeta con ort.wasm.min.mjs y ort-wasm-simd-threaded.{mjs,wasm}
//   { tipo: 'hablar', id, texto, velocidad? = 1 }          velocidad > 1 habla más rápido (length_scale / velocidad)
//   { tipo: 'liberar' }                                    suelta la sesión (o termina el trabajador para devolver TODA la RAM)
// Sale:
//   { tipo: 'progreso', id?, fase: 'descarga'|'preparando'|'voz', pct }
//   { tipo: 'listo', deCache, hilos, ms: { descarga, sesion } }
//   { tipo: 'audio', id, wav: ArrayBuffer (WAV PCM 16 bits mono), segundos, ms, frases, ipa }
//   { tipo: 'error', id?, mensaje }                         mensajes en español, con «tú»
//   { tipo: 'liberado' }
import { fonemizarFrases } from './g2p-es.mjs'

const CACHE = 'canvix-voz-v1'
const MAX_CARACTERES = 3000
const SILENCIO_ENTRE_FRASES = 0.22 // s
const PICO = 0.9 // normaliza cada frase a −0,9 dBFS (Piper normaliza a 1,0; dejamos margen)
let maxFonemas = 120 // trozo máximo por inferencia: la RAM del decodificador crece con la duración

let ort = null
let sesion = null
let config = null
let modeloActual = null
let hilos = 1

const avisar = (fase, pct, id) => postMessage({ tipo: 'progreso', id, fase, pct })

async function cargarOrt(ortBase) {
  if (ort) return
  ort = await import(`${ortBase}/ort.wasm.min.mjs`)
  ort.env.wasm.wasmPaths = `${ortBase}/`
  hilos = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.numThreads = hilos
  ort.env.logLevel = 'error'
}

/** Bytes de un archivo: de la caché del navegador si ya se bajó; si no, se baja con progreso y se guarda. */
async function bytesDe(url, fase) {
  let cache = null
  try { cache = await caches.open(CACHE) } catch { /* sin Cache API: se baja cada vez */ }
  const hit = cache && (await cache.match(url))
  if (hit) return { bytes: new Uint8Array(await hit.arrayBuffer()), deCache: true }
  const r = await fetch(url)
  if (!r.ok) throw new Error(`No se pudo bajar la voz (${r.status}). Revisa tu conexión e inténtalo de nuevo.`)
  const total = Number(r.headers.get('content-length')) || 0
  const lector = r.body.getReader()
  const partes = []
  let n = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    partes.push(value); n += value.length
    if (total && fase) avisar(fase, Math.round((n / total) * 100))
  }
  const bytes = new Uint8Array(n)
  let o = 0
  for (const p of partes) { bytes.set(p, o); o += p.length }
  if (cache) await cache.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {})
  return { bytes, deCache: false }
}

async function cargar({ modeloUrl, configUrl, ortBase, trozo, optimizacion }) {
  if (trozo) maxFonemas = Math.max(80, Math.min(600, trozo))
  if (sesion && modeloActual === modeloUrl) return { deCache: true, hilos, ms: { descarga: 0, sesion: 0 } }
  const t0 = performance.now()
  await cargarOrt(ortBase)
  const cfg = await bytesDe(configUrl, null)
  config = JSON.parse(new TextDecoder().decode(cfg.bytes))
  const { bytes, deCache } = await bytesDe(modeloUrl, 'descarga')
  const t1 = performance.now()
  avisar('preparando', 0)
  if (sesion) { await sesion.release(); sesion = null }
  sesion = await ort.InferenceSession.create(bytes, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: optimizacion || 'all',
    // entradas de largo variable: sin arena ni patrón de memoria se libera más RAM entre frases
    enableCpuMemArena: false,
    enableMemPattern: false,
  })
  modeloActual = modeloUrl
  return { deCache, hilos, ms: { descarga: Math.round(t1 - t0), sesion: Math.round(performance.now() - t1) } }
}

/** Cadena IPA → ids de Piper: ^ _ (fonema _)* $ ; con los grupos vocálicos de la voz si los declara. */
function aIds(ipa) {
  const mapa = config.phoneme_id_map
  let fon = [...ipa.normalize('NFD')]
  const grupos = (config.vowel_clusters || []).map((g) => g.join(''))
  if (grupos.length) {
    const unidos = []
    for (let i = 0; i < fon.length; i++) {
      const par = fon[i] + (fon[i + 1] || '')
      if (grupos.includes(par) && mapa[par]) { unidos.push(par); i++ } else unidos.push(fon[i])
    }
    fon = unidos
  }
  const pad = mapa._ || [0]
  const ids = [...(mapa['^'] || [1]), ...pad]
  for (const p of fon) {
    const v = mapa[p]
    if (!v) continue
    ids.push(...v, ...pad)
  }
  ids.push(...(mapa.$ || [2]))
  return ids
}

/** Una oración muy larga se parte en sus comas para no disparar la RAM de la inferencia. */
function trozos(frase) {
  if (frase.length <= maxFonemas) return [frase]
  const partes = frase.split(/(?<=[,;:] )/)
  const out = []
  let buf = ''
  for (const p of partes) {
    if (buf && (buf + p).length > maxFonemas) { out.push(buf); buf = '' }
    buf += p
  }
  if (buf) out.push(buf)
  return out.flatMap((t) => (t.length <= maxFonemas * 1.5 ? [t] : t.match(new RegExp(`.{1,${maxFonemas}}(\\s|$)`, 'g')) || [t]))
}

async function inferir(ipa, velocidad) {
  const inf = config.inference || {}
  const ids = aIds(ipa)
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, (x) => BigInt(x)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([
      inf.noise_scale ?? 0.667,
      (inf.length_scale ?? 1) / Math.min(2, Math.max(0.5, velocidad || 1)),
      inf.noise_w ?? 0.8,
    ]), [3]),
  }
  if (sesion.inputNames.includes('sid')) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1])
  const out = await sesion.run(feeds)
  const audio = Float32Array.from(out[sesion.outputNames[0]].data)
  for (const k of Object.keys(out)) out[k].dispose?.()
  for (const k of Object.keys(feeds)) feeds[k].dispose?.()
  let max = 0
  for (let i = 0; i < audio.length; i++) { const a = Math.abs(audio[i]); if (a > max) max = a }
  if (max > 1e-8) { const g = PICO / max; for (let i = 0; i < audio.length; i++) audio[i] *= g }
  return audio
}

function wav(muestras, sr) {
  const n = muestras.length
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVE'); txt(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true)
  v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(muestras[i] * 32767))), true)
  return buf
}

async function hablar({ id, texto, velocidad = 1 }) {
  if (!sesion || !config) throw new Error('Primero carga la voz.')
  const t = String(texto ?? '').trim()
  if (!t) throw new Error('Escribe un texto para convertirlo en voz.')
  if (t.length > MAX_CARACTERES) throw new Error(`El texto es muy largo: el máximo es ${MAX_CARACTERES} caracteres.`)
  const t0 = performance.now()
  const variante = config.espeak?.voice === 'es' ? 'es' : 'es-419'
  const frases = fonemizarFrases(t, { variante })
  if (!frases.length) throw new Error('No encontré palabras que leer en ese texto.')
  const sr = config.audio?.sample_rate || 22050
  const silencio = Math.round(SILENCIO_ENTRE_FRASES * sr)
  const partes = []
  const piezas = frases.flatMap(trozos)
  for (let i = 0; i < piezas.length; i++) {
    avisar('voz', Math.round((i / piezas.length) * 100), id)
    partes.push(await inferir(piezas[i], velocidad))
  }
  const total = partes.reduce((a, p) => a + p.length, 0) + silencio * (partes.length - 1)
  const todo = new Float32Array(total)
  let o = 0
  partes.forEach((p, i) => { todo.set(p, o); o += p.length + (i < partes.length - 1 ? silencio : 0) })
  const datos = wav(todo, sr)
  return { wav: datos, segundos: +(todo.length / sr).toFixed(3), ms: Math.round(performance.now() - t0), frases: frases.length, ipa: frases.join(' ') }
}

onmessage = async (e) => {
  const d = e.data || {}
  try {
    if (d.tipo === 'cargar') postMessage({ tipo: 'listo', ...(await cargar(d)) })
    else if (d.tipo === 'hablar') {
      const r = await hablar(d)
      postMessage({ tipo: 'audio', id: d.id, ...r }, [r.wav])
    } else if (d.tipo === 'liberar') {
      if (sesion) await sesion.release()
      sesion = null; modeloActual = null
      postMessage({ tipo: 'liberado' })
    }
  } catch (err) {
    postMessage({ tipo: 'error', id: d.id, mensaje: String(err?.message || err || 'No se pudo generar la voz.') })
  }
}
