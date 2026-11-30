// Servidor estático mínimo (solo 127.0.0.1) para medir las TAREAS de la IA del navegador con el MISMO
// cliente y trabajador que usa Canvix (wt-ia/public/ia). Cabeceras como en Canvix:
//   AISLADO=1 (por defecto) → COOP same-origin + COEP credentialless → WASM con hilos
//   AISLADO=0               → sin aislamiento → WASM de 1 hilo (como una página normal)
//   PUERTO=8851 node ia-navegador/servidor-tareas.mjs
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const RAIZ = join(AQUI, '..')
const WT = process.env.WT || join(RAIZ, 'wt-ia')
const PUERTO = Number(process.env.PUERTO || 8851)
const AISLADO = process.env.AISLADO !== '0'
const RUTAS = {
  '/ia/': join(WT, 'public', 'ia'),
  '/modelos/': join(WT, 'public', 'modelos'),
  '/entradas/': join(RAIZ, 'ia-local', 'pruebas', 'entradas'),
  '/pruebas/': join(AQUI, 'pruebas'),
}
const TIPOS = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' }

function archivo(url) {
  const p = decodeURIComponent(new URL(url, 'http://x').pathname)
  if (p === '/' || p === '/tareas.html') return join(AQUI, 'tareas.html')
  for (const [pre, dir] of Object.entries(RUTAS)) {
    if (!p.startsWith(pre)) continue
    const destino = normalize(join(dir, p.slice(pre.length)))
    return destino.startsWith(dir + sep) ? destino : null
  }
  return null
}

createServer((req, res) => {
  const f = archivo(req.url)
  if (!f || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end('no existe'); return }
  const cab = { 'Content-Type': TIPOS[extname(f)] || 'application/octet-stream', 'Content-Length': statSync(f).size, 'Cache-Control': 'no-cache' }
  if (AISLADO) Object.assign(cab, { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'credentialless' })
  res.writeHead(200, cab)
  createReadStream(f).pipe(res)
}).listen(PUERTO, '127.0.0.1', () => console.log(`tareas IA en http://127.0.0.1:${PUERTO}/ (aislado: ${AISLADO})`))
