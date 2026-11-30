// RAM de la tarea «borrar» sola (sin las métricas del arnés): RSS pico extra del proceso Node mientras
// se crea la sesión de MI-GAN y se borra en una foto de 1024 y se expande a 1600×1200.
//   node ia-navegador/pruebas/borrar/rss.mjs <hilos>
import { correr } from '../../nodo-tarea.mjs'
import { casosBorrar, casosExpandir } from './casos.mjs'
const hilos = Number(process.argv[2] || 4)
const b = (await casosBorrar())[2], e = (await casosExpandir())[3]
global.gc?.()
await new Promise((r) => setTimeout(r, 300))
const base = process.memoryUsage().rss
let pico = base
const t = setInterval(() => { pico = Math.max(pico, process.memoryUsage().rss) }, 10)
const muestra = () => { pico = Math.max(pico, process.memoryUsage().rss) }
const modelo = process.env.MODELO || 'migan'
const r1 = await correr('borrar', { modo: 'borrar', modelo, imagen: b.imagen, mascara: b.mascara }, { hilos })
muestra() // run() de onnxruntime-node bloquea el hilo: se mide también justo al volver
const tras1 = pico
const r2 = await correr('borrar', { modo: 'expandir', modelo, imagen: e.imagen, ancho: e.ancho, alto: e.alto, x: e.x, y: e.y }, { hilos })
muestra()
clearInterval(t)
console.log(JSON.stringify({ modelo, hilos, rss_base_mb: Math.round(base / 2 ** 20), pico_extra_borrar_mb: Math.round((tras1 - base) / 2 ** 20), pico_extra_total_mb: Math.round((pico - base) / 2 ** 20), ms_borrar: r1.ms.total, ms_expandir: r2.ms.total }))
