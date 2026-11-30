// ¿Dejan costuras los mosaicos? Compara la salida por mosaicos (128 y 192 px) con la de una sola ventana
// (mosaico 1024) en la misma imagen: diferencia máxima y PSNR, en total y solo en las franjas de unión.
// Además, alfa: recorta el fondo de la persona (tarea «fondo») y la agranda ×2; mide el halo oscuro del borde.
import { fileURLToPath } from 'node:url'
import { correr, leer, escribir, IA } from '../../nodo-tarea.mjs'
const AQUI = fileURLToPath(new URL('.', import.meta.url))
const I = await import(`${IA}/imagen.mjs`)
const SK = fileURLToPath(new URL('../../../ia-local/.venv/lib/python3.12/site-packages/skimage/data/', import.meta.url))
const img = await leer(`${SK}/coffee.png`)   // 600×400
const una = (await correr('mejorar', { imagen: img, escala: 2, mosaico: 1024 }, { hilos: 4 })).salida.imagen
for (const mosaico of [128, 192]) {
  const r = (await correr('mejorar', { imagen: img, escala: 2, mosaico }, { hilos: 4 })).salida
  let max = 0, s = 0, maxU = 0, sU = 0, nU = 0
  const tx = Math.ceil(img.width / Math.ceil(img.width / mosaico)), ty = Math.ceil(img.height / Math.ceil(img.height / mosaico))
  for (let y = 0; y < una.height; y++) for (let x = 0; x < una.width; x++) {
    const i = (y * una.width + x) * 4
    const union = (x / 2) % tx < 2 || (x / 2) % tx > tx - 2 || (y / 2) % ty < 2 || (y / 2) % ty > ty - 2
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(una.data[i + c] - r.imagen.data[i + c])
      max = Math.max(max, d); s += d * d
      if (union) { maxU = Math.max(maxU, d); sU += d * d; nU++ }
    }
  }
  const psnr = (q, n) => (q === 0 ? 99 : 10 * Math.log10(255 * 255 / (q / n))).toFixed(1)
  console.log(JSON.stringify({ mosaico, mosaicos: r.mosaicos, dif_max: max, psnr_total: psnr(s, una.width * una.height * 3), dif_max_uniones: maxU, psnr_uniones: psnr(sU, nU) }))
}
// alfa
const p = await leer(fileURLToPath(new URL('../../../ia-local/pruebas/entradas/persona-512.png', import.meta.url)))
const sinFondo = (await correr('fondo', { imagen: p })).salida.imagen
const x2 = (await correr('mejorar', { imagen: sinFondo, escala: 2 }, { hilos: 4 })).salida.imagen
// luma media de los píxeles semitransparentes del borde (alfa 32..224) antes y después
const borde = (im) => { let s = 0, n = 0; for (let i = 0; i < im.width * im.height; i++) { const a = im.data[i * 4 + 3]; if (a > 32 && a < 224) { s += 0.299 * im.data[i * 4] + 0.587 * im.data[i * 4 + 1] + 0.114 * im.data[i * 4 + 2]; n++ } } return (s / n).toFixed(1) }
console.log(JSON.stringify({ alfa: { luma_borde_entrada: borde(sinFondo), luma_borde_x2: borde(x2), tamano: [x2.width, x2.height] } }))
await escribir(x2, `${AQUI}/salidas/persona-sin-fondo-x2.png`)
