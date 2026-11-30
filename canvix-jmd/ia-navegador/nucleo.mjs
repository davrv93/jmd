// Núcleo de «quitar fondo»: preprocesado y posprocesado puros (sin DOM ni Node), compartidos por el
// navegador (onnxruntime-web, trabajador.mjs) y el respaldo del servidor (onnxruntime-node).
// Reproduce el preprocesado de rembg (U²-Net / IS-Net) para dar el mismo resultado que la referencia en Python.

/** Modelos ligeros admitidos. «mb» = tamaño del .onnx (descarga sin comprimir). */
export const MODELOS = {
  u2netp: {
    archivo: 'u2netp.onnx', mb: 4.4, lado: 320,
    media: [0.485, 0.456, 0.406], desv: [0.229, 0.224, 0.225], sigmoide: false,
    // u2netp trabaja a 320 px: al agrandar la máscara deja halo; se estira el alfa entre 0,4 y 0,8
    endurecer: [0.4, 0.8],
    licencia: 'Apache-2.0 (U²-Net, xuebinqin)',
  },
  'isnet-int8': {
    archivo: 'isnet-general-use-int8.onnx', mb: 43.2, lado: 1024,
    media: [0.5, 0.5, 0.5], desv: [1, 1, 1], sigmoide: false, endurecer: null,
    licencia: 'Apache-2.0 (DIS / IS-Net, xuebinqin); int8 dinámico propio',
  },
}

/** RGBA (lado×lado) → tensor Float32 NCHW normalizado como rembg: v / max(v) → (x − media) / desv. */
export function aTensor(rgba, lado, m) {
  const n = lado * lado
  let max = 1e-6
  for (let i = 0; i < n * 4; i += 4) {
    if (rgba[i] > max) max = rgba[i]
    if (rgba[i + 1] > max) max = rgba[i + 1]
    if (rgba[i + 2] > max) max = rgba[i + 2]
  }
  const t = new Float32Array(3 * n)
  for (let c = 0; c < 3; c++) {
    const mu = m.media[c], sd = m.desv[c], off = c * n
    for (let i = 0; i < n; i++) t[off + i] = (rgba[i * 4 + c] / max - mu) / sd
  }
  return t
}

/** Salida del modelo (primer canal, lado×lado) → máscara 0..255 (min-máx, como rembg). */
export function aMascara(pred, m) {
  const n = pred.length
  const v = m.sigmoide ? pred.map((x) => 1 / (1 + Math.exp(-x))) : pred
  let mi = Infinity, ma = -Infinity
  for (let i = 0; i < n; i++) { if (v[i] < mi) mi = v[i]; if (v[i] > ma) ma = v[i] }
  const r = ma - mi || 1
  const out = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) out[i] = ((v[i] - mi) / r) * 255
  return out
}

/** Aplica la máscara (ya al tamaño de la imagen) como alfa, con el endurecido del modelo y
 *  respetando la transparencia que la imagen ya traía. Modifica rgba en el sitio. */
export function aplicarAlfa(rgba, mascara, m) {
  const [lo, hi] = m.endurecer ?? [0, 1]
  const k = 1 / (hi - lo)
  const n = rgba.length / 4
  if (mascara.length !== n) throw new Error(`máscara de ${mascara.length} px para una imagen de ${n} px`)
  for (let i = 0, p = 3; i < n; i++, p += 4) {
    let a = mascara[i] / 255
    if (m.endurecer) a = Math.min(1, Math.max(0, (a - lo) * k))
    rgba[p] = Math.round(a * rgba[p])
  }
  return rgba
}

/** Tamaño de trabajo: el lado mayor no pasa de ladoMax (la máscara vuelve luego al tamaño original). */
export function tamanoTrabajo(w, h, ladoMax = 1024) {
  const f = Math.min(1, ladoMax / Math.max(w, h))
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) }
}
