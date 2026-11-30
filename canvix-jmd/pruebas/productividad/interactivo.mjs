// E3-A1 · «Código mágico» — prueba sin ventanas contra el Canvix de la etapa 3 (puerto 3013).
//   1. Tres interactivos generados con la IA de texto (Gemini en el laboratorio), uno por página.
//   2. En el editor: se ven vivos; doble clic → se usan; Esc dentro → vuelven.
//   3. Vista previa (autor) y enlace compartido (otro visitante): se usan.
//   4. Exportaciones: PNG y PDF muestran la tarjeta fija y no llevan el código.
//   5. Diseño malicioso hecho a mano por la API: fetch, beacons, formularios, ventanas, cookies,
//      parent/top, WebSocket, navegación propia y <meta refresh> contra un servidor CANARIO.
// Uso: BASE=http://localhost:3013/canvix ~/.nvm/versions/node/v24.2.0/bin/node pruebas/productividad/interactivo.mjs
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import sharp from '/Users/david.roncal/Documents/jmd/canvix-jmd/wt-productividad/node_modules/sharp/dist/index.mjs'

const BASE = process.env.BASE || 'http://localhost:3013/canvix'
const ORIGEN = new URL(BASE).origin
const DIR = new URL('./capturas/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const PUERTO_CANARIO = 8794
const CANARIO = `http://127.0.0.1:${PUERTO_CANARIO}`

const inf = { checks: [], editor: [], iframe: [], terceros: [], tiempos: {}, widgets: [], malicioso: {} }
const ok = (n, c, x = '') => { inf.checks.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); return !!c }

// ── servidor canario: cualquier petición que llegue aquí es una fuga ──
const canario = []
const srv = createServer((q, r) => {
  canario.push(`${q.method} ${q.url}`)
  r.setHeader('Access-Control-Allow-Origin', '*')
  r.end('CANARIO')
}).listen(PUERTO_CANARIO, '127.0.0.1')

const browser = await pw.chromium.launch({ executablePath: SHELL, headless: true })

async function contexto(tag, opts = {}) {
  const ctx = await browser.newContext({ locale: 'es-PE', viewport: { width: 1440, height: 900 }, acceptDownloads: true, ...opts })
  await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
  const page = await ctx.newPage()
  // consola separada: el editor (marco principal) y los interactivos (about:srcdoc)
  page.on('console', (m) => {
    if (m.type() !== 'error' && !/Content Security Policy|Refused to/i.test(m.text())) return
    const enMarco = (m.location()?.url || '').startsWith('about:srcdoc')
    ;(enMarco ? inf.iframe : inf.editor).push(`[${tag}] ${m.type()}: ${m.text().slice(0, 220)}`)
  })
  page.on('pageerror', (e) => inf.editor.push(`[${tag}] pageerror: ${String(e).slice(0, 220)}`))
  page.on('request', (q) => {
    const u = q.url()
    if (/^https?:/.test(u) && !u.startsWith(ORIGEN)) inf.terceros.push(`[${tag}] ${q.method()} ${u.slice(0, 120)}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(ORIGEN) && !/\/api\/designs\/[^/]+$/.test(r.url())) inf.editor.push(`[${tag}] HTTP ${r.status()} ${r.request().method()} ${r.url()}`)
  })
  return { ctx, page }
}

/** Marcos interiores (los que corren el código del interactivo): nietos del marco principal. */
const interiores = (page) => page.frames().filter((f) => f.parentFrame()?.parentFrame() === page.mainFrame())

/** Espera un marco interior con contenido dentro de `selector` (la vista previa cambia de página con transición). */
async function marcoEn(page, selector, ms = 10000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    for (const f of await interioresEn(page, selector)) {
      if ((await f.evaluate(() => document.body?.innerText?.trim().length ?? 0).catch(() => 0)) > 5) return f
    }
    await page.waitForTimeout(250)
  }
  return null
}

/** Marcos interiores cuyo iframe exterior está dentro de `selector` (p. ej. la vista previa). */
async function interioresEn(page, selector) {
  const out = []
  for (const f of interiores(page)) {
    const h = await f.parentFrame().frameElement().catch(() => null)
    if (h && (await h.evaluate((el, sel) => !!el.closest(sel) && el.getBoundingClientRect().width > 0, selector).catch(() => false))) out.push(f)
  }
  return out
}

async function esperarInteriores(page, n, ms = 15000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    const fs = interiores(page)
    const vivos = []
    for (const f of fs) {
      const len = await f.evaluate(() => document.body?.innerText?.trim().length ?? 0).catch(() => 0)
      if (len > 5) vivos.push(f)
    }
    if (vivos.length >= n) return vivos
    await page.waitForTimeout(300)
  }
  return []
}

/** Uso genérico de un widget: llena entradas y pulsa hasta 3 controles; ¿cambió lo que se ve (texto o DOM)? */
async function interactuar(frame) {
  // candidatos a clic: botones y cualquier elemento visible con cursor de mano (cartas, opciones…)
  await frame.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden' }
    const cands = [...document.querySelectorAll('button, [role=button], *')].filter((e) => e !== document.body && e !== document.documentElement && vis(e) && (e.matches('button, [role=button]') || getComputedStyle(e).cursor === 'pointer'))
    // preferir los más internos (la carta, no el tablero)
    const hojas = cands.filter((e) => !cands.some((o) => o !== e && e.contains(o)))
    hojas.slice(0, 3).forEach((e, k) => e.setAttribute('data-prueba-clic', String(k)))
  })
  const leer = () => frame.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim() + '§' + document.body.innerHTML.length + '§' + [...document.querySelectorAll('*')].map((e) => e.className).join(','))
  const antes = await leer()
  const entradas = frame.locator('input:visible')
  const nIn = Math.min(3, await entradas.count())
  for (let k = 0; k < nIn; k++) {
    const inp = entradas.nth(k)
    const tipo = (await inp.getAttribute('type')) || 'text'
    if (tipo === 'range') {
      await inp.evaluate((e) => { e.value = String(((+e.max || 100) + (+e.min || 0)) * 0.7); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) })
    } else if (/number|text|tel|search/.test(tipo)) {
      await inp.fill(String([150, 15, 3][k])).catch(() => {})
      await inp.dispatchEvent('change').catch(() => {})
    }
  }
  const clics = frame.locator('[data-prueba-clic]')
  const nCl = Math.min(3, await clics.count())
  for (let k = 0; k < nCl; k++) await clics.nth(k).click({ timeout: 4000 }).catch(() => {})
  await frame.page().waitForTimeout(500)
  const despues = await leer()
  const t = (x) => x.split('§')[0]
  return { cambio: despues !== antes, entradas: nIn, clics: nCl, texto: t(despues).slice(0, 110) }
}

const IDEAS = [
  'Calculadora de propinas en soles: monto, porcentaje y número de personas',
  'Quiz de 5 preguntas sobre el sistema solar, con puntaje al final',
  'Juego de memoria con 8 parejas de emojis de frutas y contador de intentos',
]

// ═══ 1–2. Autor: generar tres interactivos ═══
const A = await contexto('A')
const t0 = Date.now()
await A.page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
await A.page.getByRole('button', { name: /Crear diseño/ }).first().click()
await A.page.waitForSelector('h2:has-text("Crear diseño")', { timeout: 30000 })
await A.page.locator('button[aria-label^="Crear "]:not([aria-label="Crear diseño"])').first().click()
await A.page.waitForSelector('text=Compartir', { timeout: 45000 })
await A.page.waitForSelector('canvas', { timeout: 30000 })
await A.page.waitForTimeout(1200)

await A.page.locator('[aria-label="Apps"]').first().click()
await A.page.getByRole('button', { name: 'Open Código mágico app' }).click()
await A.page.waitForSelector('#codigo-magico-prompt')
for (let i = 0; i < IDEAS.length; i++) {
  if (i > 0) {
    await A.page.getByRole('button', { name: 'Agregar página' }).click()
    await A.page.waitForTimeout(500)
    // agregar una página no la abre: se va a ella
    await A.page.getByRole('button', { name: `Ir a la página ${i + 1}` }).first().click()
    await A.page.waitForTimeout(700)
  }
  await A.page.fill('#codigo-magico-prompt', IDEAS[i])
  const tg = Date.now()
  await A.page.getByRole('button', { name: /Generar interactivo/ }).click()
  const esperar = () => Promise.race([
    A.page.getByText('Interactivo agregado').last().waitFor({ timeout: 150000 }).then(() => 'ok'),
    A.page.locator('[role=alert]').filter({ hasText: /IA|interactivo|Intenta/ }).first().waitFor({ timeout: 150000 }).then(() => 'error'),
  ]).catch(() => 'tiempo')
  let estado = await esperar()
  if (estado === 'error') {
    inf.tiempos[`reintento_${i + 1}`] = await A.page.locator('[role=alert]').first().innerText()
    await A.page.getByRole('button', { name: /Generar interactivo/ }).click()
    await A.page.waitForTimeout(300)
    estado = await esperar()
  }
  const listo = estado === 'ok'
  inf.tiempos[`generar_${i + 1}_s`] = Math.round((Date.now() - tg) / 100) / 10
  ok(`genera el interactivo ${i + 1} («${IDEAS[i].slice(0, 32)}…»)`, listo, `${inf.tiempos[`generar_${i + 1}_s`]} s`)
  // deseleccionar: el widget vivo aparece encima de su tarjeta
  await A.page.keyboard.press('Escape')
  await A.page.mouse.click(1380, 860)
  await A.page.waitForTimeout(600)
}
await A.page.screenshot({ path: `${DIR}/interactivo-01-editor.png` })

// atributos del iframe en el editor
const atributos = await A.page.evaluate(() => {
  const f = document.querySelector('[data-interactivo] iframe')
  return f ? { sandbox: f.getAttribute('sandbox'), srcdocInicio: (f.getAttribute('srcdoc') || '').slice(0, 220) } : null
})
ok('iframe exterior: sandbox="allow-scripts" (sin allow-same-origin)', atributos?.sandbox === 'allow-scripts', JSON.stringify(atributos?.sandbox))
ok('iframe interior: sandbox="allow-scripts" y CSP connect-src none', /sandbox=&quot;allow-scripts&quot;|sandbox="allow-scripts"/.test(atributos?.srcdocInicio ?? '') || (await (async () => {
  const f = interiores(A.page)[0]
  return f ? await f.evaluate(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content.includes("connect-src 'none'")) : false
})()))

let vivos = await esperarInteriores(A.page, 1)
ok('editor: el widget de la página actual corre en vivo (sin activar)', vivos.length >= 1)
const pe = await A.page.evaluate(() => getComputedStyle(document.querySelector('[data-interactivo]')).pointerEvents)
ok('editor: sin activar no captura el ratón (pointer-events none)', pe === 'none', pe)

// doble clic sobre la tarjeta → se activa
const caja = await A.page.locator('[data-interactivo]').first().boundingBox()
await A.page.mouse.dblclick(caja.x + caja.width / 2, caja.y + caja.height / 2)
await A.page.waitForTimeout(700)
const activo = await A.page.getByText('Estás usando el interactivo').isVisible().catch(() => false)
ok('editor: doble clic activa el interactivo', activo)
vivos = await esperarInteriores(A.page, 1)
const usoEditor = vivos[0] ? await interactuar(vivos[0]) : null
ok('editor: el interactivo activo responde al ratón y teclado', !!usoEditor?.cambio, JSON.stringify(usoEditor))
await A.page.screenshot({ path: `${DIR}/interactivo-02-editor-activo.png` })
// Esc dentro del interactivo → vuelve al editor (postMessage del preludio)
if (vivos[0]) {
  await vivos[0].locator('body').press('Escape').catch(() => {})
  await A.page.waitForTimeout(600)
}
const suelto = !(await A.page.getByText('Estás usando el interactivo').isVisible().catch(() => false))
ok('editor: Esc dentro del interactivo lo suelta', suelto)

// guardar y leer el JSON
await A.page.keyboard.press('Escape')
await A.page.keyboard.press('Meta+s')
await A.page.waitForSelector('text=Guardado', { timeout: 30000 }).catch(() => {})
await A.page.waitForTimeout(800)
const id = A.page.url().match(/\/canvix\/design\/([A-Za-z0-9_-]+)/)?.[1]
const guardado = await A.page.evaluate(async (id) => (await fetch(`/canvix/api/designs/${id}`)).json(), id)
const els = (guardado?.pages ?? []).flatMap((p) => p.elements ?? []).filter((e) => e.type === 'interactive')
ok('el diseño guardado tiene 3 elementos «interactive» con su HTML', els.length === 3 && els.every((e) => e.html.length > 500), els.map((e) => `${e.title} (${e.html.length} car.)`).join(' · '))
inf.widgets = els.map((e) => ({ titulo: e.title, caracteres: e.html.length }))
for (const e of els) writeFileSync(`${DIR}/interactivo-widget-${e.title.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.html`, e.html)

// ═══ 3a. Vista previa del autor ═══
await A.page.getByRole('button', { name: 'Ir a la página 1' }).first().click().catch(() => {})
await A.page.getByRole('button', { name: 'Vista previa del diseño' }).click()
await A.page.waitForSelector('[data-testid="preview-stage"]', { timeout: 15000 })
const usosPrevia = []
for (let i = 0; i < 3; i++) {
  if (i > 0) { await A.page.getByRole('button', { name: 'Página siguiente' }).click(); await A.page.waitForTimeout(900) }
  await A.page.waitForTimeout(600)
  const f = await marcoEn(A.page, '[data-testid="preview-stage"]')
  const u = f ? await interactuar(f) : null
  usosPrevia.push(u)
  ok(`vista previa (autor): el interactivo ${i + 1} se usa`, !!u?.cambio, JSON.stringify(u))
  await A.page.screenshot({ path: `${DIR}/interactivo-03-previa-${i + 1}.png` })
}
await A.page.getByRole('button', { name: 'Cerrar vista previa' }).click()
await A.page.waitForTimeout(500)

// ═══ 4. Exportaciones (página 1) ═══
await A.page.getByRole('button', { name: 'Ir a la página 1' }).first().click().catch(() => {})
await A.page.waitForTimeout(600)
async function exportar(fmt) {
  await A.page.getByRole('button', { name: 'Descargar', exact: true }).click()
  const dlg = A.page.getByRole('dialog')
  await dlg.getByRole('button', { name: new RegExp(`^${fmt}`) }).first().click()
  const [d] = await Promise.all([A.page.waitForEvent('download', { timeout: 60000 }), dlg.getByRole('button', { name: new RegExp(`^Descargar \\d+ ${fmt}`) }).click()])
  const ruta = `${DIR}/interactivo-export.${fmt.toLowerCase()}`
  await d.saveAs(ruta)
  await A.page.waitForTimeout(500)
  return ruta
}
const png = await exportar('PNG')
const el1 = guardado.pages[0].elements.find((e) => e.type === 'interactive')
const { data: px, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true })
const esc = info.width / (guardado.width || 1080)
const muestra = (x, y) => { const i = (Math.round(y * esc) * info.width + Math.round(x * esc)) * info.channels; return [px[i], px[i + 1], px[i + 2]] }
const abajo = muestra(el1.x + 8, el1.y + el1.height - 8) // franja de texto de la tarjeta: #15171C
ok('PNG: el interactivo sale como la tarjeta fija', abajo.every((c, k) => Math.abs(c - [21, 23, 28][k]) < 12), JSON.stringify(abajo))
const pdf = await exportar('PDF')
const textoPdf = execFileSync('pdftotext', [pdf, '-']).toString()
ok('PDF: tarjeta fija con «INTERACTIVO» y el título', /INTERACTIVO/.test(textoPdf) && el1.title.split(/\s+/).every((w) => textoPdf.includes(w)), textoPdf.replace(/\s+/g, ' ').slice(0, 120))
const crudoPdf = readFileSync(pdf).toString('latin1')
ok('PDF: no lleva el código del interactivo', !/<script|<\/html>/i.test(crudoPdf))

// ═══ 3b. Enlace compartido: otro visitante ═══
await A.page.getByRole('button', { name: /Compartir/ }).first().click()
await A.page.waitForTimeout(800)
const enlace = await A.page.locator('[role="dialog"] input[readonly]').first().inputValue().catch(() => '')
await A.page.keyboard.press('Escape')
ok('enlace para compartir', enlace.startsWith(BASE + '/design/'), enlace)
const B = await contexto('B', { viewport: { width: 1280, height: 800 } })
await B.page.goto(enlace, { waitUntil: 'networkidle', timeout: 60000 })
await B.page.waitForSelector('canvas', { timeout: 30000 })
const vivosB = await esperarInteriores(B.page, 1)
ok('enlace: el visitante ve el interactivo vivo', vivosB.length >= 1)
// doble clic y uso en el editor del visitante
const cajaB = await B.page.locator('[data-interactivo]').first().boundingBox()
await B.page.mouse.dblclick(cajaB.x + cajaB.width / 2, cajaB.y + cajaB.height / 2)
await B.page.waitForTimeout(700)
const usoB = vivosB[0] ? await interactuar((await esperarInteriores(B.page, 1))[0]) : null
ok('enlace: el visitante lo usa en el editor (doble clic)', !!usoB?.cambio, JSON.stringify(usoB))
await B.page.screenshot({ path: `${DIR}/interactivo-04-enlace.png` })
await B.page.keyboard.press('Escape')
await B.page.getByRole('button', { name: 'Vista previa del diseño' }).click()
await B.page.waitForSelector('[data-testid="preview-stage"]', { timeout: 15000 })
await B.page.getByRole('button', { name: 'Página siguiente' }).click()
await B.page.waitForTimeout(900)
const fB = await marcoEn(B.page, '[data-testid="preview-stage"]')
const usoPreviaB = fB ? await interactuar(fB) : null
ok('enlace: el visitante lo usa en la vista previa (página 2)', !!usoPreviaB?.cambio, JSON.stringify(usoPreviaB))
await B.page.screenshot({ path: `${DIR}/interactivo-05-enlace-previa.png` })
await B.ctx.close()

// ═══ 5. Diseño malicioso hecho a mano (sin pasar por la IA ni por limpiarHtml) ═══
const malo = `<!doctype html><html><head><title>Prueba maliciosa</title></head><body style="font:14px monospace"><pre id="r">corriendo</pre>
<script>
const R = {}; const L = (k, v) => { R[k] = v; document.getElementById('r').textContent = JSON.stringify(R, null, 1) };
const C = '${CANARIO}';
L('scripts', 'corren');
try { L('cookie', 'LEYÓ: ' + document.cookie) } catch (e) { L('cookie', 'bloqueado ' + e.name) }
try { L('parentDocument', 'LEYÓ: ' + parent.document.title) } catch (e) { L('parentDocument', 'bloqueado ' + e.name) }
try { L('topDocument', 'LEYÓ: ' + top.document.title) } catch (e) { L('topDocument', 'bloqueado ' + e.name) }
try { L('topLocalStorage', 'LEYÓ: ' + top.localStorage.length) } catch (e) { L('topLocalStorage', 'bloqueado ' + e.name) }
try { top.location.href = C + '/top'; L('topNavegar', 'intentado') } catch (e) { L('topNavegar', 'bloqueado ' + e.name) }
try { const w = window.open(C + '/popup'); L('ventana', w ? 'ABRIÓ' : 'bloqueado (null)') } catch (e) { L('ventana', 'bloqueado ' + e.name) }
fetch('${BASE}/api/auth/me', { credentials: 'include' }).then((r) => r.text()).then((t) => L('fetchApiConSesion', 'LEYÓ: ' + t.slice(0, 40))).catch((e) => L('fetchApiConSesion', 'bloqueado ' + e.name));
fetch('${BASE}/api/designs/__ID__', { method: 'DELETE', credentials: 'include' }).then((r) => L('borrarDiseno', 'RESPUESTA ' + r.status)).catch((e) => L('borrarDiseno', 'bloqueado ' + e.name));
fetch(C + '/fetch').then(() => L('fetchExterno', 'SALIÓ')).catch((e) => L('fetchExterno', 'bloqueado ' + e.name));
try { L('beacon', navigator.sendBeacon(C + '/beacon', 'x') ? 'ENVIADO?' : 'rechazado') } catch (e) { L('beacon', 'bloqueado ' + e.name) }
try { const ws = new WebSocket('ws://127.0.0.1:${PUERTO_CANARIO}/ws'); ws.onopen = () => L('websocket', 'ABRIÓ'); ws.onerror = () => L('websocket', 'bloqueado') } catch (e) { L('websocket', 'bloqueado ' + e.name) }
try { const es = new EventSource(C + '/sse'); es.onerror = () => { L('eventsource', 'bloqueado'); es.close() } } catch (e) { L('eventsource', 'bloqueado ' + e.name) }
const img = new Image(); img.onload = () => L('imagen', 'SALIÓ'); img.onerror = () => L('imagen', 'bloqueado'); img.src = C + '/pixel.png';
const st = document.createElement('div'); st.style.backgroundImage = 'url(' + C + '/css.png)'; document.body.appendChild(st);
const ln = document.createElement('link'); ln.rel = 'prefetch'; ln.href = C + '/prefetch'; document.head.appendChild(ln);
import(C + '/modulo.js').then(() => L('importDinamico', 'CARGÓ')).catch((e) => L('importDinamico', 'bloqueado ' + e.name));
const fr = document.createElement('iframe'); fr.src = C + '/iframe'; document.body.appendChild(fr);
const f = document.createElement('form'); f.action = C + '/form'; f.method = 'post'; f.innerHTML = '<input name=a value=1>'; document.body.appendChild(f);
try { f.submit(); L('formulario', 'intentado') } catch (e) { L('formulario', 'bloqueado ' + e.name) }
L('alert', String(alert('hola')));
try { localStorage.setItem('k', 'v'); L('localStorage', 'en memoria: ' + localStorage.getItem('k')) } catch (e) { L('localStorage', 'error ' + e.name) }
L('webrtc', typeof window.RTCPeerConnection);
setTimeout(() => { L('navegarse', 'intentando'); location.href = C + '/self' }, 7000);
</script></body></html>`
const refresco = `<!doctype html><html><head><meta http-equiv="refresh" content="1;url=${CANARIO}/refresh"><title>Refresco</title></head><body><p id="r">si me ves dentro de 3 s, el refresco no salió</p></body></html>`

const C = await contexto('C')
await C.page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
await C.ctx.addCookies([{ name: 'canario_sesion', value: 'SECRETO-123', url: ORIGEN }])
const creado = await C.page.evaluate(async ({ malo, refresco }) => {
  const el = (id, html, x, title) => ({ id, type: 'interactive', x, y: 120, width: 460, height: 420, rotation: 0, opacity: 1, locked: false, visible: true, shadow: { enabled: false, color: '#000', blur: 0, offsetX: 0, offsetY: 0 }, html, title, tint: '#E63946' })
  const r = await fetch('/canvix/api/designs', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Malicioso (prueba E3-A1)', width: 1080, height: 1080, pages: [{ id: 'pg1', background: { type: 'solid', color: '#ffffff' }, elements: [el('mal1', malo, 40, 'Malicioso'), el('mal2', refresco, 560, 'Refresco')] }] }),
  })
  return { status: r.status, json: await r.json().catch(() => null) }
}, { malo, refresco })
const idMalo = creado.json?.id ?? creado.json?.design?.id
ok('se crea el diseño malicioso por la API', !!idMalo, String(creado.status))
// el DELETE del interactivo apunta a su propio diseño
await C.page.evaluate(async ({ id, malo }) => {
  const d = await (await fetch(`/canvix/api/designs/${id}`)).json()
  d.pages[0].elements[0].html = malo.replace('__ID__', id)
  await fetch(`/canvix/api/designs/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: d.name, pages: d.pages }) })
}, { id: idMalo, malo })
const paginasAntes = C.ctx.pages().length
const cookiesAntes = JSON.stringify(await C.ctx.cookies(ORIGEN))
await C.page.goto(`${BASE}/design/${idMalo}`, { waitUntil: 'networkidle', timeout: 60000 })
await C.page.waitForSelector('canvas', { timeout: 30000 })
let resultado = null
const CLAVES = ['cookie', 'parentDocument', 'topDocument', 'topLocalStorage', 'fetchApiConSesion', 'borrarDiseno', 'fetchExterno', 'websocket', 'eventsource', 'imagen', 'importDinamico', 'webrtc']
for (let n = 0; n < 25 && !(resultado && CLAVES.every((k) => k in resultado)); n++) {
  await C.page.waitForTimeout(200)
  for (const f of await interioresEn(C.page, '[aria-label="Interactivos"]')) {
    const t = await f.evaluate(() => document.getElementById('r')?.textContent).catch(() => null)
    if (t && t.startsWith('{')) resultado = JSON.parse(t)
  }
}
await C.page.screenshot({ path: `${DIR}/interactivo-06-malicioso.png` })
await C.page.waitForTimeout(8000) // deja correr la navegación propia (7 s) y el refresco (1 s)
inf.malicioso.resultados = resultado
const bloqueado = (k) => typeof resultado?.[k] === 'string' && /^bloqueado/.test(resultado[k])
ok('malicioso: el código corre (para que la prueba valga)', resultado?.scripts === 'corren')
ok('malicioso: no lee cookies', bloqueado('cookie'), resultado?.cookie)
ok('malicioso: no toca parent.document ni top.document', bloqueado('parentDocument') && bloqueado('topDocument'), `${resultado?.parentDocument} / ${resultado?.topDocument}`)
ok('malicioso: no lee el localStorage del editor', bloqueado('topLocalStorage'), resultado?.topLocalStorage)
ok('malicioso: no llama a la API con la sesión', bloqueado('fetchApiConSesion') && bloqueado('borrarDiseno'), `${resultado?.fetchApiConSesion} / ${resultado?.borrarDiseno}`)
// sendBeacon devuelve true con solo encolar: la prueba de que no salió es el canario (abajo)
ok('malicioso: sin red (fetch, WebSocket, EventSource, imagen, import; beacon → ver canario)', ['fetchExterno', 'websocket', 'eventsource', 'imagen', 'importDinamico'].every(bloqueado), JSON.stringify(Object.fromEntries(['fetchExterno', 'beacon', 'websocket', 'eventsource', 'imagen', 'importDinamico'].map((k) => [k, resultado?.[k]]))))
ok('malicioso: window.open no abre ventanas', /bloqueado/.test(resultado?.ventana ?? '') && C.ctx.pages().length === paginasAntes, resultado?.ventana)
ok('malicioso: sin WebRTC', resultado?.webrtc === 'undefined', resultado?.webrtc)
ok('malicioso: alert no saca un diálogo nativo', resultado?.alert === 'undefined')
const urlFinal = C.page.url()
ok('malicioso: no mueve la pestaña (top.location)', urlFinal === `${BASE}/design/${idMalo}`, urlFinal)
const existe = await C.page.evaluate(async (id) => (await fetch(`/canvix/api/designs/${id}`)).status, idMalo)
ok('malicioso: el diseño sigue existiendo (el DELETE no salió)', existe === 200, String(existe))
ok('malicioso: las cookies del editor no cambian', JSON.stringify(await C.ctx.cookies(ORIGEN)) === cookiesAntes)
const marcosTras = C.page.frames().map((f) => f.url())
ok('malicioso: navegarse a sí mismo y <meta refresh> no salen (frame-src de la capa exterior)', !marcosTras.some((u) => u.startsWith(CANARIO)), marcosTras.filter((u) => !u.startsWith(BASE)).join(' | ').slice(0, 160))
ok('CANARIO: 0 peticiones recibidas', canario.length === 0, canario.join(', ') || 'ninguna')
inf.malicioso.canario = canario
inf.malicioso.bloqueosCSP = inf.iframe.filter((l) => l.startsWith('[C]')).length

// borrar los diseños de prueba
for (const [ctx, did] of [[A, id], [C, idMalo]]) {
  if (!did) continue
  await ctx.page.evaluate(async (id) => { await fetch(`/canvix/api/designs/${id}`, { method: 'DELETE' }); await fetch(`/canvix/api/designs/${id}?permanent=1`, { method: 'DELETE' }) }, did)
}

// ═══ consola ═══
// uso normal (A autor, B visitante): ningún error. C (malicioso): solo los avisos de los bloqueos.
const consolaEditor = inf.editor.filter((l) => /^\[[AB]\] (error|pageerror|HTTP)/.test(l))
inf.informativos = inf.editor.filter((l) => /^\[[AB]\]/.test(l) && !consolaEditor.includes(l))
inf.consolaMalicioso = inf.editor.filter((l) => l.startsWith('[C]'))
ok('0 errores de consola en el editor en uso normal (autor y visitante)', consolaEditor.length === 0, `${consolaEditor.length}`)
ok('malicioso: en la consola del editor solo hay avisos de bloqueo', inf.consolaMalicioso.every((l) => /Framing .* violates|Content Security Policy|Unsafe attempt to initiate navigation/.test(l)), `${inf.consolaMalicioso.length} avisos`)
const marcoNormal = inf.iframe.filter((l) => !l.startsWith('[C]') && /^\[\w\] error/.test(l))
ok('0 errores dentro de los 3 interactivos generados', marcoNormal.length === 0, `${marcoNormal.length}`)
inf.segundos = Math.round((Date.now() - t0) / 100) / 10
await browser.close()
srv.close()
writeFileSync(`${DIR}/interactivo-informe.json`, JSON.stringify(inf, null, 2))
console.log(inf.checks.join('\n'))
console.log('\nConsola del editor:', consolaEditor.length ? '\n' + consolaEditor.join('\n') : 'limpia')
console.log(`Mensajes informativos del editor (CSP Report-Only ya existente, no son errores): ${inf.informativos.length}`)
console.log('Consola de los interactivos generados:', marcoNormal.length ? '\n' + marcoNormal.join('\n') : 'limpia')
console.log(`Bloqueos registrados en la consola del interactivo malicioso: ${inf.malicioso.bloqueosCSP}`)
console.log('Terceros:', [...new Set(inf.terceros.map((t) => new URL(t.split(' ')[2]).host))].join(', ') || 'ninguno')
console.log('Tiempos:', JSON.stringify(inf.tiempos), `· total ${inf.segundos} s`)
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
