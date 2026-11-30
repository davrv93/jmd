// Analiza los WAV DESDE ARCHIVO (nunca se reproducen): duración, RMS (dBFS), pico, muestras recortadas,
// palabras por minuto y transcripción con whisper-cli (large-v3-turbo q5, español) → WER contra el texto.
//   node herramientas/analizar.mjs salidas/ecore salidas/referencia …   → analisis.json
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { normalizar } from '../g2p-es.mjs'
const TMP = '/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/wav16'
mkdirSync(TMP, { recursive: true })
const MODELO = '/Users/david.roncal/Downloads/modelos-whisper/ggml-large-v3-turbo-q5_0.bin'
const f = JSON.parse(readFileSync(new URL('../corpus/frases-medida.json', import.meta.url), 'utf8'))
const TEXTOS = Object.fromEntries([...f.cortas.map((t, i) => [`corta-${i + 1}`, t]), ['larga', f.larga]])

const palabras = (t) => normalizar(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
function wer(ref, hip) {
  const d = Array.from({ length: ref.length + 1 }, (_, i) => [i, ...Array(hip.length).fill(0)])
  for (let j = 1; j <= hip.length; j++) d[0][j] = j
  for (let i = 1; i <= ref.length; i++) for (let j = 1; j <= hip.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (ref[i - 1] === hip[j - 1] ? 0 : 1))
  return { errores: d[ref.length][hip.length], n: ref.length }
}
function leerWav(p) {
  const b = readFileSync(p)
  const sr = b.readUInt32LE(24)
  let o = 12
  while (o < b.length && b.toString('ascii', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4)
  const n = b.readUInt32LE(o + 4) / 2
  const s = new Int16Array(b.buffer, b.byteOffset + o + 8, n)
  let sum = 0, pico = 0, clip = 0
  for (const x of s) { sum += x * x; const a = Math.abs(x); if (a > pico) pico = a; if (a >= 32700) clip++ }
  return { sr, segundos: +(n / sr).toFixed(2), rms_dbfs: +(10 * Math.log10(sum / n / 32767 ** 2)).toFixed(1), pico: +(pico / 32767).toFixed(3), recortadas: clip }
}
const res = []
for (const raiz of process.argv.slice(2)) {
  for (const voz of readdirSync(raiz).filter((x) => !x.startsWith('.'))) {
    const dir = join(raiz, voz)
    const textos = existsSync(join(dir, 'textos.json')) ? JSON.parse(readFileSync(join(dir, 'textos.json'), 'utf8')) : TEXTOS
    let E = 0, N = 0
    const filas = []
    for (const a of readdirSync(dir).filter((x) => x.endsWith('.wav')).sort()) {
      const nombre = a.replace('.wav', '')
      const w = leerWav(join(dir, a))
      const t16 = `${TMP}/${raiz.replace(/\W/g, '_')}-${voz}-${nombre}.wav`
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, a), '-ar', '16000', '-ac', '1', t16])
      const txt = execFileSync('whisper-cli', ['-m', MODELO, '-l', 'es', '-nt', '-np', '-f', t16], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
      const r = wer(palabras(textos[nombre]), palabras(txt))
      E += r.errores; N += r.n
      const ppm = Math.round(palabras(textos[nombre]).length / (w.segundos / 60))
      filas.push({ nombre, ...w, ppm, wer: +(r.errores / r.n).toFixed(3), whisper: txt })
    }
    const fila = { carpeta: raiz, voz, wer_total: +(E / N).toFixed(3), errores: E, palabras: N, archivos: filas }
    res.push(fila)
    console.log(`${raiz.padEnd(16)} ${voz.padEnd(24)} WER ${(100 * E / N).toFixed(1)} % (${E}/${N}) · RMS ${filas.map((x) => x.rms_dbfs).join('/')} dBFS · recortadas ${filas.reduce((a, x) => a + x.recortadas, 0)} · ppm larga ${filas.find((x) => x.nombre === 'larga')?.ppm}`)
  }
}
writeFileSync(new URL(`../${process.env.SALIDA || 'analisis.json'}`, import.meta.url), JSON.stringify(res, null, 1))
