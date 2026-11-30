// E1-A2 · «Creación masiva» sin ventanas (chrome-headless-shell).
//   Inicio → «Creación masiva» → plantilla con variables → CSV de 50 filas (';', BOM, cabeceras = etiquetas)
//   → columnas relacionadas solas → vista previa de 3 filas → «Generar 50 diseños» → «Descargar ZIP (50 PNG)».
//   Criterio: 50 filas → 50 diseños → ZIP en menos de 30 s.
//   Además: panel del editor («Este diseño» con {{nombre}}), tabla pegada con tabuladores y CSV ANSI (Windows-1252).
// Uso: BASE=http://localhost:3012/canvix DB=canvix_editor ~/.nvm/versions/node/v24.2.0/bin/node pruebas/masivo.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { BASE, lanzar, nuevoInforme, nuevoContexto, crearDiseno, guardar, leerDiseno, elementos, guardarInforme } from './lib.mjs'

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
const creados = []

/** Lee el directorio central de un ZIP (sin dependencias). */
function leerZip(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const n = buf.readUInt16LE(eocd + 10)
  let off = buf.readUInt32LE(eocd + 16)
  const out = []
  for (let i = 0; i < n; i++) {
    const metodo = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), nlen = buf.readUInt16LE(off + 28)
    const xlen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32), local = buf.readUInt32LE(off + 42)
    const nombre = buf.subarray(off + 46, off + 46 + nlen).toString('utf8')
    const lnl = buf.readUInt16LE(local + 26), lxl = buf.readUInt16LE(local + 28)
    const datos = buf.subarray(local + 30 + lnl + lxl, local + 30 + lnl + lxl + csize)
    out.push({ nombre, metodo, datos })
    off += 46 + nlen + xlen + clen
  }
  return out
}
const pngDims = (b) => (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20) } : null)

// ── 1. Inicio → «Creación masiva» ────────────────────────────────
await p.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
// la portada lleva al inicio con «Crear diseño»; ahí está la sección «Crear diseño» con el botón nuevo
await p.getByRole('button', { name: /Crear diseño/ }).first().click()
await p.waitForSelector('#cv-templates', { timeout: 30000 })
await p.keyboard.press('Escape')
const boton = p.getByRole('button', { name: 'Creación masiva', exact: true })
inf.ok('el inicio muestra el botón «Creación masiva»', await boton.isVisible())
await boton.click()
const dlg = p.locator('[role="dialog"]').last()
await dlg.waitFor()
const plantillas = await dlg.locator('button[aria-label^="Usar "]').count()
inf.ok('paso 1: lista de plantillas con variables', plantillas >= 10, `${plantillas} plantillas`)
await dlg.locator('button[aria-label="Usar Certificate of Excellence"]').click()
const nombreFuente = await dlg.locator('[data-testid="bulk-source-name"]').innerText()
inf.ok('plantilla elegida', /Certificate of Excellence/.test(nombreFuente), nombreFuente)

// ── 2. CSV de 50 filas: ';' + BOM + cabeceras con las ETIQUETAS (no las claves) ──
const cab = ['Recipient name', 'Course / achievement', 'Date', 'Presenter / signatory']
const filas = Array.from({ length: 50 }, (_, i) => [`José Peña ${i + 1}`, `Excel con IA — grupo ${(i % 5) + 1}`, `${(i % 28) + 1} de diciembre de 2026`, 'Ing. Ana Núñez'])
const csv = '﻿' + [cab, ...filas].map((f) => f.join(';')).join('\r\n') + '\r\n'
await dlg.locator('input[aria-label="Subir archivo CSV"]').setInputFiles({ name: 'alumnos-50.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') })
const info = await dlg.locator('[data-testid="bulk-table-info"]').innerText()
inf.ok('paso 2: 50 filas leídas con separador «;»', /50 filas/.test(info) && /«;»/.test(info), info)

// ── 3. columnas relacionadas solas ──
const mapeo = await dlg.locator('select[aria-label^="Columna para "]').evaluateAll((ss) => ss.map((s) => `${s.getAttribute('aria-label').replace('Columna para ', '')}←${s.options[s.selectedIndex].text}`))
inf.ok('paso 3: las 4 variables quedan relacionadas por su etiqueta', mapeo.length === 4 && mapeo.every((m) => !m.includes('(dejar vacío)')), mapeo.join(' · '))

// ── 4. vista previa: 3 miniaturas que de verdad pintan el texto de cada fila ──
await p.waitForFunction(() => {
  const K = window.Konva
  const box = document.querySelector('[data-testid="bulk-previews"]')
  return K && box && K.stages.filter((s) => box.contains(s.container())).length === 3
}, null, { timeout: 15000 })
await p.waitForTimeout(600)
const prev = await p.evaluate(() => {
  const box = document.querySelector('[data-testid="bulk-previews"]')
  return window.Konva.stages.filter((s) => box.contains(s.container())).map((s) => s.find('Text').map((t) => t.text()).join(' | '))
})
inf.ok('paso 4: vista previa de 3 filas con los datos sustituidos', prev.length === 3 && [1, 2, 3].every((i) => prev[i - 1].includes(`José Peña ${i}`)) && !prev.join('').includes('{{'), prev.map((t) => t.slice(0, 70)).join(' ‖ '))
await p.screenshot({ path: `${DIR}/editor-masivo-01-dialogo.png` })

// ── 5. generar 50 diseños + ZIP: cronómetro único ──
const t0 = Date.now()
const resp = p.waitForResponse((r) => /\/api\/designs\/bulk$/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 })
await dlg.getByRole('button', { name: /Generar 50 diseños/ }).click()
const r = await resp
const cuerpo = await r.json().catch(() => ({}))
creados.push(...(cuerpo.created ?? []).map((c) => c.id))
const tDisenos = Date.now() - t0
inf.ok('POST /api/designs/bulk → 201 con 50 diseños', r.status() === 201 && creados.length === 50, `${r.status()} · ${creados.length} diseños en ${(tDisenos / 1000).toFixed(2)} s`)
await p.getByText(/Se crearon 50 diseños/).first().waitFor({ timeout: 10000 })
const descarga = p.waitForEvent('download', { timeout: 60000 })
await dlg.getByRole('button', { name: /Descargar ZIP \(50 PNG\)/ }).click()
const dl = await descarga
const zipRuta = `${TMP}/editor-masivo.zip`
await dl.saveAs(zipRuta)
const tTotal = Date.now() - t0
await dlg.locator('[data-testid="bulk-zip-done"]').waitFor({ timeout: 10000 })
await p.screenshot({ path: `${DIR}/editor-masivo-02-zip.png` })
const zip = leerZip(readFileSync(zipRuta))
const hashes = new Set(zip.map((e) => createHash('sha1').update(e.datos).digest('hex')))
const dims = zip.map((e) => pngDims(e.datos))
inf.ok('ZIP con 50 PNG válidos, todos distintos', zip.length === 50 && dims.every((d) => d && d.w > 0) && hashes.size === 50, `${zip.length} archivos (${zip[0]?.nombre} … ${zip.at(-1)?.nombre}), ${dims[0]?.w}×${dims[0]?.h}, ${hashes.size} distintos, ${(readFileSync(zipRuta).length / 1048576).toFixed(1)} MB, nombre «${dl.suggestedFilename()}»`)
writeFileSync(`${DIR}/editor-masivo-03-png-fila1.png`, zip[0].datos)
inf.ok('criterio: 50 filas → 50 diseños → ZIP en menos de 30 s', tTotal < 30000, `${(tTotal / 1000).toFixed(1)} s (diseños ${(tDisenos / 1000).toFixed(2)} s, ZIP ${((tTotal - tDisenos) / 1000).toFixed(1)} s)`)
inf.tiempos = { disenosMs: tDisenos, totalMs: tTotal }

// el diseño creado lleva los datos de su fila (servidor)
const d1 = await p.evaluate(async (id) => (await (await fetch(`/canvix/api/designs/${id}`)).json()), creados[0])
const textos = elementos(d1).filter((e) => e.type === 'text').map((e) => e.text).join(' | ')
inf.ok('un diseño creado tiene su fila y no deja {{marcas}}', /José Peña \d+/.test(textos) && !textos.includes('{{') && / — José Peña/.test(d1.name), `«${d1.name}»: ${textos.slice(0, 120)}`)
await p.keyboard.press('Escape')

// ── 6. editor: panel «Creación masiva» con «Este diseño» ─────────
await crearDiseno(p)
await p.locator('[aria-label="Creación masiva"]').first().click()
await p.getByRole('button', { name: 'Agregar variable nombre' }).click()
await p.waitForTimeout(500)
const vars = await p.locator('[data-testid="bulk-panel-vars"]').innerText().catch(() => '')
inf.ok('editor: el panel agrega {{nombre}} y lo lista', vars.includes('{{nombre}}'), vars)
const idDiseno = await guardar(p)
if (idDiseno) creados.push(idDiseno)
await p.screenshot({ path: `${DIR}/editor-masivo-04-panel.png` })
await p.getByRole('button', { name: /Abrir creación masiva/ }).click()
const dlg2 = p.locator('[role="dialog"]').last()
await dlg2.waitFor()
const fuente2 = await dlg2.locator('[data-testid="bulk-source-name"]').innerText()
inf.ok('editor: «Este diseño» queda elegido', /^Este diseño/.test(fuente2), fuente2)
// tabla pegada desde una hoja de cálculo: separada por tabuladores
await dlg2.locator('textarea[aria-label="Contenido CSV"]').fill('Nombre\tCurso\nAna Quispe\tPython\nLuis Huamán\tExcel\nRosa Mamani\tCanva')
const info2 = await dlg2.locator('[data-testid="bulk-table-info"]').innerText()
inf.ok('editor: tabla pegada con tabuladores', /3 filas/.test(info2) && /tabulador/.test(info2), info2)
const resp2 = p.waitForResponse((x) => /\/api\/designs\/bulk$/.test(x.url()), { timeout: 30000 })
await dlg2.getByRole('button', { name: /Generar 3 diseños/ }).click()
const r2 = await resp2
const c2 = (await r2.json().catch(() => ({}))).created ?? []
creados.push(...c2.map((c) => c.id))
const d2 = c2[0] ? await p.evaluate(async (id) => (await (await fetch(`/canvix/api/designs/${id}`)).json()), c2[0].id) : null
const t2 = elementos(d2).filter((e) => e.type === 'text').map((e) => e.text)
inf.ok('editor: 3 diseños desde «Este diseño» con {{nombre}} sustituido', r2.status() === 201 && c2.length === 3 && t2.includes('Ana Quispe'), `${r2.status()} · ${c2.map((c) => c.name).join(' · ')}`)
// CSV en ANSI (Excel de Windows): «José Peña» en Windows-1252
const ansi = Buffer.concat([Buffer.from('nombre\r\n'), Buffer.from([0x4a, 0x6f, 0x73, 0xe9, 0x20, 0x50, 0x65, 0xf1, 0x61]), Buffer.from('\r\n')])
await dlg2.locator('input[aria-label="Subir archivo CSV"]').setInputFiles({ name: 'ansi.csv', mimeType: 'text/csv', buffer: ansi })
await p.waitForTimeout(800)
const prev2 = await p.evaluate(() => {
  const box = document.querySelector('[data-testid="bulk-previews"]')
  return window.Konva.stages.filter((s) => box?.contains(s.container())).map((s) => s.find('Text').map((t) => t.text()).join(' | '))
})
inf.ok('editor: CSV en Windows-1252 se lee con tildes y eñes', prev2.some((t) => t.includes('José Peña')), prev2.join(' ‖ ').slice(0, 80))
await p.screenshot({ path: `${DIR}/editor-masivo-05-este-diseno.png` })

inf.ok('0 diálogos nativos', dialogos.length === 0, dialogos.join(' | '))
inf.ok('0 errores de consola / red', inf.problemas.length === 0, `${inf.problemas.length} problemas`)
const hosts = [...new Set(inf.terceros.map((t) => new URL(t.split(' ')[2]).host))]
inf.ok('ninguna petición a terceros', hosts.length === 0, hosts.join(', ') || 'ninguna')

// limpieza directa en la base propia (borrar 50 por la API choca con el límite de 60/min)
if (process.env.BORRAR !== '0' && creados.length) {
  try {
    const ids = creados.map((x) => `'${String(x).replace(/[^A-Za-z0-9_-]/g, '')}'`).join(',')
    const out = execFileSync('docker', ['exec', 'canvix-local-db', 'psql', '-U', 'canvix', '-d', DB, '-Atc', `delete from "Design" where id in (${ids})`]).toString().trim()
    inf.ok('diseños de prueba borrados', /DELETE \d+/.test(out), out)
  } catch (e) { inf.ok('diseños de prueba borrados', false, String(e).slice(0, 120)) }
}
await browser.close()
guardarInforme(DIR, 'editor-masivo-informe.json', inf)
console.log(inf.checks.join('\n'))
console.log(`\nProblemas (${inf.problemas.length}):\n` + inf.problemas.slice(0, 20).join('\n'))
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
