// Compara g2p-es.mjs con el oráculo espeak-ng (solo prueba) palabra por palabra.
//   node herramientas/comparar.mjs corpus/desarrollo.txt [informe.json]
// A los DOS se les pasa el MISMO texto ya normalizado por normalizar(), así se mide solo la fonemización.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { normalizar, fonemizarFrases } from '../g2p-es.mjs'

const [archivo, salida] = process.argv.slice(2)
const PY = '/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/venv-piper/bin/python'
const lineas = readFileSync(archivo, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const normales = lineas.map((l) => normalizar(l))
const ora = execFileSync(PY, ['-I', new URL('./oraculo.py', import.meta.url).pathname, 'es-419'], { input: normales.join('\n') + '\n' })
  .toString().trim().split('\n').map((l) => JSON.parse(l))

const palabras = (frases) => frases.join(' ').replace(/[.,;:!?]/g, ' ').split(/\s+/).filter(Boolean)
/** alineación por LCS de dos listas de palabras → pares [a|null, b|null] */
function alinear(a, b) {
  const n = a.length, m = b.length
  const L = Array.from({ length: n + 1 }, () => new Int16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
  const out = []
  let i = 0, j = 0
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push([a[i], b[j]]); i++; j++ }
    else if (i < n && j < m && L[i + 1][j] === L[i][j + 1]) { out.push([a[i], b[j]]); i++; j++ } // sustitución
    else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) { out.push([null, b[j]]); j++ }
    else { out.push([a[i], null]); i++ }
  }
  return out
}
let total = 0, iguales = 0, frasesIguales = 0, puntIguales = 0
const difs = new Map()
const detalle = []
ora.forEach((o, k) => {
  const mio = fonemizarFrases(normales[k], { normalizar: false })
  if (mio.join(' ') === o.fonemas.join(' ')) frasesIguales++
  if (mio.length === o.fonemas.length) puntIguales++
  const pares = alinear(palabras(mio), palabras(o.fonemas))
  const malas = []
  for (const [a, b] of pares) {
    if (b == null) continue
    total++
    if (a === b) iguales++
    else {
      malas.push(`${a ?? '∅'} ≠ ${b}`)
      const key = `${a ?? '∅'} ≠ ${b}`
      difs.set(key, (difs.get(key) || 0) + 1)
    }
  }
  detalle.push({ texto: lineas[k], normal: normales[k], g2p: mio, espeak: o.fonemas, malas })
})
const pct = (100 * iguales / total).toFixed(2)
console.log(`frases: ${ora.length} · palabras: ${total} · iguales: ${iguales} (${pct} %) · frases idénticas: ${frasesIguales} · nº de oraciones igual: ${puntIguales}`)
const top = [...difs.entries()].sort((a, b) => b[1] - a[1])
console.log(top.slice(0, Number(process.env.TOP || 60)).map(([k, v]) => `${v}× ${k}`).join('\n'))
if (salida) writeFileSync(salida, JSON.stringify({ archivo, frases: ora.length, palabras: total, iguales, porcentaje: +pct, frasesIdenticas: frasesIguales, diferencias: top, detalle }, null, 1))
