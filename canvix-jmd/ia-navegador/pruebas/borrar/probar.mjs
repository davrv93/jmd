// Prueba la tarea «borrar» (MI-GAN 512) en Node con el MISMO código del navegador.
//   node ia-navegador/pruebas/borrar/probar.mjs [hilos=4] [--sin-imagenes]
// Por caso: ms (total / inferencia), píxeles cambiados FUERA de la zona permitida (debe ser 0),
// métrica de costura y, si hay «verdad», PSNR del hueco frente a ella. RSS pico del proceso.
// Salidas: salidas/<caso>.png (antes | máscara | después) y salidas/resultados-<hilos>h.json
import { correr, escribir, liberarTodo } from '../../nodo-tarea.mjs'
import { casosBorrar, casosExpandir, AQUI } from './casos.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const I = await import(join(AQUI, '..', '..', '..', 'wt-ia', 'public', 'ia', 'imagen.mjs'))
const B = await import(join(AQUI, '..', '..', '..', 'wt-ia', 'public', 'ia', 'tareas', 'borrar.mjs'))
const HILOS = Number(process.argv[2] || 4)
const MODELO = process.env.MODELO || 'migan'
const SUF = MODELO === 'migan' ? '' : `-${MODELO}`
const CON_IMAGENES = !process.argv.includes('--sin-imagenes')
const SAL = join(AQUI, 'salidas'); mkdirSync(SAL, { recursive: true })

let rssPico = 0
const base = process.memoryUsage().rss
const muestreo = setInterval(() => { rssPico = Math.max(rssPico, process.memoryUsage().rss) }, 20)

// ── métricas ──
function luminancia(img) {
  const n = img.width * img.height, L = new Float32Array(n)
  for (let i = 0; i < n; i++) L[i] = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2]
  return L
}
function gradiente(img) {
  const { width: w, height: h } = img, L = luminancia(img), G = new Float32Array(w * h)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (dx, dy) => L[(y + dy) * w + x + dx]
    const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1)
    const gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1)
    G[y * w + x] = Math.hypot(gx, gy)
  }
  return G
}
const no = (M) => M.map((v) => (v ? 0 : 1))
const erosionar = (M, w, h, r) => no(I.dilatar(no(M), w, h, r))
function media(G, sel) { let s = 0, n = 0; for (let i = 0; i < G.length; i++) if (sel(i)) { s += G[i]; n++ } return n ? s / n : 0 }

/** Costura en el borde de la zona Z (Uint8Array): gradiente medio en el anillo ±2 px del borde
 *  dividido entre el gradiente medio de dentro (relleno) y de fuera (sin tocar). ≈ 1 = sin costura. */
function costura(img, Z, w, h) {
  const G = gradiente(img)
  const exterior2 = I.dilatar(Z, w, h, 2), interior2 = erosionar(Z, w, h, 2)
  const dentro = erosionar(Z, w, h, 4), fuera = I.dilatar(Z, w, h, 24), fuera4 = I.dilatar(Z, w, h, 4)
  const anillo = media(G, (i) => exterior2[i] && !interior2[i])
  const gDentro = media(G, (i) => dentro[i]), gFuera = media(G, (i) => fuera[i] && !fuera4[i])
  return { anillo: +anillo.toFixed(1), dentro: +gDentro.toFixed(1), fuera: +gFuera.toFixed(1), razon: +(anillo / Math.max(1e-6, (gDentro + gFuera) / 2)).toFixed(2) }
}
function psnr(a, b, Z) {
  let e = 0, n = 0
  for (let i = 0; i < Z.length; i++) if (Z[i]) for (let c = 0; c < 3; c++) { const d = a.data[i * 4 + c] - b.data[i * 4 + c]; e += d * d; n++ }
  return n ? +(10 * Math.log10((255 * 255) / (e / n))).toFixed(1) : null
}
function lado(...imgs) {
  const h = Math.max(...imgs.map((i) => i.height)), w = imgs.reduce((s, i) => s + i.width, 0) + 8 * (imgs.length - 1)
  const out = I.crear(w, h, [255, 255, 255, 255])
  let x = 0
  for (const im of imgs) { I.pegar(out, im, x, 0); x += im.width + 8 }
  return out
}

const res = { hilos: HILOS, modelo: MODELO, borrar: [], expandir: [] }
for (const k of await casosBorrar()) {
  const { width: w, height: h } = k.imagen
  const entrada = I.clonar(k.imagen)
  const { salida, ms } = await correr('borrar', { modo: 'borrar', modelo: MODELO, imagen: I.clonar(k.imagen), mascara: k.mascara }, { hilos: HILOS })
  const H = B.huecoDeMascara(k.mascara, w, h)
  const rD = Math.max(3, Math.round(Math.max(w, h) / 256))
  const Z = I.dilatar(H, w, h, rD) // zona permitida = hueco ampliado rD px
  let fuera = 0
  for (let i = 0; i < Z.length; i++) if (!Z[i]) for (let c = 0; c < 4; c++) if (salida.imagen.data[i * 4 + c] !== entrada.data[i * 4 + c]) { fuera++; break }
  const r = {
    caso: k.nombre, tamano: `${w}×${h}`, recortes: salida.recortes, detalle: salida.detalle, ms_total: ms.total, ms_inferencia: ms.inferencia, ms_sesion: ms.sesion,
    px_cambiados_fuera: fuera,
    costura_borde_zona: costura(salida.imagen, Z, w, h),
    costura_borde_trazo: costura(salida.imagen, H, w, h),
    ...(k.verdad ? { costura_verdad: costura(k.verdad, Z, w, h), psnr_hueco_vs_verdad: psnr(salida.imagen, k.verdad, H) } : {}),
  }
  res.borrar.push(r)
  console.log(JSON.stringify(r))
  if (CON_IMAGENES) {
    const m = I.crear(w, h, [0, 0, 0, 255])
    for (let i = 0; i < H.length; i++) if (H[i]) m.data.set([255, 255, 255, 255], i * 4)
    await escribir(I.redimensionar(lado(entrada, m, salida.imagen), Math.round((w * 3 + 16) / 2), Math.round(h / 2)), join(SAL, `${k.nombre}${SUF}.png`))
    await escribir(salida.imagen, join(SAL, `${k.nombre}${SUF}-resultado.png`))
  }
}

const ESTRATEGIAS = (process.env.ESTRATEGIAS || 'espejo,franjas').split(',')
for (const est of ESTRATEGIAS) for (const k of await casosExpandir()) {
  const { salida, ms } = await correr('borrar', { modo: 'expandir', modelo: MODELO, estrategia: est, imagen: I.clonar(k.imagen), ancho: k.ancho, alto: k.alto, x: k.x, y: k.y }, { hilos: HILOS })
  const { width: W, height: H } = salida.imagen
  const e = salida.escala
  const ox = Math.round(k.x * e), oy = Math.round(k.y * e)
  const orig = e === 1 ? k.imagen : I.redimensionar(k.imagen, k.imagen.width * e, k.imagen.height * e, 'bilineal')
  const K = new Uint8Array(W * H)
  let distintos = 0
  for (let y = 0; y < orig.height; y++) for (let x = 0; x < orig.width; x++) {
    const X = ox + x, Y = oy + y
    if (X < 0 || Y < 0 || X >= W || Y >= H) continue
    K[Y * W + X] = 1
    for (let c = 0; c < 4; c++) if (salida.imagen.data[(Y * W + X) * 4 + c] !== orig.data[(y * orig.width + x) * 4 + c]) { distintos++; break }
  }
  const nuevos = no(K)
  const r = {
    caso: k.nombre, estrategia: est, de: `${k.imagen.width}×${k.imagen.height}`, a: `${W}×${H}`, escala: +e.toFixed(3), ventanas: salida.ventanas, escala_trabajo: salida.escalaTrabajo,
    ms_total: ms.total, ms_inferencia: ms.inferencia, px_originales_cambiados: distintos,
    costura_borde_original: costura(salida.imagen, nuevos, W, H),
  }
  res.expandir.push(r)
  console.log(JSON.stringify(r))
  if (CON_IMAGENES) {
    const marco = I.crear(W, H, [40, 40, 40, 255]); I.pegar(marco, orig, ox, oy)
    await escribir(I.redimensionar(lado(marco, salida.imagen), Math.round((W * 2 + 8) / 2), Math.round(H / 2)), join(SAL, `${k.nombre}-${est}${SUF}.png`))
    await escribir(salida.imagen, join(SAL, `${k.nombre}-${est}${SUF}-resultado.png`))
  }
}
clearInterval(muestreo)
await liberarTodo()
res.rss_base_mb = Math.round(base / 2 ** 20)
res.rss_pico_extra_mb = Math.round((rssPico - base) / 2 ** 20)
console.log(`RSS base ${res.rss_base_mb} MB, pico extra ${res.rss_pico_extra_mb} MB (${HILOS} hilos)`)
writeFileSync(join(SAL, `resultados-${MODELO}-${HILOS}h.json`), JSON.stringify(res, null, 1))
