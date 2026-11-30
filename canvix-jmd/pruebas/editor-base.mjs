// E0-A2 · Prueba base sin ventanas del Canvix LOCAL:
//   diseño anónimo → texto → subir PNG generado → guardar → enlace → abrirlo en otro contexto nuevo
//   y comprobar (en el lienzo Konva, no solo en el JSON) que el texto y la imagen se ven. 0 errores de consola.
// Uso: ~/.nvm/versions/node/v24.2.0/bin/node pruebas/base.mjs   (BASE=http://localhost:3000/canvix por defecto)
import { mkdirSync } from 'node:fs'
import {
  BASE, lanzar, nuevoInforme, nuevoContexto, texto, crearDiseno, agregarTitulo, subir, guardar,
  leerDiseno, elementos, enlaceCompartir, borrarDiseno, pngPrueba, guardarInforme,
} from './lib.mjs'

const DIR = new URL('./capturas/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const inf = nuevoInforme()
const browser = await lanzar()

/** Lo que de verdad pintó Konva: textos y las imágenes ya decodificadas. */
const lienzo = (page) => page.evaluate(() => {
  const K = window.Konva
  if (!K?.stages?.length) return { stages: 0, textos: [], imagenes: [] }
  const nodos = K.stages.flatMap((s) => s.find((n) => n.getClassName && ['Text', 'Image'].includes(n.getClassName())))
  return {
    stages: K.stages.length,
    textos: nodos.filter((n) => n.getClassName() === 'Text' && n.isVisible()).map((n) => n.text()).filter(Boolean),
    imagenes: nodos.filter((n) => n.getClassName() === 'Image' && n.isVisible()).map((n) => {
      const im = n.image()
      return { src: String(im?.src || im?.currentSrc || '').slice(-60), w: im?.naturalWidth || im?.width || 0 }
    }),
  }
})

// ── A: autor anónimo ─────────────────────────────────────────────
const A = await nuevoContexto(browser, inf, 'A')
const t0 = Date.now()
await crearDiseno(A.page)
const body = await texto(A.page)
inf.ok('editor en español', /Compartir/.test(body) && /Plantillas/.test(body) && /Subidos/.test(body))
inf.ok('html lang=es', (await A.page.getAttribute('html', 'lang')) === 'es')

await agregarTitulo(A.page)
const png = { name: 'prueba-base.png', mimeType: 'image/png', buffer: pngPrueba(640, 480) }
await subir(A.page, png, /Imagen subida a tu biblioteca/)
// la imagen recién subida queda seleccionada y encima del título: se baja 300 px para que el texto se vea
await A.page.evaluate(() => document.activeElement?.blur?.())
for (let i = 0; i < 30; i++) await A.page.keyboard.press('Shift+ArrowDown')
const id = await guardar(A.page)
inf.ok('diseño guardado con URL /canvix/design/<id>', !!id, A.page.url())
if (id) inf.designIds.push(id)
await A.page.screenshot({ path: `${DIR}/editor-base-01-autor.png` })

const d = id ? await leerDiseno(A.page, id) : null
const els = elementos(d?.json)
const tx = els.find((e) => e.type === 'text')
const im = els.find((e) => e.type === 'image')
inf.ok('el JSON guardado tiene el texto', !!tx, tx?.text)
inf.ok('el JSON guardado tiene la imagen en /api/media/<id>', /\/api\/media\/[A-Za-z0-9_-]+/.test(String(im?.src)), String(im?.src).slice(0, 60))

const link = await enlaceCompartir(A.page)
inf.ok('enlace para compartir', link.startsWith(BASE + '/design/'), link)

// ── B: otro visitante, contexto nuevo sin cookies ────────────────
const B = await nuevoContexto(browser, inf, 'B', { viewport: { width: 1280, height: 800 } })
const resp = await B.page.goto(link || A.page.url(), { waitUntil: 'networkidle', timeout: 60000 })
inf.ok('el enlace abre para otro visitante', resp?.ok(), String(resp?.status()))
await B.page.waitForSelector('canvas', { timeout: 30000 }).catch(() => {})
await B.page.waitForFunction(() => {
  const K = window.Konva
  return K?.stages?.some((s) => s.find('Image').some((n) => (n.image()?.naturalWidth || 0) > 0))
}, null, { timeout: 30000 }).catch(() => {})
await B.page.waitForTimeout(1000)
const vistoB = await lienzo(B.page)
await B.page.screenshot({ path: `${DIR}/editor-base-02-otro-visitante.png` })
inf.ok('otro visitante: el lienzo pinta el texto', vistoB.textos.some((t) => t === tx?.text), JSON.stringify(vistoB.textos).slice(0, 120))
inf.ok('otro visitante: el lienzo pinta la imagen (decodificada)', vistoB.imagenes.some((i) => i.w === 640), JSON.stringify(vistoB.imagenes).slice(0, 160))

// píxel del centro de la imagen en el lienzo de B: debe ser el rojo del círculo (230,57,70)
const pix = await B.page.evaluate(() => {
  const K = window.Konva
  const s = K.stages.find((st) => st.find('Image').length)
  const n = s?.find('Image')[0]
  if (!n) return null
  const r = n.getClientRect()
  const c = s.toCanvas({ pixelRatio: 1 })
  const p = c.getContext('2d').getImageData(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), 1, 1).data
  return [p[0], p[1], p[2]]
})
inf.ok('otro visitante: el centro de la imagen es el rojo del PNG', !!pix && Math.abs(pix[0] - 230) < 25 && Math.abs(pix[1] - 57) < 25, JSON.stringify(pix))
inf.ok('0 errores de consola / red', inf.problemas.length === 0, `${inf.problemas.length} problemas`)
// Informativo (no falla): hoy el editor de Canvix pide sus fuentes a Google Fonts.
const hosts = [...new Set(inf.terceros.map((t) => new URL(t.split(' ')[2]).host))]
inf.ok('terceros solo Google Fonts (informativo)', hosts.every((h) => /^fonts\.(googleapis|gstatic)\.com$/.test(h)), hosts.join(', ') || 'ninguno')
inf.segundos = Math.round((Date.now() - t0) / 100) / 10

if (id && process.env.BORRAR !== '0') {
  const n = inf.problemas.length
  const r = await borrarDiseno(A.page, id)
  inf.problemas.length = n   // el 404 del GET de comprobación tras borrar es lo esperado
  inf.ok('diseño de prueba borrado', r[1] === 404 || r[1] === 410, r.join('/'))
}
await browser.close()
guardarInforme(DIR, 'editor-base-informe.json', inf)
console.log(inf.checks.join('\n'))
console.log(`\nProblemas (${inf.problemas.length}):\n` + inf.problemas.join('\n'))
console.log(`Peticiones a terceros: ${inf.terceros.length} (${hosts.join(', ')})`)
console.log(`\n${inf.segundos} s`)
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
