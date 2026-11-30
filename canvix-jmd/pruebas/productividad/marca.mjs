// E3-A3 · Tokens del kit de marca — ida y vuelta por la interfaz, sin ventanas.
//   kit con 2 logos (PNG + SVG), color editado, paleta guardada y fuente cambiada
//   → Exportar JSON y CSS → Importar cada uno (crea un kit nuevo) → exportar otra vez
//   → los archivos salen IDÉNTICOS byte a byte (JSON→JSON, CSS→CSS y CSS→JSON).
// Uso: BASE=http://localhost:3013/canvix ~/.nvm/versions/node/v24.2.0/bin/node pruebas/productividad/marca.mjs
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pngPrueba } from '../lib.mjs'

const BASE = process.env.BASE || 'http://localhost:3013/canvix'
const DIR = new URL('./capturas/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const inf = { checks: [], consola: [] }
const ok = (n, c, x = '') => { inf.checks.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); return !!c }

const browser = await pw.chromium.launch({
  executablePath: '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  headless: true,
})
const ctx = await browser.newContext({ locale: 'es-PE', viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
const p = await ctx.newPage()
p.on('console', (m) => { if (m.type() === 'error') inf.consola.push(m.text().slice(0, 200)) })
p.on('pageerror', (e) => inf.consola.push('pageerror ' + String(e).slice(0, 200)))
let dialogos = 0
p.on('dialog', async (d) => { dialogos++; await d.dismiss() })

await p.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
await p.getByRole('button', { name: /Crear diseño/ }).first().click()
await p.waitForSelector('h2:has-text("Crear diseño")')
await p.locator('button[aria-label^="Crear "]:not([aria-label="Crear diseño"])').first().click()
await p.waitForSelector('canvas', { timeout: 30000 })
await p.waitForTimeout(1000)
await p.locator('[aria-label="Marca"]').first().click()
await p.waitForSelector('text=Tokens del kit')
ok('panel Marca en español', await p.getByText('Colores de marca').isVisible() && await p.getByText('Fuentes de marca').isVisible())

// crear un kit con el formulario en línea (sin window.prompt)
await p.getByRole('button', { name: 'Crear un kit de marca nuevo' }).click()
await p.getByRole('textbox', { name: 'Nombre del kit nuevo' }).fill('Botica «La Salud» "Lima"; sede 2')
await p.getByRole('button', { name: 'Crear', exact: true }).click()
await p.getByText(/Kit de marca «.*» creado/).waitFor({ timeout: 15000 })
ok('kit nuevo creado sin diálogo nativo', dialogos === 0)

// logos: PNG generado + SVG
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" rx="12" fill="#02C0CC"/><text x="60" y="38" font-size="22" text-anchor="middle" fill="#fff">LOGO</text></svg>')
await p.locator('input[aria-label="Archivo del logo"]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: pngPrueba(160, 120) })
await p.getByText('Logo guardado y agregado al lienzo').first().waitFor()
await p.waitForTimeout(400)
await p.locator('input[aria-label="Archivo del logo"]').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: svg })
await p.waitForTimeout(800)
// color editado, paleta guardada, fuente de títulos cambiada
await p.locator('input[aria-label="Editar el color de marca 2"]').fill('#123456')
await p.getByRole('button', { name: /Guardar estos colores como paleta/ }).click()
await p.locator('select[aria-label="Fuente de marca: Títulos"]').selectOption({ index: 3 })
await p.waitForTimeout(1500) // sincronización con el servidor (800 ms de espera)

async function bajar(nombreBoton, archivo) {
  const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: nombreBoton }).click()])
  await d.saveAs(`${DIR}/${archivo}`)
  return readFileSync(`${DIR}/${archivo}`, 'utf8')
}
async function importar(archivo) {
  await p.locator('input[aria-label="Archivo de tokens"]').setInputFiles(`${DIR}/${archivo}`)
  await p.getByText(/Kit «.*» importado|Kit importado/).last().waitFor({ timeout: 15000 })
  await p.waitForTimeout(1200)
}

const json1 = await bajar('Exportar tokens JSON', 'marca-1.json')
const css1 = await bajar('Exportar tokens CSS', 'marca-1.css')
const doc = JSON.parse(json1)
ok('JSON: nombre, 5 colores, color editado y paleta guardada', doc.canvix?.nombre === 'Botica «La Salud» "Lima"; sede 2' && Object.keys(doc.color.marca).length === 5 && doc.color.marca['2'].$value === '#123456' && Object.keys(doc.color.paleta).length === 4, `${Object.keys(doc.color.marca).length} colores, ${Object.keys(doc.color.paleta).length} paletas`)
ok('JSON: 2 logos como referencia (data URL PNG y SVG)', Object.keys(doc.logo).length === 2 && /^data:image\/svg\+xml;base64,/.test(doc.logo['1'].$value) && /^data:image\/png;base64,/.test(doc.logo['2'].$value))
ok('CSS: variables --brand-* con los logos en url()', /--brand-color-2: #123456;/.test(css1) && /--brand-logo-1: url\("data:image\/svg\+xml;base64,/.test(css1) && /--brand-font-heading: "/.test(css1))

// estropear el kit activo para que la importación tenga algo que restaurar
await p.locator('input[aria-label="Editar el color de marca 1"]').fill('#000000')
await p.waitForTimeout(400)

await importar('marca-1.json')
const json2 = await bajar('Exportar tokens JSON', 'marca-2.json')
ok('ida y vuelta JSON → importar → JSON: idéntico byte a byte', json2 === json1, `${json1.length} B`)

await importar('marca-1.css')
const css2 = await bajar('Exportar tokens CSS', 'marca-2.css')
const json3 = await bajar('Exportar tokens JSON', 'marca-3.json')
ok('ida y vuelta CSS → importar → CSS: idéntico byte a byte', css2 === css1, `${css1.length} B`)
ok('CSS → importar → JSON: igual al JSON original', json3 === json1)

// el kit importado es el activo y quedó en el servidor
const kits = await p.evaluate(async () => (await (await fetch('/canvix/api/brand-kits')).json()).kits)
ok('los kits importados quedan guardados en el servidor', kits.length >= 3 && kits.filter((k) => k.name === doc.canvix.nombre).length >= 3, `${kits.length} kits`)
const k0 = kits[0]
ok('el kit del servidor conserva colores, paletas, fuentes y logos', JSON.stringify([k0.colors, k0.palettes, k0.headingFont, k0.bodyFont, k0.logos]) === JSON.stringify([
  Object.values(doc.color.marca).map((t) => t.$value),
  Object.values(doc.color.paleta).map((pl) => Object.values(pl).map((t) => t.$value)),
  doc.fuente.titulo.$value, doc.fuente.cuerpo.$value,
  Object.values(doc.logo).map((t) => t.$value),
]))

// archivo inválido → mensaje en español, nada cambia
writeFileSync(`${DIR}/marca-mala.css`, 'body { color: red }')
await p.locator('input[aria-label="Archivo de tokens"]').setInputFiles(`${DIR}/marca-mala.css`)
ok('archivo sin tokens: aviso en español', await p.getByText('No se pudo importar el kit').first().waitFor({ timeout: 8000 }).then(() => true).catch(() => false))
await p.screenshot({ path: `${DIR}/marca-tokens.png` })

// limpiar: borrar los kits de prueba
for (const k of kits) await p.evaluate(async (id) => fetch(`/canvix/api/brand-kits?id=${encodeURIComponent(id)}`, { method: 'DELETE' }), k.id)
ok('0 errores de consola', inf.consola.length === 0, inf.consola.join(' | ').slice(0, 300))
await browser.close()
writeFileSync(`${DIR}/marca-informe.json`, JSON.stringify(inf, null, 2))
console.log(inf.checks.join('\n'))
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
