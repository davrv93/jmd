// Mide la voz Piper en el navegador SIN ventanas: MB bajados, carga en frío y en caché, ms por frase,
// factor de tiempo real y RAM extra pico del proceso de la página. Modos: «ecore» (chrome-headless-shell
// con taskpolicy -b: solo núcleos de eficiencia, proxy de una PC débil) y «pcore» (normal, referencia).
// WASM de 1 hilo (página sin COOP/COEP, como Canvix). Un navegador nuevo por voz y modo (caché vacía).
//   node voz-lab/medir.mjs        VOCES=a,b MODOS=ecore,pcore   → voz-lab/medidas.json + voz-lab/salidas/<modo>/<voz>/*.wav
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const { chromium } = pw
const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const PUERTO = 8782
const srv = spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: String(PUERTO) }, stdio: 'ignore' })
process.on('exit', () => srv.kill())
process.on('uncaughtException', (e) => { console.error(e); srv.kill(); process.exit(1) })
await new Promise((r) => setTimeout(r, 700))

const VOCES = (process.env.VOCES || 'es_MX-ald-x_low,es_MX-ald-x_low.int8,es_MX-ald-medium,es_MX-ald-medium.int8,es_MX-claude-high,es_MX-claude-high.int8').split(',')
const MODOS = (process.env.MODOS || 'ecore,pcore').split(',')
const { cortas, larga } = JSON.parse(readFileSync(`${AQUI}/corpus/frases-medida.json`, 'utf8'))
const rssKB = (pids) => { if (!pids.length) return 0; try { return execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) } catch { return 0 } }

async function medir(voz, modo) {
  const browser = await chromium.launch({ executablePath: modo === 'ecore' ? `${AQUI}/herramientas/shell-ecore.sh` : SHELL, headless: true })
  const bcdp = await browser.newBrowserCDPSession()
  const ctx = await browser.newContext()
  await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(String(e).slice(0, 200)))
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text().slice(0, 200)) })
  const bajado = {}
  page.on('requestfinished', async (q) => {
    const ext = (q.url().match(/\.(onnx|wasm|mjs|json)(\?|$)/) || [])[1]
    if (!ext) return
    const s = await q.sizes().catch(() => ({ responseBodySize: 0 }))
    bajado[ext] = (bajado[ext] || 0) + s.responseBodySize
  })
  await page.goto(`http://127.0.0.1:${PUERTO}/`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.listo === true)
  const info = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo
  if (modo === 'ecore') for (const x of await info()) { try { execFileSync('/usr/sbin/taskpolicy', ['-b', '-p', String(x.id)]) } catch {} }
  const pidsRender = async () => (await info()).filter((x) => x.type === 'renderer').map((x) => x.id)
  let pids = await pidsRender()
  await page.waitForTimeout(600)
  const base = rssKB(pids)
  let pico = base
  const muestreo = setInterval(async () => { pids = await pidsRender().catch(() => pids); pico = Math.max(pico, rssKB(pids)) }, 100)
  const r = { voz, modo, frio: await page.evaluate((v) => window.cargar(v), voz), cortas: [] }
  const dir = `${AQUI}/salidas/${modo}/${voz}`
  mkdirSync(dir, { recursive: true })
  for (let i = 0; i < cortas.length; i++) {
    const s = await page.evaluate((t) => window.hablar(t), cortas[i])
    writeFileSync(`${dir}/corta-${i + 1}.wav`, Buffer.from(s.wav64, 'base64'))
    r.cortas.push({ texto: cortas[i], ms: s.ms, segundos: s.segundos, rtf: +(s.ms / 1000 / s.segundos).toFixed(3), ipa: s.ipa })
  }
  const L = await page.evaluate((t) => window.hablar(t), larga)
  writeFileSync(`${dir}/larga.wav`, Buffer.from(L.wav64, 'base64'))
  r.larga = { ms: L.ms, segundos: L.segundos, rtf: +(L.ms / 1000 / L.segundos).toFixed(3), frases: L.frases }
  clearInterval(muestreo)
  r.pico_extra_mb = Math.round((pico - base) / 1024)
  r.rss_base_mb = Math.round(base / 1024)
  await page.evaluate(() => window.terminar())
  await page.waitForTimeout(1500)
  r.tras_terminar_mb = Math.round((rssKB(await pidsRender()) - base) / 1024)
  // 2.ª visita: misma sesión del navegador, página nueva → la voz sale de la Cache API
  const p2 = await ctx.newPage()
  await p2.goto(`http://127.0.0.1:${PUERTO}/`, { waitUntil: 'load' })
  await p2.waitForFunction(() => window.listo === true)
  if (modo === 'ecore') for (const x of await info()) { try { execFileSync('/usr/sbin/taskpolicy', ['-b', '-p', String(x.id)]) } catch {} }
  r.cache = await p2.evaluate((v) => window.cargar(v), voz)
  r.bajado_mb = Object.fromEntries(Object.entries(bajado).map(([k, v]) => [k, +(v / 1048576).toFixed(2)]))
  r.bajado_total_mb = +(Object.values(bajado).reduce((a, b) => a + b, 0) / 1048576).toFixed(2)
  r.errores = errores
  r.ms_corta_media = Math.round(r.cortas.reduce((a, c) => a + c.ms, 0) / r.cortas.length)
  r.ms_corta_max = Math.max(...r.cortas.map((c) => c.ms))
  await browser.close()
  return r
}

const res = []
for (const modo of MODOS) for (const voz of VOCES) {
  const r = await medir(voz, modo)
  res.push(r)
  console.log(JSON.stringify({ modo, voz, bajado_mb: r.bajado_total_mb, carga_frio_ms: r.frio.msPared, carga_cache_ms: r.cache.msPared, corta_media_ms: r.ms_corta_media, corta_max_ms: r.ms_corta_max, rtf_corta: r.cortas.map((c) => c.rtf), larga_s: r.larga.segundos, larga_ms: r.larga.ms, pico_extra_mb: r.pico_extra_mb, tras_terminar_mb: r.tras_terminar_mb, errores: r.errores.length }))
}
writeFileSync(`${AQUI}/medidas.json`, JSON.stringify(res, null, 1))
process.exit(0)
