// Tiempos de la tarea «borrar» en Node (onnxruntime-node, CPU): mínimo de N corridas por caso, porque
// el equipo de pruebas suele estar cargado por otros agentes (se anota la carga media).
//   MODELO=migan|migan256 node ia-navegador/pruebas/borrar/tiempos.mjs <hilos> [N=3]
import { correr } from '../../nodo-tarea.mjs'
import { casosBorrar, casosExpandir } from './casos.mjs'
import { loadavg } from 'node:os'
const hilos = Number(process.argv[2] || 4), N = Number(process.argv[3] || 3), modelo = process.env.MODELO || 'migan'
const I = await import('../../../wt-ia/public/ia/imagen.mjs')
const fila = { modelo, hilos, carga_media_1min: +loadavg()[0].toFixed(1), borrar: {}, expandir: {} }
for (const k of await casosBorrar()) {
  let mejor = null
  for (let i = 0; i < N; i++) {
    const { ms } = await correr('borrar', { modo: 'borrar', modelo, imagen: I.clonar(k.imagen), mascara: k.mascara }, { hilos })
    if (!mejor || ms.total < mejor.total) mejor = ms
  }
  fila.borrar[k.nombre] = { total: mejor.total, inferencia: mejor.inferencia, post: mejor.post }
}
for (const k of (await casosExpandir()).filter((c) => /E1|E4/.test(c.nombre))) {
  let mejor = null
  for (let i = 0; i < Math.max(1, N - 1); i++) {
    const { ms } = await correr('borrar', { modo: 'expandir', modelo, imagen: I.clonar(k.imagen), ancho: k.ancho, alto: k.alto, x: k.x, y: k.y }, { hilos })
    if (!mejor || ms.total < mejor.total) mejor = ms
  }
  fila.expandir[k.nombre] = { total: mejor.total, inferencia: mejor.inferencia }
}
fila.carga_media_fin = +loadavg()[0].toFixed(1)
console.log(JSON.stringify(fila))
