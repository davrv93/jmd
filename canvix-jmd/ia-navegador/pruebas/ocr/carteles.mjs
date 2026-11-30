// Genera los carteles de prueba del OCR (E1-A3) en español, con su texto verdadero.
//   node ia-navegador/pruebas/ocr/carteles.mjs   → cartel-*.png + carteles.json (líneas verdaderas, tamaño de letra)
// Fuentes del sistema de macOS (Helvetica, Arial, Georgia, Verdana) vía SVG + sharp (librsvg).
import { sharp } from '../../nodo-tarea.mjs'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const AQUI = fileURLToPath(new URL('.', import.meta.url))
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const CARTELES = [
  {
    nombre: 'facil', ancho: 1080, alto: 1350,
    fondo: '<linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3d6"/><stop offset="1" stop-color="#ffd6a5"/></linearGradient>',
    relleno: 'url(#g)', giro: 0,
    lineas: [
      { t: 'GRAN FERIA', x: 540, y: 190, tam: 120, fuente: 'Helvetica', peso: 'bold', color: '#c1121f', ancla: 'middle' },
      { t: 'de Educación y Tecnología', x: 540, y: 290, tam: 60, fuente: 'Helvetica', peso: 'bold', color: '#003049', ancla: 'middle' },
      { t: '¿Quieres aprender diseño?', x: 540, y: 470, tam: 56, fuente: 'Arial', peso: 'normal', color: '#1b1f24', ancla: 'middle' },
      { t: '¡Inscríbete hoy mismo!', x: 540, y: 560, tam: 56, fuente: 'Arial', peso: 'bold', color: '#1b1f24', ancla: 'middle' },
      { t: 'Sábado 12 de diciembre, 7:00 p. m.', x: 540, y: 740, tam: 44, fuente: 'Arial', peso: 'normal', color: '#3d405b', ancla: 'middle' },
      { t: 'Auditorio Peñalosa, Jesús María', x: 540, y: 810, tam: 44, fuente: 'Arial', peso: 'normal', color: '#3d405b', ancla: 'middle' },
      { t: 'Entrada: S/ 49,90', x: 540, y: 1010, tam: 84, fuente: 'Helvetica', peso: 'bold', color: '#c1121f', ancla: 'middle' },
      { t: 'Cupos limitados · jmd-learn.online', x: 540, y: 1220, tam: 36, fuente: 'Arial', peso: 'normal', color: '#003049', ancla: 'middle' },
    ],
  },
  {
    nombre: 'oscuro', ancho: 1080, alto: 1350,
    fondo: '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b132b"/><stop offset="1" stop-color="#3a0ca3"/></linearGradient>',
    relleno: 'url(#g)', giro: 0,
    lineas: [
      { t: 'Taller de Fotografía', x: 80, y: 170, tam: 88, fuente: 'Georgia', peso: 'bold', color: '#ffd60a', ancla: 'start' },
      { t: 'Composición, luz y edición', x: 80, y: 260, tam: 48, fuente: 'Georgia', peso: 'normal', color: '#ffffff', ancla: 'start' },
      { t: 'Aprenderás a usar tu cámara o tu celular', x: 80, y: 420, tam: 34, fuente: 'Verdana', peso: 'normal', color: '#e0e1dd', ancla: 'start' },
      { t: 'para tomar fotos únicas de tu ciudad.', x: 80, y: 470, tam: 34, fuente: 'Verdana', peso: 'normal', color: '#e0e1dd', ancla: 'start' },
      { t: 'Incluye guía en PDF y certificado digital.', x: 80, y: 560, tam: 28, fuente: 'Verdana', peso: 'normal', color: '#adb5bd', ancla: 'start' },
      { t: 'Inicio: lunes 7 de enero de 2027', x: 80, y: 720, tam: 40, fuente: 'Arial', peso: 'bold', color: '#4cc9f0', ancla: 'start' },
      { t: 'Horario: 7:30 p. m. a 9:00 p. m.', x: 80, y: 780, tam: 40, fuente: 'Arial', peso: 'normal', color: '#4cc9f0', ancla: 'start' },
      { t: 'Inversión: S/ 120,00 (antes S/ 180)', x: 80, y: 900, tam: 44, fuente: 'Arial', peso: 'bold', color: '#ffffff', ancla: 'start' },
      { t: 'Escríbenos al 987 654 321', x: 80, y: 1100, tam: 30, fuente: 'Verdana', peso: 'normal', color: '#ffffff', ancla: 'start' },
      { t: 'Niños y niñas desde los 12 años, acompañados.', x: 80, y: 1150, tam: 24, fuente: 'Verdana', peso: 'normal', color: '#ced4da', ancla: 'start' },
    ],
  },
  {
    nombre: 'dificil', ancho: 1080, alto: 1350,
    fondo: '<radialGradient id="g" cx="0.3" cy="0.3" r="0.9"><stop offset="0" stop-color="#90e0ef"/><stop offset="0.6" stop-color="#0077b6"/><stop offset="1" stop-color="#03045e"/></radialGradient>',
    relleno: 'url(#g)', giro: -3,
    extra: '<circle cx="900" cy="200" r="140" fill="#ffb703" opacity="0.85"/><rect x="0" y="1180" width="1080" height="170" fill="#023047" opacity="0.8"/>',
    lineas: [
      { t: 'Campeonato Interescolar', x: 90, y: 200, tam: 64, fuente: 'Helvetica', peso: 'bold', color: '#ffffff', ancla: 'start' },
      { t: 'de Ajedrez Rápido 2026', x: 90, y: 280, tam: 64, fuente: 'Helvetica', peso: 'bold', color: '#ffffff', ancla: 'start' },
      { t: 'Categorías: sub-10, sub-14 y libre', x: 90, y: 420, tam: 30, fuente: 'Arial', peso: 'normal', color: '#03045e', ancla: 'start' },
      { t: 'Premios en efectivo y medallas para los tres primeros.', x: 90, y: 470, tam: 26, fuente: 'Arial', peso: 'normal', color: '#03045e', ancla: 'start' },
      { t: 'Árbitros certificados por la Federación Peruana.', x: 90, y: 515, tam: 24, fuente: 'Arial', peso: 'normal', color: '#023047', ancla: 'start' },
      { t: 'Lugar: Colegio San José, Av. Brasil 1234', x: 90, y: 700, tam: 32, fuente: 'Verdana', peso: 'bold', color: '#ffffff', ancla: 'start' },
      { t: 'Domingo 20 de diciembre · 9:00 a. m.', x: 90, y: 760, tam: 32, fuente: 'Verdana', peso: 'normal', color: '#caf0f8', ancla: 'start' },
      { t: 'Inscripción: S/ 15,50 por jugador', x: 90, y: 880, tam: 40, fuente: 'Helvetica', peso: 'bold', color: '#ffb703', ancla: 'start' },
      { t: '¿Dudas? Pregunta por Begoña o Íñigo', x: 90, y: 1260, tam: 28, fuente: 'Arial', peso: 'normal', color: '#ffffff', ancla: 'start' },
      { t: 'Organiza: Asociación Peñarol · Auspicia: Librería Ñandú', x: 90, y: 1305, tam: 22, fuente: 'Arial', peso: 'normal', color: '#8ecae6', ancla: 'start' },
    ],
  },
]

const salida = {}
for (const c of CARTELES) {
  const textos = c.lineas.map((l) =>
    `<text x="${l.x}" y="${l.y}" font-family="${l.fuente}" font-weight="${l.peso}" font-size="${l.tam}" fill="${l.color}" text-anchor="${l.ancla}">${esc(l.t)}</text>`).join('\n')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${c.ancho}" height="${c.alto}">
<defs>${c.fondo}</defs><rect width="100%" height="100%" fill="${c.relleno}"/>${c.extra || ''}
<g transform="rotate(${c.giro} ${c.ancho / 2} ${c.alto / 2})">${textos}</g></svg>`
  await sharp(Buffer.from(svg)).png().toFile(`${AQUI}/cartel-${c.nombre}.png`)
  salida[c.nombre] = { archivo: `cartel-${c.nombre}.png`, giro: c.giro, lineas: c.lineas.map((l) => ({ texto: l.t, tam: l.tam, color: l.color })) }
}
writeFileSync(`${AQUI}/carteles.json`, JSON.stringify(salida, null, 1))
console.log(Object.keys(salida).map((k) => `${k}: ${salida[k].lineas.length} líneas`).join(' · '))
