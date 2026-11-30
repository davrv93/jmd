// Métricas de imagen para las pruebas de la IA (mismas fórmulas que pruebas/borrar/probar.mjs).
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const AQUI = fileURLToPath(new URL('.', import.meta.url))
const I = await import(join(AQUI, '..', '..', 'wt-ia', 'public', 'ia', 'imagen.mjs'))
export { I }

export function luminancia(img) {
  const n = img.width * img.height, L = new Float32Array(n)
  for (let i = 0; i < n; i++) L[i] = 0.299 * img.data[i * 4] + 0.587 * img.data[i * 4 + 1] + 0.114 * img.data[i * 4 + 2]
  return L
}
export function gradiente(img) {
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
export const erosionar = (M, w, h, r) => no(I.dilatar(no(M), w, h, r))
const media = (G, sel) => { let s = 0, n = 0; for (let i = 0; i < G.length; i++) if (sel(i)) { s += G[i]; n++ } return n ? s / n : 0 }

/** Gradiente en el anillo ±2 px del borde de Z dividido entre el de dentro y el de fuera: ≈ 1 = sin costura. */
export function costura(img, Z, w, h) {
  const G = gradiente(img)
  const exterior2 = I.dilatar(Z, w, h, 2), interior2 = erosionar(Z, w, h, 2)
  const dentro = erosionar(Z, w, h, 4), fuera = I.dilatar(Z, w, h, 24), fuera4 = I.dilatar(Z, w, h, 4)
  const anillo = media(G, (i) => exterior2[i] && !interior2[i])
  const gDentro = media(G, (i) => dentro[i]), gFuera = media(G, (i) => fuera[i] && !fuera4[i])
  return { anillo: +anillo.toFixed(1), dentro: +gDentro.toFixed(1), fuera: +gFuera.toFixed(1), razon: +(anillo / Math.max(1e-6, (gDentro + gFuera) / 2)).toFixed(2) }
}

/** Hueco 0/1 de una máscara RGBA (alfa·luminancia ≥ 0,25), al tamaño w×h. */
export function hueco(mascara, w, h) {
  let m = mascara
  if (m.width !== w || m.height !== h) m = I.redimensionar(m, w, h, 'bilineal')
  const out = new Uint8Array(w * h)
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = (m.data[p + 3] / 255) * (Math.max(m.data[p], m.data[p + 1], m.data[p + 2]) / 255) >= 0.25 ? 1 : 0
  return out
}

/** Píxeles distintos entre a y b fuera de la zona Z. */
export function cambiadosFuera(a, b, Z) {
  let n = 0
  for (let i = 0; i < Z.length; i++) if (!Z[i]) for (let c = 0; c < 4; c++) if (a.data[i * 4 + c] !== b.data[i * 4 + c]) { n++; break }
  return n
}

/** IoU de dos máscaras 0/1. */
export function iou(a, b) {
  let i2 = 0, u2 = 0
  for (let i = 0; i < a.length; i++) { if (a[i] && b[i]) i2++; if (a[i] || b[i]) u2++ }
  return u2 ? i2 / u2 : 1
}
