// Casos de prueba del borrador mágico y de la expansión mágica (tarea «borrar», MI-GAN 512).
// Genera las entradas (fotos de ia-local/pruebas/entradas + texturas procedurales con su «verdad» sin
// objeto) y deja todo en ia-navegador/pruebas/borrar/entradas/. Sin dependencias fuera de sharp.
import { sharp, leer, escribir } from '../../nodo-tarea.mjs'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

export const AQUI = fileURLToPath(new URL('.', import.meta.url))
export const ENT = join(AQUI, 'entradas')
const FOTOS = join(AQUI, '..', '..', '..', 'ia-local', 'pruebas', 'entradas')
mkdirSync(ENT, { recursive: true })

// ── ruido de valor con octavas (determinista) ──
function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295 }
function ruido(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x, y, s, oct = 5) { let v = 0, a = 0.5, f = 1; for (let o = 0; o < oct; o++) { v += a * ruido(x * f, y * f, s + o); a *= 0.5; f *= 2 } return v }

export function textura(tipo, w, h, semilla = 1) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r, g, b
    if (tipo === 'arena') {
      const n = fbm(x / 90, y / 90, semilla), f = hash(x, y, semilla + 9)
      const t = 0.75 * n + 0.25 * f
      r = 194 + 50 * (t - 0.5); g = 168 + 45 * (t - 0.5); b = 120 + 35 * (t - 0.5)
    } else if (tipo === 'pasto') {
      const n = fbm(x / 7, y / 40, semilla), m = fbm(x / 120, y / 120, semilla + 5)
      const t = 0.7 * n + 0.3 * m
      r = 40 + 50 * t; g = 95 + 110 * t; b = 30 + 30 * t
    } else if (tipo === 'cielo') {
      const n = fbm(x / 160, y / 80, semilla, 6)
      const nube = Math.max(0, Math.min(1, (n - 0.48) * 4))
      const k = y / h
      r = 70 + 60 * k; g = 130 + 50 * k; b = 210 + 30 * k
      r += (245 - r) * nube; g += (245 - g) * nube; b += (250 - b) * nube
    } else if (tipo === 'ladrillo') {
      const fila = Math.floor(y / 48), off = fila % 2 ? 50 : 0
      const bx = ((x + off) % 100 + 100) % 100, by = y % 48
      const junta = bx < 5 || by < 5
      const k = hash(Math.floor((x + off) / 100), fila, semilla)
      const n = fbm(x / 6, y / 6, semilla + 3, 3)
      if (junta) { r = g = b = 175 + 40 * (n - 0.5) }
      else { r = 150 + 40 * k + 40 * (n - 0.5); g = 70 + 20 * k + 25 * (n - 0.5); b = 50 + 15 * k + 20 * (n - 0.5) }
    }
    const p = (y * w + x) * 4
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255
  }
  return { data, width: w, height: h }
}

async function svgSobre(img, svg) {
  const base = sharp(Buffer.from(img.data.buffer), { raw: { width: img.width, height: img.height, channels: 4 } })
  const { data, info } = await base.composite([{ input: Buffer.from(svg) }]).raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
}
async function mascaraSvg(w, h, cuerpo) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="black"/>${cuerpo}</svg>`
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
}

/** Cinco casos de borrado: { nombre, imagen, mascara, verdad? } */
export async function casosBorrar() {
  const c = []
  // 1) objeto pequeño sobre textura (con verdad): disco rojo sobre pasto
  {
    const verdad = textura('pasto', 1024, 768, 3)
    const imagen = await svgSobre(verdad, `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768"><circle cx="610" cy="380" r="70" fill="#d62828"/><circle cx="590" cy="360" r="18" fill="#ffd6d6"/></svg>`)
    const mascara = await mascaraSvg(1024, 768, `<circle cx="610" cy="380" r="80" fill="white"/>`)
    c.push({ nombre: '1-objeto-en-pasto', imagen, mascara, verdad })
  }
  // 2) texto / marca de agua sobre pared de ladrillo (con verdad)
  {
    const verdad = textura('ladrillo', 1024, 768, 7)
    const texto = `<text x="512" y="420" font-family="Helvetica, Arial, sans-serif" font-size="120" font-weight="700" text-anchor="middle" transform="rotate(-12 512 384)"`
    const imagen = await svgSobre(verdad, `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768">${texto} fill="white" fill-opacity="0.75">MUESTRA</text></svg>`)
    const mascara = await mascaraSvg(1024, 768, `${texto} fill="white" stroke="white" stroke-width="14" stroke-linejoin="round">MUESTRA</text>`)
    c.push({ nombre: '2-marca-en-ladrillo', imagen, mascara, verdad })
  }
  // 3) objeto grande (del tamaño de una persona): el transbordador de la foto del astronauta
  {
    const imagen = await leer(join(FOTOS, 'persona-1024.png'))
    const mascara = await mascaraSvg(1024, 1024, `<path d="M725 0 L915 0 L925 230 L950 420 L945 600 L640 615 L672 420 L700 230 Z" fill="white"/>`)
    c.push({ nombre: '3-transbordador', imagen, mascara })
  }
  // 4) cable fino que cruza un cielo (con verdad)
  {
    const verdad = textura('cielo', 1024, 768, 11)
    const imagen = await svgSobre(verdad, `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="768"><path d="M-10 250 Q 500 520 1040 300" stroke="#1d1d22" stroke-width="4" fill="none"/></svg>`)
    const mascara = await mascaraSvg(1024, 768, `<path d="M-10 250 Q 500 520 1040 300" stroke="white" stroke-width="18" fill="none"/>`)
    c.push({ nombre: '4-cable-en-cielo', imagen, mascara, verdad })
  }
  // 5) objeto real sobre madera: la cucharita junto a la taza (dos trazos separados: mango y cuchara)
  {
    const imagen = await leer(join(FOTOS, 'producto-1024.png'))
    const mascara = await mascaraSvg(imagen.width, imagen.height,
      `<path d="M716 100 L700 250 L652 400 L615 440" stroke="white" stroke-width="50" stroke-linecap="round" stroke-linejoin="round" fill="none"/>` +
      `<ellipse cx="626" cy="486" rx="90" ry="80" fill="white"/>` +
      `<circle cx="70" cy="380" r="26" fill="white"/>`)
    c.push({ nombre: '5-cucharita-y-mancha', imagen, mascara })
  }
  return c
}

/** Casos de expansión sobre fondos tipo textura: { nombre, imagen, ancho, alto, x, y } */
export async function casosExpandir() {
  const madera = await leer(join(FOTOS, 'producto-1024.png'))
  const { recortar } = await import(join(AQUI, '..', '..', '..', 'wt-ia', 'public', 'ia', 'imagen.mjs'))
  return [
    { nombre: 'E1-arena', imagen: textura('arena', 512, 512, 21), ancho: 1024, alto: 768, x: 256, y: 128 },
    { nombre: 'E2-pasto', imagen: textura('pasto', 600, 400, 22), ancho: 1000, alto: 800, x: 0, y: 200 },
    { nombre: 'E3-madera-foto', imagen: recortar(madera, 780, 0, 244, 300), ancho: 600, alto: 600, x: 178, y: 150 },
    { nombre: 'E4-cielo-grande', imagen: textura('cielo', 1024, 768, 23), ancho: 1600, alto: 1200, x: 288, y: 216 },
  ]
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const k of await casosBorrar()) {
    await escribir(k.imagen, join(ENT, `${k.nombre}.png`))
    await escribir(k.mascara, join(ENT, `${k.nombre}-mascara.png`))
  }
  for (const k of await casosExpandir()) await escribir(k.imagen, join(ENT, `${k.nombre}.png`))
  console.log('entradas en', ENT)
}
