// Servidor estático mínimo SOLO para medir la voz en el navegador sin ventanas (127.0.0.1).
//   PUERTO=8781 node voz-lab/servidor.mjs
// Sin COOP/COEP a propósito: WASM de 1 hilo, como dentro de Canvix.
// Rutas: / página de prueba · /voz/* este módulo · /ort/* onnxruntime-web (de fork/node_modules) · /modelos/* voces
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const PUERTO = Number(process.env.PUERTO || 8781)
const RUTAS = { '/voz/': AQUI, '/ort/': join(AQUI, '..', 'fork', 'node_modules', 'onnxruntime-web', 'dist'), '/modelos/': join(AQUI, 'modelos') }
const TIPOS = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.json': 'application/json' }
createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let f = p === '/' ? join(AQUI, 'prueba.html') : null
  for (const [pre, dir] of Object.entries(RUTAS)) if (!f && p.startsWith(pre)) {
    const c = normalize(join(dir, p.slice(pre.length)))
    if (c.startsWith(dir + sep)) f = c
  }
  if (!f || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end('no'); return }
  res.writeHead(200, { 'content-type': TIPOS[extname(f)] || 'application/octet-stream', 'content-length': statSync(f).size, 'cache-control': 'no-store' })
  createReadStream(f).pipe(res)
}).listen(PUERTO, '127.0.0.1', () => console.log(`voz-lab en http://127.0.0.1:${PUERTO}/`))
