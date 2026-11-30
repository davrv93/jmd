// ¿De dónde sale la RAM de onnxruntime-web 1.31? RSS del proceso de la página por etapas, dentro de un
// Worker de módulo como el de Canvix: importar ORT → sesión de un modelo mínimo (solo instanciar el WASM)
// → sesión del modelo real → 1.ª inferencia → 3 más → release → terminate. Una variante por navegador.
// Uso: node ia-navegador/memoria-ort.mjs   (VARIANTES=… filtra por nombre)
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const { chromium } = pw
const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const PUERTO = 8853
const srv = spawn(process.execPath, [`${AQUI}/servidor-tareas.mjs`], { env: { ...process.env, PUERTO: String(PUERTO), AISLADO: '1' }, stdio: 'ignore' })
process.on('exit', () => srv.kill())
await new Promise((r) => setTimeout(r, 700))
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'

const U = { modelo: 'u2netp.onnx', forma: [1, 3, 320, 320] }
const TODAS = [
  { nombre: 'u2netp · 1 h · all', ...U, hilos: 1, opts: { graphOptimizationLevel: 'all' } },
  { nombre: 'u2netp · 4 h · all', ...U, hilos: 4, opts: { graphOptimizationLevel: 'all' } },
  { nombre: 'u2netp · 1 h · basic', ...U, hilos: 1, opts: { graphOptimizationLevel: 'basic' } },
  { nombre: 'u2netp · 1 h · all · sin arena/patrón', ...U, hilos: 1, opts: { graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false } },
  { nombre: 'u2netp · 1 h · disabled', ...U, hilos: 1, opts: { graphOptimizationLevel: 'disabled' } },
  { nombre: 'u2netp · webgpu', ...U, hilos: 1, ep: 'webgpu', opts: { graphOptimizationLevel: 'all' } },
  { nombre: 'migan512 · 4 h · all', modelo: 'migan-512-f32.onnx', forma: [1, 4, 512, 512], hilos: 4, opts: { graphOptimizationLevel: 'all' } },
  { nombre: 'migan512 · 4 h · sin arena/patrón', modelo: 'migan-512-f32.onnx', forma: [1, 4, 512, 512], hilos: 4, opts: { graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false } },
  
  { nombre: 'migan512 · 1 h · basic', modelo: 'migan-512-f32.onnx', forma: [1, 4, 512, 512], hilos: 1, opts: { graphOptimizationLevel: 'basic' } },
]
const VARIANTES = process.env.VARIANTES ? TODAS.filter((v) => process.env.VARIANTES.split(',').some((f) => v.nombre.includes(f))) : TODAS
const rss = (pids) => { try { return Math.round(execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) / 1024) } catch { return 0 } }

const res = []
for (const v of VARIANTES) {
  const args = ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', ...(v.ep === 'webgpu' ? ['--enable-unsafe-webgpu'] : [])]
  const b = await chromium.launch({ executablePath: SHELL, headless: true, args })
  const cdp = await b.newBrowserCDPSession()
  const p = await (await b.newContext()).newPage()
  await p.goto(`http://127.0.0.1:${PUERTO}/`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.listo === true)
  const pids = async (t = 'renderer') => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((x) => x.type === t).map((x) => x.id)
  let pico = 0
  const t = setInterval(async () => { pico = Math.max(pico, rss(await pids())) }, 80)
  await p.waitForTimeout(500)
  const etapas = { base: rss(await pids()) }
  const gpu0 = rss(await pids('GPU'))
  await p.evaluate(({ v }) => {
    const codigo = `
      let ort, s, s0
      onmessage = async (e) => {
        const { paso, v } = e.data
        const base = location.origin
        if (paso === 'ort') { ort = await import(base + (v.ep === 'webgpu' ? '/ia/ort/ort.jspi.min.mjs' : '/ia/ort/ort.wasm.min.mjs')); ort.env.wasm.wasmPaths = base + '/ia/ort/'; ort.env.wasm.numThreads = v.hilos }
        if (paso === 'minimo') s0 = await ort.InferenceSession.create(base + '/modelos/minimo-relu.onnx', { executionProviders: [v.ep || 'wasm'] })
        if (paso === 'sesion') s = await ort.InferenceSession.create(base + '/modelos/' + v.modelo, { executionProviders: [v.ep || 'wasm'], ...v.opts })
        if (paso === 'inferir') { const n = v.forma.reduce((a, b) => a * b, 1); const x = new ort.Tensor('float32', new Float32Array(n).fill(0.1), v.forma); const o = await s.run({ [s.inputNames[0]]: x }); for (const k in o) o[k].dispose?.() }
        if (paso === 'liberar') { await s.release(); await s0.release(); s = null }
        postMessage('ok')
      }`
    window.__w = new Worker(URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' })), { type: 'module' })
    window.__paso = (paso) => new Promise((ok) => { window.__w.onmessage = () => ok(); window.__w.postMessage({ paso, v }) })
  }, { v })
  for (const paso of ['ort', 'minimo', 'sesion', 'inferir']) { await p.evaluate((x) => window.__paso(x), paso); await p.waitForTimeout(400); etapas[paso] = rss(await pids()) }
  const t0 = Date.now()
  for (let i = 0; i < 3; i++) await p.evaluate(() => window.__paso('inferir'))
  const msInf = Math.round((Date.now() - t0) / 3)
  await p.waitForTimeout(400); etapas['3 más'] = rss(await pids())
  await p.evaluate(() => window.__paso('liberar')); await p.waitForTimeout(600); etapas['release()'] = rss(await pids())
  await p.evaluate(() => window.__w.terminate()); await p.waitForTimeout(1500); etapas['terminate()'] = rss(await pids())
  clearInterval(t)
  const gpu1 = rss(await pids('GPU'))
  const fila = { variante: v.nombre, ...Object.fromEntries(Object.entries(etapas).map(([k, x]) => [k, x - etapas.base])), base_mb: etapas.base, pico_extra_mb: pico - etapas.base, gpu_extra_mb: gpu1 - gpu0, ms_inferencia: msInf }
  res.push(fila)
  console.log(JSON.stringify(fila))
  await b.close()
}
mkdirSync(`${AQUI}/medidas`, { recursive: true })
writeFileSync(`${AQUI}/medidas/memoria-ort-${Date.now()}.json`, JSON.stringify(res, null, 1))
process.exit(0)
