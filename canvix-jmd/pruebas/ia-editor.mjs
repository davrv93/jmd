// Prueba sin ventanas de la IA de imagen EN EL NAVEGADOR dentro del editor de Canvix (rama etapa-ia, :3001).
//   BASE=http://localhost:3001/canvix node pruebas/ia-editor.mjs          (PASOS=fondo,ocr,… para elegir)
// Cada paso deja capturas en pruebas/capturas/ia-*.png y una fila en pruebas/capturas/ia-editor-informe.json.
import { mkdirSync } from 'node:fs'
import { BASE, ORIGEN, lanzar, nuevoInforme, nuevoContexto, crearDiseno, subir, guardar, leerDiseno, elementos, borrarDiseno, guardarInforme } from './lib.mjs'

const DIR = new URL('./capturas/', import.meta.url).pathname
const ENT = new URL('../ia-local/pruebas/entradas/', import.meta.url).pathname
const PRU = new URL('../ia-navegador/pruebas/', import.meta.url).pathname
mkdirSync(DIR, { recursive: true })
const inf = nuevoInforme()
inf.base = BASE
inf.pasos = {}
inf.red = {}
const browser = await lanzar()
const A = await nuevoContexto(browser, inf, 'A')
const p = A.page
p.on('dialog', (d) => { inf.problemas.push(`diálogo nativo ${d.type()}: ${d.message()}`); d.dismiss() })
let fase = 'inicio'
p.on('requestfinished', async (q) => {
  const h = new URL(q.url()).host
  const s = await q.sizes().catch(() => ({ responseBodySize: 0 }))
  const r = (inf.red[fase] ??= {})
  r[h] = r[h] || { n: 0, kb: 0 }
  r[h].n++; r[h].kb += Math.round((s.responseBodySize || 0) / 1024)
})

const fila = (clave, resultado, evidencia, captura) => {
  inf.pasos[clave] = { resultado, evidencia, captura }
  console.log(`[${resultado}] ${clave}: ${evidencia}`)
}
const foto = async (n) => { await p.screenshot({ path: `${DIR}/ia-${n}.png` }); return `pruebas/capturas/ia-${n}.png` }
const popover = () => p.locator('[data-radix-popper-content-wrapper]').last()
const dialogo = () => p.locator('[role="dialog"]').last()
const esperarTexto = (re, ms = 30000) => p.getByText(re).first().waitFor({ timeout: ms }).then(() => true, () => false)

const escenario = `const K = window.Konva; const st = [...K.stages].sort((a, b) => b.width() * b.height() - a.width() * a.height())[0];`
async function clicNodo(tipo, indice = -1, { fx = 0.5, fy = 0.5 } = {}) {
  const pt = await p.evaluate(({ tipo, indice, fx, fy, escenario }) => {
    const st = new Function(escenario + 'return st')()
    const nodos = st.find(tipo).filter((n) => n.isVisible() && (tipo !== 'Image' || n.width() > 30))
    const n = nodos.at(indice)
    if (!n) return null
    const r = n.getClientRect(); const c = st.container().getBoundingClientRect()
    return { x: c.x + r.x + r.width * fx, y: c.y + r.y + r.height * fy }
  }, { tipo, indice, fx, fy, escenario })
  if (!pt) throw new Error(`no hay nodo ${tipo}`)
  await p.mouse.click(pt.x, pt.y)
  await p.waitForTimeout(500)
  return pt
}
/** Imagen Konva: tamaño natural, alfa de la esquina, color del centro (o de un punto relativo). */
const infoImagen = (indice = -1, fx = 0.5, fy = 0.5) => p.evaluate(({ indice, fx, fy, escenario }) => {
  const st = new Function(escenario + 'return st')()
  const n = st.find('Image').filter((n) => n.isVisible() && n.width() > 30).at(indice)
  const im = n?.image()
  if (!im) return null
  const c = document.createElement('canvas'); c.width = im.naturalWidth || im.width; c.height = im.naturalHeight || im.height
  const g = c.getContext('2d'); g.drawImage(im, 0, 0)
  const px = (x, y) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data]
  let transparentes = 0
  const d = g.getImageData(0, 0, c.width, c.height).data
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) transparentes++
  return { w: c.width, h: c.height, esquina: px(2, 2), centro: px(c.width * fx, c.height * fy), transparentes: +(transparentes / (c.width * c.height)).toFixed(3), nodo: { x: n.getParent().x(), y: n.getParent().y(), w: n.width(), h: n.height() } }
}, { indice, fx, fy, escenario })
const nodos = (tipo) => p.evaluate(({ tipo, escenario }) => {
  const st = new Function(escenario + 'return st')()
  return st.find(tipo).filter((n) => n.isVisible()).length
}, { tipo, escenario })

async function deseleccionar() {
  await p.keyboard.press('Escape').catch(() => {})
  const c = await p.evaluate((escenario) => { const st = new Function(escenario + 'return st')(); const r = st.container().getBoundingClientRect(); return { x: r.x + r.width - 12, y: r.y + 12 } }, escenario)
  await p.mouse.click(c.x, c.y)
  await p.waitForTimeout(300)
}
/** Borra todas las imágenes del lienzo (para que cada paso trabaje con la suya). */
async function vaciarLienzo() {
  for (let i = 0; i < 6 && (await nodos('Image')) > 0; i++) {
    await clicNodo('Image').catch(() => {})
    await p.keyboard.press('Delete')
    await p.waitForTimeout(300)
  }
}
const PASOS = process.env.PASOS ? process.env.PASOS.split(',') : null
async function paso(nombre, fn) {
  if (PASOS && !PASOS.includes(nombre)) return
  fase = nombre
  await deseleccionar().catch(() => {})
  await vaciarLienzo().catch(() => {})
  try { await fn() } catch (e) {
    fila(nombre, 'ERROR DE PRUEBA', String(e).slice(0, 300), await foto(`${nombre}-error`).catch(() => ''))
  }
  await p.keyboard.press('Escape').catch(() => {})
  await p.keyboard.press('Escape').catch(() => {})
}
const terceros = (f) => Object.entries(inf.red[f] || {}).filter(([h]) => h !== new URL(ORIGEN).host).map(([h, v]) => `${h} ${v.n} pet. ${(v.kb / 1024).toFixed(1)} MB`)
const delModelo = (f) => Object.entries(inf.red[f] || {}).reduce((a, [, v]) => a + v.kb, 0) / 1024

await crearDiseno(p)
const id = await guardar(p)
inf.designIds.push(id)
inf.aislado = await p.evaluate(() => crossOriginIsolated)

// ═══ E1-A1 · Quitar fondo (u2netp en el navegador) ═══════════════════════
await paso('fondo', async () => {
  await subir(p, `${ENT}/persona-512.png`)
  await clicNodo('Image')
  const antes = await infoImagen()
  await p.locator('[aria-label="Quitar fondo"]').click()
  await p.waitForTimeout(500)
  const motor = popover().getByRole('button', { name: /Este equipo/ })
  if ((await motor.getAttribute('aria-pressed')) !== 'true') await motor.click()
  const t0 = Date.now()
  await popover().getByRole('button', { name: /^Quitar fondo$/ }).click()
  const ok = await esperarTexto(/Fondo quitado/, 120000)
  const ms = Date.now() - t0
  await p.waitForTimeout(800)
  const despues = await infoImagen()
  // 2.ª vez: el modelo sale de la caché del navegador
  fase = 'fondo-2'
  await p.keyboard.press('Meta+z').catch(() => {})
  await p.waitForTimeout(800)
  const deshecho = await infoImagen()
  await clicNodo('Image')
  await p.locator('[aria-label="Quitar fondo"]').click()
  await p.waitForTimeout(400)
  const t1 = Date.now()
  await popover().getByRole('button', { name: /^Quitar fondo$/ }).click()
  // se espera al cambio de la imagen (el aviso de la 1.ª vez puede seguir en pantalla)
  const ok2 = await p.waitForFunction((escenario) => {
    const st = new Function(escenario + 'return st')()
    const im = st.find('Image').filter((n) => n.isVisible() && n.width() > 30).at(-1)?.image()
    if (!im?.complete) return false
    const c = document.createElement('canvas'); c.width = 4; c.height = 4
    const g = c.getContext('2d'); g.drawImage(im, 0, 0)
    return g.getImageData(2, 2, 1, 1).data[3] === 0
  }, escenario, { timeout: 120000, polling: 50 }).then(() => true, () => false)
  const ms2 = Date.now() - t1
  const ter = [...terceros('fondo'), ...terceros('fondo-2')]
  const cumple = ok && ok2 && despues?.esquina[3] === 0 && ms < 3000 && !ter.length
  fila('fondo', cumple ? 'CUMPLE' : 'NO CUMPLE',
    `512 px: 1.ª vez ${(ms / 1000).toFixed(2)} s (con bajada de ${delModelo('fondo').toFixed(1)} MB), 2.ª ${(ms2 / 1000).toFixed(2)} s (red ${delModelo('fondo-2').toFixed(1)} MB). Esquina alfa ${antes?.esquina[3]} → ${despues?.esquina[3]} (Ctrl+Z → ${deshecho?.esquina[3]}), centro ${JSON.stringify(despues?.centro)}, ${despues?.transparentes * 100}% transparente, ${despues?.w}×${despues?.h}. Aislado (hilos): ${inf.aislado}. Peticiones a terceros: ${ter.join('; ') || 'ninguna'} (sin staticimgly.com).`,
    await foto('fondo'))
})

// ═══ E1-A3 · Texto de la imagen → capas de texto (PP-OCRv5 mobile) ══════
const lev = (a, b) => {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t }
  }
  return d[b.length]
}
const norm = (t) => t.replace(/\s+/g, ' ').trim()
for (const cartel of (process.env.CARTELES || 'facil,dificil').split(',')) {
  await paso(`ocr-${cartel}`, async () => {
    const verdad = JSON.parse((await import('node:fs')).readFileSync(`${PRU}/ocr/carteles.json`, 'utf8'))[cartel]
    await subir(p, `${PRU}/ocr/${verdad.archivo}`)
    await clicNodo('Image')
    const im = await infoImagen()
    const textosAntes = await nodos('Text')
    await p.locator('[aria-label="Texto de la imagen"]').click()
    await p.waitForTimeout(400)
    const t0 = Date.now()
    await popover().getByRole('button', { name: /Convertir en capas de texto/ }).click()
    const ok = await esperarTexto(/Texto convertido en capas/, 120000)
    const ms = Date.now() - t0
    const leido = await popover().locator('[data-testid="ocr-texto"]').inputValue().catch(() => '')
    await p.keyboard.press('Escape')
    await p.waitForTimeout(600)
    const capas = (await nodos('Text')) - textosAntes
    const esperado = norm(verdad.lineas.map((l) => l.texto).join(' '))
    const obtenido = norm(leido)
    const acierto = 1 - lev(obtenido, esperado) / esperado.length
    const did = await guardar(p)
    const d = elementos((await leerDiseno(p, did)).json).filter((e) => e.type === 'text')
    const tam = verdad.lineas.map((l) => {
      const e = d.find((x) => norm(x.text) === norm(l.texto))
      return e ? +(e.fontSize / (l.tam * (im.nodo.w / im.w))).toFixed(2) : null
    })
    fila(`ocr-${cartel}`, ok && acierto > 0.9 ? 'CUMPLE' : 'NO CUMPLE',
      `${verdad.archivo}: ${(acierto * 100).toFixed(1)} % de caracteres bien (${lev(obtenido, esperado)} errores en ${esperado.length}); ${capas} capas de texto nuevas en ${(ms / 1000).toFixed(2)} s. Leído: «${obtenido.slice(0, 160)}…». Tamaño de letra estimado / real: ${JSON.stringify(tam)}.`,
      await foto(`ocr-${cartel}`))
  })
}

// ═══ E2-A1 · Borrador mágico (pincel arreglado + MI-GAN) ═══════════════════
const M = await import('../ia-navegador/pruebas/metricas.mjs')
const { leer, escribir } = await import('../ia-navegador/nodo-tarea.mjs')
const { readFileSync } = await import('node:fs')
/** Saca la imagen del nodo Konva (la que se ve en el lienzo) a un archivo PNG. */
async function guardarNodo(ruta) {
  const b64 = await p.evaluate((escenario) => {
    const st = new Function(escenario + 'return st')()
    const im = st.find('Image').filter((n) => n.isVisible() && n.width() > 30).at(-1).image()
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight
    c.getContext('2d').drawImage(im, 0, 0)
    return c.toDataURL('image/png').split(',')[1]
  }, escenario)
  ;(await import('node:fs')).writeFileSync(ruta, Buffer.from(b64, 'base64'))
}
const CASOS_BORRAR = (process.env.CASOS_BORRAR || '1-objeto-en-pasto,2-marca-en-ladrillo,3-transbordador,4-cable-en-cielo,5-cucharita-y-mancha').split(',')
for (const caso of CASOS_BORRAR) {
  await paso(`borrar-${caso}`, async () => {
    const rutaImg = `${PRU}/borrar/entradas/${caso}.png`, rutaMasc = `${PRU}/borrar/entradas/${caso}-mascara.png`
    await subir(p, rutaImg)
    await clicNodo('Image')
    await p.locator('[aria-label="Borrador de pincel"]').click()
    const zona = p.locator('[aria-label="Zona a borrar con el pincel"]')
    await zona.waitFor({ timeout: 15000 })
    // el arreglo: la imagen se dibuja (lienzo ≠ 300×150) y desaparece «Cargando la imagen…»
    await p.waitForFunction(() => { const c = document.querySelector('[role="dialog"] canvas'); return c && !(c.width === 300 && c.height === 150) }, null, { timeout: 20000 })
    const lienzos = await p.evaluate(() => [...document.querySelectorAll('[role="dialog"] canvas')].map((c) => `${c.width}×${c.height}`))
    // un trazo real (activa el botón) en el centro de la máscara y, encima, la máscara exacta del caso
    const mascara = await leer(rutaMasc)
    const caja = M.I.cajaDeMascara(M.hueco(mascara, mascara.width, mascara.height), mascara.width, mascara.height)
    const bb = await zona.boundingBox()
    const cx = bb.x + bb.width * ((caja.x + caja.w / 2) / mascara.width), cy = bb.y + bb.height * ((caja.y + caja.h / 2) / mascara.height)
    await p.mouse.move(cx - 3, cy); await p.mouse.down(); await p.mouse.move(cx + 3, cy, { steps: 3 }); await p.mouse.up()
    await p.evaluate(async (b64) => {
      const c = document.querySelector('[aria-label="Zona a borrar con el pincel"]')
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode()
      const t = document.createElement('canvas'); t.width = c.width; t.height = c.height
      const g = t.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height)
      const d = g.getImageData(0, 0, c.width, c.height)
      for (let i = 0; i < d.data.length; i += 4) { const on = d.data[i] > 127; d.data[i] = 255; d.data[i + 1] = 0; d.data[i + 2] = 128; d.data[i + 3] = on ? 217 : 0 }
      const gc = c.getContext('2d'); gc.clearRect(0, 0, c.width, c.height); gc.putImageData(d, 0, 0)
    }, readFileSync(rutaMasc).toString('base64'))
    const capMascara = await foto(`borrar-${caso}-mascara`)
    const t0 = Date.now()
    await p.getByRole('button', { name: /Borrar lo pintado/ }).click()
    const ok = await p.waitForFunction(() => /\bBorrado\b/.test(document.body.innerText) && !document.querySelector('[role="dialog"]'), null, { timeout: 120000 }).then(() => true, () => false)
    const ms = Date.now() - t0
    await p.waitForTimeout(800)
    const salidaRuta = `${DIR}/ia-borrar-${caso}-resultado.png`
    await guardarNodo(salidaRuta)
    const antes = await leer(rutaImg), despues = await leer(salidaRuta)
    const { width: w, height: h } = antes
    // la máscara del diálogo es la del caso reducida al tamaño de pantalla y vuelta a agrandar: la zona
    // permitida es el hueco de ESA máscara ampliado unos px (como hace la tarea)
    const H = M.hueco(mascara, w, h)
    const Z = M.I.dilatar(H, w, h, Math.max(3, Math.round(Math.max(w, h) / 256)) + 3)
    const fuera = M.cambiadosFuera(antes, despues, Z)
    const cost = M.costura(despues, Z, w, h)
    const costH = M.costura(despues, H, w, h)
    fila(`borrar-${caso}`, ok && fuera / (w * h) < 0.001 && cost.razon < 1.35 ? 'CUMPLE' : 'NO CUMPLE',
      `${w}×${h}: borrado en ${(ms / 1000).toFixed(2)} s; lienzos del diálogo ${lienzos.join(' y ')} (ya no 300×150); costura en el borde de la zona ${cost.razon} (anillo ${cost.anillo} / dentro ${cost.dentro} / fuera ${cost.fuera}), en el borde del trazo ${costH.razon}; píxeles cambiados fuera de la zona: ${fuera}.`,
      [capMascara, await foto(`borrar-${caso}`), salidaRuta.replace(/.*\/pruebas\//, 'pruebas/')].join(' '))
  })
}

// ═══ E2-A2 · Captura mágica (MobileSAM + relleno con MI-GAN) ═══════════════
const CASOS_SAM = JSON.parse(readFileSync(`${PRU}/segmentar/casos/casos.json`, 'utf8'))
const CLIC2 = { astronauta: { x: 828, y: 663 } }   // el casco: un clic solo no lo incluye
/** Máscara mostrada en el diálogo (cian encima de la foto) → 0/1 al tamaño del lienzo del diálogo. */
const mascaraDialogo = () => p.evaluate(() => {
  const c = document.querySelector('[aria-label="Imagen para elegir el objeto"]')
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
  const m = []
  for (let i = 3; i < d.length; i += 4) m.push(d[i] > 70 ? 1 : 0)
  return { w: c.width, h: c.height, m }
})
for (const caso of (process.env.CASOS_SAM || 'logo,astronauta,taza,caballo,estrella').split(',')) {
  await paso(`captura-${caso}`, async () => {
    const k = CASOS_SAM[caso]
    await subir(p, `${PRU}/segmentar/casos/${caso}.png`)
    await clicNodo('Image')
    const imagenesAntes = await nodos('Image')
    await p.locator('[aria-label="Captura mágica"]').click()
    const zona = p.locator('[aria-label="Imagen para elegir el objeto"]')
    await zona.waitFor({ timeout: 15000 })
    const tPrep = Date.now()
    await p.waitForFunction(() => { const c = document.querySelector('[role="dialog"] canvas'); return c && c.width !== 300 }, null, { timeout: 20000 })
    // la IA calcula el embedding al abrir el diálogo («Preparando la IA…»): se espera a que termine
    await p.waitForFunction(() => !document.querySelector('[data-testid="captura-preparando"]'), null, { timeout: 120000, polling: 50 }).catch(() => {})
    const msPrep = Date.now() - tPrep
    await p.waitForTimeout(300)
    const bb = await zona.boundingBox()
    const clicar = async (pt) => {
      const antes = await p.locator('[data-testid="captura-puntaje"]').innerText().catch(() => '')
      const t0 = Date.now()
      await p.mouse.click(bb.x + (pt.x / k.ancho) * bb.width, bb.y + (pt.y / k.alto) * bb.height)
      await p.waitForFunction((antes) => { const e = document.querySelector('[data-testid="captura-puntaje"]'); return e && !document.querySelector('[data-testid="ia-progreso"]') && (e.dataset.n = (Number(e.dataset.n || 0) + 1)) && true }, antes, { timeout: 120000, polling: 50 })
      await p.waitForFunction(() => !document.querySelector('[role="dialog"] .animate-spin'), null, { timeout: 120000, polling: 50 })
      return Date.now() - t0
    }
    const ms1 = await clicar(k.clic)
    await p.waitForTimeout(400)
    const gt0 = await leer(`${PRU}/segmentar/casos/${caso}-gt.png`)
    const iouDe = async () => {
      const md = await mascaraDialogo()
      const g = M.I.redimensionar(gt0, md.w, md.h, 'bilineal')
      const G = new Uint8Array(md.w * md.h); for (let i = 0; i < G.length; i++) G[i] = g.data[i * 4] > 127 && g.data[i * 4 + 3] > 127 ? 1 : 0
      return M.iou(Uint8Array.from(md.m), G)
    }
    const iou1 = await iouDe()
    let iou2 = null, ms2 = null
    if (CLIC2[caso]) { ms2 = await clicar(CLIC2[caso]); await p.waitForTimeout(400); iou2 = await iouDe() }
    const confianza = await p.locator('[data-testid="captura-puntaje"]').innerText().catch(() => '')
    const capSel = await foto(`captura-${caso}-seleccion`)
    const t0 = Date.now()
    await p.getByRole('button', { name: /Separar como capa/ }).click()
    const ok = await esperarTexto(/Objeto separado/, 120000)
    const msSep = Date.now() - t0
    await p.waitForTimeout(800)
    const imagenesDespues = await nodos('Image')
    const iouFinal = iou2 ?? iou1
    fila(`captura-${caso}`, ok && iouFinal > 0.85 && imagenesDespues === imagenesAntes + 1 ? 'CUMPLE' : 'NO CUMPLE',
      `IoU ${iou1.toFixed(3)} con 1 clic${iou2 != null ? `, ${iou2.toFixed(3)} con 2 clics` : ''} (máscara del diálogo frente a la verdad); preparación al abrir ${(msPrep / 1000).toFixed(2)} s (codificador${caso === 'logo' ? ' + bajada' : ''}), 1.er clic ${(ms1 / 1000).toFixed(2)} s (solo decodificador)${ms2 != null ? `, 2.º clic ${(ms2 / 1000).toFixed(2)} s (solo decodificador)` : ''}; ${confianza}; «Separar como capa» + relleno ${(msSep / 1000).toFixed(2)} s → ${imagenesDespues - imagenesAntes} capa nueva.`,
      [capSel, await foto(`captura-${caso}`)].join(' '))
  })
}

// ═══ E2-A3 · Expansión mágica (MI-GAN por ventanas) ════════════════════════
const CASOS_EXP = { 'E1-arena': 'Más espacio', 'E2-pasto': 'Cuadrada 1:1', 'E4-cielo-grande': 'Horizontal 16:9', 'E3-madera-foto': 'Más espacio' }
for (const caso of (process.env.CASOS_EXP || Object.keys(CASOS_EXP).join(',')).split(',')) {
  await paso(`expandir-${caso}`, async () => {
    const ruta = `${PRU}/borrar/entradas/${caso}.png`
    await subir(p, ruta)
    await clicNodo('Image')
    const antes = await infoImagen()
    await p.locator('[aria-label="Expandir imagen"]').click()
    await dialogo().getByRole('button', { name: CASOS_EXP[caso] }).click()
    await p.waitForTimeout(500)
    const t0 = Date.now()
    await dialogo().getByRole('button', { name: /^Expandir$/ }).click()
    const ok = await esperarTexto(/Imagen expandida/, 180000)
    const ms = Date.now() - t0
    await p.waitForTimeout(800)
    const despues = await infoImagen()
    const salidaRuta = `${DIR}/ia-expandir-${caso}-resultado.png`
    await guardarNodo(salidaRuta)
    const orig = await leer(ruta), res = await leer(salidaRuta)
    // dónde quedó la original dentro del resultado (centrada) y a qué escala
    const k = (despues.nodo.w / despues.w) / (antes.nodo.w / antes.w)   // px del resultado por px original
    const ow = Math.round(orig.width / k), oh = Math.round(orig.height / k)
    const ox = Math.round((res.width - ow) / 2), oy = Math.round((res.height - oh) / 2)
    const K = new Uint8Array(res.width * res.height)
    for (let y = oy; y < oy + oh; y++) for (let x = ox; x < ox + ow; x++) K[y * res.width + x] = 1
    const nuevo = K.map((v) => (v ? 0 : 1))
    const c = M.costura(res, nuevo, res.width, res.height)
    // ¿la foto quedó en su sitio en el diseño? (esquina de la original antes y después, en el lienzo)
    const fx = despues.nodo.w / despues.w
    const desvio = Math.hypot(despues.nodo.x + ox * fx - antes.nodo.x, despues.nodo.y + oy * fx - antes.nodo.y)
    fila(`expandir-${caso}`, ok && c.razon < 1.35 && desvio < 2 ? 'CUMPLE' : 'NO CUMPLE',
      `${antes.w}×${antes.h} → ${despues.w}×${despues.h} («${CASOS_EXP[caso]}») en ${(ms / 1000).toFixed(2)} s; costura en el borde de la original ${c.razon} (anillo ${c.anillo} / nuevo ${c.dentro} / original ${c.fuera}); la foto sigue en su sitio en el diseño (desvío ${desvio.toFixed(1)} px).`,
      [await foto(`expandir-${caso}`), salidaRuta.replace(/.*\/pruebas\//, 'pruebas/')].join(' '))
  })
}

// ═══ E2-A4 · Mejorar calidad (Real-ESRGAN compacto por mosaicos) ══════════
/** Varianza del laplaciano (nitidez) y PSNR frente a una referencia del mismo tamaño. */
function nitidez(img) {
  const L = M.luminancia(img), w = img.width, h = img.height
  let s = 0, s2 = 0, n = 0
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const v = L[(y - 1) * w + x] + L[(y + 1) * w + x] + L[y * w + x - 1] + L[y * w + x + 1] - 4 * L[y * w + x]
    s += v; s2 += v * v; n++
  }
  return s2 / n - (s / n) ** 2
}
function psnr(a, b) { let e = 0; for (let i = 0; i < a.data.length; i += 4) for (let c = 0; c < 3; c++) { const d = a.data[i + c] - b.data[i + c]; e += d * d } return 10 * Math.log10(255 * 255 / (e / (a.width * a.height * 3))) }
// calidad: la astronauta de 512 px es la foto NATIVA (las de 1024 son agrandadas): se reduce y se vuelve a
// agrandar y se compara con ella. «x2-tiempo» mide el ×2 de una imagen de 512 px (criterio del plan).
for (const [nombre, lado, factor, original] of [['x2', 256, 2, 'persona-512'], ['x4', 128, 4, 'persona-512'], ['x2-tiempo', 512, 2, 'persona-1024']]) {
  await paso(`mejorar-${nombre}`, async () => {
    const verdad = await leer(`${ENT}/${original}.png`)
    const entrada = M.I.redimensionar(verdad, lado, lado, 'lanczos3')
    const rutaEnt = `${DIR}/ia-mejorar-entrada-${lado}.png`
    await escribir(entrada, rutaEnt)
    await subir(p, rutaEnt)
    await clicNodo('Image')
    await p.locator('[aria-label="Mejorar calidad"]').click()
    await p.waitForTimeout(400)
    const motor = popover().getByRole('button', { name: /Este equipo/ })
    if ((await motor.getAttribute('aria-pressed')) !== 'true') await motor.click()
    await popover().getByRole('button', { name: /IA \(más nítida\)/ }).click()
    await popover().getByRole('button', { name: new RegExp(`^${factor}×`) }).click()
    const t0 = Date.now()
    await popover().getByRole('button', { name: /^Agrandar a/ }).click()
    const ok = await esperarTexto(new RegExp(`Mejorada ×${factor}`), 180000)
    const ms = Date.now() - t0
    await p.waitForTimeout(800)
    const salidaRuta = `${DIR}/ia-mejorar-${nombre}-resultado.png`
    await guardarNodo(salidaRuta)
    const ia = await leer(salidaRuta)
    const lz = M.I.redimensionar(entrada, verdad.width, verdad.height, 'lanczos3')
    const nV = nitidez(verdad), nIA = nitidez(ia), nLz = nitidez(lz)
    // recorte de la cara (antes | Lanczos | IA | original) para verlo
    const z = verdad.width / 1024
    const cara = (im) => M.I.redimensionar(M.I.recortar(im, Math.round(380 * z), Math.round(120 * z), Math.round(300 * z), Math.round(300 * z)), 300, 300, 'bilineal')
    const tira = M.I.crear(4 * 300 + 3 * 8, 300, [255, 255, 255, 255])
    ;[M.I.redimensionar(entrada, verdad.width, verdad.height, 'bilineal'), lz, ia, verdad].forEach((im, i) => M.I.pegar(tira, cara(im), i * 308, 0))
    await escribir(tira, `${DIR}/ia-mejorar-${nombre}-comparacion.png`)
    fila(`mejorar-${nombre}`, ok && ia.width === verdad.width && nIA > 2 * nLz ? 'CUMPLE' : 'NO CUMPLE',
      `${lado}→${ia.width} px en ${(ms / 1000).toFixed(2)} s (incluye la 1.ª bajada si toca). Nitidez (varianza del laplaciano, relativa a ${original}): IA ${(nIA / nV).toFixed(2)} frente a Lanczos ${(nLz / nV).toFixed(2)}; PSNR frente al original: IA ${psnr(ia, verdad).toFixed(1)} dB, Lanczos ${psnr(lz, verdad).toFixed(1)} dB.`,
      [await foto(`mejorar-${nombre}`), `pruebas/capturas/ia-mejorar-${nombre}-comparacion.png`].join(' '))
  })
}

await guardar(p).catch(() => {})
if (!process.env.CONSERVAR) for (const d of inf.designIds) await borrarDiseno(p, d).catch(() => {})
guardarInforme(DIR, 'ia-editor-informe.json', inf)
inf.problemas = inf.problemas.filter((x) => !/HTTP 404 GET .*\/api\/designs\/|status of 404/.test(x))   // la comprobación final del borrado da 404 a propósito
guardarInforme(DIR, 'ia-editor-informe.json', inf)
console.log(`problemas: ${inf.problemas.length}`, inf.problemas.slice(0, 8))
await browser.close()
