// E3-A2 · Inteligibilidad de la voz TAL COMO LA SIRVE CANVIX (/canvix/voz, /canvix/ort, /canvix/modelos):
// 37 frases del corpus de voz-lab (296 palabras) → WAV en el navegador → whisper-cli (large-v3-turbo q5, es)
// → WER. Nunca se reproduce nada: los WAV se analizan desde archivo.
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { normalizar } from '../../wt-productividad/public/voz/g2p-es.mjs'

const BASE = process.env.BASE || 'http://localhost:3013/canvix'
const DIR = new URL('./capturas/voz-37/', import.meta.url).pathname
const TMP = '/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/voz16'
mkdirSync(DIR, { recursive: true }); mkdirSync(TMP, { recursive: true })
const corpus = JSON.parse(readFileSync(new URL('../../voz-lab/corpus/inteligibilidad.json', import.meta.url), 'utf8'))

const b = await pw.chromium.launch({ executablePath: '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell', headless: true, args: ['--mute-audio'] })
const p = await b.newPage()
await p.goto(BASE + '/api/health')
const wavs = await p.evaluate(async ({ textos, base }) => {
  const o = location.origin + base
  const w = new Worker(`${o}/voz/piper-trabajador.mjs`, { type: 'module' })
  const esperar = (tipo) => new Promise((res, rej) => { w.onmessage = (e) => { if (e.data.tipo === tipo) res(e.data); else if (e.data.tipo === 'error') rej(new Error(e.data.mensaje)) } })
  w.postMessage({ tipo: 'cargar', modeloUrl: `${o}/modelos/voz/es_MX-ald-x_low.onnx`, configUrl: `${o}/modelos/voz/es_MX-ald-x_low.onnx.json`, ortBase: `${o}/ort`, trozo: 120 })
  await esperar('listo')
  const out = []
  for (const [i, t] of textos.entries()) {
    w.postMessage({ tipo: 'hablar', id: String(i), texto: t, velocidad: 0.95 })
    const r = await esperar('audio')
    const u = new Uint8Array(r.wav); let s = ''
    for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000))
    out.push({ b64: btoa(s), ms: r.ms, segundos: r.segundos })
  }
  w.terminate()
  return out
}, { textos: corpus.map((c) => c.texto), base: new URL(BASE).pathname })
await b.close()

const palabras = (t) => normalizar(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
const wer = (r, h) => { const D = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]); for (let j = 1; j <= h.length; j++) D[0][j] = j; for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)); return D[r.length][h.length] }
let E = 0, N = 0
const filas = []
for (const [i, c] of corpus.entries()) {
  const ruta = `${DIR}/${c.nombre}.wav`
  writeFileSync(ruta, Buffer.from(wavs[i].b64, 'base64'))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', ruta, '-ar', '16000', '-ac', '1', `${TMP}/i${i}.wav`])
  const hip = execFileSync('whisper-cli', ['-m', '/Users/david.roncal/Downloads/modelos-whisper/ggml-large-v3-turbo-q5_0.bin', '-l', 'es', '-nt', '-np', '-f', `${TMP}/i${i}.wav`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  const ref = palabras(c.texto); const e = wer(ref, palabras(hip))
  E += e; N += ref.length
  filas.push({ nombre: c.nombre, texto: c.texto, whisper: hip, errores: e, palabras: ref.length, ms: wavs[i].ms, segundos: wavs[i].segundos })
}
const res = { frases: corpus.length, palabras: N, errores: E, wer_pct: +((100 * E) / N).toFixed(1), filas }
writeFileSync(`${DIR}/../voz-inteligibilidad.json`, JSON.stringify(res, null, 2))
console.log(`WER ${res.wer_pct} % (${E}/${N} palabras, ${corpus.length} frases)`)
for (const f of filas.filter((x) => x.errores)) console.log(`  ${f.errores}/${f.palabras} · ${f.texto} → ${f.whisper}`)
