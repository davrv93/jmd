// Corre una TAREA de la IA del navegador (wt-ia/public/ia/tareas/*.mjs) en Node con onnxruntime-node,
// con el MISMO código de pre y posprocesado que el trabajador del navegador. Sirve para desarrollar y
// medir calidad rápido (IoU, % de caracteres, costuras) sin abrir un navegador.
//
//   import { correr, leer, escribir } from './nodo-tarea.mjs'
//   const img = await leer('ruta.png')                       // RGBA {data, width, height}
//   const { salida, ms } = await correr('fondo', { imagen: img }, { hilos: 4 })
//   await escribir(salida.imagen, 'salida.png')
//
// CLI: node ia-navegador/nodo-tarea.mjs fondo entrada.png salida.png
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { join } from 'node:path'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const RAIZ = join(AQUI, '..')
const req = createRequire(join(RAIZ, 'ia-local', 'nodo', 'package.json'))
export const ort = req('onnxruntime-node')
export const sharp = req('sharp')
export const IA = process.env.IA_DIR || join(RAIZ, 'wt-ia', 'public', 'ia')
export const MODELOS = process.env.MODELOS_WEB || join(RAIZ, 'wt-ia', 'public', 'modelos')

export async function leer(ruta, ladoMax = 4096) {
  let s = sharp(ruta).rotate().ensureAlpha()
  const meta = await sharp(ruta).metadata()
  if (Math.max(meta.width, meta.height) > ladoMax) s = s.resize({ width: ladoMax, height: ladoMax, fit: 'inside' })
  const { data, info } = await s.raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
}

export async function escribir(img, ruta) {
  await sharp(Buffer.from(img.data.buffer, img.data.byteOffset, img.data.length), { raw: { width: img.width, height: img.height, channels: 4 } }).png().toFile(ruta)
}

const modulos = {}
const sesiones = new Map()

/** Ejecuta la tarea con un ctx equivalente al del trabajador del navegador. */
export async function correr(tarea, entrada, { hilos = 4, modelos = MODELOS, opcionesSesion = {} } = {}) {
  const mod = (modulos[tarea] ||= await import(pathToFileURL(join(IA, 'tareas', `${tarea}.mjs`)).href))
  const ms = { descarga: 0, sesion: 0, deCache: true }
  const ctx = {
    ort, ep: 'cpu', hilos, ms,
    avisar: () => {},
    async sesion(clave) {
      const m = mod.MODELOS[clave]
      if (!m) throw new Error(`Modelo desconocido: ${clave}`)
      const k = `${m.archivo}|${hilos}|${JSON.stringify(opcionesSesion)}`
      if (sesiones.has(k)) return sesiones.get(k)
      const t = performance.now()
      const s = await ort.InferenceSession.create(readFileSync(join(modelos, m.archivo)), {
        executionProviders: ['cpu'], graphOptimizationLevel: 'all', intraOpNumThreads: hilos, interOpNumThreads: 1,
        ...(m.sesion || {}), ...opcionesSesion,
      })
      ms.sesion += performance.now() - t
      sesiones.set(k, s)
      return s
    },
    async soltar(clave) {
      const m = mod.MODELOS[clave]
      for (const [k, s] of sesiones) if (m && k.startsWith(m.archivo + '|')) { await s.release(); sesiones.delete(k) }
    },
    cronometro(nombre) { const t = performance.now(); return () => { ms[nombre] = (ms[nombre] || 0) + (performance.now() - t) } },
  }
  const t0 = performance.now()
  const salida = await mod.ejecutar(entrada, ctx)
  ms.total = performance.now() - t0
  for (const k of Object.keys(ms)) if (typeof ms[k] === 'number') ms[k] = Math.round(ms[k])
  return { salida, ms }
}

export async function liberarTodo() { for (const [, s] of sesiones) await s.release(); sesiones.clear() }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tarea, ent, sal] = process.argv.slice(2)
  const { salida, ms } = await correr(tarea, { imagen: await leer(ent, 2048) })
  if (salida.imagen && sal) await escribir(salida.imagen, sal)
  console.log(JSON.stringify({ ms, ...Object.fromEntries(Object.entries(salida).filter(([k]) => k !== 'imagen')) }))
}
