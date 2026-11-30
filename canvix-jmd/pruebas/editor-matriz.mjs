// E0-A3 · Matriz de funciones verificada en el Canvix LOCAL (sin ventanas, sin audio).
// Ejecuta de verdad cada función de la tabla «Lo que Canvix ya trae» y deja evidencia:
// pruebas/capturas/editor-matriz-*.png y pruebas/capturas/editor-matriz-informe.json.
// COPIA de matriz.mjs para la instancia de la etapa «editor» (BASE=http://localhost:3012/canvix): mismas
// comprobaciones; solo cambian los nombres de salida y los selectores que la etapa tradujo o reemplazó.
// Uso: ~/.nvm/versions/node/v24.2.0/bin/node pruebas/matriz.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import {
  BASE, ORIGEN, lanzar, nuevoInforme, nuevoContexto, crearDiseno, agregarTitulo, subir, guardar,
  leerDiseno, elementos, enlaceCompartir, borrarDiseno, pngPrueba, wavPulsos, guardarInforme,
} from './lib.mjs'

const DIR = new URL('./capturas/', import.meta.url).pathname
const IA = new URL('../ia-local/pruebas/entradas/', import.meta.url).pathname
const TTF = new URL('../fork/node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const inf = nuevoInforme()
inf.matriz = {}
inf.red = {}
// micrófono falso (tono sintético dentro de Chrome; no sale por los parlantes) para «Grabar voz en off»
const browser = await lanzar(['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
const A = await nuevoContexto(browser, inf, 'A')
await A.ctx.grantPermissions(['microphone'], { origin: ORIGEN })
const p = A.page
p.on('dialog', (d) => { inf.dialogos = [...(inf.dialogos || []), `${d.type()}: ${d.message()}`]; d.type() === 'prompt' ? d.accept('Kit JMD prueba') : d.accept() })

// registro de red por función: hosts y bytes
let fase = 'inicio'
p.on('requestfinished', async (q) => {
  const h = new URL(q.url()).host
  const s = await q.sizes().catch(() => ({ responseBodySize: 0 }))
  const r = (inf.red[fase] ??= {})
  r[h] = r[h] || { n: 0, kb: 0 }
  r[h].n++; r[h].kb += Math.round((s.responseBodySize || 0) / 1024)
})

const fila = (clave, resultado, evidencia, captura) => {
  inf.matriz[clave] = { resultado, evidencia, captura }
  console.log(`[${resultado}] ${clave}: ${evidencia}`)
}
const foto = async (n) => { await p.screenshot({ path: `${DIR}/editor-matriz-${n}.png` }); return `pruebas/capturas/editor-matriz-${n}.png` }
const popover = () => p.locator('[data-radix-popper-content-wrapper]').last()
const esperarTexto = (re, ms = 30000) => p.getByText(re).first().waitFor({ timeout: ms }).then(() => true, () => false)
const toasts = async () => (await p.locator('ol li, [role="status"]').allInnerTexts().catch(() => [])).join(' | ').replace(/\s+/g, ' ').slice(0, 300)

/** Nodo Konva del escenario principal (el más grande) → clic en su centro, en coordenadas de pantalla. */
async function clicNodo(tipo, indice = -1, { texto = null, fx = 0.5, fy = 0.5 } = {}) {
  const pt = await p.evaluate(({ tipo, indice, texto, fx, fy }) => {
    const K = window.Konva
    const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    const nodos = st.find(tipo).filter((n) => n.isVisible() && !n.name()?.includes('transformer') && (tipo !== 'Image' || n.width() > 30)
      && (!texto || String(n.text?.() ?? '').includes(texto)))
    const n = nodos.at(indice)
    if (!n) return null
    const r = n.getClientRect()
    const c = st.container().getBoundingClientRect()
    return { x: c.x + r.x + r.width * fx, y: c.y + r.y + r.height * fy, n: nodos.length }
  }, { tipo, indice, texto, fx, fy })
  if (!pt) throw new Error(`no hay nodo ${tipo}`)
  await p.mouse.click(pt.x, pt.y)
  await p.waitForTimeout(500)
  return pt
}
/** Info de la imagen Konva seleccionable: tamaño natural, alfa de la esquina y color del centro. */
const infoImagen = (indice = -1) => p.evaluate((indice) => {
  const K = window.Konva
  const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
  const n = st.find('Image').filter((n) => n.isVisible() && n.width() > 30).at(indice)
  const im = n?.image()
  if (!im) return null
  const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height
  const g = c.getContext('2d'); g.drawImage(im, 0, 0)
  const px = (x, y) => [...g.getImageData(x, y, 1, 1).data]
  return { w: c.width, h: c.height, esquina: px(2, 2), centro: px(c.width >> 1, c.height >> 1), src: String(im.src).slice(0, 40) }
}, indice)

// ═══ 0. diseño base ═══════════════════════════════════════════════════════
await crearDiseno(p)
await agregarTitulo(p)
let id = await guardar(p)
inf.designIds.push(id)

/** Quita la selección: Escape y clic en la zona oscura fuera de la página (la barra superior vuelve a mostrar Tamaño/Animar). */
async function deseleccionar() {
  await p.keyboard.press('Escape').catch(() => {})
  const c = await p.evaluate(() => {
    const K = window.Konva
    const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    const r = st.container().getBoundingClientRect()
    return { x: r.x + r.width - 12, y: r.y + 12 }
  })
  await p.mouse.click(c.x, c.y)
  await p.waitForTimeout(300)
}
const PASOS = process.env.PASOS ? process.env.PASOS.split(',') : null
async function paso(nombre, fn) {
  if (PASOS && !PASOS.includes(nombre)) return
  fase = nombre
  await deseleccionar().catch(() => {})
  try { await fn() } catch (e) {
    fila(nombre, 'ERROR DE PRUEBA', String(e).slice(0, 200), await foto(`${nombre}-error`).catch(() => ''))
  }
  await p.keyboard.press('Escape').catch(() => {})
  await p.keyboard.press('Escape').catch(() => {})
}

// ═══ 1. Kit de marca ═════════════════════════════════════════════════════
await paso('kit-de-marca', async () => {
  await p.locator('[aria-label="Marca"]').first().click()
  await p.waitForTimeout(800)
  // etapa editor: panel en español y nombre con el diálogo propio (ya no window.prompt)
  await p.locator('[aria-label="Crear un kit de marca nuevo"]').click()
  const dlgKit = p.locator('[data-app-dialog="prompt"]')
  await dlgKit.waitFor({ timeout: 10000 })
  await dlgKit.locator('input').fill('Kit JMD prueba')
  await dlgKit.getByRole('button', { name: 'Crear kit' }).click()
  await esperarTexto(/Kit de marca «.*» creado/, 10000)
  const post = p.waitForResponse((r) => /\/api\/brand-kits/.test(r.url()) && ['POST', 'PUT', 'PATCH'].includes(r.request().method()), { timeout: 15000 }).catch(() => null)
  await p.locator('[aria-label="Editar color de marca 1"]').fill('#0a7e8c')
  const r = await post
  await p.waitForTimeout(1500)
  await p.getByRole('button', { name: /Aplicar estilo de marca a la página/ }).click()
  await p.waitForTimeout(800)
  const kits = await p.evaluate(async () => (await (await fetch('/canvix/api/brand-kits', { cache: 'no-store' })).json()))
  const lista = kits.kits ?? kits
  const kit = (Array.isArray(lista) ? lista : []).find((k) => k.name === 'Kit JMD prueba')
  const cap = await foto('kit-de-marca')
  await p.reload({ waitUntil: 'networkidle' })
  await p.waitForSelector('canvas', { timeout: 30000 })
  const tras = await p.evaluate(async () => (await (await fetch('/canvix/api/brand-kits', { cache: 'no-store' })).json()))
  const sigue = JSON.stringify(tras).includes('#0a7e8c')
  fila('kit-de-marca', kit && sigue ? 'FUNCIONA' : 'NO FUNCIONA',
    `kit creado en el servidor (${kit ? kit.id : 'no'}), color 1 #0a7e8c guardado por ${r ? r.request().method() + ' ' + r.status() : 'sin petición'}; tras recargar sigue: ${sigue}. «Aplicar estilo de marca a la página» aplicado. Nombre del kit con el diálogo propio de la app; panel en español. Diálogos nativos: ${(inf.dialogos || []).length}.`, cap)
})

// ═══ 2. Fuente propia ════════════════════════════════════════════════════
await paso('fuente-propia', async () => {
  await clicNodo('Text', -1, { texto: 'Agrega' })
  const resp = p.waitForResponse((r) => /\/api\/fonts\/custom/.test(r.url()) && r.request().method() === 'POST', { timeout: 20000 })
  await p.locator('input[aria-label="Subir archivo de fuente"]').setInputFiles(TTF)
  const r = await resp
  await p.waitForTimeout(1500)
  const fam = await p.evaluate(() => {
    const K = window.Konva
    const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    return st.find('Text').filter((n) => n.isVisible()).map((n) => n.fontFamily())
  })
  await p.waitForTimeout(2000)
  const estadoFuente = () => p.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Geist-Regular').map((f) => f.status).join(',') || 'no registrada')
  const anchoTitulo = () => p.evaluate(() => {
    const st = [...window.Konva.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    const n = st.find('Text').find((t) => String(t.text()).includes('Agrega'))
    const g = document.createElement('canvas').getContext('2d')
    g.font = `${n.fontStyle?.() || 'normal'} ${n.fontSize()}px "${n.fontFamily()}", serif`
    return Math.round(g.measureText(n.text()).width)
  })
  const cargada = await estadoFuente()
  const ancho0 = await anchoTitulo()
  await foto('fuente-propia-sin-abrir-selector')
  await p.locator('[aria-label="Abrir selector de fuentes"]').first().click()
  await p.waitForTimeout(2000)
  await p.keyboard.press('Escape')
  const cargada2 = await estadoFuente()
  const ancho1 = await anchoTitulo()
  id = await guardar(p)
  const d = elementos((await leerDiseno(p, id)).json).find((e) => e.type === 'text')
  fila('fuente-propia', r.status() === 201 && d?.fontFamily === 'Geist-Regular' ? (cargada === 'no registrada' ? 'PARCIAL: se guarda, pero no se dibuja hasta abrir el selector' : 'FUNCIONA') : 'NO FUNCIONA',
    `POST /api/fonts/custom → ${r.status()}; el texto usa «${d?.fontFamily}» (Konva: ${fam.join(', ')}); FontFace tras subir: ${cargada} (ancho del título con esa familia ${ancho0} px); tras abrir el selector de fuentes: ${cargada2} (${ancho1} px). Bytes en Postgres (tabla Media), tope 8 MB.`, await foto('fuente-propia'))
})

// ═══ 3. Quitafondos (@imgly en el navegador) ═════════════════════════════
await paso('quitafondos', async () => {
  await subir(p, `${IA}/persona-512.png`)
  await clicNodo('Image')
  // a) motor «Provider» (el predeterminado): sin espacio imageEdit
  await p.locator('[aria-label="Remove background"]').click()
  await p.waitForTimeout(500)
  await popover().getByRole('button', { name: /^Remove background$/ }).click()
  await p.waitForTimeout(3000)
  const msgProv = (await popover().innerText().catch(() => '')).replace(/\s+/g, ' ')
  const capProv = await foto('quitafondos-proveedor')
  // b) motor «This device»: @imgly/background-removal (ONNX en WASM)
  fase = 'quitafondos-dispositivo'
  await popover().getByRole('button', { name: /This device/ }).click()
  const t0 = Date.now()
  await popover().getByRole('button', { name: /^Remove background$/ }).click()
  const ok = await esperarTexto(/Background removed/, 240000)
  const ms = Date.now() - t0
  await p.waitForTimeout(1000)
  const im = await infoImagen()
  const hosts = inf.red['quitafondos-dispositivo'] || {}
  const terceros = Object.entries(hosts).filter(([h]) => h !== new URL(ORIGEN).host)
  fila('quitafondos', ok && im?.esquina[3] === 0 ? 'FUNCIONA (en el navegador)' : 'NO FUNCIONA',
    `Motor «Provider»: ${/No AI provider/.test(msgProv) ? 'sin proveedor («No AI provider is configured…»)' : msgProv.slice(0, 120)}. Motor «This device»: recorte en ${(ms / 1000).toFixed(1)} s, esquina alfa=${im?.esquina[3]}, ${im?.w}×${im?.h}. Red a terceros: ${terceros.map(([h, v]) => `${h} ${v.n} pet. ${(v.kb / 1024).toFixed(1)} MB`).join('; ') || 'ninguna'}.`,
    [capProv, await foto('quitafondos-dispositivo')].join(' '))
})

// ═══ 4. Mejorar resolución + Mejorar imagen ══════════════════════════════
await paso('mejorar-resolucion', async () => {
  await subir(p, { name: 'circulo-320.png', mimeType: 'image/png', buffer: pngPrueba(320, 240) })
  await clicNodo('Image')
  const antes = await infoImagen()
  await p.locator('[aria-label="Upscale image"]').click()
  await p.waitForTimeout(500)
  await popover().getByRole('button', { name: /^2×$|^2x$/ }).first().click().catch(() => {})
  await popover().getByRole('button', { name: /Upscale/ }).last().click()
  const ok = await esperarTexto(/Upscaled 2×/, 60000)
  const msg = await toasts()
  await p.waitForTimeout(800)
  const despues = await infoImagen()
  const cap = await foto('mejorar-resolucion')
  await p.keyboard.press('Escape')
  // «Enhance image» (IA de imagen) con el mismo elemento
  await clicNodo('Image')
  await p.locator('[aria-label="Enhance image"]').click()
  await p.waitForTimeout(2500)
  const msgEnh = await toasts()
  fila('mejorar-resolucion', ok && despues?.w === antes?.w * 2 ? 'FUNCIONA (solo Lanczos local)' : 'NO FUNCIONA',
    `Upscale 2×: ${antes?.w}×${antes?.h} → ${despues?.w}×${despues?.h}. Motor «Provider» sin imageEdit cae al Lanczos-3 del navegador (aviso: «${msg.slice(0, 140)}»). «Enhance image» (IA): ${msgEnh.slice(0, 160)}`, cap + ' ' + await foto('mejorar-imagen'))
})

// ═══ 5. Borrador mágico (por texto) y Borrador de pincel ════════════════
await paso('borrador-magico', async () => {
  await clicNodo('Image')
  await p.locator('[aria-label="Magic eraser"]').click()
  await p.locator('[aria-label="Object to remove"]').fill('el círculo rojo')
  await popover().getByRole('button', { name: /^Erase$/ }).click()
  await p.waitForTimeout(3000)
  const msgIA = await toasts()
  const capIA = await foto('borrador-magico-ia')
  await p.keyboard.press('Escape')
  // pincel: se pinta sobre el círculo y se borra con «pyramid-diffusion» local
  await clicNodo('Image')
  const antes = await infoImagen()
  await p.locator('[aria-label="Brush eraser"]').click()
  const zona = p.locator('[aria-label="Erase brush area"]')
  await zona.waitFor({ timeout: 15000 })
  await p.waitForTimeout(1200)
  const bb = await zona.boundingBox()
  const brush = p.locator('input[aria-label="Brush size"]')
  if (await brush.count()) await brush.fill('30').catch(() => {})
  for (let fy = 0.24; fy <= 0.76; fy += 0.04) {
    await p.mouse.move(bb.x + bb.width * 0.3, bb.y + bb.height * fy)
    await p.mouse.down()
    await p.mouse.move(bb.x + bb.width * 0.7, bb.y + bb.height * fy, { steps: 14 })
    await p.mouse.up()
  }
  const capPincel = await foto('borrador-pincel-mascara')
  const dialogo = await p.evaluate(() => ({ texto: (document.querySelector('[role="dialog"]')?.innerText || '').replace(/\s+/g, ' ').slice(0, 300), lienzos: [...document.querySelectorAll('[role="dialog"] canvas')].map((c) => `${c.width}×${c.height}`) }))
  const t0 = Date.now()
  await p.getByRole('button', { name: /Erase painted area/ }).click()
  const ok = await p.waitForFunction(() => /\bErased\b/.test(document.body.innerText), null, { timeout: 90000 }).then(() => true, () => false)
  const ms = Date.now() - t0
  const msgPincel = await toasts()
  await p.waitForTimeout(1000)
  const despues = await infoImagen()
  const rojo = (c) => c && c[0] > 200 && c[1] < 90 && c[2] < 100
  fila('borrador-magico', ok && rojo(antes?.centro) && !rojo(despues?.centro) ? 'PARCIAL: pincel local sí; por texto necesita proveedor' : 'NO FUNCIONA',
    `Por texto («Magic eraser», espacio imageEdit): ${msgIA.slice(0, 150)}. Pincel («Brush eraser», relleno por difusión en el navegador, sin modelo): centro ${JSON.stringify(antes?.centro)} → ${JSON.stringify(despues?.centro)} en ${(ms / 1000).toFixed(1)} s (aviso: ${msgPincel.slice(0, 100) || 'ninguno'}). El diálogo ${/Decoding image/.test(dialogo.texto) ? 'se queda en «Decoding image…»' : 'muestra la imagen'} con lienzos ${dialogo.lienzos.join(' y ')} (300×150 = sin imagen): el efecto que dibuja la imagen corre antes de que existan los lienzos del portal, así que «Erase painted area» no hace nada (falla de Canvix v0.31).`,
    [capIA, capPincel, await foto('borrador-pincel-resultado')].join(' '))
})

// ═══ 6. Animación mágica ═════════════════════════════════════════════════
await paso('animacion-magica', async () => {
  await p.getByRole('button', { name: 'Animar' }).first().click()
  await p.waitForTimeout(800)
  await p.getByText('Magic Animate', { exact: true }).first().click()
  const ok = await esperarTexto(/Magic Animate applied/, 10000)
  const cap = await foto('animacion-magica')
  await p.locator('[aria-label="Close animate panel"]').click().catch(() => {})
  id = await guardar(p)
  const d = (await leerDiseno(p, id)).json
  const els = elementos(d)
  const anim = els.filter((e) => e.animation)
  fila('animacion-magica', ok && anim.length === els.length ? 'FUNCIONA' : 'NO FUNCIONA',
    `${anim.length}/${els.length} elementos con animación (${[...new Set(anim.map((e) => e.animation?.kind ?? e.animation?.type ?? JSON.stringify(e.animation).slice(0, 30)))].join(', ')}); transición de página: ${JSON.stringify(d.pages?.[0]?.transition)}. Todo local, sin IA.`, cap)
})

// ═══ 7. Beat Sync con audio generado (120 BPM) ══════════════════════════
await paso('beat-sync', async () => {
  await subir(p, { name: 'pulsos-120bpm.wav', mimeType: 'audio/wav', buffer: wavPulsos({ bpm: 120, segundos: 8 }) }, /Audio agregado/)
  await p.waitForTimeout(1500)
  await clicNodo('Text', -1, { texto: 'Agrega', fx: 0.04, fy: 0.5 })
  const btn = p.locator('[aria-label="Beat Sync"]')
  await btn.waitFor({ timeout: 15000 })
  await btn.click()
  await p.waitForTimeout(500)
  const pop = p.locator('.cv-pop').last()
  await pop.waitFor({ timeout: 10000 })
  const cab = (await pop.innerText()).replace(/\s+/g, ' ')
  const pulso = pop.locator('input[aria-label="Pulso"]')
  await pulso.fill('60'); await pulso.blur()
  await p.waitForTimeout(600)
  const cap = await foto('beat-sync')
  id = await guardar(p)
  const els = elementos((await leerDiseno(p, id)).json)
  const audio = els.find((e) => e.type === 'audio')
  const txt = els.find((e) => e.type === 'text')
  const bpm = audio?.bpm
  fila('beat-sync', bpm && Math.abs(bpm - 120) <= 2 && txt?.beatPulse > 0 ? 'FUNCIONA' : 'NO FUNCIONA',
    `WAV generado a 120 BPM → BPM detectado ${bpm} (${audio?.beats?.length ?? 0} pulsos); popover «${cab.slice(0, 40)}»; el texto quedó con beatPulse=${txt?.beatPulse}. Análisis en el navegador.`, cap)
})

// ═══ 8. Voz IA ═══════════════════════════════════════════════════════════
await paso('voz-ia', async () => {
  await p.keyboard.press('Escape')
  await p.locator('[aria-label="Audio"]').first().click()
  await p.waitForTimeout(800)
  const panel = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
  const tts = /text.?to.?speech|texto a voz|voz (con )?IA|AI voice|Generate voice|Generar voz/i.test(panel)
  const n0 = elementos((await leerDiseno(p, id)).json).filter((e) => e.type === 'audio').length
  const boton = p.locator('[data-testid="voiceover-button"]')
  await boton.click()
  await p.waitForTimeout(2500)
  await boton.click()
  const ok = await esperarTexto(/Voiceover added/, 30000)
  const cap = await foto('voz-ia')
  id = await guardar(p)
  const n1 = elementos((await leerDiseno(p, id)).json).filter((e) => e.type === 'audio').length
  const bloqueo = inf.problemas.some((x) => /microphone is not allowed/.test(x))
  fila('voz-ia', tts ? 'REVISAR' : 'NO EXISTE (y grabar con micrófono está bloqueado)',
    `El panel Audio no ofrece texto a voz (${tts ? 'se encontró texto TTS' : 'ningún control TTS'}; tampoco hay espacio de IA de voz en provider.ts: text/image/imageEdit/vision/video). «Record voiceover» con micrófono falso: ${ok ? 'grabó y agregó la onda' : 'falló'} (audios ${n0} → ${n1})${bloqueo ? '. Causa: la cabecera Permissions-Policy «microphone=()» de next.config.ts bloquea el micrófono en toda la app («Permissions policy violation: microphone is not allowed»)' : ''}.`, cap)
})

// ═══ 9. Redimensionamiento mágico (en el sitio) ═════════════════════════
await paso('redimensionar', async () => {
  const d0 = (await leerDiseno(p, id)).json
  await p.locator('[aria-label="Cambio de tamaño mágico"]').click()
  await p.waitForTimeout(600)
  await p.locator('[aria-label="Ancho personalizado"]').fill('1920')
  await p.locator('[aria-label="Alto personalizado"]').fill('1080')
  await p.getByRole('button', { name: 'Cambiar tamaño', exact: true }).click()
  const ok = await esperarTexto(/Tamaño cambiado a 1920×1080/, 10000)
  await p.waitForTimeout(800)
  const cap = await foto('redimensionar')
  id = await guardar(p)
  await p.waitForTimeout(2500)
  const d = (await leerDiseno(p, id)).json
  inf.redimJson = { width: d.width, height: d.height, claves: Object.keys(d).slice(0, 20) }
  const dentro = elementos(d).filter((e) => e.type !== 'audio').every((e) => e.x >= -1 && e.y >= -1 && e.x + e.width <= d.width + 1 && e.y + e.height <= d.height + 1)
  fila('redimensionar', ok && d.width === 1920 && d.height === 1080 ? 'FUNCIONA' : (ok ? 'PARCIAL: el cambio en el sitio no se guarda' : 'NO FUNCIONA'),
    `«Cambiar tamaño» a 1920×1080: aviso «Tamaño cambiado» ${ok ? 'sí' : 'no'} y el lienzo cambia, pero tras guardar el servidor devuelve ${d.width}×${d.height} (antes ${d0.width}×${d0.height}): el PUT de Editor.tsx solo envía name/pages, no width/height, así que otro visitante (o al reabrir sin la copia de IndexedDB) ve el tamaño viejo con los elementos reacomodados para el nuevo. Algoritmo local (magicRelayoutPages), sin IA.`, cap)
})

// ═══ 10. Enlace: otro visitante ve animación, fuente e imágenes ════════
await paso('enlace', async () => {
  const link = await enlaceCompartir(p)
  const B = await nuevoContexto(browser, inf, 'B', { viewport: { width: 1280, height: 800 } })
  await B.page.goto(link, { waitUntil: 'networkidle' })
  await B.page.waitForSelector('canvas', { timeout: 30000 })
  await B.page.waitForTimeout(3000)
  const visto = await B.page.evaluate(() => {
    const K = window.Konva
    const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0]
    return { textos: st.find('Text').map((n) => `${n.text()}·${n.fontFamily()}`), imagenes: st.find('Image').filter((n) => n.image()?.naturalWidth).length, geist: [...document.fonts].filter((f) => f.family.replace(/["']/g, '') === 'Geist-Regular').map((f) => f.status).join(',') || 'no registrada' }
  })
  await B.page.screenshot({ path: `${DIR}/editor-matriz-enlace-otro-visitante.png` })
  fila('enlace', visto.imagenes >= 1 && visto.textos.length ? 'FUNCIONA' : 'REVISAR', `otro visitante: textos ${JSON.stringify(visto.textos).slice(0, 120)}, ${visto.imagenes} imágenes decodificadas, fuente propia «Geist-Regular» en el navegador del visitante: ${visto.geist} (GET /api/fonts/custom solo lista las fuentes del dueño)`, 'pruebas/capturas/editor-matriz-enlace-otro-visitante.png')
  await B.ctx.close()
})

// ═══ 11. API de relleno de plantillas ═══════════════════════════════════
await paso('plantillas-fill', async () => {
  const r = await p.evaluate(async () => {
    const lista = await (await fetch('/canvix/api/templates')).json()
    const conCampos = lista.filter((t) => (Array.isArray(t.fields) && t.fields.length) || JSON.stringify(t.pages).includes('{{'))
    const t = conCampos.find((x) => x.slug === 'certificate-excellence') || conCampos[0]
    const claves = Array.isArray(t.fields) && t.fields.length ? t.fields.map((f) => f.key) : [...new Set([...JSON.stringify(t.pages).matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi)].map((m) => m[1].toLowerCase()))]
    const valores = Object.fromEntries(claves.map((k) => [k, `Valor ${k} ñandú`]))
    const uno = await fetch(`/canvix/api/templates/${t.slug}/fill`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: valores }) })
    const j1 = await uno.json()
    const csv = [claves.join(','), ...['Ana', 'Luis', 'Rosa'].map((n) => claves.map((k) => `${n} ${k}`).join(','))].join('\n')
    const lote = await fetch(`/canvix/api/templates/${t.slug}/fill?persist=1`, { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: csv })
    const j2 = await lote.json()
    return {
      total: lista.length, conCampos: conCampos.length, slug: t.slug, claves,
      s1: uno.status, sustituido: JSON.stringify(j1.generated?.[0]?.pages ?? '').includes('ñandú'), quedanMarcas: JSON.stringify(j1.generated?.[0]?.pages ?? '').includes('{{'),
      s2: lote.status, generados: j2.generated?.length, creados: (j2.created ?? []).map((c) => c.id),
    }
  })
  inf.designIdsExtra = r.creados
  fila('plantillas-fill', r.s1 === 200 && r.sustituido && !r.quedanMarcas && r.generados === 3 ? 'FUNCIONA (API)' : 'NO FUNCIONA',
    `${r.conCampos}/${r.total} plantillas con campos; «${r.slug}» (${r.claves.join(', ')}): JSON {values} → ${r.s1}, marcas sustituidas: ${r.sustituido}; CSV de 3 filas con ?persist=1 → ${r.s2}, ${r.generados} generados y ${r.creados.length} diseños creados.`, '')
})

// ═══ 11b. Creación masiva desde el panel (CSV de 50 filas) ═══════════════
await paso('csv-masivo', async () => {
  const P2 = await nuevoContexto(browser, inf, 'CSV')
  const q = P2.page
  await q.goto(BASE + '/', { waitUntil: 'networkidle' })
  // el panel de inicio aparece tras «Crear diseño»; las tarjetas de plantillas se dibujan al entrar en pantalla
  await q.getByRole('button', { name: /Crear diseño/ }).first().click()
  await q.waitForSelector('#cv-templates', { timeout: 30000 })
  await q.locator('#cv-templates').scrollIntoViewIfNeeded()
  const boton = q.locator('[title="Llenado masivo con CSV"]').first()
  for (let i = 0; i < 80 && !(await boton.count()); i++) { await q.mouse.wheel(0, 900); await q.waitForTimeout(150) }
  const n = await q.locator('[title="Llenado masivo con CSV"]').count()
  await boton.scrollIntoViewIfNeeded()
  await boton.click({ force: true })
  const dlg = q.locator('[role="dialog"]').last()
  await dlg.waitFor()
  const titulo = (await dlg.innerText()).split('\n')[0]
  // cabecera = las claves que el propio diálogo pide (lee el ejemplo del placeholder o la lista de campos)
  const claves = await q.evaluate(async () => {
    const t = (await (await fetch('/canvix/api/templates')).json()).filter((x) => x.fields?.length)
    const nombre = document.querySelector('[role="dialog"]')?.textContent || ''
    const elegido = t.find((x) => nombre.includes(x.name)) || t[0]
    return elegido.fields.map((f) => f.key)
  })
  const csv = [claves.join(','), ...Array.from({ length: 50 }, (_, i) => claves.map((k) => `Alumno ${i + 1} ${k}`).join(','))].join('\n')
  await dlg.locator('textarea[aria-label="Contenido CSV"]').fill(csv)
  const resp = q.waitForResponse((r) => /\/fill\?persist=1|\/api\/designs\/bulk$/.test(r.url()), { timeout: 60000 })   // etapa editor: «Creación masiva» usa /api/designs/bulk
  const t0 = Date.now()
  await dlg.getByRole('button', { name: /Generar 50 diseños/ }).click()
  const r = await resp
  const cuerpo = await r.json().catch(() => ({}))
  const ok = await q.getByText(/Se crearon 50 diseños/).first().waitFor({ timeout: 30000 }).then(() => true, () => false)
  const ms = Date.now() - t0
  await q.screenshot({ path: `${DIR}/editor-matriz-csv-masivo.png` })
  inf.designIdsExtra = [...(inf.designIdsExtra || []), ...(cuerpo.created ?? []).map((c) => c.id)]
  // limpieza: 50 borrados por la API chocan con el límite de peticiones (429); se usa ./laboratorio.sh limpiar
  fila('csv-masivo', ok && (cuerpo.created ?? []).length === 50 ? 'FUNCIONA (panel de inicio, plantillas con campos)' : 'NO FUNCIONA',
    `${n} plantillas muestran el botón «CSV» en el inicio; diálogo «${titulo.slice(0, 60)}»; 50 filas pegadas → ${r.status()} y ${(cuerpo.created ?? []).length} diseños en ${(ms / 1000).toFixed(1)} s. Tope 100 filas por tanda; no hay descarga en ZIP ni CSV desde archivo en el editor.`, 'pruebas/capturas/editor-matriz-csv-masivo.png')
  await P2.ctx.close()
})

// ═══ 12. Redimensionamiento mágico: copias ══════════════════════════════
await paso('redimensionar-copias', async () => {
  await p.locator('[aria-label="Cambio de tamaño mágico"]').click()
  await p.waitForTimeout(600)
  await p.getByRole('button', { name: /Instagram Story/ }).click()
  await p.getByRole('button', { name: /YouTube Thumbnail/ }).click()
  await p.getByRole('button', { name: /Crear copias/ }).click()
  const ok = await esperarTexto(/Se crearon 2 copias/, 20000)
  await p.waitForTimeout(1500)
  const cap = await foto('redimensionar-copias')
  const lista = await p.evaluate(async () => (await (await fetch('/canvix/api/designs')).json()))
  const arr = Array.isArray(lista) ? lista : lista.designs ?? []
  const copias = arr.filter((d) => / \(.+\)$/.test(d.name || '') && d.id !== undefined)
  inf.designIdsExtra = [...(inf.designIdsExtra || []), ...copias.map((c) => c.id)]
  fila('redimensionar-copias', ok && copias.length >= 2 ? 'FUNCIONA' : 'NO FUNCIONA', `«Crear copias» con 2 formatos → ${copias.map((c) => `${c.name} ${c.width}×${c.height}`).join('; ')}`, cap)
})

// ═══ limpieza ═══
if (PASOS) {   // corrida parcial: se mezcla con el informe anterior
  try {
    const previo = JSON.parse(readFileSync(`${DIR}/editor-matriz-informe.json`, 'utf8'))
    inf.matriz = { ...previo.matriz, ...inf.matriz }
    inf.red = { ...previo.red, ...inf.red }
  } catch {}
}
const nProblemas = inf.problemas.length
if (process.env.BORRAR !== '0') {
  for (const d of [...new Set([...inf.designIds, ...(inf.designIdsExtra || [])])].filter(Boolean)) await borrarDiseno(p, d).catch(() => {})
}
inf.problemas.length = nProblemas
await browser.close()
guardarInforme(DIR, 'editor-matriz-informe.json', inf)
console.log('\nRed por fase:', JSON.stringify(inf.red))
console.log(`Problemas de consola/red (${inf.problemas.length}):\n` + inf.problemas.join('\n'))
console.log('Diálogos nativos:', JSON.stringify(inf.dialogos || []))
