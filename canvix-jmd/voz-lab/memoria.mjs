// RAM extra del proceso de la página (RSS del renderer, donde vive el Worker) al usar la voz:
// tras cargar, pico con 5 frases cortas, pico con el párrafo largo, y tras terminar el Worker.
// 3 repeticiones por configuración (trozo máximo de fonemas por inferencia).
//   VOZ=es_MX-ald-x_low node voz-lab/memoria.mjs → voz-lab/memoria.json
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const srv = spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: '8784' }, stdio: 'ignore' })
process.on('exit', () => srv.kill())
await new Promise((r) => setTimeout(r, 600))
const VOZ = process.env.VOZ || 'es_MX-ald-x_low'
const TROZOS = (process.env.TROZOS || '320,200,120').split(',').map(Number)
const OPT = process.env.OPT || 'all'
const REPS = Number(process.env.REPS || 3)
const { cortas, larga } = JSON.parse(readFileSync(`${AQUI}/corpus/frases-medida.json`, 'utf8'))
const rss = (pids) => { try { return execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) / 1024 } catch { return 0 } }
const res = []
for (const trozo of TROZOS) for (let rep = 0; rep < REPS; rep++) {
  const b = await pw.chromium.launch({ executablePath: '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell', headless: true })
  const cdp = await b.newBrowserCDPSession()
  const ctx = await b.newContext(); await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
  const p = await ctx.newPage()
  await p.goto('http://127.0.0.1:8784/'); await p.waitForFunction(() => window.listo)
  const pids = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((x) => x.type === 'renderer').map((x) => x.id)
  await p.waitForTimeout(500)
  const base = rss(await pids())
  let pico = base
  const t = setInterval(async () => { pico = Math.max(pico, rss(await pids())) }, 50)
  await p.evaluate(([v, tr, o]) => window.cargar(v, tr, o), [VOZ, trozo, OPT])
  await p.waitForTimeout(300)
  const cargado = rss(await pids()) - base
  pico = base
  for (const c of cortas) await p.evaluate((x) => window.hablar(x), c)
  const picoCortas = pico - base
  pico = base
  const L = await p.evaluate((x) => window.hablar(x), larga)
  const picoLarga = pico - base
  await p.evaluate(() => window.terminar()); await p.waitForTimeout(1500)
  const tras = rss(await pids()) - base
  clearInterval(t)
  let msCorta = (await p.evaluate(() => 0))
  const fila = { voz: VOZ, opt: OPT, trozo, rep, base_mb: Math.round(base), tras_cargar_mb: Math.round(cargado), pico_cortas_mb: Math.round(picoCortas), pico_larga_mb: Math.round(picoLarga), larga_ms: L.ms, tras_terminar_mb: Math.round(tras) }
  res.push(fila); console.log(JSON.stringify(fila))
  await b.close()
}
writeFileSync(`${AQUI}/memoria-${VOZ}-${OPT}.json`, JSON.stringify(res, null, 1))
process.exit(0)
