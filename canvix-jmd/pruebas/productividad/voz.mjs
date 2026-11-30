// E3-A2 · «Voz con IA» (Piper en el navegador) + micrófono — prueba sin ventanas contra el Canvix de la etapa 3.
//   MODO=normal (por defecto): carga, 5 frases cortas por la interfaz, elementos de audio guardados (crédito,
//     autoplay), análisis de los WAV DESDE ARCHIVO (duración, RMS, pico, recorte, whisper → WER), vista
//     previa (el audio arranca; silenciado), micrófono (Permissions-Policy + grabar con dispositivo falso),
//     liberación de RAM tras 60 s y 2.ª visita desde la caché.
//   MODO=ecore: el navegador solo en núcleos de eficiencia (taskpolicy -b, proxy de PC débil), WASM 1 hilo:
//     tiempos por frase corta y RAM pico.
// NUNCA suena nada: --mute-audio, play() forzado a muted y speechSynthesis anulado.
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { normalizar } from '../../wt-productividad/public/voz/g2p-es.mjs'

const BASE = process.env.BASE || 'http://localhost:3013/canvix'
const MODO = process.env.MODO || 'normal'
const DIR = new URL('./capturas/', import.meta.url).pathname
const TMP = '/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/voz16'
mkdirSync(DIR, { recursive: true }); mkdirSync(TMP, { recursive: true })
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ECORE = '/Users/david.roncal/Documents/jmd/canvix-jmd/voz-lab/herramientas/shell-ecore.sh'
const WHISPER = '/Users/david.roncal/Downloads/modelos-whisper/ggml-large-v3-turbo-q5_0.bin'
const { cortas } = JSON.parse(readFileSync(new URL('../../voz-lab/corpus/frases-medida.json', import.meta.url), 'utf8'))

const inf = { modo: MODO, checks: [], consola: [], descarga: {}, frases: [], ram: {} }
const ok = (n, c, x = '') => { inf.checks.push(`${c ? 'OK  ' : 'FAIL'} ${n}${x ? ' — ' + x : ''}`); return !!c }

const browser = await pw.chromium.launch({
  executablePath: MODO === 'ecore' ? ECORE : SHELL,
  headless: true,
  args: ['--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
const bcdp = await browser.newBrowserCDPSession()
const procesos = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo
const fijarEcore = async () => { if (MODO === 'ecore') for (const x of await procesos()) { try { execFileSync('/usr/sbin/taskpolicy', ['-b', '-p', String(x.id)]) } catch {} } }
const rssRender = async () => {
  const pids = (await procesos()).filter((x) => x.type === 'renderer').map((x) => x.id)
  try { return execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) / 1024 } catch { return 0 }
}

const ctx = await browser.newContext({ locale: 'es-PE', viewport: { width: 1440, height: 900 }, permissions: ['microphone'] })
await ctx.addInitScript(() => {
  try { speechSynthesis.speak = () => {} } catch {}
  window.__reproducidos = []
  const play = HTMLMediaElement.prototype.play
  HTMLMediaElement.prototype.play = function () { this.muted = true; window.__reproducidos.push({ src: String(this.src).slice(-40), el: this }); return play.call(this) }
})
const p = await ctx.newPage()
await fijarEcore()
p.on('console', (m) => { if (m.type() === 'error') inf.consola.push(m.text().slice(0, 200)) })
p.on('pageerror', (e) => inf.consola.push('pageerror ' + String(e).slice(0, 200)))
const vistos = []
p.on('response', (r) => {
  const u = r.url()
  if (/\/canvix\/(ort|modelos|voz)\//.test(u)) vistos.push({ u: u.replace(/^.*\/canvix\//, ''), bytes: Number(r.headers()['content-length'] || 0), status: r.status(), metodo: r.request().method() })
})

await p.goto(BASE + '/', { waitUntil: 'networkidle', timeout: 60000 })
await p.getByRole('button', { name: /Crear diseño/ }).first().click()
await p.waitForSelector('h2:has-text("Crear diseño")')
await p.locator('button[aria-label^="Crear "]:not([aria-label="Crear diseño"])').first().click()
await p.waitForSelector('canvas', { timeout: 30000 })
await p.waitForTimeout(1200)
await p.locator('[aria-label="Audio"]').first().click()
const area = p.getByRole('textbox', { name: 'Texto para la voz con IA' })
await area.waitFor()
await fijarEcore()
await p.waitForTimeout(800)

// ── RAM: muestreo del proceso de la página (ahí vive el Worker) ──
const base = await rssRender()
let pico = base
let muestreando = true
const muestreo = (async () => { while (muestreando) { pico = Math.max(pico, await rssRender()); await new Promise((r) => setTimeout(r, 60)) } })()

// ── carga: se dispara al enfocar el texto ──
const t0 = Date.now()
await area.focus()
await p.getByTestId('voz-estado').filter({ hasText: 'Voz lista.' }).waitFor({ timeout: 180000 })
inf.carga_s = +((Date.now() - t0) / 1000).toFixed(2)
await fijarEcore()
inf.ram.base_mb = Math.round(base)
inf.ram.tras_cargar_mb = Math.round((await rssRender()) - base)
const pesos = vistos.filter((v) => v.metodo === 'GET' && v.status === 200)
// Next comprime al vuelo (gzip, sin Content-Length): se mide lo transferido con curl, como un navegador
inf.descarga = Object.fromEntries(pesos.map((v) => [v.u, Number(execFileSync('curl', ['-s', '-H', 'Accept-Encoding: gzip, deflate, br', '-o', '/dev/null', '-w', '%{size_download}', `${BASE}/${v.u}`]).toString())]))
inf.descarga_mb = +(Object.values(inf.descarga).reduce((a, b) => a + b, 0) / 1048576).toFixed(1)
ok('la voz carga (modelo, runtime y código desde /canvix/)', ['modelos/voz/es_MX-ald-x_low.onnx', 'ort/ort-wasm-simd-threaded.wasm', 'voz/piper-trabajador.mjs'].every((k) => k in inf.descarga), `${inf.carga_s} s · ${inf.descarga_mb} MB`)

// ── 5 frases cortas por la interfaz ──
for (let i = 0; i < cortas.length; i++) {
  await area.fill(cortas[i])
  const tg = Date.now()
  await p.getByTestId('voz-generar').click()
  // el aviso anterior sigue a la vista (se muestra uno a la vez): se espera a que el botón
  // pase a «Generando…» (deshabilitado) y vuelva; recién entonces el aviso es el de esta frase
  await p.waitForFunction(() => document.querySelector('[data-testid=voz-generar]')?.disabled === true, null, { timeout: 5000, polling: 20 }).catch(() => {})
  await p.waitForFunction(() => /Generar voz/.test(document.querySelector('[data-testid=voz-generar]')?.textContent ?? ''), null, { timeout: 120000 })
  const toast = p.getByText('Voz lista: se agregó a tu diseño').last()
  await toast.waitFor({ timeout: 10000 })
  const desc = await p.locator('li', { has: toast }).innerText().catch(() => '')
  const m = desc.match(/([\d.]+) s de audio, generado en ([\d.]+) s/)
  inf.frases.push({ texto: cortas[i], audio_s: m ? +m[1] : null, sintesis_s: m ? +m[2] : null, ui_s: +((Date.now() - tg) / 1000).toFixed(2) })
  // una persona tarda más que esto en escribir la siguiente frase: deja terminar la subida y el autoguardado
  await p.waitForTimeout(1500)
}
muestreando = false
await muestreo
inf.ram.pico_extra_mb = Math.round(pico - base)
const sint = inf.frases.map((f) => f.sintesis_s).filter((x) => x != null)
inf.sintesis = { media_s: +(sint.reduce((a, b) => a + b, 0) / sint.length).toFixed(2), max_s: Math.max(...sint) }
ok(`< 2 s por frase corta (${MODO === 'ecore' ? 'núcleos E, taskpolicy -b' : 'núcleos P'}, WASM 1 hilo)`, sint.length === 5 && inf.sintesis.max_s < 2, `media ${inf.sintesis.media_s} s · máx ${inf.sintesis.max_s} s`)

if (MODO === 'normal') {
  // ── elementos guardados ──
  await p.keyboard.press('Escape')
  await p.keyboard.press('Meta+s')
  await p.waitForSelector('text=Guardado', { timeout: 30000 }).catch(() => {})
  await p.waitForTimeout(800)
  const id = p.url().match(/\/canvix\/design\/([A-Za-z0-9_-]+)/)?.[1]
  const d = await p.evaluate(async (id) => (await fetch(`/canvix/api/designs/${id}`)).json(), id)
  const audios = (d.pages ?? []).flatMap((pg) => pg.elements ?? []).filter((e) => e.type === 'audio')
  ok('5 elementos de audio nativos con crédito y autoplay', audios.length === 5 && audios.every((a) => /Piper es_MX-ald/.test(a.credit?.provider ?? '') && a.autoplay === true && /\/api\/media\//.test(a.src) && (a.peaks?.length ?? 0) > 10), audios.map((a) => `${a.name} (${a.duration?.toFixed(1)} s)`).join(' · ').slice(0, 220))

  // ── análisis de los WAV desde archivo (nunca se reproducen) ──
  const palabras = (t) => normalizar(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9\s]/g, ' ').split(/\s+/).filter(Boolean)
  const wer = (r, h) => { const D = Array.from({ length: r.length + 1 }, (_, i) => [i, ...Array(h.length).fill(0)]); for (let j = 1; j <= h.length; j++) D[0][j] = j; for (let i = 1; i <= r.length; i++) for (let j = 1; j <= h.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (r[i - 1] === h[j - 1] ? 0 : 1)); return D[r.length][h.length] }
  let E = 0, N = 0
  inf.audios = []
  for (let i = 0; i < audios.length; i++) {
    const a = audios[i]
    const b64 = await p.evaluate(async (src) => { const r = await fetch(src); const u = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let k = 0; k < u.length; k += 0x8000) s += String.fromCharCode(...u.subarray(k, k + 0x8000)); return btoa(s) }, a.src)
    const ruta = `${DIR}/voz-${i + 1}.wav`
    writeFileSync(ruta, Buffer.from(b64, 'base64'))
    const buf = readFileSync(ruta)
    const sr = buf.readUInt32LE(24)
    let o = 12
    while (o < buf.length && buf.toString('ascii', o, o + 4) !== 'data') o += 8 + buf.readUInt32LE(o + 4)
    const n = buf.readUInt32LE(o + 4) / 2
    const s = new Int16Array(buf.buffer, buf.byteOffset + o + 8, n)
    let sum = 0, pk = 0, clip = 0
    for (const x of s) { sum += x * x; const q = Math.abs(x); if (q > pk) pk = q; if (q >= 32700) clip++ }
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', ruta, '-ar', '16000', '-ac', '1', `${TMP}/v${i}.wav`])
    const hip = execFileSync('whisper-cli', ['-m', WHISPER, '-l', 'es', '-nt', '-np', '-f', `${TMP}/v${i}.wav`], { encoding: 'utf8' }).trim()
    // la frase i-ésima de la interfaz es la i-ésima de cortas (orden de inserción)
    const ref = palabras(cortas[i]); const e = wer(ref, palabras(hip))
    E += e; N += ref.length
    inf.audios.push({ archivo: `voz-${i + 1}.wav`, sr, segundos: +(n / sr).toFixed(2), rms_dbfs: +(10 * Math.log10(sum / n / 32767 ** 2)).toFixed(1), pico: +(pk / 32767).toFixed(3), recortadas: clip, texto: cortas[i], whisper: hip, wer: `${e}/${ref.length}` })
  }
  inf.wer_pct = +((100 * E) / N).toFixed(1)
  ok('audio sano: 22 050 Hz, sin recorte, RMS razonable', inf.audios.every((a) => a.sr === 22050 && a.recortadas === 0 && a.rms_dbfs > -30 && a.rms_dbfs < -8 && a.segundos > 1), inf.audios.map((a) => `${a.segundos} s ${a.rms_dbfs} dBFS`).join(' · '))
  // 5 frases (~38 palabras) de un modelo estocástico (VITS): la muestra es ruidosa; la cifra estable
  // sale de voz-inteligibilidad.mjs (37 frases, 296 palabras). Aquí solo se descarta algo roto.
  ok('inteligible en la muestra de 5 frases (whisper; tope 20 %, ver voz-inteligibilidad.mjs)', inf.wer_pct <= 20, `WER ${inf.wer_pct} % (${E}/${N} palabras)`)

  // ── vista previa: el audio arranca solo (silenciado) ──
  await p.evaluate(() => { window.__reproducidos.length = 0 })
  await p.getByRole('button', { name: 'Vista previa del diseño' }).click()
  await p.waitForTimeout(2500)
  const rep = await p.evaluate(() => window.__reproducidos.map((r) => ({ src: r.src, t: r.el.currentTime, pausado: r.el.paused, mudo: r.el.muted })))
  inf.vistaPrevia = rep
  ok('vista previa: la voz suena sola (autoplay; aquí silenciada) y avanza', rep.some((r) => /api\/media\//.test(r.src) && r.t > 0.3 && r.mudo), JSON.stringify(rep).slice(0, 200))
  await p.getByRole('button', { name: 'Cerrar vista previa' }).click()

  // ── micrófono: la política lo permite y la voz en off graba ──
  const pol = await p.evaluate(() => ({ mic: document.featurePolicy?.allowsFeature('microphone'), cam: document.featurePolicy?.allowsFeature('camera') }))
  ok('Permissions-Policy: micrófono permitido (self), cámara no', pol.mic === true && pol.cam === false, JSON.stringify(pol))
  await p.locator('[aria-label="Audio"]').first().click().catch(() => {})
  if (!(await p.getByTestId('voiceover-button').isVisible().catch(() => false))) await p.locator('[aria-label="Audio"]').first().click()
  await p.getByTestId('voiceover-button').click()
  await p.waitForTimeout(2200)
  await p.getByTestId('voiceover-button').click()
  const grabo = await p.getByText('Voz en off agregada').first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false)
  await p.screenshot({ path: `${DIR}/voz-microfono.png` })
  inf.avisoMicrofono = await p.locator('[role=status], li[role], ol li').allInnerTexts().catch(() => [])
  ok('grabar voz en off funciona (antes: bloqueado por microphone=())', grabo, JSON.stringify(inf.avisoMicrofono).slice(0, 200))

  // ── liberación: a los 60 s sin uso se termina el Worker ──
  await p.waitForTimeout(63000)
  inf.ram.tras_60s_mb = Math.round((await rssRender()) - base)
  ok('tras 60 s sin uso el Worker se libera (vuelve la RAM)', inf.ram.tras_60s_mb < inf.ram.tras_cargar_mb / 2, `${inf.ram.tras_cargar_mb} MB cargada → ${inf.ram.tras_60s_mb} MB`)

  // ── 2.ª visita: el modelo sale de la caché del navegador ──
  vistos.length = 0
  await p.reload({ waitUntil: 'networkidle' })
  await p.waitForSelector('canvas', { timeout: 30000 })
  await p.locator('[aria-label="Audio"]').first().click()
  const t2 = Date.now()
  await p.getByRole('textbox', { name: 'Texto para la voz con IA' }).focus()
  await p.getByTestId('voz-estado').filter({ hasText: 'Voz lista.' }).waitFor({ timeout: 60000 })
  inf.carga2_s = +((Date.now() - t2) / 1000).toFixed(2)
  ok('2.ª visita: el modelo no se vuelve a bajar (Cache API)', !vistos.some((v) => v.u.endsWith('.onnx') && v.metodo === 'GET'), `${inf.carga2_s} s`)
  await p.evaluate(async (id) => { await fetch(`/canvix/api/designs/${id}`, { method: 'DELETE' }); await fetch(`/canvix/api/designs/${id}?permanent=1`, { method: 'DELETE' }) }, id)
}

ok('0 errores de consola', inf.consola.length === 0, inf.consola.join(' | ').slice(0, 300))
await browser.close()
writeFileSync(`${DIR}/voz-informe-${MODO}.json`, JSON.stringify(inf, null, 2))
console.log(inf.checks.join('\n'))
console.log(JSON.stringify({ carga_s: inf.carga_s, descarga_mb: inf.descarga_mb, ram: inf.ram, sintesis: inf.sintesis, wer_pct: inf.wer_pct }))
process.exit(inf.checks.some((c) => c.startsWith('FAIL')) ? 1 : 0)
