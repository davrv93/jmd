// E3-A4 · «PDF imprenta» (CMYK con Ghostscript) — prueba sin ventanas.
//   MODO=normal (por defecto): API (disponible, 403 sin Origin, 400 si no es PDF), exportación por la
//     interfaz de un diseño con figura, texto vectorial y foto, y revisión del PDF con
//     analizar_pdf.py + pdfimages + pdffonts + pdftotext + gs inkcov, frente al PDF normal (RGB).
//   MODO=sin-gs: el servidor arrancó con CANVIX_GS_PATH inexistente → mensaje en español y botón apagado.
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { pngPrueba } from '../lib.mjs'

const BASE = process.env.BASE || 'http://localhost:3013/canvix'
const MODO = process.env.MODO || 'normal'
const DIR = new URL('./capturas/', import.meta.url).pathname
const AQUI = new URL('.', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const inf = { modo: MODO, checks: [], consola: [], analisis: {} }
const ok = (n, c, x = '') => { inf.checks.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); return !!c }
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 << 20 })

const browser = await pw.chromium.launch({
  executablePath: '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell',
  headless: true,
})
const ctx = await browser.newContext({ locale: 'es-PE', viewport: { width: 1440, height: 900 }, acceptDownloads: true })
await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
const p = await ctx.newPage()
p.on('console', (m) => { if (m.type() === 'error') inf.consola.push(m.text().slice(0, 200)) })
p.on('pageerror', (e) => inf.consola.push('pageerror ' + String(e).slice(0, 200)))
await p.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })

// diseño con colores conocidos: figura roja, texto turquesa (vectorial), foto y fondo amarillo claro
const foto = 'data:image/png;base64,' + pngPrueba(480, 360).toString('base64')
const id = await p.evaluate(async (foto) => {
  const base = (id, type, x, y, w, h) => ({ id, type, x, y, width: w, height: h, rotation: 0, opacity: 1, locked: false, visible: true, shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 } })
  const els = [
    { ...base('r1', 'rect', 80, 80, 400, 260), fill: '#E63946', stroke: '#1D3557', strokeWidth: 8, cornerRadius: 24 },
    { ...base('t1', 'text', 80, 400, 900, 120), text: 'Imprenta CMYK', fontSize: 96, fontFamily: 'Inter', bold: true, italic: false, underline: false, strike: false, uppercase: false, fill: '#02C0CC', align: 'left', lineHeight: 1.2, letterSpacing: 0 },
    { ...base('i1', 'image', 560, 80, 440, 330), src: foto, radius: 0, naturalWidth: 480, naturalHeight: 360 },
  ]
  const r = await fetch('/canvix/api/designs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Prueba CMYK', width: 1080, height: 1080, pages: [{ id: 'pg1', background: { type: 'solid', color: '#FFF3C4' }, elements: els }] }) })
  return (await r.json()).id
}, foto)

if (MODO === 'normal') {
  // ── API ──
  // las llamadas que deben fallar van por curl (no ensucian la consola del navegador)
  const g = await p.evaluate(async () => (await fetch('/canvix/api/export/pdf-cmyk')).json())
  const origen = new URL(BASE).origin
  const r400 = sh('curl', ['-s', '-w', '\n%{http_code}', '-X', 'POST', '-H', `Origin: ${origen}`, '-H', 'Content-Type: application/pdf', '--data-binary', 'hola, no soy un PDF', BASE + '/api/export/pdf-cmyk']).split('\n')
  const api = { disponible: g.disponible, noPdf: Number(r400.at(-1)), noPdfMsg: JSON.parse(r400[0]).error }
  ok('GET: Ghostscript disponible', api.disponible === true)
  ok('POST de algo que no es PDF → 400 en español', api.noPdf === 400 && /no es un PDF/.test(api.noPdfMsg), `${api.noPdf} ${api.noPdfMsg}`)
  const sinOrigen = Number(sh('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-X', 'POST', '--data-binary', '%PDF-1.4', BASE + '/api/export/pdf-cmyk']))
  ok('POST sin Origin (script, no navegador) → 403', sinOrigen === 403, String(sinOrigen))
}

await p.goto(`${BASE}/design/${id}`, { waitUntil: 'networkidle', timeout: 60000 })
await p.waitForSelector('canvas', { timeout: 30000 })
await p.waitForTimeout(1500)

async function exportar(etiqueta, archivo) {
  await p.getByRole('button', { name: 'Descargar', exact: true }).click()
  const dlg = p.getByRole('dialog')
  await dlg.getByRole('button', { name: new RegExp(`^${etiqueta}`) }).first().click()
  await p.waitForTimeout(800)
  if (etiqueta === 'PDF imprenta') {
    await dlg.getByText(/Listo para convertir|no tiene Ghostscript/).first().waitFor({ timeout: 10000 })
    await p.screenshot({ path: `${DIR}/cmyk-dialogo-${MODO}.png` })
    if (MODO === 'sin-gs') return null
  }
  const boton = dlg.getByRole('button', { name: /^Descargar (\d+ PDF|PDF para imprenta)/ })
  const t0 = Date.now()
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 120000 }), boton.click()])
  await d.saveAs(`${DIR}/${archivo}`)
  inf[`ms_${archivo}`] = Date.now() - t0
  await p.waitForTimeout(600)
  return `${DIR}/${archivo}`
}

if (MODO === 'sin-gs') {
  await exportar('PDF imprenta', null)
  const dlg = p.getByRole('dialog')
  ok('sin Ghostscript: mensaje claro en español', await dlg.getByText(/no tiene Ghostscript/).isVisible(), (await dlg.getByRole('alert').innerText().catch(() => '')).replace(/\s+/g, ' '))
  ok('sin Ghostscript: el botón de descarga queda apagado', await dlg.getByRole('button', { name: 'Descargar PDF para imprenta' }).isDisabled())
  const g = await p.evaluate(async () => (await fetch('/canvix/api/export/pdf-cmyk')).json())
  ok('GET: disponible = false', g.disponible === false)
} else {
  const rgb = await exportar('PDF', 'cmyk-entrada-rgb.pdf')
  const cmyk = await exportar('PDF imprenta', 'cmyk-salida.pdf')
  const analizar = (f) => JSON.parse(sh('python3', ['-I', `${AQUI}/analizar_pdf.py`, f]))
  const a = analizar(rgb)
  const b = analizar(cmyk)
  inf.analisis = { rgb: a, cmyk: b }
  inf.pdfimages = { rgb: sh('pdfimages', ['-list', rgb]), cmyk: sh('pdfimages', ['-list', cmyk]) }
  inf.pdffonts = { rgb: sh('pdffonts', [rgb]), cmyk: sh('pdffonts', [cmyk]) }
  inf.inkcov = sh('gs', ['-q', '-dSAFER', '-o', '-', '-sDEVICE=inkcov', cmyk]).trim()
  inf.pdfinfo = { rgb: sh('pdfinfo', [rgb]).match(/Page size:.*$/m)?.[0], cmyk: sh('pdfinfo', [cmyk]).match(/Page size:.*$/m)?.[0] }
  const tipos = (lista) => lista.split('\n').slice(2).filter(Boolean).map((l) => l.trim().split(/\s+/)[5])
  ok('PDF normal (referencia): está en RGB', a.espacios.DeviceRGB > 0 || a.operadores['rg (relleno RGB)'] > 0, JSON.stringify(a.espacios))
  ok('PDF imprenta: ningún /DeviceRGB ni operador rg/RG', b.espacios.DeviceRGB === 0 && b.espacios.CalRGB === 0 && b.operadores['rg (relleno RGB)'] === 0 && b.operadores['RG (trazo RGB)'] === 0, JSON.stringify({ ...b.espacios, ...b.operadores }))
  ok('PDF imprenta: colores en /DeviceCMYK (operadores k/K)', b.espacios.DeviceCMYK > 0 && b.operadores['k (relleno CMYK)'] > 0, `DeviceCMYK ${b.espacios.DeviceCMYK} · k ${b.operadores['k (relleno CMYK)']} · K ${b.operadores['K (trazo CMYK)']}`)
  const imgs = tipos(inf.pdfimages.cmyk)
  ok('PDF imprenta: las imágenes están en CMYK (pdfimages)', imgs.length > 0 && imgs.every((t) => t === 'cmyk'), `${imgs.join(', ')} (antes: ${tipos(inf.pdfimages.rgb).join(', ')})`)
  ok('PDF imprenta: el texto sigue siendo texto (pdftotext)', /Imprenta CMYK/.test(sh('pdftotext', [cmyk, '-'])))
  ok('PDF imprenta: fuentes incrustadas (pdffonts)', /yes\s+yes/.test(inf.pdffonts.cmyk.split('\n').slice(2).join('\n')), inf.pdffonts.cmyk.split('\n').slice(2).map((l) => l.split(/\s+/)[0]).filter(Boolean).join(', '))
  ok('PDF imprenta: mismo tamaño de página', inf.pdfinfo.rgb === inf.pdfinfo.cmyk, inf.pdfinfo.cmyk)
  ok('gs inkcov lee el PDF (cobertura C M Y K)', /CMYK OK/.test(inf.inkcov), inf.inkcov)
  // color esperado del rectángulo #E63946 en CMYK (aprox.): mucho magenta y amarillo, poco cian
  const rojo = b.colores_k.find(([c, m, y]) => m > 0.7 && y > 0.6 && c < 0.2)
  inf.coloresCmyk = b.colores_k
  ok('el rojo #E63946 pasó a CMYK (C bajo, M y Y altos)', !!rojo, JSON.stringify(rojo))
}

await p.evaluate(async (id) => { await fetch(`/canvix/api/designs/${id}`, { method: 'DELETE' }); await fetch(`/canvix/api/designs/${id}?permanent=1`, { method: 'DELETE' }) }, id)
ok('0 errores de consola', inf.consola.length === 0, inf.consola.join(' | ').slice(0, 300))
await browser.close()
writeFileSync(`${DIR}/cmyk-informe-${MODO}.json`, JSON.stringify(inf, null, 2))
console.log(inf.checks.join('\n'))
if (inf.pdfimages) console.log('\npdfimages -list (salida):\n' + inf.pdfimages.cmyk)
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
