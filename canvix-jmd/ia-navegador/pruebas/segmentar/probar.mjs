// Captura mágica (tarea «segmentar») en Node: IoU frente a la verdad de terreno de los 5 casos
// (ia-local/herramientas/casos_segmentar.py) y tiempos del codificador y del decodificador.
//   node ia-navegador/pruebas/segmentar/probar.mjs [hilos=4] [limpiar=1] [modelos=dir]
// Escribe salidas/<caso>-<hilos>h.png (máscara sobre la foto) y resultados-<hilos>h.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { correr, leer, escribir, liberarTodo } from '../../nodo-tarea.mjs'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const hilos = Number(process.argv[2] || 4)
const conLimpieza = process.argv[3] !== '0'
const modelos = process.argv[4]
const etiqueta = process.env.ETIQUETA || `${hilos}h${conLimpieza ? '' : '-sinlimpiar'}`
const casos = JSON.parse(readFileSync(`${AQUI}/casos/casos.json`, 'utf8'))
mkdirSync(`${AQUI}/salidas`, { recursive: true })

const iou = (m, gt) => {
  let i2 = 0, u2 = 0
  for (let i = 0; i < gt.width * gt.height; i++) {
    const p = m.data[i * 4 + 3] > 127, s = gt.data[i * 4] > 127
    if (p && s) i2++
    if (p || s) u2++
  }
  return i2 / Math.max(1, u2)
}

/** Punto más interior (distancia chaflán 3-4) de una región binaria: donde clicaría alguien para corregir. */
function masInterior(region, w, h) {
  const INF = 1e9, d = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) d[i] = region[i] ? INF : 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!d[i]) continue
    let v = d[i]
    if (x > 0) v = Math.min(v, d[i - 1] + 3)
    if (y > 0) { v = Math.min(v, d[i - w] + 3); if (x > 0) v = Math.min(v, d[i - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4) }
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) v = Math.min(v, 3)
    d[i] = v
  }
  let mejor = -1, bi = 0
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x; if (!d[i]) continue
    let v = d[i]
    if (x < w - 1) v = Math.min(v, d[i + 1] + 3)
    if (y < h - 1) { v = Math.min(v, d[i + w] + 3); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4); if (x > 0) v = Math.min(v, d[i + w - 1] + 4) }
    d[i] = v
    if (v > mejor) { mejor = v; bi = i }
  }
  return { x: bi % w, y: Math.floor(bi / w) }
}

const res = []
for (const [nombre, c] of Object.entries(casos)) {
  const img = await leer(`${AQUI}/casos/${nombre}.png`)
  const gt = await leer(`${AQUI}/casos/${nombre}-gt.png`)
  const op = { hilos, ...(modelos ? { modelos } : {}) }
  const r1 = await correr('segmentar', { imagen: img, puntos: [{ ...c.clic, etiqueta: 1 }], claveImagen: nombre, limpiar: conLimpieza }, op)
  // segundo clic sobre la misma imagen: solo decodificador (el embedding queda en memoria)
  const r2 = await correr('segmentar', { imagen: img, puntos: [{ ...c.clic, etiqueta: 1 }], claveImagen: nombre, limpiar: conLimpieza }, op)
  const v = iou(r1.salida.mascara, gt)
  // si un clic no basta, un segundo clic de corrección (positivo en lo que falta o negativo en lo que sobra)
  let v2 = null, clic2 = null
  if (v < 0.85) {
    const n = img.width * img.height, falta = new Uint8Array(n), sobra = new Uint8Array(n)
    let nf = 0, ns = 0
    for (let i = 0; i < n; i++) {
      const p = r1.salida.mascara.data[i * 4 + 3] > 127, g = gt.data[i * 4] > 127
      if (g && !p) { falta[i] = 1; nf++ } else if (p && !g) { sobra[i] = 1; ns++ }
    }
    clic2 = nf >= ns ? { ...masInterior(falta, img.width, img.height), etiqueta: 1 } : { ...masInterior(sobra, img.width, img.height), etiqueta: 0 }
    const r3 = await correr('segmentar', { imagen: img, puntos: [{ ...c.clic, etiqueta: 1 }, clic2], claveImagen: nombre, limpiar: conLimpieza }, op)
    v2 = +iou(r3.salida.mascara, gt).toFixed(3)
    r1.salida.mascara = r3.salida.mascara
  }
  // vista: la foto oscurecida fuera de la máscara
  const vista = { data: new Uint8ClampedArray(img.data), width: img.width, height: img.height }
  for (let i = 0; i < img.width * img.height; i++) {
    const a = r1.salida.mascara.data[i * 4 + 3] / 255
    for (let k = 0; k < 3; k++) vista.data[i * 4 + k] = img.data[i * 4 + k] * (0.25 + 0.75 * a) + (1 - a) * 40 * (k === 2 ? 1 : 0)
  }
  await escribir(vista, `${AQUI}/salidas/${nombre}-${etiqueta}.png`)
  const fila = {
    caso: nombre, iou: +v.toFixed(3), iou_2_clics: v2, clic2, puntaje: r1.salida.puntaje, indice: r1.salida.indice,
    ms_primer_clic: r1.ms.total, ms_codificador: r1.ms.codificador, ms_decodificador: r1.ms.decodificador,
    ms_sesiones: r1.ms.sesion, ms_clic_siguiente: r2.ms.total, ms_decodificador_2: r2.ms.decodificador,
  }
  res.push(fila)
  console.log(JSON.stringify(fila))
  await liberarTodo()   // como en el navegador: cada imagen empieza con sesiones nuevas
}
const media = res.reduce((s, r) => s + r.iou, 0) / res.length
const final = res.map((r) => r.iou_2_clics ?? r.iou)
console.log(`IoU 1 clic: media ${media.toFixed(3)} · mínimo ${Math.min(...res.map((r) => r.iou)).toFixed(3)}  |  con clic de corrección donde hizo falta: mínimo ${Math.min(...final).toFixed(3)} · ${hilos} hilo(s)`)
writeFileSync(`${AQUI}/resultados-${etiqueta}.json`, JSON.stringify(res, null, 1))
