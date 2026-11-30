// Utilidades del arnés sin ventanas (chrome-headless-shell, headless) para el Canvix LOCAL.
// Nunca abre ventanas ni reproduce audio: speechSynthesis silenciado y sin canal 'chrome'.
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { deflateSync, crc32 } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = pw

export const BASE = process.env.BASE || 'http://localhost:3000/canvix'
export const ORIGEN = new URL(BASE).origin
export const HEADLESS_SHELL =
  '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'

export async function lanzar(extraArgs = []) {
  return chromium.launch({
    executablePath: HEADLESS_SHELL,
    headless: true,
    args: ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', ...extraArgs],
  })
}

/** Informe acumulado: checks OK/FAIL, problemas de consola/red y peticiones a terceros. */
export function nuevoInforme() {
  const r = { checks: [], problemas: [], terceros: [], designIds: [] }
  r.ok = (n, c, x = '') => {
    r.checks.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`)
    return !!c
  }
  return r
}

/** Contexto nuevo (visitante sin cookies) con escuchas de errores y de red. */
export async function nuevoContexto(browser, inf, tag, opts = {}) {
  const ctx = await browser.newContext({ locale: 'es-PE', viewport: { width: 1440, height: 900 }, ...opts })
  await ctx.addInitScript(() => {
    try { speechSynthesis.speak = () => {} } catch {}
  })
  const page = await ctx.newPage()
  page.on('console', (m) => {
    const t = m.text()
    if (m.type() === 'error' || /Content Security Policy|Refused to/i.test(t)) inf.problemas.push(`[${tag}] console.${m.type()}: ${t.slice(0, 300)}`)
  })
  page.on('pageerror', (e) => inf.problemas.push(`[${tag}] pageerror: ${String(e).slice(0, 300)}`))
  page.on('request', (q) => {
    const u = q.url()
    if (/^https?:/.test(u) && !u.startsWith(ORIGEN)) inf.terceros.push(`[${tag}] ${q.method()} ${u.slice(0, 160)}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(ORIGEN)) inf.problemas.push(`[${tag}] HTTP ${r.status()} ${r.request().method()} ${r.url()}`)
  })
  page.on('requestfailed', (q) => {
    const f = q.failure()?.errorText || ''
    if (!/ERR_ABORTED/.test(f)) inf.problemas.push(`[${tag}] requestfailed ${q.url().slice(0, 160)} ${f}`)
  })
  return { ctx, page }
}

export const texto = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ')

/** Portada → «Crear diseño» → primer tamaño. Devuelve cuando el editor está listo. */
export async function crearDiseno(page) {
  await page.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
  await page.getByRole('button', { name: /Crear diseño/ }).first().click()
  await page.waitForSelector('h2:has-text("Crear diseño")', { timeout: 30000 })
  await page.locator('button[aria-label^="Crear "]:not([aria-label="Crear diseño"])').first().click()
  await page.waitForSelector('text=Compartir', { timeout: 45000 })
  await page.waitForSelector('canvas', { timeout: 30000 })
  await page.waitForTimeout(1500)
}

export async function agregarTitulo(page) {
  await page.locator('[aria-label="Texto"]').first().click()
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: /Agregar un título/ }).first().click()
  await page.waitForTimeout(800)
  await page.keyboard.press('Escape')
}

/** Sube un archivo por el panel «Subidos» (buffer o ruta). */
export async function subir(page, archivo, esperaTexto = /Imagen subida a tu biblioteca|Audio agregado|Video agregado/) {
  await page.keyboard.press('Escape')
  const input = page.locator('input[type="file"][accept*="image"][accept*="video"]').first()
  // el botón del riel abre y CIERRA el panel: solo se pulsa si el panel no está abierto
  if (!(await input.count())) {
    await page.locator('[aria-label="Subidos"]').first().click()
    await page.waitForTimeout(600)
  }
  await input.setInputFiles(archivo)
  await page.getByText(esperaTexto).first().waitFor({ timeout: 60000 })
  await page.waitForTimeout(800)
}

/** Ctrl/Cmd+S y espera «Guardado». Devuelve el id del diseño. */
export async function guardar(page) {
  await page.keyboard.press('Escape')
  await page.keyboard.press('Meta+s')
  await page.waitForSelector('text=Guardado', { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(500)
  return page.url().match(/\/canvix\/design\/([A-Za-z0-9_-]+)/)?.[1]
}

export async function leerDiseno(page, id) {
  return page.evaluate(async (id) => {
    const r = await fetch(`/canvix/api/designs/${id}`)
    return { status: r.status, json: await r.json().catch(() => null) }
  }, id)
}

export const elementos = (d) => (d?.pages ?? []).flatMap((p) => p.elements ?? [])

export async function enlaceCompartir(page) {
  await page.getByRole('button', { name: /Compartir/ }).first().click()
  await page.waitForTimeout(1000)
  const link = await page.locator('[role="dialog"] input[readonly]').first().inputValue().catch(() => '')
  await page.keyboard.press('Escape')
  return link
}

export async function borrarDiseno(page, id) {
  return page.evaluate(async (id) => {
    await fetch(`/canvix/api/designs/${id}`, { method: 'DELETE' })
    const b = await fetch(`/canvix/api/designs/${id}?permanent=1`, { method: 'DELETE' })
    return [b.status, (await fetch(`/canvix/api/designs/${id}`)).status]
  }, id)
}

// ── PNG generado (sin dependencias): fondo liso + figura + franjas, para que se vea en la captura ──
function chunk(tipo, datos) {
  const len = Buffer.alloc(4); len.writeUInt32BE(datos.length)
  const td = Buffer.concat([Buffer.from(tipo, 'ascii'), datos])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0)
  return Buffer.concat([len, td, crc])
}
export function pngPrueba(w = 640, h = 480, { fondo = [240, 244, 248], figura = [230, 57, 70] } = {}) {
  const filas = []
  for (let y = 0; y < h; y++) {
    const fila = Buffer.alloc(1 + w * 3)
    for (let x = 0; x < w; x++) {
      const dx = x - w / 2, dy = y - h / 2
      let c = fondo
      if (dx * dx + dy * dy < (Math.min(w, h) * 0.3) ** 2) c = figura
      else if (y > h * 0.85) c = (Math.floor(x / 40) % 2) ? [29, 53, 87] : [69, 123, 157]
      fila[1 + x * 3] = c[0]; fila[2 + x * 3] = c[1]; fila[3 + x * 3] = c[2]
    }
    filas.push(fila)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(filas))), chunk('IEND', Buffer.alloc(0)),
  ])
}

// ── WAV generado: clics de bombo a un BPM fijo (para Beat Sync); nunca se reproduce ──
export function wavPulsos({ bpm = 120, segundos = 8, sr = 22050 } = {}) {
  const n = Math.floor(segundos * sr)
  const pcm = Buffer.alloc(n * 2)
  const periodo = (60 / bpm) * sr
  for (let i = 0; i < n; i++) {
    const t = i % periodo
    const env = t < sr * 0.08 ? Math.exp(-t / (sr * 0.015)) : 0
    const v = env * Math.sin((2 * Math.PI * 60 * t) / sr) + 0.02 * Math.sin((2 * Math.PI * 440 * i) / sr)
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 30000))), i * 2)
  }
  const h = Buffer.alloc(44)
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12)
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(sr, 24)
  h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([h, pcm])
}

export function guardarInforme(dir, nombre, inf) {
  mkdirSync(dir, { recursive: true })
  const { ok, ...datos } = inf
  writeFileSync(`${dir}/${nombre}`, JSON.stringify(datos, null, 2))
}
