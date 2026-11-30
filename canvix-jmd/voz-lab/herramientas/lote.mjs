// Sintetiza una lista de frases con una voz en el navegador (sin ventanas, núcleos P) y guarda los WAV.
//   node herramientas/lote.mjs <voz> corpus/inteligibilidad.json salidas/intel-navegador
import pw from '/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js'
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const AQUI = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '')
const [voz, lista, salida] = process.argv.slice(2)
const srv = spawn(process.execPath, [`${AQUI}/servidor.mjs`], { env: { ...process.env, PUERTO: '8783' }, stdio: 'ignore' })
process.on('exit', () => srv.kill())
await new Promise((r) => setTimeout(r, 600))
const b = await pw.chromium.launch({ executablePath: '/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell', headless: true })
const ctx = await b.newContext(); await ctx.addInitScript(() => { try { speechSynthesis.speak = () => {} } catch {} })
const p = await ctx.newPage()
await p.goto('http://127.0.0.1:8783/'); await p.waitForFunction(() => window.listo)
await p.evaluate((v) => window.cargar(v), voz)
const dir = `${AQUI}/${salida}/${voz}`
mkdirSync(dir, { recursive: true })
const frases = JSON.parse(readFileSync(`${AQUI}/${lista}`, 'utf8'))
for (const f of frases) {
  const r = await p.evaluate((t) => window.hablar(t), f.texto)
  writeFileSync(`${dir}/${f.nombre}.wav`, Buffer.from(r.wav64, 'base64'))
}
writeFileSync(`${dir}/textos.json`, JSON.stringify(Object.fromEntries(frases.map((f) => [f.nombre, f.texto]))))
await b.close()
console.log('ok', voz, frases.length)
process.exit(0)
