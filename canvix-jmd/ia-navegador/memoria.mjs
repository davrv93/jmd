// ¿De dónde sale la RAM de onnxruntime-web? Mide el RSS del proceso de la página por etapas
// (importar ORT, crear la sesión, 1.ª inferencia, 5 más, liberar) con distintas opciones de sesión.
// Uso: node ia-navegador/memoria.mjs   → tabla en consola y ia-navegador/memoria.json
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn, execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const { chromium } = pw
const AQUI = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const srv = spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: '8774', AISLADO: '1' }, stdio: 'ignore' })
process.on('exit', () => srv.kill())
await new Promise((r) => setTimeout(r, 700))
const SHELL = '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell'

const VARIANTES = [
  { nombre: 'u2netp · 1 hilo · por defecto', modelo: 'u2netp.onnx', lado: 320, hilos: 1, opts: {} },
  { nombre: 'u2netp · 1 hilo · sin arena ni patrón', modelo: 'u2netp.onnx', lado: 320, hilos: 1, opts: { enableCpuMemArena: false, enableMemPattern: false } },
  { nombre: 'u2netp · 4 hilos · sin arena ni patrón', modelo: 'u2netp.onnx', lado: 320, hilos: 4, opts: { enableCpuMemArena: false, enableMemPattern: false } },
  { nombre: 'isnet-int8 · 1 hilo · sin arena ni patrón', modelo: 'isnet-general-use-int8.onnx', lado: 1024, hilos: 1, opts: { enableCpuMemArena: false, enableMemPattern: false } },
]
const rss = (pids) => { try { return Math.round(execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')]).toString().trim().split(/\s+/).map(Number).reduce((a, b) => a + b, 0) / 1024) } catch { return 0 } }

const res = []
for (const v of VARIANTES) {
  const b = await chromium.launch({ executablePath: SHELL, headless: true, args: ['--use-angle=metal', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'] })
  const cdp = await b.newBrowserCDPSession()
  const p = await (await b.newContext()).newPage()
  await p.goto('http://127.0.0.1:8774/', { waitUntil: 'load' })
  await p.waitForFunction(() => window.listo === true)
  const pids = async () => (await cdp.send('SystemInfo.getProcessInfo')).processInfo.filter((x) => x.type === 'renderer').map((x) => x.id)
  let pico = 0
  const t = setInterval(async () => { pico = Math.max(pico, rss(await pids())) }, 100)
  const etapas = { base: rss(await pids()) }
  // todo dentro de un Worker de módulo, como trabajador.mjs
  await p.evaluate(({ v }) => {
    const codigo = `
      let ort, s
      onmessage = async (e) => {
        const { paso, v } = e.data
        if (paso === 'ort') { ort = await import(location.origin + '/ort/ort.wasm.min.mjs'); ort.env.wasm.wasmPaths = location.origin + '/ort/'; ort.env.wasm.numThreads = v.hilos; await ort.env.wasm; }
        if (paso === 'sesion') s = await ort.InferenceSession.create(location.origin + '/modelos/' + v.modelo, { executionProviders: ['wasm'], ...v.opts })
        if (paso === 'inferir') { const x = new ort.Tensor('float32', new Float32Array(3 * v.lado * v.lado).fill(0.1), [1, 3, v.lado, v.lado]); const o = await s.run({ [s.inputNames[0]]: x }); for (const k in o) o[k].dispose() }
        if (paso === 'liberar') { await s.release(); s = null }
        postMessage('ok')
      }`
    window.__w = new Worker(URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' })), { type: 'module' })
    window.__paso = (paso) => new Promise((ok) => { window.__w.onmessage = () => ok(); window.__w.postMessage({ paso, v }) })
  }, { v })
  for (const paso of ['ort', 'sesion', 'inferir']) { await p.evaluate((x) => window.__paso(x), paso); await p.waitForTimeout(400); etapas[paso] = rss(await pids()) }
  for (let i = 0; i < 5; i++) await p.evaluate(() => window.__paso('inferir'))
  await p.waitForTimeout(400); etapas['5 más'] = rss(await pids())
  await p.evaluate(() => window.__paso('liberar')); await p.waitForTimeout(600); etapas['session.release()'] = rss(await pids())
  await p.evaluate(() => window.__w.terminate()); await p.waitForTimeout(1500); etapas['worker.terminate()'] = rss(await pids())
  clearInterval(t)
  const fila = { variante: v.nombre, ...Object.fromEntries(Object.entries(etapas).map(([k, x]) => [k, x - etapas.base])), base_mb: etapas.base, pico_extra_mb: pico - etapas.base }
  res.push(fila)
  console.log(JSON.stringify(fila))
  await b.close()
}
writeFileSync(`${AQUI}/memoria.json`, JSON.stringify(res, null, 1))
process.exit(0)
