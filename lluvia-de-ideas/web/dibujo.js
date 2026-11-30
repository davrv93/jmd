// Lluvia de ideas · dibujos en canvas (originales de JMD Learning). Los usa juego.js y el generador de la imagen social.
'use strict';
(function () {
  const C = {
    navy: '#141a46', azul: '#3d6bff', oro: '#d9a441', oroClaro: '#f4cf73', crema: '#fbf5e6', papel: '#f6eedb',
    notas: ['#ffd966', '#ff9f8a', '#9cc0ff', '#a6deb6'],
    nubes: [['#5f6478', '#4b5063'], ['#a8464e', '#8c3a41']],
  };

  function redondo(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Papel crema con puntos de cuaderno y un brillo dorado arriba (la estrella del logo).
  function fondo(ctx, W, H, u) {
    ctx.fillStyle = C.crema;
    ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W * 0.82, H * 0.04, 0, W * 0.82, H * 0.04, Math.max(W, H) * 0.55);
    g.addColorStop(0, 'rgba(244,207,115,0.30)');
    g.addColorStop(1, 'rgba(244,207,115,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(20,26,70,0.07)';
    const paso = Math.max(18, 26 * u);
    for (let y = paso / 2; y < H; y += paso) {
      for (let x = paso / 2; x < W; x += paso) ctx.fillRect(x, y, 1.6, 1.6);
    }
  }

  function piso(ctx, W, y, u) {
    ctx.fillStyle = C.papel;
    ctx.fillRect(0, y, W, 9999);
    ctx.strokeStyle = 'rgba(20,26,70,0.18)';
    ctx.lineWidth = Math.max(1, 1.5 * u);
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }

  // Nota adhesiva con palabra opcional. El tamaño de letra se ajusta al ancho y se guarda en cache.
  function nota(ctx, x, y, u, color, palabra, rot, cache) {
    const s = 44 * u;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.fillStyle = 'rgba(20,26,70,0.14)';
    ctx.fillRect(-s / 2 + 2.5 * u, -s / 2 + 3.5 * u, s, s);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-s / 2, -s / 2);
    ctx.lineTo(s / 2, -s / 2);
    ctx.lineTo(s / 2, s / 2 - 9 * u);
    ctx.lineTo(s / 2 - 9 * u, s / 2);
    ctx.lineTo(-s / 2, s / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(20,26,70,0.12)';
    ctx.beginPath();
    ctx.moveTo(s / 2, s / 2 - 9 * u);
    ctx.lineTo(s / 2 - 9 * u, s / 2 - 9 * u);
    ctx.lineTo(s / 2 - 9 * u, s / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(-s / 2, -s / 2, s, 6 * u);
    if (palabra) {
      let f = cache && cache.f;
      if (!f) {
        f = 11.5 * u;
        ctx.font = '700 ' + f + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
        const w = ctx.measureText(palabra).width;
        if (w > s - 8 * u) f = f * (s - 8 * u) / w;
        if (cache) cache.f = f;
      }
      ctx.font = '700 ' + f + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      ctx.fillStyle = C.navy;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(palabra, 0, 1 * u);
    } else {
      ctx.strokeStyle = 'rgba(20,26,70,0.45)';
      ctx.lineWidth = 2 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s / 2 + 9 * u, -3 * u);
      ctx.lineTo(s / 2 - 9 * u, -3 * u);
      ctx.moveTo(-s / 2 + 9 * u, 5 * u);
      ctx.lineTo(s / 2 - 16 * u, 5 * u);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Estrella de cuatro puntas como la del logo.
  function estrella(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.closePath();
    ctx.fill();
  }

  // Idea audaz: foco dorado con halo y rayos.
  function foco(ctx, x, y, u, t) {
    const r = 15 * u;
    ctx.save();
    ctx.translate(x, y);
    const g = ctx.createRadialGradient(0, -2 * u, 0, 0, -2 * u, r * 2.6);
    g.addColorStop(0, 'rgba(244,207,115,0.75)');
    g.addColorStop(1, 'rgba(244,207,115,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, -2 * u, r * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(Math.sin(t * 5) * 0.12);
    ctx.strokeStyle = C.oro;
    ctx.lineWidth = 2.4 * u;
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI + (i / 6) * Math.PI;
      const l = r * (1.45 + 0.15 * Math.sin(t * 9 + i));
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r * 1.2, -2 * u + Math.sin(a) * r * 1.2);
      ctx.lineTo(Math.cos(a) * l, -2 * u + Math.sin(a) * l);
      ctx.stroke();
    }
    ctx.fillStyle = C.oroClaro;
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.arc(0, -2 * u, r, Math.PI * 0.8, Math.PI * 2.2);
    ctx.lineTo(r * 0.45, r * 0.95);
    ctx.lineTo(-r * 0.45, r * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = C.navy;
    redondo(ctx, -r * 0.5, r * 0.95, r, r * 0.55, 2 * u);
    ctx.fill();
    ctx.strokeStyle = C.oro;
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.moveTo(-r * 0.35, r * 0.4);
    ctx.lineTo(-r * 0.15, -r * 0.2);
    ctx.lineTo(0, r * 0.25);
    ctx.lineTo(r * 0.15, -r * 0.2);
    ctx.lineTo(r * 0.35, r * 0.4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, -r * 0.55, r * 0.16, r * 0.28, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Potenciador «Sí, y además…»: globo de diálogo azul.
  function globo(ctx, x, y, u, t) {
    const w = 78 * u, h = 34 * u;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 + Math.sin(t * 6) * 0.04, 1 + Math.sin(t * 6) * 0.04);
    ctx.fillStyle = 'rgba(20,26,70,0.18)';
    redondo(ctx, -w / 2 + 2 * u, -h / 2 + 3 * u, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = C.azul;
    redondo(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-w * 0.18, h / 2 - 1);
    ctx.lineTo(-w * 0.3, h / 2 + 9 * u);
    ctx.lineTo(-w * 0.02, h / 2 - 1);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '800 ' + (12.5 * u) + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Sí, y…', 0, 1 * u);
    estrella(ctx, w / 2 - 2 * u, -h / 2 + 2 * u, 7 * u, C.oro);
    ctx.restore();
  }

  // Nube de juicio con su frase.
  function nube(ctx, x, y, u, texto, tono, cache) {
    const h = 40 * u;
    let w = cache && cache.w;
    ctx.font = '700 ' + (11.5 * u) + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
    if (!w) {
      w = ctx.measureText(texto).width + 26 * u;
      if (cache) cache.w = w;
    }
    const [c1, c2] = C.nubes[tono % 2];
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = 'rgba(20,26,70,0.15)';
    redondo(ctx, -w / 2 + 2 * u, -h / 2 + 4 * u, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = c1;
    ctx.beginPath();
    ctx.arc(-w * 0.2, -h * 0.42, h * 0.42, 0, Math.PI * 2);
    ctx.arc(w * 0.1, -h * 0.5, h * 0.55, 0, Math.PI * 2);
    ctx.arc(w * 0.32, -h * 0.3, h * 0.36, 0, Math.PI * 2);
    ctx.fill();
    redondo(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = c2;
    redondo(ctx, -w / 2, h * 0.12, w, h * 0.38, h * 0.19);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(texto, 0, 1 * u);
    ctx.restore();
    return w;
  }

  // Chispa, la mascota: un cuerpo redondo dorado que sostiene el frasco de ideas sobre la cabeza.
  // o: { mirar (-1..1), frasco: [colores], golpe (0..1), parpadeo (bool), t, doble (bool) }
  function chispa(ctx, x, yPiso, u, o) {
    const r = 21 * u, cy = yPiso - r - 3 * u;
    const jw = 70 * u, jh = 46 * u;
    const jb = cy - r - 7 * u; // fondo del frasco
    const jt = jb - jh; // boca del frasco
    const t = o.t || 0;
    ctx.save();
    // sombra
    ctx.fillStyle = 'rgba(20,26,70,0.14)';
    ctx.beginPath();
    ctx.ellipse(x, yPiso, r * 1.2, 4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // pies
    ctx.fillStyle = C.navy;
    ctx.beginPath();
    ctx.ellipse(x - r * 0.45, yPiso - 2 * u, 6 * u, 3.4 * u, 0, 0, Math.PI * 2);
    ctx.ellipse(x + r * 0.45, yPiso - 2 * u, 6 * u, 3.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    // brazos
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 3.4 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.82, cy - 4 * u);
    ctx.quadraticCurveTo(x - jw * 0.62, cy - r, x - jw / 2 + 3 * u, jb - 12 * u);
    ctx.moveTo(x + r * 0.82, cy - 4 * u);
    ctx.quadraticCurveTo(x + jw * 0.62, cy - r, x + jw / 2 - 3 * u, jb - 12 * u);
    ctx.stroke();
    // cuerpo
    const g = ctx.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r);
    g.addColorStop(0, '#ffe39a');
    g.addColorStop(1, C.oro);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 2.2 * u;
    ctx.stroke();
    // cara
    const m = Math.max(-1, Math.min(1, o.mirar || 0)) * 2.4 * u;
    ctx.fillStyle = C.navy;
    if (o.golpe > 0) {
      ctx.lineWidth = 2 * u;
      for (const s of [-1, 1]) {
        const ex = x + s * 7 * u, ey = cy - 3 * u;
        ctx.beginPath();
        ctx.moveTo(ex - 2.6 * u, ey - 2.6 * u);
        ctx.lineTo(ex + 2.6 * u, ey + 2.6 * u);
        ctx.moveTo(ex + 2.6 * u, ey - 2.6 * u);
        ctx.lineTo(ex - 2.6 * u, ey + 2.6 * u);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, cy + 8 * u, 3 * u, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else {
      for (const s of [-1, 1]) {
        const ex = x + s * 7 * u + m, ey = cy - 4 * u;
        if (o.parpadeo) {
          ctx.fillRect(ex - 3 * u, ey, 6 * u, 1.8 * u);
        } else {
          ctx.beginPath();
          ctx.ellipse(ex, ey, 2.8 * u, 3.6 * u, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(ex + 0.9 * u, ey - 1.3 * u, 1 * u, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = C.navy;
        }
      }
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(x + m * 0.5, cy + 3 * u, 5 * u, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,140,110,0.45)';
      ctx.beginPath();
      ctx.arc(x - 12 * u, cy + 3 * u, 3 * u, 0, Math.PI * 2);
      ctx.arc(x + 12 * u, cy + 3 * u, 3 * u, 0, Math.PI * 2);
      ctx.fill();
    }
    // la chispa que flota junto a la cabeza
    estrella(ctx, x + r * 1.05, cy - r * 0.95 + Math.sin(t * 4) * 2 * u, (5 + Math.sin(t * 7) * 1.2) * u, o.doble ? C.azul : C.oro);
    // frasco: vidrio, ideas atrapadas, brillo y boca
    ctx.fillStyle = o.golpe > 0 ? 'rgba(168,70,78,' + (0.25 + 0.35 * o.golpe) + ')' : 'rgba(255,255,255,0.55)';
    redondo(ctx, x - jw / 2, jt, jw, jh, 10 * u);
    ctx.fill();
    const lista = o.frasco || [];
    const q = 8 * u, por = 7, visibles = lista.slice(-por * 4);
    for (let i = 0; i < visibles.length; i++) {
      const fila = Math.floor(i / por), col = i % por;
      ctx.fillStyle = visibles[i];
      ctx.fillRect(x - jw / 2 + 4 * u + col * (q + 0.9 * u), jb - 4 * u - (fila + 1) * (q + 0.9 * u), q, q);
    }
    ctx.strokeStyle = C.navy;
    ctx.lineWidth = 2.4 * u;
    redondo(ctx, x - jw / 2, jt, jw, jh, 10 * u);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.moveTo(x - jw / 2 + 8 * u, jt + 12 * u);
    ctx.lineTo(x - jw / 2 + 8 * u, jb - 10 * u);
    ctx.stroke();
    ctx.fillStyle = o.doble ? C.azul : C.navy;
    redondo(ctx, x - jw / 2 - 4 * u, jt - 5 * u, jw + 8 * u, 9 * u, 4.5 * u);
    ctx.fill();
    ctx.restore();
    return { boca: jt - 5 * u, ancho: jw + 8 * u, alto: yPiso - (jt - 5 * u) };
  }

  window.LLD = { C, fondo, piso, nota, foco, globo, nube, chispa, estrella, redondo };
})();
