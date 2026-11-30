// Etapa «editor» · arreglos de la etapa 0, sin ventanas:
//   3a redimensionar en el sitio se guarda (servidor + otro visitante)
//   3b kit de marca en español y nombre con diálogo propio (sin window.prompt)
//   3c fuente propia: se dibuja al subirla y otro visitante la recibe
//   3d fuentes servidas desde la app: 0 peticiones a Google; carga por familia
//   3e sin diálogos nativos: borrar diseño (inicio), quitar proveedor / revocar llave (perfil)
// Uso: BASE=http://localhost:3012/canvix ~/.nvm/versions/node/v24.2.0/bin/node pruebas/editor-arreglos.mjs
//      PASOS=redimensionar,marca,fuente,google,dialogos para correr solo algunos.
import { mkdirSync } from 'node:fs'
import { BASE, ORIGEN, lanzar, nuevoInforme, nuevoContexto, crearDiseno, agregarTitulo, guardar, leerDiseno, elementos, enlaceCompartir, borrarDiseno, guardarInforme } from './lib.mjs'

const DIR = new URL('./capturas/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const TTF = new URL('../fork/node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf', import.meta.url).pathname
const PASOS = process.env.PASOS ? process.env.PASOS.split(',') : null
const corre = (n) => !PASOS || PASOS.includes(n)
const inf = nuevoInforme()
const browser = await lanzar()
const A = await nuevoContexto(browser, inf, 'A')
const p = A.page
const dialogos = []
p.on('dialog', (d) => { dialogos.push(`${d.type()}: ${d.message()}`); d.type() === 'prompt' ? d.accept('Kit nativo') : d.dismiss() })
const red = { google: 0, fuentesLocales: [], bytesFuentes: 0 }
p.on('requestfinished', async (q) => {
  const u = q.url()
  if (/fonts\.(googleapis|gstatic)\.com/.test(u)) red.google++
  if (u.startsWith(ORIGEN) && /\/fonts\/.+\.(woff2|css)(\?|$)/.test(u)) {
    const s = await q.sizes().catch(() => ({ responseBodySize: 0 }))
    red.fuentesLocales.push(u.replace(ORIGEN, ''))
    red.bytesFuentes += s.responseBodySize || 0
  }
})
const etapa = async (nombre, fn) => {
  if (!corre(nombre)) return
  try { await fn() } catch (e) { inf.ok(`${nombre}: la prueba terminó sin errores`, false, String(e).slice(0, 220)); await p.screenshot({ path: `${DIR}/editor-arreglos-${nombre}-error.png` }).catch(() => {}) }
  await p.keyboard.press('Escape').catch(() => {})
}

/** clic en el centro de un nodo Konva del escenario principal */
async function clicTexto(page, contiene) {
  const pt = await page.evaluate((contiene) => {
    const st = [...window.Konva.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    const n = st.find('Text').find((t) => t.isVisible() && String(t.text()).includes(contiene))
    if (!n) return null
    const r = n.getClientRect(), c = st.container().getBoundingClientRect()
    return { x: c.x + r.x + r.width / 2, y: c.y + r.y + r.height / 2 }
  }, contiene)
  if (!pt) throw new Error(`no hay texto «${contiene}»`)
  await page.mouse.click(pt.x, pt.y)
  await page.waitForTimeout(400)
}
/** ¿el lienzo dibuja de verdad con la fuente subida? Konva mide igual que la fuente y distinto que la de respaldo */
const estadoFuente = (page, familia, contiene) => page.evaluate(({ familia, contiene }) => {
  const st = [...window.Konva.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
  const n = st.find('Text').find((t) => String(t.text()).includes(contiene))
  const caras = [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === familia).map((f) => f.status)
  if (!n) return { caras, nodo: null }
  const g = document.createElement('canvas').getContext('2d')
  const linea = n.textArr?.[0]?.text ?? n.text()
  const medir = (fam) => { g.font = `${n.fontStyle()} ${n.fontSize()}px ${fam}`; return Math.round(g.measureText(linea).width) }
  return { caras, familia: n.fontFamily(), konva: Math.round(n.textArr?.[0]?.width ?? -1), conFuente: medir(`"${familia}", serif`), respaldo: medir('serif') }
}, { familia, contiene })
const dibujaCon = (e) => e.nodo !== null && e.caras.includes('loaded') && Math.abs(e.konva - e.conFuente) <= 1 && Math.abs(e.conFuente - e.respaldo) > 3

await crearDiseno(p)
await agregarTitulo(p)
let id = await guardar(p)

// ── 3a ───────────────────────────────────────────────────────────
await etapa('redimensionar', async () => {
  await p.locator('[aria-label="Cambio de tamaño mágico"]').click()
  await p.locator('[aria-label="Ancho personalizado"]').fill('1920')
  await p.locator('[aria-label="Alto personalizado"]').fill('1080')
  await p.getByRole('button', { name: 'Cambiar tamaño', exact: true }).click()
  await p.getByText(/Tamaño cambiado a 1920×1080/).first().waitFor({ timeout: 10000 })
  const put = p.waitForResponse((r) => new RegExp(`/api/designs/${id}$`).test(r.url()) && r.request().method() === 'PUT', { timeout: 15000 })
  await p.keyboard.press('Meta+s')
  const r = await put
  const cuerpo = JSON.parse(r.request().postData() || '{}')
  await p.waitForTimeout(800)
  const d = (await leerDiseno(p, id)).json
  inf.ok('3a: el PUT lleva width/height', cuerpo.width === 1920 && cuerpo.height === 1080, `PUT ${r.status()} {width:${cuerpo.width}, height:${cuerpo.height}}`)
  inf.ok('3a: el servidor guarda 1920×1080', d.width === 1920 && d.height === 1080, `${d.width}×${d.height}`)
  const dentro = elementos(d).every((e) => e.x + e.width <= d.width + 1 && e.y + e.height <= d.height + 1)
  // otro visitante, sin la copia de IndexedDB del autor
  const link = await enlaceCompartir(p)
  const B = await nuevoContexto(browser, inf, 'B-redim')
  await B.page.goto(link, { waitUntil: 'networkidle' })
  await B.page.waitForSelector('canvas', { timeout: 30000 })
  await B.page.waitForTimeout(1200)
  const tam = await B.page.evaluate(async (id) => (await (await fetch(`/canvix/api/designs/${id}`)).json()), id)
  const pie = await B.page.locator('text=/1920\\s*×\\s*1080/').count()
  await B.page.screenshot({ path: `${DIR}/editor-arreglos-3a-otro-visitante.png` })
  inf.ok('3a: otro visitante abre el diseño en 1920×1080 con los elementos dentro', tam.width === 1920 && tam.height === 1080 && dentro && pie > 0, `${tam.width}×${tam.height}, elementos dentro: ${dentro}, rótulo de tamaño visible: ${pie > 0}`)
  await B.ctx.close()
})

// ── 3b ───────────────────────────────────────────────────────────
await etapa('marca', async () => {
  await p.locator('[aria-label="Marca"]').first().click()
  await p.waitForTimeout(800)
  const panel = (await p.locator('h3:has-text("Marca")').locator('xpath=ancestor::div[contains(@class,"flex-col")][1]').innerText()).replace(/\s+/g, ' ')
  const ingles = panel.match(/\b(Brand|Apply|colours?|Palettes?|Heading|Body|Reset|defaults|preview|Your)\b/g) || []
  inf.ok('3b: panel de marca en español', ingles.length === 0 && /Colores de marca/i.test(panel) && /Fuentes de marca/i.test(panel) && /Aplicar estilo de marca a la página/i.test(panel), ingles.length ? `quedan: ${[...new Set(ingles)].join(', ')}` : panel.slice(0, 140))
  await p.locator('[aria-label="Crear un kit de marca nuevo"]').click()
  const dlg = p.locator('[data-app-dialog="prompt"]')
  await dlg.waitFor({ timeout: 10000 })
  await p.waitForTimeout(400) // fin de la animación de entrada
  await p.screenshot({ path: `${DIR}/editor-arreglos-3b-dialogo-kit.png` })
  const valor = await dlg.locator('input').inputValue()
  await dlg.locator('input').fill('Kit editor prueba')
  await dlg.getByRole('button', { name: 'Crear kit' }).click()
  await p.getByText(/Kit de marca «Kit editor prueba» creado/).first().waitFor({ timeout: 10000 })
  const kits = await p.evaluate(async () => (await (await fetch('/canvix/api/brand-kits', { cache: 'no-store' })).json()))
  const kit = (kits.kits ?? []).find((k) => k.name === 'Kit editor prueba')
  inf.ok('3b: el nombre del kit se pide con un diálogo de la app (sin window.prompt)', !!kit && dialogos.length === 0, `valor sugerido «${valor}», kit ${kit?.id ?? 'no creado'}, diálogos nativos ${dialogos.length}`)
  // eliminar ahora pide confirmación, también en la app
  await p.locator('[aria-label="Eliminar este kit de marca"]').click()
  const conf = p.locator('[data-app-dialog="confirm"]')
  await conf.waitFor({ timeout: 10000 })
  const textoConf = (await conf.innerText()).replace(/\s+/g, ' ')
  await p.waitForTimeout(400)
  await p.screenshot({ path: `${DIR}/editor-arreglos-3b-confirmar-borrar.png` })
  await conf.getByRole('button', { name: 'Eliminar' }).click()
  await p.getByText(/Kit de marca eliminado/).first().waitFor({ timeout: 10000 })
  inf.ok('3b: eliminar el kit confirma con un diálogo de la app', dialogos.length === 0, textoConf.slice(0, 90))
})

// ── 3c ───────────────────────────────────────────────────────────
await etapa('fuente', async () => {
  await clicTexto(p, 'Agrega')
  const post = p.waitForResponse((r) => /\/api\/fonts\/custom/.test(r.url()) && r.request().method() === 'POST', { timeout: 20000 })
  await p.locator('input[aria-label="Subir archivo de fuente"]').setInputFiles(TTF)
  const r = await post
  await p.waitForTimeout(1200)
  // SIN reabrir el selector de fuentes
  const a = await estadoFuente(p, 'Geist-Regular', 'Agrega')
  inf.ok('3c: al subirla, el lienzo ya dibuja con la fuente (sin reabrir el selector)', r.status() === 201 && a.familia === 'Geist-Regular' && dibujaCon(a), JSON.stringify(a))
  await p.screenshot({ path: `${DIR}/editor-arreglos-3c-autor.png` })
  id = await guardar(p)
  await p.waitForTimeout(800)
  const tx = elementos((await leerDiseno(p, id)).json).find((e) => e.type === 'text')
  inf.ok('3c: el texto guarda la fuente con su archivo (fontSrc)', tx?.fontFamily === 'Geist-Regular' && /^\/api\/media\/[A-Za-z0-9_-]+$/.test(tx?.fontSrc ?? ''), `${tx?.fontFamily} · ${tx?.fontSrc}`)
  const link = await enlaceCompartir(p)
  // otro visitante: contexto nuevo, sin cookies del autor
  const B = await nuevoContexto(browser, inf, 'B-fuente')
  await B.page.goto(link, { waitUntil: 'networkidle' })
  await B.page.waitForSelector('canvas', { timeout: 30000 })
  await B.page.waitForTimeout(2500)
  const b = await estadoFuente(B.page, 'Geist-Regular', 'Agrega')
  await B.page.screenshot({ path: `${DIR}/editor-arreglos-3c-otro-visitante.png` })
  inf.ok('3c: otro visitante recibe la fuente y el lienzo la dibuja', dibujaCon(b), JSON.stringify(b))
  await B.ctx.close()
  // diseño «antiguo» (guardado antes del arreglo, sin fontSrc): la API lo resuelve por el diseño
  const legado = await p.evaluate(async (id) => {
    const d = await (await fetch(`/canvix/api/designs/${id}`)).json()
    const pages = d.pages.map((pg) => ({ ...pg, elements: pg.elements.map((e) => { const { fontSrc, ...resto } = e; void fontSrc; return resto }) }))
    const put = await fetch(`/canvix/api/designs/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages }) })
    return put.status
  }, id)
  const C = await nuevoContexto(browser, inf, 'C-legado')
  const consulta = C.page.waitForResponse((x) => /\/api\/fonts\/custom\?design=/.test(x.url()), { timeout: 20000 }).catch(() => null)
  await C.page.goto(link, { waitUntil: 'networkidle' })
  await C.page.waitForSelector('canvas', { timeout: 30000 })
  const rc = await consulta
  await C.page.waitForTimeout(2500)
  const c = await estadoFuente(C.page, 'Geist-Regular', 'Agrega')
  inf.ok('3c: un diseño antiguo sin fontSrc también le llega a otro visitante', legado === 200 && rc?.status() === 200 && dibujaCon(c), `PUT ${legado}, GET ?design= ${rc?.status()}, ${JSON.stringify(c)}`)
  await C.ctx.close()
})

// ── 3d ───────────────────────────────────────────────────────────
await etapa('google', async () => {
  // contexto limpio: portada → editor → selector de fuentes (sus vistas previas piden decenas de familias)
  const G = await nuevoContexto(browser, inf, 'G-fuentes')
  const q = G.page
  const pedidas = []
  q.on('requestfinished', async (x) => {
    const u = x.url()
    if (/fonts\.(googleapis|gstatic)\.com/.test(u)) pedidas.push({ google: true, u })
    else if (u.startsWith(ORIGEN) && /\/fonts\//.test(u)) {
      const z = await x.sizes().catch(() => ({ responseBodySize: 0 }))
      pedidas.push({ google: false, u: u.replace(ORIGEN, ''), b: z.responseBodySize || 0 })
    }
  })
  await crearDiseno(q)
  await agregarTitulo(q)
  await q.waitForTimeout(1500)
  const alAbrir = pedidas.filter((x) => !x.google)
  const kbAbrir = Math.round(alAbrir.reduce((a, x) => a + (x.b || 0), 0) / 1024)
  inf.ok('3d: el editor abre sin pedir nada a Google', pedidas.every((x) => !x.google), `${alAbrir.length} peticiones locales a /fonts/ (${kbAbrir} KB): ${alAbrir.map((x) => x.u.split('/').pop()).join(', ').slice(0, 200)}`)
  // selector: recorre la lista (cada fila pide su familia al pasar el mouse)
  await clicTexto(q, 'Agrega')
  await q.locator('[aria-label="Abrir selector de fuentes"]').first().click()
  await q.locator('input[aria-label="Buscar fuentes"]').fill('Shrik')
  await q.waitForTimeout(300)
  await q.locator('[role="option"]').first().hover()
  await q.locator('[role="option"]').first().locator('button').first().click()
  await q.waitForFunction(() => [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Shrikhand' && f.status === 'loaded'), null, { timeout: 15000 })
  const shrik = pedidas.filter((x) => /shrikhand/.test(x.u)).map((x) => x.u)
  const e = await estadoFuente(q, 'Shrikhand', 'Agrega')
  await q.screenshot({ path: `${DIR}/editor-arreglos-3d-shrikhand.png` })
  inf.ok('3d: una familia bajo demanda llega de /fonts/css + /fonts/files y el lienzo la dibuja', shrik.some((u) => /\/fonts\/css\/shrikhand\.css$/.test(u)) && shrik.some((u) => /\/fonts\/files\/shrikhand-.*\.woff2$/.test(u)) && dibujaCon(e), `${shrik.join(' · ')} · ${JSON.stringify(e)}`)
  // ráfaga: vistas previas de 40 familias
  await q.locator('[aria-label="Abrir selector de fuentes"]').first().click()
  await q.locator('input[aria-label="Buscar fuentes"]').fill('')
  const filas = q.locator('[role="option"]')
  const n = Math.min(40, await filas.count())
  for (let i = 0; i < n; i++) await filas.nth(i).hover().catch(() => {})
  await q.waitForTimeout(2500)
  await q.keyboard.press('Escape')
  const loc = pedidas.filter((x) => !x.google)
  const css = new Set(loc.filter((x) => /\/fonts\/css\//.test(x.u)).map((x) => x.u))
  const kb = Math.round(loc.reduce((a, x) => a + (x.b || 0), 0) / 1024)
  inf.ok('3d: 40 vistas previas en el selector, 0 peticiones a Google', pedidas.every((x) => !x.google), `${css.size} hojas por familia, ${loc.filter((x) => /woff2/.test(x.u)).length} WOFF2, ${kb} KB en total (de 11,3 MB empaquetados)`)
  // offline de verdad: se corta la red externa y otra familia igual carga
  await G.ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => r.abort())
  const offline = await q.evaluate(async () => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/canvix/fonts/css/roboto.css'
    await new Promise((r) => { l.onload = r; l.onerror = r; document.head.appendChild(l) })
    const f = await document.fonts.load('400 40px "Roboto"')
    return f.length
  })
  inf.ok('3d: sin red externa, una familia nueva igual carga desde la app', offline > 0, `${offline} cara(s) de «Roboto»`)
  red.editor = { alAbrir: alAbrir.length, kbAbrir, hojas: css.size, kbTotal: kb }
  await G.ctx.close()
})

// ── 3e ───────────────────────────────────────────────────────────
await etapa('dialogos', async () => {
  // a) error al subir una fuente: antes alert() nativo
  await clicTexto(p, 'Agrega').catch(() => {})
  const n0 = inf.problemas.length
  await p.locator('input[aria-label="Subir archivo de fuente"]').setInputFiles({ name: 'no-es-fuente.txt', mimeType: 'text/plain', buffer: Buffer.from('hola') })
  const al = p.locator('[data-app-dialog="alert"]')
  await al.waitFor({ timeout: 10000 })
  await p.waitForTimeout(400)
  const tAl = (await al.innerText()).replace(/\s+/g, ' ')
  await p.screenshot({ path: `${DIR}/editor-arreglos-3e-alerta-fuente.png` })
  await al.getByRole('button', { name: 'Entendido' }).click()
  inf.ok('3e: error al subir fuente → aviso de la app en español', /Solo se aceptan archivos \.ttf/.test(tAl) && dialogos.length === 0, tAl.slice(0, 110))
  // el 415 y su console.error son el error provocado a propósito
  inf.problemas.splice(n0, inf.problemas.length - n0, ...inf.problemas.slice(n0).filter((x) => !/415|font upload failed/.test(x)))

  // b) inicio: eliminar carpeta (antes window.confirm)
  const D = await nuevoContexto(browser, inf, 'D-inicio')
  const q = D.page
  q.on('dialog', (d) => { dialogos.push(`[D] ${d.type()}: ${d.message()}`); d.dismiss() })
  await q.goto(BASE + '/', { waitUntil: 'networkidle' })
  const carpeta = await q.evaluate(async () => (await fetch('/canvix/api/folders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Carpeta prueba' }) })).status)
  await q.getByRole('button', { name: /Crear diseño/ }).first().click()
  await q.waitForSelector('#cv-templates', { timeout: 30000 })
  await q.keyboard.press('Escape')
  await q.locator('[aria-label="Opciones de la carpeta Carpeta prueba"]').first().click()
  await q.getByRole('menuitem', { name: /Eliminar carpeta/ }).click()
  const cf = q.locator('[data-app-dialog="confirm"]')
  await cf.waitFor({ timeout: 10000 })
  await q.waitForTimeout(400)
  const tCf = (await cf.innerText()).replace(/\s+/g, ' ')
  await q.screenshot({ path: `${DIR}/editor-arreglos-3e-carpeta.png` })
  await cf.getByRole('button', { name: 'Eliminar carpeta' }).click()
  await q.getByText(/Carpeta .Carpeta prueba. eliminada/).first().waitFor({ timeout: 10000 })
  inf.ok('3e: eliminar carpeta confirma con un diálogo de la app', carpeta === 201 && dialogos.length === 0, `POST carpeta ${carpeta} · «${tCf.slice(0, 100)}»`)

  // c) perfil: revocar una llave de API (antes window.confirm), con cuenta nueva
  const usuario = `editor${Date.now().toString(36)}`
  const reg = await q.evaluate(async (u) => (await fetch('/canvix/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: u, password: 'Prueba-editor-2026!' }) })).status, usuario)
  const llave = await q.evaluate(async () => (await fetch('/canvix/api/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'Llave prueba' }) })).status)
  await q.reload({ waitUntil: 'networkidle' })
  await q.getByRole('button', { name: /Crear diseño/ }).first().click().catch(() => {})
  await q.keyboard.press('Escape')
  await q.locator('[aria-label="Menú de la cuenta"]').first().click()
  await q.getByRole('menuitem', { name: /Perfil y claves de IA/ }).click()
  await q.locator('[aria-label="Revoke API key Llave prueba"]').click()
  const cr = q.locator('[data-app-dialog="confirm"]')
  await cr.waitFor({ timeout: 10000 })
  const tCr = (await cr.innerText()).replace(/\s+/g, ' ')
  await cr.getByRole('button', { name: 'Revocar' }).click()
  await q.waitForTimeout(1200)
  const revocada = await q.evaluate(async () => JSON.stringify(await (await fetch('/canvix/api/keys')).json()))
  inf.ok('3e: revocar llave de API confirma con un diálogo de la app', reg < 300 && llave < 300 && /revokedAt":"20/.test(revocada) && dialogos.length === 0, `registro ${reg}, llave ${llave} · «${tCr.slice(0, 90)}»`)
  await D.ctx.close()
})

// ── final ────────────────────────────────────────────────────────
inf.ok('0 diálogos nativos en toda la prueba', dialogos.length === 0, dialogos.join(' | ') || 'ninguno')
inf.ok('0 errores de consola / red', inf.problemas.length === 0, `${inf.problemas.length} problemas`)
inf.red = red
if (id && process.env.BORRAR !== '0') {
  const n = inf.problemas.length
  await borrarDiseno(p, id).catch(() => {})
  inf.problemas.length = n
}
await browser.close()
guardarInforme(DIR, `editor-arreglos-informe${PASOS ? '-' + PASOS.join('-') : ''}.json`, inf)
console.log(inf.checks.join('\n'))
console.log(`\nProblemas (${inf.problemas.length}):\n` + inf.problemas.slice(0, 20).join('\n'))
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
