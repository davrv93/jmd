// Evalúa la tarea «ocr» en Node (onnxruntime-node, mismo código que el navegador) sobre los carteles.
//   node ia-navegador/pruebas/ocr/evaluar.mjs [hilos=4] [variante=fp32|int8] [ladoDet=960]
// Precisión por caracteres = 1 − Levenshtein(predicho, verdadero) / largo(verdadero), con espacios normalizados.
// Se reportan dos órdenes: el de lectura del OCR tal cual y el de mejor emparejamiento por línea.
import { correr, leer, liberarTodo } from '../../nodo-tarea.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const HILOS = Number(process.argv[2] || 4)
const VARIANTE = process.argv[3] || 'fp32'
const LADO = Number(process.argv[4] || 960)
const carteles = JSON.parse(readFileSync(`${AQUI}/carteles.json`, 'utf8'))

if (VARIANTE === 'int8') {
  const m = await import(new URL('../../../wt-ia/public/ia/tareas/ocr.mjs', import.meta.url).href)
  m.MODELOS.det.archivo = process.env.DET_INT8 || 'ppocrv5-det-mobile-int8.onnx'
  m.MODELOS.rec.archivo = process.env.REC_INT8 || 'ppocrv5-rec-latin-mobile-int8.onnx'
}
if (process.env.SOLO_DET_INT8) { const m = await import(new URL('../../../wt-ia/public/ia/tareas/ocr.mjs', import.meta.url).href); m.MODELOS.det.archivo = 'ppocrv5-det-mobile-int8.onnx' }
if (process.env.SOLO_REC_INT8) { const m = await import(new URL('../../../wt-ia/public/ia/tareas/ocr.mjs', import.meta.url).href); m.MODELOS.rec.archivo = 'ppocrv5-rec-latin-mobile-int8.onnx' }

function lev(a, b) {
  a = [...a]; b = [...b]
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const dist = (a, b) => Math.round(Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])))
const norm = (s) => s.replace(/\s+/g, ' ').trim()

const informe = { hilos: HILOS, variante: VARIANTE, ladoDet: LADO, carteles: {} }
const rssInicio = process.memoryUsage().rss
let rssPico = rssInicio
const vigia = setInterval(() => { rssPico = Math.max(rssPico, process.memoryUsage().rss) }, 20)
for (const [nombre, c] of Object.entries(carteles)) {
  const img = await leer(`${AQUI}/${c.archivo}`)
  // 1.ª corrida (crea sesiones) y 2.ª (caliente) para el tiempo
  const r1 = await correr('ocr', { imagen: img, ladoDet: LADO }, { hilos: HILOS })
  const r2 = await correr('ocr', { imagen: img, ladoDet: LADO }, { hilos: HILOS })
  const { salida } = r2
  const verdad = c.lineas.map((l) => l.texto)
  const pred = salida.texto.split('\n')
  const v = norm(verdad.join(' ')), p = norm(pred.join(' '))
  const accLectura = 1 - lev(p, v) / [...v].length
  // mejor emparejamiento: cada línea verdadera con la línea predicha más parecida (sin repetir)
  const usadas = new Set()
  let err = 0, tot = 0
  for (const t of verdad) {
    let mejor = null
    for (let i = 0; i < pred.length; i++) { if (usadas.has(i)) continue; const d = lev(norm(pred[i]), norm(t)); if (!mejor || d < mejor.d) mejor = { d, i } }
    if (mejor) usadas.add(mejor.i)
    err += mejor ? mejor.d : [...t].length; tot += [...t].length
  }
  for (let i = 0; i < pred.length; i++) if (!usadas.has(i)) err += [...norm(pred[i])].length   // líneas inventadas
  const accLineas = 1 - err / tot
  // tamaño de letra: para cada línea verdadera, la caja cuyo texto se le parece más
  const tam = verdad.map((t, i) => {
    let mejor = null
    for (const cj of salida.cajas) { const d = lev(cj.texto, t) / t.length; if (!mejor || d < mejor.d) mejor = { d, cj } }
    return mejor && mejor.d < 0.5 ? { verdad: c.lineas[i].tam, alto: mejor.cj.alto, estimado: mejor.cj.tamanoLetra, ratio: +(c.lineas[i].tam / mejor.cj.alto).toFixed(3), angulo: mejor.cj.angulo, color: mejor.cj.color, colorVerdad: c.lineas[i].color, dColor: dist(mejor.cj.color, c.lineas[i].color) } : null
  })
  informe.carteles[nombre] = {
    precision_lectura: +accLectura.toFixed(4), precision_lineas: +accLineas.toFixed(4),
    ms_primera: r1.ms, ms_caliente: r2.ms, cajas: salida.cajas.length,
    predicho: pred, verdad, tamanos: tam,
  }
  console.log(`${nombre.padEnd(8)} hilos=${HILOS} ${VARIANTE} lado=${LADO}  precisión ${(accLectura * 100).toFixed(1)} % (lectura) / ${(accLineas * 100).toFixed(1)} % (por línea)  ` +
    `1.ª ${r1.ms.total} ms (sesión ${r1.ms.sesion}) · caliente ${r2.ms.total} ms (det ${r2.ms.det}, rec ${r2.ms.rec}, post ${r2.ms.postDet})  cajas ${salida.cajas.length}`)
  await liberarTodo()
}
clearInterval(vigia)
informe.rss_pico_extra_mb = Math.round((rssPico - rssInicio) / 2 ** 20)
const errTam = Object.values(informe.carteles).flatMap((c) => c.tamanos.filter(Boolean).map((t) => Math.abs(t.estimado - t.verdad) / t.verdad)).sort((a, b) => a - b)
informe.error_tamano_letra = { mediana: +errTam[errTam.length >> 1].toFixed(3), max: +errTam[errTam.length - 1].toFixed(3) }
console.log(`error del tamaño de letra estimado: mediana ${(informe.error_tamano_letra.mediana * 100).toFixed(0)} %, máx ${(informe.error_tamano_letra.max * 100).toFixed(0)} %`)
const dc = Object.values(informe.carteles).flatMap((c) => c.tamanos.filter(Boolean).map((t) => t.dColor)).sort((a, b) => a - b)
informe.error_color = { mediana: dc[dc.length >> 1], max: dc[dc.length - 1], bien_menor_40: dc.filter((d) => d < 40).length + '/' + dc.length }
console.log(`color del texto: distancia RGB mediana ${informe.error_color.mediana}, máx ${informe.error_color.max}, ${informe.error_color.bien_menor_40} con distancia < 40`)
const ratios = Object.values(informe.carteles).flatMap((c) => c.tamanos.filter(Boolean).map((t) => t.ratio)).sort((a, b) => a - b)
informe.kLetra_mediana = ratios[ratios.length >> 1]
console.log(`RSS pico extra (Node) ${informe.rss_pico_extra_mb} MB · tamaño de letra / alto de caja: mediana ${informe.kLetra_mediana} (rango ${ratios[0]}–${ratios[ratios.length - 1]})`)
writeFileSync(`${AQUI}/resultado-${VARIANTE}-h${HILOS}-l${LADO}.json`, JSON.stringify(informe, null, 1))
