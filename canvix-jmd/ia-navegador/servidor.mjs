// Servidor estático mínimo para probar «quitar fondo en el navegador» (solo 127.0.0.1).
//   node ia-navegador/servidor.mjs            → http://127.0.0.1:8771/  (aislado: COOP/COEP → WASM con hilos)
//   AISLADO=0 PUERTO=8772 node …/servidor.mjs → sin aislamiento (WASM de 1 hilo, como una página normal)
// Rutas: /  demo · /ia/*  este módulo · /ort/*  onnxruntime-web (de fork/node_modules) · /modelos/*  .onnx
//        /entradas/*  imágenes de prueba · /ref/*  salidas de referencia de Python (ia-local/pruebas/salidas)
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const RAIZ = join(AQUI, '..')
const PUERTO = Number(process.env.PUERTO || 8771)
const AISLADO = process.env.AISLADO !== '0'
const MODELOS = join(RAIZ, 'ia-local', 'modelos', 'models')
const RUTAS = {
  '/ia/': AQUI,
  '/ort/': join(RAIZ, 'fork', 'node_modules', 'onnxruntime-web', 'dist'),
  '/entradas/': join(RAIZ, 'ia-local', 'pruebas', 'entradas'),
  '/ref/': join(RAIZ, 'ia-local', 'pruebas', 'salidas'),
}
const TIPOS = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.png': 'image/png', '.json': 'application/json' }

function archivo(url) {
  const p = decodeURIComponent(new URL(url, 'http://x').pathname)
  if (p === '/' || p === '/demo.html') return join(AQUI, 'demo.html')
  if (p.startsWith('/modelos/')) {                       // /modelos/u2netp.onnx → models/u2netp/u2netp.onnx
    const f = p.slice('/modelos/'.length)
    if (!/^[a-z0-9_.-]+\.onnx$/i.test(f)) return null
    return join(MODELOS, f.replace(/\.onnx$/, ''), f)
  }
  for (const [pre, dir] of Object.entries(RUTAS)) {
    if (!p.startsWith(pre)) continue
    const destino = normalize(join(dir, p.slice(pre.length)))
    return destino.startsWith(dir + sep) || destino === dir ? destino : null   // sin salir de la carpeta
  }
  return null
}

createServer((req, res) => {
  const f = archivo(req.url)
  if (!f || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end('no existe'); return }
  const cab = { 'Content-Type': TIPOS[extname(f)] || 'application/octet-stream', 'Content-Length': statSync(f).size, 'Cache-Control': 'no-cache' }
  if (AISLADO) Object.assign(cab, { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin' })
  res.writeHead(200, cab)
  createReadStream(f).pipe(res)
}).listen(PUERTO, '127.0.0.1', () => console.log(`ia-navegador en http://127.0.0.1:${PUERTO}/ (aislado: ${AISLADO})`))
