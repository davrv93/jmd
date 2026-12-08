'use strict';
// Bocetos hechos con p5 (modo instancia): el papel del fondo y el lápiz que dibuja mientras la laptop genera.
// Sin p5 (o con «reducir movimiento») todo sigue funcionando: el fondo queda liso y el hueco muestra un texto.
window.Bocetos = (() => {
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#000';
  const hay = typeof window.p5 === 'function';

  // Trazo tembloroso: una línea de lápiz entre dos puntos.
  function linea(p, x1, y1, x2, y2, temblor = 1.2) {
    const n = Math.max(2, Math.floor(p.dist(x1, y1, x2, y2) / 6));
    p.beginShape();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      p.vertex(p.lerp(x1, x2, t) + p.random(-temblor, temblor), p.lerp(y1, y2, t) + p.random(-temblor, temblor));
    }
    p.endShape();
  }

  // Garabatos de margen: espiral, estrella, nube, rayado, flecha, ojo.
  const garabatos = {
    espiral(p, x, y, s) { p.beginShape(); for (let a = 0; a < p.TWO_PI * 2.6; a += 0.25) { const r = s * 0.06 * a; p.vertex(x + Math.cos(a) * r, y + Math.sin(a) * r); } p.endShape(); },
    estrella(p, x, y, s) { p.beginShape(); for (let i = 0; i <= 10; i++) { const r = i % 2 ? s * 0.22 : s * 0.5; const a = -p.HALF_PI + i * p.PI / 5; p.vertex(x + Math.cos(a) * r + p.random(-1, 1), y + Math.sin(a) * r + p.random(-1, 1)); } p.endShape(); },
    nube(p, x, y, s) { p.noFill(); for (let i = 0; i < 4; i++) p.arc(x - s * 0.3 + i * s * 0.2, y + (i % 2 ? -s * 0.06 : 0), s * 0.32, s * 0.3, p.PI, p.TWO_PI); linea(p, x - s * 0.46, y, x + s * 0.46, y + 2); },
    rayado(p, x, y, s) { for (let i = 0; i < 7; i++) linea(p, x + i * s * 0.08, y + s * 0.3, x + i * s * 0.08 + s * 0.25, y - s * 0.25, 0.8); },
    flecha(p, x, y, s) { p.noFill(); p.bezier(x, y, x + s * 0.3, y - s * 0.4, x + s * 0.6, y + s * 0.2, x + s * 0.8, y - s * 0.1); linea(p, x + s * 0.8, y - s * 0.1, x + s * 0.64, y - s * 0.2); linea(p, x + s * 0.8, y - s * 0.1, x + s * 0.68, y + s * 0.05); },
    ojo(p, x, y, s) { p.noFill(); p.arc(x, y + s * 0.15, s * 0.8, s * 0.5, p.PI + 0.3, p.TWO_PI - 0.3); p.arc(x, y - s * 0.15, s * 0.8, s * 0.5, 0.3, p.PI - 0.3); p.circle(x, y, s * 0.18); },
  };

  function papel() {
    if (!hay) return;
    new window.p5((p) => {
      function pintar() {
        p.randomSeed(7);
        p.clear();
        const tinta = p.color(css('--tinta'));
        // grano del papel
        p.noStroke();
        for (let i = 0; i < (p.width * p.height) / 900; i++) {
          tinta.setAlpha(p.random(6, 16)); p.fill(tinta); p.circle(p.random(p.width), p.random(p.height), p.random(0.6, 1.6));
        }
        // garabatos en los márgenes, muy tenues
        p.noFill(); p.strokeWeight(1.4);
        const nombres = Object.keys(garabatos);
        const n = Math.round(p.width / 160);
        for (let i = 0; i < n; i++) {
          const izq = i % 2 === 0;
          const x = izq ? p.random(14, Math.min(120, p.width * 0.1)) : p.width - p.random(14, Math.min(120, p.width * 0.1));
          const y = p.random(60, p.height - 40);
          tinta.setAlpha(p.random(28, 48)); p.stroke(tinta);
          garabatos[nombres[i % nombres.length]](p, x, y, p.random(36, 62));
        }
      }
      p.setup = () => {
        const c = p.createCanvas(window.innerWidth, window.innerHeight);
        c.id('papel'); c.attribute('aria-hidden', 'true');
        p.pixelDensity(1); p.noLoop(); pintar();
      };
      let espera;
      p.windowResized = () => { clearTimeout(espera); espera = setTimeout(() => { p.resizeCanvas(window.innerWidth, window.innerHeight); pintar(); }, 200); };
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => pintar());
    });
  }

  // Lápiz que boceta una silueta mientras la imagen se genera. Devuelve { quitar() }.
  function lapiz(contenedor) {
    if (!hay) return { quitar() {} };
    const inst = new window.p5((p) => {
      let trazos = [], i = 0, alfa = 255;
      function plan() {
        const w = p.width, h = p.height, cx = w / 2;
        const t = [];
        const cabeza = Math.min(w, h) * 0.17;
        // contorno de cabeza y cuerpo (líneas de construcción), luego rayado
        for (let a = 0; a <= p.TWO_PI + 0.3; a += 0.35) t.push([cx + Math.cos(a) * cabeza, h * 0.3 + Math.sin(a) * cabeza * 1.05]);
        t.push(null);
        const hombro = h * 0.3 + cabeza * 1.2;
        [[cx - cabeza * 1.3, hombro, cx - cabeza * 1.05, h * 0.86], [cx + cabeza * 1.3, hombro, cx + cabeza * 1.05, h * 0.86]].forEach(([a, b, c, d]) => { t.push([a, b], [c, d], null); });
        t.push([cx - cabeza * 1.3, hombro], [cx + cabeza * 1.3, hombro], null);
        t.push([cx - cabeza * 1.05, h * 0.86], [cx + cabeza * 1.05, h * 0.86], null);
        for (let y = hombro + 8; y < h * 0.84; y += 7) { t.push([cx - cabeza * 1.15, y + 6], [cx + cabeza * 1.15, y - 6], null); }
        return t;
      }
      p.setup = () => {
        const r = contenedor.getBoundingClientRect();
        p.createCanvas(Math.max(60, r.width), Math.max(60, r.height)).parent(contenedor);
        p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
        p.frameRate(24); p.noFill(); trazos = plan();
        if (quieto) { p.noLoop(); i = trazos.length; dibujar(); }
      };
      function dibujar() {
        p.clear();
        const tinta = p.color(css('--tinta')); tinta.setAlpha(alfa * 0.75); p.stroke(tinta); p.strokeWeight(1.3);
        p.randomSeed(3);
        let prev = null;
        for (let k = 0; k < Math.min(i, trazos.length); k++) {
          const pt = trazos[k];
          if (pt && prev) linea(p, prev[0], prev[1], pt[0], pt[1], 0.9);
          prev = pt;
        }
        const pt = trazos[Math.min(i, trazos.length - 1)];
        if (pt && !quieto) { // la punta del lápiz
          const acento = p.color(css('--acento')); p.stroke(acento); p.strokeWeight(3); p.line(pt[0], pt[1], pt[0] + 14, pt[1] - 14);
        }
      }
      p.draw = () => {
        if (i < trazos.length) i += 0.6; else { alfa -= 6; if (alfa <= 0) { i = 0; alfa = 255; } }
        dibujar();
      };
    });
    return { quitar() { inst.remove(); } };
  }

  return { papel, lapiz, quieto };
})();
