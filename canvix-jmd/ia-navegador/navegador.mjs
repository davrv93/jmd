// API del hilo principal para quitar el fondo EN EL NAVEGADOR (onnxruntime-web).
//   const qf = new QuitaFondo({ base: '/canvix/ia' })
//   const { blob, ms } = await qf.quitar(archivo, { alProgreso: (fase, pct) => … })
// - El modelo se baja la primera vez que se usa el botón y queda en la caché del navegador (sin internet después).
// - WebGPU si hay adaptador; si no, WASM con SIMD (+ hilos si la página está aislada: COOP/COEP).
// - Un solo modelo en memoria; el trabajador se cierra tras `inactivoMs` sin uso y devuelve toda la RAM.
// - Degrada solo: si WebGPU falla se repite en WASM; si el modelo «alta» falla, se usa u2netp.

export class QuitaFondo {
  constructor({ base = '', modelo = 'u2netp', ep = 'auto', hilos = 'auto', inactivoMs = 60_000, ladoMax = 1024, ladoSalida = 2048 } = {}) {
    Object.assign(this, { base, modelo, ep, hilos, inactivoMs, ladoMax, ladoSalida })
    this.trabajador = null
    this.temporizador = null
    this.siguiente = 1
    this.pendientes = new Map()
  }

  static async elegirEp(pedido = 'auto') {
    if (pedido !== 'auto') return pedido
    try {
      if (navigator.gpu && (await navigator.gpu.requestAdapter())) return 'webgpu'
    } catch { /* sin WebGPU */ }
    return 'wasm'
  }

  static hilosPorDefecto() {
    // los hilos de WASM necesitan SharedArrayBuffer, que solo existe con aislamiento de origen (COOP/COEP)
    return globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1)) : 1
  }

  _trabajador() {
    if (this.trabajador) return this.trabajador
    const w = new Worker(new URL('./trabajador.mjs', import.meta.url), { type: 'module', name: 'canvix-ia' })
    w.onmessage = (e) => {
      const d = e.data
      const p = this.pendientes.get(d.id)
      if (!p) return
      if (d.tipo === 'progreso') p.alProgreso?.(d.fase, d.pct)
      else { this.pendientes.delete(d.id); d.tipo === 'listo' ? p.ok(d) : p.mal(new Error(d.mensaje)) }
    }
    w.onerror = (e) => { for (const [, p] of this.pendientes) p.mal(new Error(e.message || 'El trabajador de IA falló')); this.pendientes.clear(); this.liberar() }
    this.trabajador = w
    return w
  }

  _enviar(msg, alProgreso) {
    const id = this.siguiente++
    return new Promise((ok, mal) => {
      this.pendientes.set(id, { ok, mal, alProgreso })
      this._trabajador().postMessage({ ...msg, id })
    })
  }

  async quitar(blob, { alProgreso, modelo = this.modelo } = {}) {
    clearTimeout(this.temporizador)
    const ep = await QuitaFondo.elegirEp(this.ep)
    const hilos = this.hilos === 'auto' ? QuitaFondo.hilosPorDefecto() : this.hilos
    const base = new URL(this.base || '.', location.href).href.replace(/\/$/, '')
    const pedir = (ep, modelo) => this._enviar({ tipo: 'quitar', blob, modelo, ep, hilos, base, ladoMax: this.ladoMax, ladoSalida: this.ladoSalida }, alProgreso)
    try {
      try {
        return await pedir(ep, modelo)
      } catch (e) {
        if (ep !== 'wasm') { this.liberar(); return await pedir('wasm', modelo) }   // WebGPU falló → WASM
        if (modelo !== 'u2netp') { this.liberar(); return await pedir('wasm', 'u2netp') } // sin memoria → modelo pequeño
        throw e
      }
    } finally {
      this.temporizador = setTimeout(() => this.liberar(), this.inactivoMs)
    }
  }

  /** Cierra el trabajador: el navegador recupera toda la memoria del modelo y de WASM. */
  liberar() {
    clearTimeout(this.temporizador)
    this.trabajador?.terminate()
    this.trabajador = null
  }
}
