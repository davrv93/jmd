// Tabla markdown de una corrida de medir-tareas.mjs: node ia-navegador/tabla-medidas.mjs medidas/tareas-*.json
import { readFileSync } from 'node:fs'
const res = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const MODOS = ['wasm-4h', 'wasm-1h', 'ecore-4h', 'ecore-1h', 'webgpu']
const casos = [...new Set(res.map((r) => r.caso))]
const s = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(2).replace('.', ','))
const fila = (r) => r ? (r.error ? 'error' : `${s(r.frio?.ms?.total)} / ${s(r.caliente?.ms?.total)}`) : '—'
console.log('| Caso | Descarga (MB, sin gzip) | RAM extra pico WASM 4 h: RSS / huella | WASM 1 h: RSS / huella | WebGPU: RSS / huella (GPU) | WASM 4 h (s, frío / caliente) | WASM 1 h | Proxy lento 4 h | Proxy lento 1 h | WebGPU |')
console.log('|---|---|---|---|---|---|---|---|---|---|')
for (const c of casos) {
  const m = Object.fromEntries(MODOS.map((k) => [k, res.find((r) => r.caso === c && r.modo === k)]))
  const d = m['wasm-4h']?.descarga_mb || {}
  const ram = (r) => r ? `+${r.ram_extra_pico_mb} / +${r.huella_extra_pico_mb}` : '—'
  console.log(`| ${c} (${m['wasm-4h']?.nota || ''}) | ${(d.onnx ?? 0).toString().replace('.', ',')} modelo + ${(d.wasm ?? 0).toString().replace('.', ',')} runtime | ${ram(m['wasm-4h'])} | ${ram(m['wasm-1h'])} | ${ram(m.webgpu)}${m.webgpu ? ` (+${m.webgpu.gpu_extra_pico_mb})` : ''} | ${fila(m['wasm-4h'])} | ${fila(m['wasm-1h'])} | ${fila(m['ecore-4h'])} | ${fila(m['ecore-1h'])} | ${fila(m.webgpu)} |`)
}
const cargas = res.map((r) => r.carga?.[0]).filter(Boolean)
console.log(`\nCarga media de la Mac durante la corrida: ${Math.min(...cargas)}–${Math.max(...cargas)} (otros agentes trabajando).`)
