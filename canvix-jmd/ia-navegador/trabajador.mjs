// Trabajador (Web Worker de módulo) que corre el modelo con onnxruntime-web.
// Vive aparte del hilo de la interfaz: el editor no se congela y, al terminar el trabajador
// (navegador.mjs lo hace tras un rato sin uso), el navegador devuelve TODA la memoria de WASM,
// cosa que session.release() no logra (la memoria de WASM nunca se encoge).
import { MODELOS, aTensor, aMascara, aplicarAlfa, tamanoTrabajo } from './nucleo.mjs'

const CACHE = 'canvix-ia-v1'
let ort = null
let sesion = null
let nombreSesion = null

const avisar = (id, fase, pct) => postMessage({ tipo: 'progreso', id, fase, pct })

async function cargarOrt(ep, base, hilos) {
  if (ort) return
  ort = await import(ep === 'webgpu' ? `${base}/ort/ort.webgpu.min.mjs` : `${base}/ort/ort.wasm.min.mjs`)
  ort.env.wasm.wasmPaths = `${base}/ort/`
  ort.env.wasm.numThreads = hilos
  ort.env.logLevel = 'error'
}

/** Bytes del modelo: de la caché del navegador si ya se bajó; si no, se baja con progreso y se guarda. */
async function bytesModelo(id, url) {
  let cache = null
  try { cache = await caches.open(CACHE) } catch { /* sin Cache API (p. ej. file://): se baja cada vez */ }
  const hit = cache && (await cache.match(url))
  if (hit) return { bytes: new Uint8Array(await hit.arrayBuffer()), deCache: true }
  const r = await fetch(url)
  if (!r.ok) throw new Error(`No se pudo bajar el modelo (${r.status})`)
  const total = Number(r.headers.get('content-length')) || 0
  const lector = r.body.getReader()
  const partes = []
  let n = 0
  for (;;) {
    const { done, value } = await lector.read()
    if (done) break
    partes.push(value); n += value.length
    if (total) avisar(id, 'descarga', Math.round((n / total) * 100))
  }
  const bytes = new Uint8Array(n)
  let o = 0
  for (const p of partes) { bytes.set(p, o); o += p.length }
  if (cache) await cache.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } })).catch(() => {})
  return { bytes, deCache: false }
}

async function abrirSesion(id, nombre, ep, base) {
  if (sesion && nombreSesion === nombre) return { deCache: true, msDescarga: 0, msSesion: 0 }
  if (sesion) { await sesion.release(); sesion = null; nombreSesion = null }   // un solo modelo a la vez
  const m = MODELOS[nombre]
  const t0 = performance.now()
  const { bytes, deCache } = await bytesModelo(id, `${base}/modelos/${m.archivo}`)
  const t1 = performance.now()
  avisar(id, 'preparando', 0)
  sesion = await ort.InferenceSession.create(bytes, {
    executionProviders: [ep],
    graphOptimizationLevel: 'all',
  })
  nombreSesion = nombre
  return { deCache, msDescarga: t1 - t0, msSesion: performance.now() - t1 }
}

function lienzo(w, h) {
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d', { willReadFrequently: true })
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  return [c, g]
}

async function quitar({ id, blob, modelo, ep, hilos, base, ladoMax, ladoSalida }) {
  const t = { inicio: performance.now() }
  await cargarOrt(ep, base, hilos)
  const m = MODELOS[modelo]
  if (!m) throw new Error(`Modelo desconocido: ${modelo}`)
  const s = await abrirSesion(id, modelo, ep, base)
  avisar(id, 'recortando', 0)
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  // 1) entrada del modelo (lado×lado) desde una copia de trabajo de lado ≤ ladoMax
  const tw = tamanoTrabajo(bmp.width, bmp.height, ladoMax)
  const [, g1] = lienzo(m.lado, m.lado)
  g1.drawImage(bmp, 0, 0, m.lado, m.lado)
  const entrada = aTensor(g1.getImageData(0, 0, m.lado, m.lado).data, m.lado, m)
  t.pre = performance.now()
  const nombreEntrada = sesion.inputNames[0]
  const out = await sesion.run({ [nombreEntrada]: new ort.Tensor('float32', entrada, [1, 3, m.lado, m.lado]) })
  const pred = out[sesion.outputNames[0]].data.subarray(0, m.lado * m.lado)
  for (const k of Object.keys(out)) out[k].dispose?.()
  t.inf = performance.now()
  // 2) máscara → tamaño de salida (el original, salvo que pase de ladoSalida)
  const mascara = aMascara(pred, m)
  const gris = new Uint8ClampedArray(m.lado * m.lado * 4)
  for (let i = 0; i < mascara.length; i++) { const v = mascara[i]; gris[i * 4] = v; gris[i * 4 + 1] = v; gris[i * 4 + 2] = v; gris[i * 4 + 3] = 255 }
  const [cm, gm] = lienzo(m.lado, m.lado)
  gm.putImageData(new ImageData(gris, m.lado, m.lado), 0, 0)
  const ts = tamanoTrabajo(bmp.width, bmp.height, ladoSalida)
  const [, gM] = lienzo(ts.w, ts.h)
  gM.drawImage(cm, 0, 0, ts.w, ts.h)
  const mg = gM.getImageData(0, 0, ts.w, ts.h).data
  const mFinal = new Uint8ClampedArray(ts.w * ts.h)
  for (let i = 0; i < mFinal.length; i++) mFinal[i] = mg[i * 4]
  const [co, go] = lienzo(ts.w, ts.h)
  go.drawImage(bmp, 0, 0, ts.w, ts.h)
  const img = go.getImageData(0, 0, ts.w, ts.h)
  aplicarAlfa(img.data, mFinal, m)
  go.putImageData(img, 0, 0)
  const png = await co.convertToBlob({ type: 'image/png' })
  bmp.close()
  t.fin = performance.now()
  return {
    blob: png, ancho: ts.w, alto: ts.h, ladoTrabajo: Math.max(tw.w, tw.h), modelo, ep, hilos,
    ms: {
      descarga: Math.round(s.msDescarga), sesion: Math.round(s.msSesion), deCache: s.deCache,
      pre: Math.round(t.pre - t.inicio - s.msDescarga - s.msSesion), inferencia: Math.round(t.inf - t.pre),
      post: Math.round(t.fin - t.inf), total: Math.round(t.fin - t.inicio),
    },
  }
}

onmessage = async (e) => {
  const d = e.data
  if (d.tipo === 'liberar') {
    if (sesion) await sesion.release()
    sesion = null; nombreSesion = null
    postMessage({ tipo: 'liberado' })
    return
  }
  if (d.tipo === 'quitar') {
    try {
      postMessage({ tipo: 'listo', id: d.id, ...(await quitar(d)) })
    } catch (err) {
      postMessage({ tipo: 'error', id: d.id, mensaje: String(err?.message || err) })
    }
  }
}
