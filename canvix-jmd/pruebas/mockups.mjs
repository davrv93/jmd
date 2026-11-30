// E1-A4 · Panel «Mockups» sin ventanas: polera, taza, celular y caja con perspectiva correcta y PNG.
//   Diseño = PNG de patrón 1080×1080 puesto como fondo (esquinas rojo/verde/azul/amarillo, disco negro al centro).
//   Por cada producto: el PNG exportado es 1600×1600 y, en los puntos donde la transformación del panel
//   (data-probe, la MISMA que invierte el warp) dice que caen las esquinas y el centro del diseño,
//   el PNG tiene el color de ese bloque. Además: celular y caja con perspectiva (lados no paralelos),
//   taza con curvatura de cilindro (las filas se arquean hacia abajo en el frente).
// Uso: BASE=http://localhost:3012/canvix DB=canvix_editor ~/.nvm/versions/node/v24.2.0/bin/node pruebas/mockups.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { lanzar, nuevoInforme, nuevoContexto, crearDiseno, subir, guardar, guardarInforme } from './lib.mjs'

const DIR = new URL('./capturas/', import.meta.url).pathname
const TMP = new URL('./logs/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true }); mkdirSync(TMP, { recursive: true })
const DB = process.env.DB || 'canvix_editor'
const inf = nuevoInforme()
const browser = await lanzar()
const A = await nuevoContexto(browser, inf, 'A', { acceptDownloads: true })
const p = A.page
const dialogos = []
p.on('dialog', (d) => { dialogos.push(`${d.type()}: ${d.message()}`); d.dismiss() })

// ── PNG de patrón (sin dependencias) ──
const COLORES = { rojo: [225, 35, 35], verde: [30, 170, 60], azul: [35, 75, 220], amarillo: [245, 200, 20], negro: [15, 15, 15] }
function chunk(t, d) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
function patron(n = 1080) {
  const b = Math.round(n * 0.16), filas = []
  for (let y = 0; y < n; y++) {
    const f = Buffer.alloc(1 + n * 3)
    for (let x = 0; x < n; x++) {
      let c = (x % 108 < 3 || y % 108 < 3) ? [200, 205, 212] : [250, 250, 250]
      if (x < b && y < b) c = COLORES.rojo
      else if (x >= n - b && y < b) c = COLORES.verde
      else if (x >= n - b && y >= n - b) c = COLORES.azul
      else if (x < b && y >= n - b) c = COLORES.amarillo
      else if ((x - n / 2) ** 2 + (y - n / 2) ** 2 < (n * 0.09) ** 2) c = COLORES.negro
      f[1 + x * 3] = c[0]; f[2 + x * 3] = c[1]; f[3 + x * 3] = c[2]
    }
    filas.push(f)
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ih), chunk('IDAT', deflateSync(Buffer.concat(filas))), chunk('IEND', Buffer.alloc(0))])
}
/** color → nombre del bloque más cercano por croma (resiste sombras y la mezcla «multiplicar») */
function clasificar([r, g, b]) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  if (max < 70) return 'negro'
  if (max - min < 40) return max > 160 ? 'blanco' : 'gris'
  if (r > 150 && g > 120 && b < 100) return 'amarillo'
  if (r >= g && r >= b) return 'rojo'
  if (g >= r && g >= b) return 'verde'
  return 'azul'
}

// ── diseño: el patrón ocupa toda la página ──
await crearDiseno(p)
await subir(p, { name: 'patron-mockup.png', mimeType: 'image/png', buffer: patron() }, /Imagen subida a tu biblioteca/)
// la subida la pone en el lienzo y seleccionada: se quita y se usa «Usar imagen como fondo» (cubre la página exacta)
await p.evaluate(() => document.activeElement?.blur?.())
await p.keyboard.press('Delete')
await p.waitForTimeout(300)
await p.locator('[aria-label="Usar imagen como fondo"]').first().dispatchEvent('click')
await p.getByText('Puesta como fondo').first().waitFor({ timeout: 10000 })
const id = await guardar(p)

// ── panel Mockups ──
const t0 = Date.now()
await p.locator('[aria-label="Mockups"]').first().click()
await p.locator('img[data-mockup="polera"]').waitFor({ timeout: 30000 })
await p.waitForFunction(() => document.querySelectorAll('img[data-thumb]').length === 4, null, { timeout: 30000 })
inf.ok('el panel muestra 4 mockups (polera, taza, celular, caja)', true, `${((Date.now() - t0) / 1000).toFixed(1)} s hasta las 4 miniaturas`)
await p.screenshot({ path: `${DIR}/editor-mockups-panel.png` })

const ESPERADO = ['rojo', 'verde', 'azul', 'amarillo', 'negro']
const resumen = {}
for (const [mid, nombre] of [['polera', 'Polera'], ['taza', 'Taza'], ['celular', 'Celular'], ['caja', 'Caja']]) {
  await p.locator(`[aria-label="Mockup ${nombre}"]`).click()
  await p.locator(`img[data-mockup="${mid}"]`).waitFor({ timeout: 15000 })
  const probe = JSON.parse(await p.locator(`img[data-mockup="${mid}"]`).getAttribute('data-probe'))
  const t1 = Date.now()
  const descarga = p.waitForEvent('download', { timeout: 30000 })
  await p.getByRole('button', { name: /Descargar PNG/ }).click()
  const dl = await descarga
  const ruta = `${TMP}/mockup-${mid}.png`
  await dl.saveAs(ruta)
  const ms = Date.now() - t1
  const png = readFileSync(ruta)
  writeFileSync(`${DIR}/editor-mockup-${mid}.png`, png)
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
  // decodifica el PNG exportado en el navegador y mide en los puntos del probe (promedio 7×7)
  const colores = await p.evaluate(async ({ b64, probe }) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + b64
    await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const g = c.getContext('2d'); g.drawImage(img, 0, 0)
    return probe.map(([u, v]) => {
      const x = Math.round(u * img.width), y = Math.round(v * img.height)
      const d = g.getImageData(x - 3, y - 3, 7, 7).data
      const s = [0, 0, 0]
      for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2] }
      return s.map((v) => Math.round(v / 49))
    })
  }, { b64: png.toString('base64'), probe })
  const vistos = colores.slice(0, 5).map(clasificar)
  const okColores = vistos.every((c, i) => c === ESPERADO[i])
  // geometría (en píxeles de la vista de 640)
  const P = probe.map(([u, v]) => [u * 1000, v * 1000])
  const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI
  const difAng = (x, y) => Math.abs(((x - y + 540) % 360) - 180)
  const lado = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
  const sup = lado(P[0], P[1]), inf_ = lado(P[3], P[2]), izq = lado(P[0], P[3]), der = lado(P[1], P[2])
  const noParal = Math.max(difAng(ang(P[0], P[1]), ang(P[3], P[2])), difAng(ang(P[0], P[3]), ang(P[1], P[2])))
  let geo = ''
  let okGeo = true
  if (mid === 'celular' || mid === 'caja') {
    okGeo = noParal > 1 && (Math.abs(sup / inf_ - 1) > 0.02 || Math.abs(izq / der - 1) > 0.02)
    geo = `perspectiva: lados opuestos no paralelos ${noParal.toFixed(1)}°, superior/inferior ${(sup / inf_).toFixed(3)}, izq/der ${(izq / der).toFixed(3)}`
  } else if (mid === 'taza') {
    okGeo = P[5][1] - (P[0][1] + P[1][1]) / 2 > 5
    geo = `cilindro: el centro de la fila superior baja ${(P[5][1] - (P[0][1] + P[1][1]) / 2).toFixed(1)} u respecto de sus extremos`
  } else {
    okGeo = Math.abs(sup - inf_) < 2
    geo = `pecho: impresión frontal con curvatura leve (sup/inf ${(sup / inf_).toFixed(3)})`
  }
  resumen[mid] = { ms, w, h, vistos, colores: colores.slice(0, 5), geo }
  inf.ok(`${nombre}: PNG 1600×1600 exportado`, w === 1600 && h === 1600, `${(png.length / 1024).toFixed(0)} KB en ${(ms / 1000).toFixed(2)} s`)
  inf.ok(`${nombre}: esquinas y centro del diseño caen donde dice la transformación`, okColores, `esperado ${ESPERADO.join('/')} · visto ${vistos.join('/')}`)
  inf.ok(`${nombre}: geometría`, okGeo, geo)
}

// cambio de color del producto
await p.locator('[aria-label="Mockup Polera"]').click()
await p.locator('img[data-mockup="polera"]').waitFor()
const antes = await p.locator('img[data-mockup="polera"]').getAttribute('src')
await p.getByRole('radio', { name: 'Negro' }).click()
await p.waitForFunction((a) => document.querySelector('img[data-mockup="polera"]')?.getAttribute('src') !== a, antes, { timeout: 10000 })
inf.ok('cambiar el color del producto actualiza la vista', true)
await p.screenshot({ path: `${DIR}/editor-mockups-polera-negra.png` })

inf.ok('0 diálogos nativos', dialogos.length === 0, dialogos.join(' | '))
inf.ok('0 errores de consola / red', inf.problemas.length === 0, `${inf.problemas.length} problemas`)
inf.mockups = resumen
if (id && process.env.BORRAR !== '0') {
  try { execFileSync('docker', ['exec', 'canvix-local-db', 'psql', '-U', 'canvix', '-d', DB, '-Atc', `delete from "Design" where id = '${id.replace(/[^A-Za-z0-9_-]/g, '')}'`]) } catch {}
}
await browser.close()
guardarInforme(DIR, 'editor-mockups-informe.json', inf)
console.log(inf.checks.join('\n'))
console.log(`\nProblemas (${inf.problemas.length}):\n` + inf.problemas.slice(0, 20).join('\n'))
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
