// Robustez: el cartel «difícil» reducido a la mitad (540×675: la letra más chica queda en ~11 px).
import { correr, leer, sharp } from '../../nodo-tarea.mjs'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const AQUI = fileURLToPath(new URL('.', import.meta.url))
const c = JSON.parse(readFileSync(`${AQUI}/carteles.json`, 'utf8')).dificil
await sharp(`${AQUI}/cartel-dificil.png`).resize(540, 675).toFile(`${AQUI}/cartel-dificil-540.png`)
const lev = (a, b) => { a = [...a]; b = [...b]; let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q } return p[b.length] }
const norm = (s) => s.replace(/\s+/g, ' ').trim()
const { salida, ms } = await correr('ocr', { imagen: await leer(`${AQUI}/cartel-dificil-540.png`) }, { hilos: 4 })
const v = norm(c.lineas.map((l) => l.texto).join(' ')), p = norm(salida.texto)
console.log(`540×675: precisión ${((1 - lev(p, v) / [...v].length) * 100).toFixed(1)} %  ${ms.total} ms\n${salida.texto}`)
