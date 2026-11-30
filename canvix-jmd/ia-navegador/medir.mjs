// Mide «quitar fondo en el navegador» sin ventanas: descarga, RAM pico extra del proceso de la página,
// ms por operación (512 y 1024 px) y calidad frente a IS-Net fp32 (referencia de Python).
// Modos: WASM con hilos (página aislada), WASM de 1 hilo, y los dos con la CPU frenada 4× (CDP);
// WebGPU apagado en todos (ep=wasm) para aproximar una PC modesta. Un navegador nuevo por medida.
// Uso: node ia-navegador/medir.mjs   (levanta solo sus servidores en 8771 aislado y 8772 sin aislar)
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const { chromium } = pw

const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const CAP = fileURLToPath(new URL('../pruebas/capturas/', import.meta.url))
mkdirSync(CAP, { recursive: true })
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ARGS = ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist']

const servidores = [
  spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: '8771', AISLADO: '1' }, stdio: 'ignore' }),
  spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: '8772', AISLADO: '0' }, stdio: 'ignore' }),
]
await new Promise((r) => setTimeout(r, 800))
process.on('exit', () => { for (const s of servidores) s.kill() })
process.on('uncaughtException', (e) => { console.error(e); for (const s of servidores) s.kill(); process.exit(1) })

const MODOS = (process.env.MODOS || 'wasm-hilos,wasm-1hilo,wasm-hilos-cpu4x,wasm-1hilo-cpu4x').split(',')
const MODELOS = (process.env.MODELOS || 'u2netp,isnet-int8').split(',')
const CASOS = [['persona', 1024], ['persona', 512], ['producto', 1024], ['logo', 1024]]

const rssKB = (pids) => {
  if (!pids.length) return 0
  try { return execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) } catch { return 0 }
}

async function medir(modo, modelo) {
  const aislado = modo.includes('hilos')
  const url = `http://127.0.0.1:${aislado ? 8771 : 8772}/?ep=wasm`
  const browser = await chromium.launch({ executablePath: SHELL, headless: true, args: ARGS })
  const bcdp = await browser.newBrowserCDPSession()
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } })
  await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
  const page = await ctx.newPage()
  const errores = []
  page.on('pageerror', (e) => errores.push(String(e).slice(0, 200)))
  page.on('console', (m) => { if (m.type() === 'error') errores.push(m.text().slice(0, 200)) })
  const bajado = {}
  page.on('requestfinished', async (q) => {
    const ext = (q.url().match(/\.(onnx|wasm|mjs)(\?|$)/) || [])[1]
    if (!ext) return
    const s = await q.sizes().catch(() => ({ responseBodySize: 0 }))
    bajado[ext] = (bajado[ext] || 0) + s.responseBodySize
  })
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForFunction(() => window.listo === true, null, { timeout: 30000 }).catch((e) => { throw new Error('la demo no cargó: ' + errores.join(' | ')) })
  if (modo.includes('cpu4x')) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 })
  if (modo.includes('ecore')) {
    // proxy de una CPU débil: prioridad de fondo de macOS (PRIO_DARWIN_BG) → solo núcleos de eficiencia y a baja frecuencia.
    // (El freno de CPU de CDP no alcanza a los Web Workers, donde corre el modelo.)
    const todos = [browser.process?.()?.pid, ...(await bcdp.send('SystemInfo.getProcessInfo')).processInfo.map((x) => x.id)].filter(Boolean)
    for (const pid of todos) { try { execFileSync('taskpolicy', ['-b', '-p', String(pid)]) } catch {} }
  }
  const pidsRender = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type === 'renderer').map((p) => p.id)
  let pids = await pidsRender()
  await page.waitForTimeout(500)
  const base = rssKB(pids)
  let pico = base
  const muestreo = setInterval(async () => { pids = await pidsRender().catch(() => pids); pico = Math.max(pico, rssKB(pids)) }, 120)
  const r = { modo, modelo, casos: [] }
  for (const [img, lado] of CASOS) {
    const out = await page.evaluate((a) => window.prueba(a), {
      imagen: `/entradas/${img}-${lado}.png`, modelo,
      ref: lado === 1024 ? `/ref/isnet-general-use/${img}.png` : null,
    })
    if (modo === 'wasm-hilos' && lado === 1024) writeFileSync(`${CAP}/navegador-${modelo}-${img}.png`, Buffer.from(out.png.split(',')[1], 'base64'))
    delete out.png
    r.casos.push({ img, lado, ...out })
  }
  clearInterval(muestreo)
  r.pico_extra_mb = Math.round((pico - base) / 1024)
  r.rss_base_mb = Math.round(base / 1024)
  // liberar: se cierra el trabajador → ¿vuelve la memoria?
  await page.evaluate(() => window.liberar())
  await page.waitForTimeout(2500)
  r.tras_liberar_extra_mb = Math.round((rssKB(await pidsRender()) - base) / 1024)
  r.descarga_mb = Object.fromEntries(Object.entries(bajado).map(([k, v]) => [k, +(v / 2 ** 20).toFixed(1)]))
  // segunda visita (pestaña nueva, mismo perfil): el modelo sale de la caché, sin red
  const p2 = await ctx.newPage()
  let bytesModelo2 = 0
  p2.on('requestfinished', async (q) => { if (/\.onnx/.test(q.url())) bytesModelo2 += (await q.sizes().catch(() => ({ responseBodySize: 0 }))).responseBodySize })
  await p2.goto(url, { waitUntil: 'load' })
  await p2.waitForFunction(() => window.listo === true)
  const c2 = await p2.evaluate((a) => window.prueba(a), { imagen: '/entradas/persona-1024.png', modelo })
  r.segunda_visita = { deCache: c2.ms.deCache, ms_total: c2.ms.total, mb_modelo_por_red: +(bytesModelo2 / 2 ** 20).toFixed(1) }
  r.errores = errores
  await browser.close()
  return r
}

const res = []
for (const modelo of MODELOS) for (const modo of MODOS) {
  const r = await medir(modo, modelo)
  res.push(r)
  const c = Object.fromEntries(r.casos.map((x) => [`${x.img}-${x.lado}`, x]))
  console.log(`${modelo.padEnd(10)} ${modo.padEnd(17)} hilos=${c['persona-1024'].hilos} aislado=${c['persona-1024'].aislado}  ` +
    `1.ª 1024: ${c['persona-1024'].ms.total} ms (bajada ${c['persona-1024'].ms.descarga}, sesión ${c['persona-1024'].ms.sesion}, inf ${c['persona-1024'].ms.inferencia})  ` +
    `512: ${c['persona-512'].ms.total} ms  1024 caliente: ${c['producto-1024'].ms.total}/${c['logo-1024'].ms.total} ms  ` +
    `RAM extra pico ${r.pico_extra_mb} MB (tras liberar ${r.tras_liberar_extra_mb})  descarga ${JSON.stringify(r.descarga_mb)}  ` +
    `IoU vs IS-Net: ${['persona', 'producto', 'logo'].map((i) => c[`${i}-1024`].iou).join('/')}  2.ª visita: ${JSON.stringify(r.segunda_visita)}  errores ${r.errores.length}`)
}
writeFileSync(`${AQUI}/medidas-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.json`, JSON.stringify(res, null, 1))   // una por corrida, sin pisar las anteriores
for (const s of servidores) s.kill()
process.exit(0)
