// ia-local (respaldo en Node): el MISMO núcleo de ../../ia-navegador/nucleo.mjs, con onnxruntime-node y sharp.
// Solo atiende a los equipos que no pueden correr el modelo en su navegador. Contrato en ../API.md.
//
//   PUERTO=8770 MODELOS_DIR=../modelos/models node servidor.mjs
// Variables: PUERTO (8770) HOST (127.0.0.1) MODELO_FONDO (u2netp) MODELO_FONDO_ALTA (isnet-int8) HILOS (2)
//   LADO_ENTRADA_MAX (4096) LADO_SALIDA_MAX (4096) MAX_MB (10) TIMEOUT_S (60) MAX_PENDIENTES (6)
//   DESCARGAR_INACTIVO_S (900; 0 = nunca) MODELOS_DIR (/modelos)
import { createServer } from 'node:http'
import { existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ort from 'onnxruntime-node'
import sharp from 'sharp'
import { MODELOS, aTensor, aMascara, aplicarAlfa, tamanoTrabajo } from '../../ia-navegador/nucleo.mjs'

const E = process.env
const CFG = {
  puerto: Number(E.PUERTO || 8770), host: E.HOST || '127.0.0.1',
  modelo: E.MODELO_FONDO || 'u2netp', modeloAlta: E.MODELO_FONDO_ALTA || 'isnet-int8',
  hilos: Number(E.HILOS || 2), ladoEntradaMax: Number(E.LADO_ENTRADA_MAX || 4096), ladoSalidaMax: Number(E.LADO_SALIDA_MAX || 4096),
  maxBytes: Number(E.MAX_MB || 10) * 2 ** 20, timeoutS: Number(E.TIMEOUT_S || 60), maxPendientes: Number(E.MAX_PENDIENTES || 6),
  inactivoS: Number(E.DESCARGAR_INACTIVO_S ?? 900), modelosDir: E.MODELOS_DIR || '/modelos',
}
const PENDIENTES = {
  '/borrar': ['inpainting', 'E2-A1', 'MI-GAN 512 (Picsart, MIT; 28 MB) o LaMa int8'],
  '/expandir': ['inpainting', 'E2-A3', 'el mismo modelo de /borrar sobre el lienzo ampliado'],
  '/segmentar': ['segmentar', 'E2-A2', 'MobileSAM (Apache-2.0) o EfficientSAM-Ti (Apache-2.0); EdgeSAM descartado por licencia no comercial'],
  '/mejorar': ['mejorar', 'E2-A4', 'Real-ESRGAN compacto realesr-general-x4v3 (BSD-3, 4,65 MB)'],
  '/ocr': ['ocr', 'E1-A3', 'PP-OCRv5 mobile (det + rec latin) vía RapidOCR (Apache-2.0)'],
}
const inicio = Date.now()

// ── modelos (carga perezosa, se descargan tras CFG.inactivoS sin uso) ───────────────────────
const sesiones = new Map()   // nombre → { sesion, usado }
function rutaModelo(nombre) {
  const archivo = MODELOS[nombre].archivo
  return join(CFG.modelosDir, archivo.replace(/\.onnx$/, ''), archivo)
}
async function sesion(nombre) {
  let s = sesiones.get(nombre)
  if (!s) {
    const ruta = rutaModelo(nombre)
    if (!existsSync(ruta)) throw Object.assign(new Error(`falta el modelo ${ruta}`), { estado: 503 })
    s = { sesion: await ort.InferenceSession.create(ruta, {
      executionProviders: ['cpu'], intraOpNumThreads: CFG.hilos, interOpNumThreads: 1,
      enableCpuMemArena: false, enableMemPattern: false, graphOptimizationLevel: 'all',
    }) }
    sesiones.set(nombre, s)
  }
  s.usado = Date.now()
  return s.sesion
}
setInterval(async () => {
  if (!CFG.inactivoS) return
  for (const [n, s] of sesiones) if (!cola.ocupada('fondo') && Date.now() - s.usado > CFG.inactivoS * 1000) { sesiones.delete(n); await s.sesion.release?.() }
}, 30_000).unref()

// ── cola: concurrencia 1 por familia, tope global de pendientes, plazo total ──────────────
const cola = {
  pendientes: 0, cadenas: new Map(), stats: {},
  ocupada(f) { return (this.stats[f]?.en_curso || 0) + (this.stats[f]?.esperando || 0) > 0 },
  async ejecutar(familia, fn) {
    const st = (this.stats[familia] ??= { atendidos: 0, errores: 0, agotados: 0, rechazados: 0, en_curso: 0, esperando: 0, ultimo_ms: null })
    if (this.pendientes >= CFG.maxPendientes) { st.rechazados++; throw Object.assign(new Error('Hay muchas imágenes en cola. Intenta de nuevo en unos segundos.'), { estado: 503 }) }
    this.pendientes++; st.esperando++
    const limite = Date.now() + CFG.timeoutS * 1000
    const plazo = () => new Promise((ok) => setTimeout(() => ok(PLAZO), Math.max(10, limite - Date.now())))
    const agotado = () => Object.assign(new Error(`El recorte tardó más de ${CFG.timeoutS} s y se canceló la espera.`), { estado: 504 })
    // cadena por familia: cada trabajo espera al anterior (concurrencia 1); el turno se suelta UNA vez
    const previa = this.cadenas.get(familia) || Promise.resolve()
    let soltar, liberado = false
    const turno = new Promise((r) => { soltar = r })
    const liberar = () => { if (!liberado) { liberado = true; soltar() } }
    this.cadenas.set(familia, previa.then(() => turno))
    let diferido = false   // el turno lo suelta otro (el trabajo que sigue corriendo o el anterior)
    try {
      const espera = await Promise.race([previa.then(() => 'ok'), plazo()])
      st.esperando--
      if (espera === PLAZO) { st.agotados++; diferido = true; previa.then(liberar); throw agotado() }
      st.en_curso++
      const t0 = performance.now()
      const trabajo = Promise.resolve().then(fn)
      let r
      try { r = await Promise.race([trabajo, plazo()]) } finally { st.en_curso-- }
      // un hilo de onnxruntime no se puede matar: se responde 504 y el turno se suelta cuando termine de verdad
      if (r === PLAZO) { st.agotados++; diferido = true; trabajo.catch(() => {}).finally(liberar); throw agotado() }
      st.atendidos++; st.ultimo_ms = Math.round(performance.now() - t0)
      return [r, st.ultimo_ms]
    } catch (e) {
      if (!e.estado) st.errores++
      throw e
    } finally {
      if (!diferido) liberar()
      this.pendientes--
    }
  },
}
const PLAZO = Symbol('plazo')

// ── quitar fondo (mismo núcleo que el navegador) ─────────────────────────────────────────
async function quitarFondo(buf, nombre) {
  const m = MODELOS[nombre]
  const s = await sesion(nombre)
  const img = sharp(buf, { limitInputPixels: CFG.ladoEntradaMax ** 2 }).rotate()
  const meta = await img.metadata()
  const ancho = meta.autoOrient?.width ?? meta.width, alto = meta.autoOrient?.height ?? meta.height
  const entrada = await img.clone().resize(m.lado, m.lado, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha().ensureAlpha().raw().toBuffer()
  const out = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', aTensor(entrada, m.lado, m), [1, 3, m.lado, m.lado]) })
  const pred = out[s.outputNames[0]].data.subarray(0, m.lado * m.lado)
  const mascara = aMascara(pred, m)
  const ts = tamanoTrabajo(ancho, alto, CFG.ladoSalidaMax)
  const mGrande = await sharp(Buffer.from(mascara), { raw: { width: m.lado, height: m.lado, channels: 1 } })
    .resize(ts.w, ts.h, { fit: 'fill', kernel: 'lanczos3' }).extractChannel(0).raw().toBuffer()   // 1 canal: sharp devuelve 3 si no se pide
  const rgba = await img.clone().resize(ts.w, ts.h, { fit: 'fill' }).ensureAlpha().raw().toBuffer()
  aplicarAlfa(rgba, mGrande, m)
  const png = await sharp(rgba, { raw: { width: ts.w, height: ts.h, channels: 4 } }).png({ compressionLevel: 6 }).toBuffer()
  return { png, ancho: ts.w, alto: ts.h }
}

// ── HTTP ──────────────────────────────────────────────────────────────────────────────────
const json = (res, estado, obj) => { res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)) }
async function leerCuerpo(req) {
  const partes = []; let n = 0
  for await (const p of req) { n += p.length; if (n > CFG.maxBytes + 65536) throw Object.assign(new Error(`La imagen pasa de ${CFG.maxBytes / 2 ** 20} MB.`), { estado: 413 }); partes.push(p) }
  return Buffer.concat(partes)
}
async function leerImagen(req) {
  const tipo = req.headers['content-type'] || ''
  let buf = await leerCuerpo(req)
  if (tipo.startsWith('multipart/form-data')) {
    const f = (await new Request('http://x', { method: 'POST', headers: { 'content-type': tipo }, body: buf }).formData()).get('imagen')
    if (!f || typeof f === 'string') throw Object.assign(new Error('Falta el archivo «imagen» en el formulario.'), { estado: 400 })
    buf = Buffer.from(await f.arrayBuffer())
  } else if (!tipo.startsWith('image/')) {
    throw Object.assign(new Error('Envía la imagen como multipart (campo «imagen») o con Content-Type image/png, image/jpeg o image/webp.'), { estado: 415 })
  }
  if (!buf.length) throw Object.assign(new Error('La imagen llegó vacía.'), { estado: 400 })
  let meta
  try { meta = await sharp(buf).metadata() } catch { throw Object.assign(new Error('No se pudo leer la imagen (¿archivo dañado?).'), { estado: 400 }) }
  if (!['png', 'jpeg', 'webp'].includes(meta.format)) throw Object.assign(new Error(`Formato ${meta.format} no admitido: usa PNG, JPEG o WebP.`), { estado: 415 })
  if (Math.max(meta.width, meta.height) > CFG.ladoEntradaMax) throw Object.assign(new Error(`La imagen mide ${meta.width}×${meta.height}: el lado mayor admitido es ${CFG.ladoEntradaMax} px.`), { estado: 413 })
  return buf
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  try {
    if (req.method === 'GET' && url.pathname === '/salud') {
      const ficha = (n) => { const r = rutaModelo(n); return { nombre: n, archivo_existe: existsSync(r), archivo_mb: existsSync(r) ? +(statSync(r).size / 2 ** 20).toFixed(1) : null, licencia: MODELOS[n].licencia } }
      return json(res, 200, {
        ok: true, version: '0.1.0', motor: `onnxruntime-node ${ort.env?.versions?.common ?? ''}`.trim(),
        modelos_cargados: [...sesiones.keys()],
        modelos_configurados: { 'quitar-fondo': ficha(CFG.modelo), 'quitar-fondo?calidad=alta': ficha(CFG.modeloAlta),
          ...Object.fromEntries(Object.entries(PENDIENTES).map(([k, [f, a, m]]) => [k.slice(1), { estado: 'pendiente (501)', actividad: a, modelo_previsto: m }])) },
        ram_mb: +(process.memoryUsage().rss / 2 ** 20).toFixed(1), ram_pico_mb: +(process.resourceUsage().maxRSS / 1024).toFixed(1),
        cola: { pendientes: cola.pendientes, max_pendientes: CFG.maxPendientes, timeout_s: CFG.timeoutS, familias: cola.stats },
        limites: { lado_max_entrada: CFG.ladoEntradaMax, lado_max_salida: CFG.ladoSalidaMax, max_mb: CFG.maxBytes / 2 ** 20, hilos_onnx: CFG.hilos, descargar_inactivo_s: CFG.inactivoS },
        activo_s: Math.round((Date.now() - inicio) / 1000),
      })
    }
    if (req.method === 'POST' && url.pathname === '/quitar-fondo') {
      const calidad = url.searchParams.get('calidad') || 'normal'
      if (!['normal', 'alta'].includes(calidad)) return json(res, 400, { error: '«calidad» admite «normal» o «alta».' })
      const nombre = calidad === 'alta' ? CFG.modeloAlta : CFG.modelo
      const buf = await leerImagen(req)
      const [r, ms] = await cola.ejecutar('fondo', () => quitarFondo(buf, nombre))
      res.writeHead(200, { 'Content-Type': 'image/png', 'X-IA-Modelo': nombre, 'X-IA-Ms': String(ms), 'X-IA-Tamano': `${r.ancho}x${r.alto}`, 'Cache-Control': 'no-store' })
      return res.end(r.png)
    }
    if (req.method === 'POST' && PENDIENTES[url.pathname]) {
      req.resume()
      const [familia, actividad, modelo] = PENDIENTES[url.pathname]
      return json(res, 501, { error: `Aún no implementado: llega en la etapa 2 (${actividad}).`, endpoint: url.pathname, familia, modelo_previsto: modelo, contrato: 'ver ia-local/API.md' })
    }
    json(res, 404, { error: 'No existe esa ruta.' })
  } catch (e) {
    json(res, e.estado || 500, { error: e.estado ? e.message : 'Error interno al procesar la imagen.' })
  }
}).listen(CFG.puerto, CFG.host, () => console.log(`ia-local (Node) en http://${CFG.host}:${CFG.puerto}`))
