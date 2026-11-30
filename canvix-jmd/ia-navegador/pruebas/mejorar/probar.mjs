// Mejorar calidad (tarea «mejorar», Real-ESRGAN compacto) en Node, frente a Lanczos-3.
// Cada imagen en su resolución NATIVA (la «verdad»; muestras libres de scikit-image, no agrandadas antes) se
// reduce ×2 y ×4 con Lanczos-3 y se vuelve a agrandar con cada método.
// Métricas sobre la luma frente a la verdad: PSNR, SSIM medio (ventanas 8×8, paso 4) y nitidez = varianza del
// laplaciano (relativa a la de la verdad: 1,00 = igual de nítida). También tiempos a 4 y 1 hilos y las
// variantes del modelo (fp32, dni 0,5, fp16 de almacenamiento, int8) comparadas con la salida fp32.
//   node ia-navegador/pruebas/mejorar/probar.mjs            → resultados.json + comparacion-*.png
import { writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { correr, leer, escribir, liberarTodo, sharp, IA } from '../../nodo-tarea.mjs'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url))
const I = await import(`${IA}/imagen.mjs`)
mkdirSync(`${AQUI}/salidas`, { recursive: true })

const SK = `${RAIZ}ia-local/.venv/lib/python3.12/site-packages/skimage/data`
const CASOS = {                       // tamaños nativos: 512², 600×400, 741×500, 640×427 (JPEG), 500² (gráfico)
  persona: `${SK}/astronaut.png`,
  producto: `${SK}/coffee.png`,
  moto: `${SK}/motorcycle_left.png`,
  cohete: `${SK}/rocket.jpg`,
  logo: `${SK}/logo.png`,
}
const VARIANTES = process.env.VARIANTES ? JSON.parse(process.env.VARIANTES) : {}

const luma = (img) => { const n = img.width * img.height, y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2]; return y }
function psnr(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d } const mse = s / a.length; return mse === 0 ? 99 : 10 * Math.log10(255 * 255 / mse) }
function ssim(a, b, w, h) {
  const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2
  let tot = 0, n = 0
  for (let y = 0; y + 8 <= h; y += 4) for (let x = 0; x + 8 <= w; x += 4) {
    let ma = 0, mb = 0
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = (y + j) * w + x + i; ma += a[k]; mb += b[k] }
    ma /= 64; mb /= 64
    let va = 0, vb = 0, cv = 0
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const k = (y + j) * w + x + i; const da = a[k] - ma, db = b[k] - mb; va += da * da; vb += db * db; cv += da * db }
    va /= 63; vb /= 63; cv /= 63
    tot += ((2 * ma * mb + C1) * (2 * cv + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2)); n++
  }
  return tot / n
}
function nitidez(y, w, h) {
  let s = 0, s2 = 0, n = 0
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const k = j * w + i, l = 4 * y[k] - y[k - 1] - y[k + 1] - y[k - w] - y[k + w]
    s += l; s2 += l * l; n++
  }
  return s2 / n - (s / n) ** 2
}
const metricas = (img, gt) => {
  const a = luma(img), b = luma(gt)
  return { psnr: +psnr(a, b).toFixed(2), ssim: +ssim(a, b, gt.width, gt.height).toFixed(4), nitidez: +(nitidez(a, img.width, img.height) / nitidez(b, gt.width, gt.height)).toFixed(3) }
}

async function mosaicoComparacion(nombre, filas, x, y, t = 128, zoom = 2) {
  // filas: [[etiqueta, img], …] → una tira con el mismo recorte de cada una, ampliado ×zoom sin suavizar
  const piezas = []
  for (const [, img] of filas) {
    const r = I.recortar(img, x, y, t, t)
    piezas.push(await sharp(Buffer.from(r.data.buffer), { raw: { width: t, height: t, channels: 4 } }).resize(t * zoom, t * zoom, { kernel: 'nearest' }).png().toBuffer())
  }
  const T = t * zoom
  await sharp({ create: { width: T * piezas.length + 8 * (piezas.length - 1), height: T, channels: 4, background: '#ffffff' } })
    .composite(piezas.map((p, i) => ({ input: p, left: i * (T + 8), top: 0 }))).png().toFile(`${AQUI}/comparacion-${nombre}.png`)
  writeFileSync(`${AQUI}/comparacion-${nombre}.txt`, filas.map(([e]) => e).join(' | ') + '\n')
}

const res = { calidad: [], tiempos: [], variantes: [], mosaicos: [] }
const MOD = process.env.MODELOS_MEJORAR ? { modelos: process.env.MODELOS_MEJORAR } : {}
for (const [nombre, ruta] of Object.entries(CASOS)) {
  const g0 = await leer(ruta)
  const gt = I.recortar(g0, 0, 0, g0.width - (g0.width % 4), g0.height - (g0.height % 4))   // múltiplo de 4
  for (const f of [2, 4]) {
    const peq = I.redimensionar(gt, Math.round(gt.width / f), Math.round(gt.height / f), 'lanczos3')
    const lz = I.redimensionar(peq, gt.width, gt.height, 'lanczos3')
    const sal = (await correr('mejorar', { imagen: peq, escala: f }, { hilos: 4, ...MOD })).salida.imagen
    const fila = { caso: nombre, factor: f, lanczos: metricas(lz, gt), realesr: metricas(sal, gt) }
    if (f === 2) {
      const sal2 = (await correr('mejorar', { imagen: peq, escala: 2, via: 'entrada' }, { hilos: 4, ...MOD })).salida.imagen
      fila.realesr_via_entrada = metricas(I.redimensionar(sal2, gt.width, gt.height), gt)
    }
    res.calidad.push(fila)
    console.log(JSON.stringify(fila))
    if (nombre === 'persona' || nombre === 'producto') {
      const [cx, cy] = nombre === 'persona' ? [200, 60] : [250, 120]
      await mosaicoComparacion(`${nombre}-x${f}`, [['original 1024', gt], [`Lanczos ×${f}`, lz], [`Real-ESRGAN ×${f}`, sal]], cx, cy)
      await escribir(sal, `${AQUI}/salidas/${nombre}-x${f}-realesr.png`)
      await escribir(lz, `${AQUI}/salidas/${nombre}-x${f}-lanczos.png`)
    }
  }
}

// tiempos: ×2 de 512 px y ×4 de 256 px, 4 y 1 hilos (sesión ya creada: segunda corrida)
const p512 = await leer(`${RAIZ}ia-local/pruebas/entradas/persona-512.png`)
const p256 = I.redimensionar(p512, 256, 256, 'lanczos3')
for (const hilos of [4, 1]) {
  for (const [et, img, escala, via] of [['x2 de 512 px', p512, 2, 'salida'], ['x2 de 512 px (vía entrada)', p512, 2, 'entrada'], ['x4 de 256 px', p256, 4, 'salida']]) {
    await correr('mejorar', { imagen: I.recortar(img, 0, 0, 64, 64), escala }, { hilos })   // calienta la sesión
    const r = await correr('mejorar', { imagen: img, escala, via }, { hilos })
    const fila = { caso: et, hilos, ms: r.ms, mosaicos: r.salida.mosaicos }
    res.tiempos.push(fila)
    console.log(JSON.stringify(fila))
  }
}
// tamaño de mosaico: ×2 de 512 px, 4 hilos
for (const mosaico of [128, 192, 256, 512]) {
  await correr('mejorar', { imagen: I.recortar(p512, 0, 0, 64, 64), escala: 2, mosaico }, { hilos: 4 })
  const r = await correr('mejorar', { imagen: p512, escala: 2, mosaico }, { hilos: 4 })
  const fila = { mosaico, mosaicos: r.salida.mosaicos, ms_inferencia: r.ms.inferencia, ms_total: r.ms.total }
  res.mosaicos.push(fila)
  console.log(JSON.stringify(fila))
}
await liberarTodo()

// variantes del modelo: astronauta 256 → ×2, PSNR frente a la salida fp32, métricas frente al original y tiempo
const gtP = await leer(CASOS.persona)
const p256b = I.redimensionar(gtP, 256, 256, 'lanczos3')
const ref = (await correr('mejorar', { imagen: p256b, escala: 2 }, { hilos: 4 })).salida.imagen
const yref = luma(ref)
for (const [nombre, dir] of Object.entries(VARIANTES)) {
  if (!existsSync(dir)) continue
  await liberarTodo()
  try {
    await correr('mejorar', { imagen: I.recortar(p256b, 0, 0, 64, 64), escala: 2 }, { hilos: 4, modelos: dir })
    const r = await correr('mejorar', { imagen: p256b, escala: 2 }, { hilos: 4, modelos: dir })
    const t512 = await correr('mejorar', { imagen: p512, escala: 2 }, { hilos: 4, modelos: dir })
    const fila = { variante: nombre, psnr_vs_fp32: +psnr(luma(r.salida.imagen), yref).toFixed(2), frente_a_original: metricas(r.salida.imagen, gtP), ms_inferencia_x2_512: t512.ms.inferencia, ms_total_x2_512: t512.ms.total }
    res.variantes.push(fila)
    console.log(JSON.stringify(fila))
  } catch (e) {
    res.variantes.push({ variante: nombre, error: String(e.message || e).slice(0, 200) })
    console.log(nombre, 'ERROR', String(e.message || e).slice(0, 200))
  }
}
writeFileSync(`${AQUI}/resultados.json`, JSON.stringify(res, null, 1))
