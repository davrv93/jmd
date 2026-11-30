// Mide las TAREAS de la IA del navegador sin ventanas, con el mismo cliente y trabajador que Canvix:
// descarga (MB por red), RAM extra pico del proceso de la página (RSS de macOS, pico − reposo), ms en frío
// (bajada + sesión + cálculo) y en caliente, y la RAM que queda tras cerrar el trabajador.
// Un navegador nuevo por medida. Modos:
//   wasm-4h   página aislada (COOP + COEP credentialless), WASM con 4 hilos
//   wasm-1h   página sin aislar, WASM de 1 hilo
//   ecore-4h / ecore-1h   lo mismo con el navegador en prioridad de fondo de macOS (taskpolicy -b: solo
//             núcleos de eficiencia y a baja frecuencia) = proxy de un portátil débil
//   webgpu    página aislada con WebGPU (la RAM de la GPU va aparte: se informa el proceso GPU)
// Uso: node ia-navegador/medir-tareas.mjs            (CASOS=fondo,ocr MODOS=wasm-4h,wasm-1h para elegir)
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { loadavg } from 'node:os'
import { fileURLToPath } from 'node:url'
const { chromium } = pw

const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'
const ARGS = ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist']
const P_AISLADO = Number(process.env.P_AISLADO || 8851), P_LIBRE = Number(process.env.P_LIBRE || 8852)

export const CASOS = {
  fondo: { tarea: 'fondo', imagenes: { imagen: '/entradas/persona-1024.png' }, nota: '1024 px' },
  'fondo-512': { tarea: 'fondo', imagenes: { imagen: '/entradas/persona-512.png' }, nota: '512 px' },
  ocr: { tarea: 'ocr', imagenes: { imagen: '/pruebas/ocr/cartel-facil.png' }, nota: 'cartel 1080×1350' },
  borrar: { tarea: 'borrar', entrada: { modo: 'borrar' }, imagenes: { imagen: '/pruebas/borrar/entradas/1-objeto-en-pasto.png', mascara: '/pruebas/borrar/entradas/1-objeto-en-pasto-mascara.png' }, nota: '1024×768, 1 trazo' },
  'borrar-256': { tarea: 'borrar', entrada: { modo: 'borrar', modelo: 'migan256' }, imagenes: { imagen: '/pruebas/borrar/entradas/1-objeto-en-pasto.png', mascara: '/pruebas/borrar/entradas/1-objeto-en-pasto-mascara.png' }, nota: 'MI-GAN 256' },
  expandir: { tarea: 'borrar', entrada: { modo: 'expandir', ancho: 1024, alto: 768, x: 256, y: 128 }, imagenes: { imagen: '/pruebas/borrar/entradas/E1-arena.png' }, nota: '512² → 1024×768' },
  segmentar: { tarea: 'segmentar', entrada: { puntos: [{ x: 371, y: 371, etiqueta: 1 }], claveImagen: 'logo' }, imagenes: { imagen: '/pruebas/segmentar/casos/logo.png' }, nota: '1024×768; caliente = 2.º clic (solo decodificador)' },
  'segmentar-fp32': { tarea: 'segmentar', entrada: { puntos: [{ x: 371, y: 371, etiqueta: 1 }], claveImagen: 'logo', precision: 'fp32' }, imagenes: { imagen: '/pruebas/segmentar/casos/logo.png' }, nota: 'MobileSAM fp32 (26,9 + 15,7 MB)' },
  'mejorar-x2': { tarea: 'mejorar', entrada: { escala: 2 }, imagenes: { imagen: '/entradas/persona-512.png' }, nota: '512 → 1024' },
  'mejorar-x4': { tarea: 'mejorar', entrada: { escala: 4 }, imagenes: { imagen: '/entradas/persona-512.png' }, ladoEntrada: 256, nota: '256 → 1024' },
}

/** phys_footprint de macOS (lo que muestra el Monitor de Actividad como «Memoria»), en KB. */
const huellaKB = (pids) => {
  let t = 0
  for (const pid of pids) {
    try { t += Number((execFileSync('footprint', ['-p', String(pid), '-f', 'bytes']).toString().match(/Footprint: (\d+) B/) || [])[1] || 0) / 1024 } catch {}
  }
  return t
}
const rssKB = (pids) => {
  if (!pids.length) return 0
  try { return execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) } catch { return 0 }
}

async function medir(caso, modo) {
  const c = CASOS[caso]
  const aislado = !modo.endsWith('-1h')
  const hilos = modo.endsWith('-1h') ? 1 : 4
  const ep = modo === 'webgpu' ? 'webgpu' : 'wasm'
  const url = `http://127.0.0.1:${aislado ? P_AISLADO : P_LIBRE}/?ep=${ep}&hilos=${hilos}`
  const args = modo === 'webgpu' ? [...ARGS, '--enable-unsafe-webgpu'] : ARGS
  const browser = await chromium.launch({ executablePath: SHELL, headless: true, args })
  const bcdp = await browser.newBrowserCDPSession()
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } })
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
  await page.waitForFunction(() => window.listo === true, null, { timeout: 30000 })
  const entorno = await page.evaluate(() => window.entorno())
  const procesos = async () => (await bcdp.send('SystemInfo.getProcessInfo')).processInfo
  if (modo.startsWith('ecore')) {
    const todos = [browser.process?.()?.pid, ...(await procesos()).map((x) => x.id)].filter(Boolean)
    for (const pid of todos) { try { execFileSync('taskpolicy', ['-b', '-p', String(pid)]) } catch {} }
  }
  const pids = async (tipo) => (await procesos()).filter((p) => p.type === tipo).map((p) => p.id)
  await page.waitForTimeout(600)
  let pr = await pids('renderer'), pg = await pids('GPU')
  const base = rssKB(pr), baseGpu = rssKB(pg), baseHuella = huellaKB(pr)
  let pico = base, picoGpu = baseGpu, picoHuella = baseHuella, n = 0
  const muestreo = setInterval(async () => {
    pr = await pids('renderer').catch(() => pr); pg = await pids('GPU').catch(() => pg)
    pico = Math.max(pico, rssKB(pr)); picoGpu = Math.max(picoGpu, rssKB(pg))
    if (n++ % 2 === 0) picoHuella = Math.max(picoHuella, huellaKB(pr))
  }, 100)
  const arg = { tarea: c.tarea, entrada: c.entrada || {}, imagenes: c.imagenes, ladoEntrada: c.ladoEntrada || null }
  const r = { caso, modo, nota: c.nota, entorno, carga: loadavg().map((x) => +x.toFixed(1)) }
  try {
    const correr = (a) => page.evaluate((a) => window.correr(a), a)
    const frio = await correr(arg)
    const caliente = await correr(arg)
    r.frio = { ...frio.info, ms_cliente: frio.ms_cliente }
    r.caliente = { ...caliente.info, ms_cliente: caliente.ms_cliente }
    r.salida = Object.fromEntries(Object.entries(frio.salida).filter(([k]) => !['cajas', 'candidatos', 'detalle'].includes(k)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 120) : v]))
  } catch (e) {
    r.error = String(e.message || e).slice(0, 300)
  }
  clearInterval(muestreo)
  r.ram_extra_pico_mb = Math.round((pico - base) / 1024)
  r.huella_extra_pico_mb = Math.round((picoHuella - baseHuella) / 1024)
  r.gpu_extra_pico_mb = Math.round((picoGpu - baseGpu) / 1024)
  r.rss_base_mb = Math.round(base / 1024)
  await page.evaluate(() => window.liberar()).catch(() => {})
  await page.waitForTimeout(4000)   // con hilos, el navegador tarda 1–3 s en soltar la memoria al cerrar el trabajador
  r.ram_tras_liberar_mb = Math.round((rssKB(await pids('renderer')) - base) / 1024)
  r.descarga_mb = Object.fromEntries(Object.entries(bajado).map(([k, v]) => [k, +(v / 2 ** 20).toFixed(1)]))
  r.errores = errores
  await browser.close()
  return r
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const servidores = [
    spawn(process.execPath, [`${AQUI}/servidor-tareas.mjs`], { env: { ...process.env, PUERTO: String(P_AISLADO), AISLADO: '1' }, stdio: 'ignore' }),
    spawn(process.execPath, [`${AQUI}/servidor-tareas.mjs`], { env: { ...process.env, PUERTO: String(P_LIBRE), AISLADO: '0' }, stdio: 'ignore' }),
  ]
  const matar = () => { for (const s of servidores) s.kill() }
  process.on('exit', matar)
  process.on('uncaughtException', (e) => { console.error(e); matar(); process.exit(1) })
  await new Promise((r) => setTimeout(r, 800))
  const casos = (process.env.CASOS || Object.keys(CASOS).join(',')).split(',')
  const modos = (process.env.MODOS || 'wasm-4h,wasm-1h,ecore-4h,ecore-1h').split(',')
  const res = []
  for (const caso of casos) for (const modo of modos) {
    const r = await medir(caso, modo)
    res.push(r)
    const f = r.frio?.ms || {}, k = r.caliente?.ms || {}
    console.log(`${caso.padEnd(11)} ${modo.padEnd(8)} ${r.error ? 'ERROR ' + r.error : `frío ${f.total} ms (bajada ${f.descarga}, sesión ${f.sesion}) · caliente ${k.total} ms · RAM +${r.ram_extra_pico_mb} MB (huella +${r.huella_extra_pico_mb}, GPU +${r.gpu_extra_pico_mb}) · tras liberar +${r.ram_tras_liberar_mb} · bajado ${JSON.stringify(r.descarga_mb)} · hilos ${r.frio?.hilos} ep ${r.frio?.ep} · carga ${r.carga[0]}`}${r.errores.length ? ' · errores ' + r.errores.length : ''}`)
  }
  mkdirSync(`${AQUI}/medidas`, { recursive: true })
  const archivo = `${AQUI}/medidas/tareas-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`
  writeFileSync(archivo, JSON.stringify(res, null, 1))
  console.log('→', archivo)
  matar()
  process.exit(0)
}
