// Lluvia de ideas · JMD Learning. Juego original: Chispa atrapa ideas con su frasco y esquiva las nubes de juicio.
'use strict';
(function () {
  const D = window.LLD;
  const URL_JUEGO = 'https://jmd-learn.online/lluvia-de-ideas/';
  const qs = new URLSearchParams(location.search);
  const PRUEBA = qs.get('prueba') === '1';
  const menosMov = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------ almacenamiento (puede fallar en modo privado)
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } },
  };
  function azarHex(n) {
    const b = new Uint8Array(n);
    crypto.getRandomValues(b);
    return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  }
  let jugador = ls.get('lluvia.jugador');
  if (!/^[a-f0-9]{32}$/.test(jugador || '')) { jugador = azarHex(16); ls.set('lluvia.jugador', jugador); }
  let nombre = ls.get('lluvia.nombre') || '';
  let mudo = qs.get('mudo') === '1' || ls.get('lluvia.mudo') === '1';

  function limpiarNombre(s) {
    return String(s || '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g, '')
      .replace(/\s+/g, ' ').trim();
  }
  function largo(s) { return Array.from(s).length; }

  // ------------------------------------------------ sonido (WebAudio, sintetizado; arranca tras un gesto)
  let actx = null;
  function audio() {
    if (mudo) return null;
    if (!actx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tono(f, dur, tipo, vol, f2, retraso) {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime + (retraso || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = tipo || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }
  const sonido = {
    idea(racha) { tono(520 + Math.min(racha, 30) * 18, 0.09, 'triangle', 0.1, 780 + Math.min(racha, 30) * 22); },
    audaz() { [660, 830, 990, 1320].forEach((f, i) => tono(f, 0.12, 'triangle', 0.09, null, i * 0.06)); },
    si() { tono(440, 0.12, 'sine', 0.12, 660); tono(660, 0.16, 'sine', 0.1, 990, 0.1); },
    nube() { tono(180, 0.25, 'square', 0.06, 90); },
    cuenta(ult) { tono(ult ? 880 : 440, ult ? 0.22 : 0.1, 'sine', 0.1); },
    fin() { [523, 659, 784].forEach((f, i) => tono(f, 0.35, 'triangle', 0.07, null, i * 0.08)); },
  };

  // ------------------------------------------------ lienzo
  const lienzo = $('lienzo');
  const ctx = lienzo.getContext('2d', { alpha: false });
  let W = 0, H = 0, u = 1, dpr = 1, yPiso = 0;
  let fondoCache = null;
  function medir() {
    const r = lienzo.getBoundingClientRect();
    W = Math.max(280, Math.round(r.width));
    H = Math.max(360, Math.round(r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    lienzo.width = Math.round(W * dpr);
    lienzo.height = Math.round(H * dpr);
    u = Math.max(0.72, Math.min(1.3, Math.min(W / 440, H / 780)));
    yPiso = H - Math.max(16, 24 * u);
    fondoCache = document.createElement('canvas');
    fondoCache.width = lienzo.width;
    fondoCache.height = lienzo.height;
    const f = fondoCache.getContext('2d');
    f.setTransform(dpr, 0, 0, dpr, 0, 0);
    D.fondo(f, W, H, u);
    D.piso(f, W, yPiso, u);
    chispa.x = Math.max(40 * u, Math.min(W - 40 * u, chispa.x || W / 2));
  }

  // ------------------------------------------------ contenido
  const PALABRAS = ['app', 'cartel', 'taller', 'juego', 'mapa', 'WhatsApp', 'prototipo', 'podcast', 'feria', 'guía',
    'video', 'encuesta', 'club', 'kit', 'boceto', 'mural', 'reto', 'chat', 'concurso', 'tutorial', 'visita', 'canción',
    'cómic', 'radio', 'ruta', 'trueque', 'huerto', 'robot', 'sorteo', 'tienda'];
  const JUICIOS = ['Eso no funciona', 'Muy caro', 'Ya se intentó', 'No es mi área', 'Siempre se hizo así',
    'No hay tiempo', 'Eso es imposible', 'Mejor lo de siempre', 'Nadie lo va a usar'];
  const CITAS = [
    ['«Para tener una buena idea, necesitas muchas.»', 'Linus Pauling, citado por Jeremy Utley'],
    ['«Primero muchas ideas; después eliges.»', 'Regla de la lluvia de ideas'],
    ['«No juzgues mientras ideas.»', 'Regla de la lluvia de ideas'],
    ['«Sí, y además…: construye sobre la idea de otro.»', 'Regla de la lluvia de ideas'],
    ['«La cantidad trae calidad: la idea número 30 suele ser mejor que la primera.»', 'Regla de la lluvia de ideas'],
  ];

  // ------------------------------------------------ estado
  const chispa = { x: 0, objetivo: null, vel: 0, mirar: 0, golpe: 0, parpadeo: 0, frasco: [] };
  let estado = 'inicio'; // inicio | cuenta | jugando | pausa | fin
  let pausadoDesde = null;
  let ronda = 60;
  let partida = null; // {id, secreto}
  let j = null; // datos de la partida en curso
  let items = [], textos = [], particulas = [];
  let sacudida = 0, reloj = 0, piloto = null;
  const teclas = { izq: false, der: false };

  function nuevaPartida() {
    j = {
      t: 0, puntos: 0, ideas: 0, audaces: 0, racha: 0, mejorRacha: 0, vidas: 3, doble: 0,
      proxIdea: 0.6, proxNube: 2.2 + Math.random(), ultAudaz: -99,
      siEn: [0.25 + Math.random() * 0.12, 0.62 + Math.random() * 0.12].map((p) => p * ronda),
      cuenta: 3, cuentaT: 0, fin: null, motivo: null,
    };
    items = [];
    textos = [];
    particulas = [];
    chispa.frasco = [];
    chispa.golpe = 0;
    chispa.x = W / 2;
    chispa.objetivo = null;
  }

  const azar = (a, b) => a + Math.random() * (b - a);
  const mezcla = (a, b, p) => a + (b - a) * Math.max(0, Math.min(1, p));

  function soltar(tipo, demo) {
    const p = j && !demo ? j.t / ronda : 0.1;
    const it = { tipo, y: -30 * u, vy: azar(-25, 70) * u, rot: azar(-0.35, 0.35), vr: azar(-1.2, 1.2), cache: {}, prev: -999, edad: 0 };
    it.g = mezcla(270, 480, p) * u * (demo ? 0.45 : 1);
    if (tipo === 'idea') {
      it.color = D.C.notas[Math.floor(Math.random() * 4)];
      it.palabra = Math.random() < 0.72 ? PALABRAS[Math.floor(Math.random() * PALABRAS.length)] : '';
      it.r = 22 * u;
    } else if (tipo === 'audaz') {
      it.g *= 1.35;
      it.vy = azar(60, 120) * u;
      it.r = 18 * u;
      it.rot = 0;
      it.vr = 0;
    } else if (tipo === 'si') {
      it.g *= 0.8;
      it.r = 30 * u;
      it.rot = 0;
      it.vr = 0;
    } else {
      it.texto = JUICIOS[Math.floor(Math.random() * JUICIOS.length)];
      it.tono = Math.random() < 0.5 ? 0 : 1;
      it.g *= 0.78;
      it.r = 20 * u;
      it.rot = 0;
      it.vr = 0;
      it.fase = Math.random() * 6;
    }
    const margen = (tipo === 'nube' ? 70 : 30) * u;
    it.x = azar(margen, W - margen);
    it.vx = azar(-70, 70) * u;
    items.push(it);
    return it;
  }

  function flotar(x, y, txt, color, grande) {
    const vivos = textos.filter((t) => t.vida > 0.55).length;
    textos.push({ x, y: y - vivos * 24 * u, txt, color: color || D.C.navy, vida: 1, grande: !!grande });
  }
  function chispazo(x, y, colores, n) {
    if (menosMov.matches) n = Math.min(n, 0);
    for (let i = 0; i < n && particulas.length < 140; i++) {
      const a = azar(0, Math.PI * 2), v = azar(80, 260) * u;
      particulas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120 * u, vida: 1, c: colores[i % colores.length], s: azar(3, 6) * u });
    }
  }

  // ------------------------------------------------ bucle
  let ultimo = performance.now();
  function cuadro(ahora) {
    const dt = Math.min(0.05, (ahora - ultimo) / 1000);
    ultimo = ahora;
    reloj += dt;
    if (estado !== 'pausa') actualizar(dt);
    dibujar();
    requestAnimationFrame(cuadro);
  }

  function actualizar(dt) {
    // Chispa sigue al dedo o al teclado
    const meta = chispaMeta();
    if (piloto && estado === 'jugando') chispa.objetivo = objetivoPiloto();
    const antes = chispa.x;
    if (teclas.izq || teclas.der) {
      chispa.objetivo = null;
      const dir = (teclas.der ? 1 : 0) - (teclas.izq ? 1 : 0);
      chispa.vel = mezcla(chispa.vel, dir * Math.max(560, W * 1.25), 1 - Math.exp(-dt * 14));
      chispa.x += chispa.vel * dt;
    } else if (chispa.objetivo != null) {
      chispa.vel = 0;
      chispa.x += (chispa.objetivo - chispa.x) * (1 - Math.exp(-dt * 26));
    } else {
      chispa.vel *= Math.exp(-dt * 12);
      chispa.x += chispa.vel * dt;
    }
    const medio = meta.ancho / 2 + 2;
    chispa.x = Math.max(medio, Math.min(W - medio, chispa.x));
    chispa.golpe = Math.max(0, chispa.golpe - dt * 1.8);
    chispa.parpadeo = (reloj % 3.7) < 0.12;
    sacudida = Math.max(0, sacudida - dt * 3);

    if (estado === 'cuenta') {
      j.cuentaT += dt;
      if (j.cuentaT >= 0.75) {
        j.cuentaT = 0;
        j.cuenta -= 1;
        mostrarCuenta();
        if (j.cuenta < 0) { estado = 'jugando'; $('cuenta').hidden = true; }
      }
    } else if (estado === 'jugando') {
      j.t += dt;
      const p = j.t / ronda;
      j.proxIdea -= dt;
      if (j.proxIdea <= 0) {
        const puedeAudaz = j.t - j.ultAudaz >= 7 && j.t > 4;
        if (puedeAudaz && Math.random() < 0.07) { soltar('audaz'); j.ultAudaz = j.t; } else soltar('idea');
        j.proxIdea = mezcla(0.78, 0.42, p) * azar(0.88, 1.15);
      }
      j.proxNube -= dt;
      if (j.proxNube <= 0) {
        soltar('nube');
        j.proxNube = mezcla(2.5, 1.25, p) * azar(0.8, 1.2);
      }
      if (j.siEn.length && j.t >= j.siEn[0]) { j.siEn.shift(); soltar('si'); }
      if (j.doble > 0) j.doble = Math.max(0, j.doble - dt);
      if (j.t >= ronda) terminar('tiempo');
    } else if (estado === 'inicio' || estado === 'fin') {
      // modo vitrina: caen ideas suaves y Chispa las persigue
      if (!menosMov.matches) {
        j = j || { t: 0 };
        j.demoNext = (j.demoNext || 0) - dt;
        if (j.demoNext <= 0 && items.length < 9) { soltar(Math.random() < 0.08 ? 'audaz' : 'idea', true); j.demoNext = azar(0.7, 1.4); }
        const obj = items.filter((i) => i.tipo !== 'nube').sort((a, b) => b.y - a.y)[0];
        chispa.objetivo = obj ? obj.x : W / 2;
      }
    }

    // ítems
    const boca = meta.boca;
    for (const it of items) {
      it.prev = it.y;
      it.edad += dt;
      it.vy += it.g * dt;
      it.x += it.vx * dt;
      if (it.tipo === 'nube') it.x += Math.sin(it.edad * 2 + it.fase) * 18 * u * dt;
      it.y += it.vy * dt;
      it.rot += it.vr * dt;
      const borde = (it.tipo === 'nube' ? (it.cache.w || 120 * u) / 2 : it.r);
      if (it.x < borde) { it.x = borde; it.vx = Math.abs(it.vx); }
      if (it.x > W - borde) { it.x = W - borde; it.vx = -Math.abs(it.vx); }
      if (!it.fuera && it.prev < boca && it.y >= boca) {
        const dx = Math.abs(it.x - chispa.x);
        const alcance = it.tipo === 'nube' ? meta.ancho / 2 + (it.cache.w || 100 * u) / 2 - 16 * u : meta.ancho / 2 + it.r * 0.35;
        if (dx <= alcance) atrapar(it); else it.fuera = true;
      }
    }
    items = items.filter((it) => !it.atrapada && it.y < H + 80 * u);
    for (const t of textos) { t.vida -= dt * 0.9; if (!menosMov.matches) t.y -= 38 * u * dt; }
    textos = textos.filter((t) => t.vida > 0);
    for (const q of particulas) { q.vida -= dt * 1.6; q.vy += 600 * u * dt; q.x += q.vx * dt; q.y += q.vy * dt; }
    particulas = particulas.filter((q) => q.vida > 0);
    // la mirada de Chispa sigue a la idea más cercana
    const cerca = items.filter((i) => i.tipo !== 'nube' && i.y < boca).sort((a, b) => b.y - a.y)[0];
    chispa.mirar = cerca ? (cerca.x - chispa.x) / (W * 0.25) : (chispa.x - antes) / (dt * 600 || 1);
  }

  function chispaMeta() {
    // misma geometría que LLD.chispa (frasco de 70u + borde)
    const r = 21 * u, cy = yPiso - r - 3 * u, jb = cy - r - 7 * u, jt = jb - 46 * u;
    return { boca: jt - 5 * u, ancho: 78 * u };
  }

  function mult() { return Math.min(5, 1 + Math.floor(j.racha / 5)); }

  function atrapar(it) {
    it.atrapada = true;
    if (estado !== 'jugando') { // vitrina
      if (it.tipo === 'nube' || it.tipo === 'si') return;
      chispa.frasco.push(it.tipo === 'audaz' ? D.C.oro : it.color);
      if (chispa.frasco.length > 28) chispa.frasco.splice(0, 7);
      return;
    }
    const meta = chispaMeta();
    const y = meta.boca - 10 * u;
    if (it.tipo === 'nube') {
      j.vidas -= 1;
      j.racha = 0;
      chispa.golpe = 1;
      if (!menosMov.matches) sacudida = 1;
      flotar(chispa.x, y - 20 * u, 'No juzgues mientras ideas', D.C.nubes[1][0], true);
      sonido.nube();
      vibrar(60);
      actualizarHud(true);
      if (j.vidas <= 0) terminar('vidas');
      return;
    }
    if (it.tipo === 'si') {
      j.doble = 8;
      flotar(chispa.x, y, '¡Sí, y además…! ×2', D.C.azul, true);
      chispazo(chispa.x, y, [D.C.azul, '#ffffff', D.C.oro], 14);
      sonido.si();
      actualizarHud(true);
      return;
    }
    j.racha += 1;
    j.mejorRacha = Math.max(j.mejorRacha, j.racha);
    const m = mult() * (j.doble > 0 ? 2 : 1);
    let pts;
    if (it.tipo === 'audaz') {
      j.audaces += 1;
      pts = 50 * m;
      flotar(chispa.x, y, '¡Idea audaz! +' + pts, '#a5761d', true);
      chispazo(chispa.x, y, [D.C.oro, D.C.oroClaro, '#ffffff'], 18);
      chispa.frasco.push(D.C.oro);
      sonido.audaz();
    } else {
      j.ideas += 1;
      pts = 10 * m;
      flotar(chispa.x + azar(-10, 10) * u, y, '+' + pts, D.C.navy, false);
      chispazo(chispa.x, y, [it.color, D.C.oro], 7);
      chispa.frasco.push(it.color);
      sonido.idea(j.racha);
    }
    if (chispa.frasco.length > 28) chispa.frasco.splice(0, 7);
    j.puntos += pts;
    if (j.racha % 5 === 0 && mult() > 1 && mult() <= 5 && j.racha <= 20) flotar(chispa.x, y - 34 * u, 'Racha ×' + mult(), D.C.azul, true);
    actualizarHud(true);
  }

  function vibrar(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* nada */ } }

  function objetivoPiloto() {
    const meta = chispaMeta();
    const lista = items.filter((i) => !i.fuera && i.y < meta.boca);
    if (piloto === 'nubes') {
      const n = lista.filter((i) => i.tipo === 'nube').sort((a, b) => b.y - a.y)[0];
      return n ? n.x : chispa.x;
    }
    const buenas = lista.filter((i) => i.tipo !== 'nube').sort((a, b) => b.y - a.y);
    const nubes = lista.filter((i) => i.tipo === 'nube' && i.y > meta.boca - 160 * u);
    for (const b of buenas) {
      const choca = nubes.some((n) => Math.abs(n.x - b.x) < (n.cache.w || 110 * u) / 2 + meta.ancho / 2);
      if (!choca) return b.x;
    }
    if (nubes.length) {
      const n = nubes[0];
      return n.x > W / 2 ? meta.ancho : W - meta.ancho;
    }
    return chispa.x;
  }

  // ------------------------------------------------ dibujo
  function dibujar() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (sacudida > 0) ctx.translate(azar(-6, 6) * u * sacudida, azar(-4, 4) * u * sacudida);
    if (fondoCache) ctx.drawImage(fondoCache, 0, 0, W, H);
    const tt = reloj;
    for (const it of items) {
      if (it.tipo === 'idea') D.nota(ctx, it.x, it.y, u, it.color, it.palabra, it.rot, it.cache);
      else if (it.tipo === 'audaz') D.foco(ctx, it.x, it.y, u, tt);
      else if (it.tipo === 'si') D.globo(ctx, it.x, it.y, u, tt);
      else D.nube(ctx, it.x, it.y, u, it.texto, it.tono, it.cache);
    }
    D.chispa(ctx, chispa.x, yPiso, u, { mirar: chispa.mirar, frasco: chispa.frasco, golpe: chispa.golpe, parpadeo: chispa.parpadeo, t: tt, doble: j && j.doble > 0 && estado === 'jugando' });
    for (const q of particulas) {
      ctx.globalAlpha = Math.max(0, q.vida);
      ctx.fillStyle = q.c;
      ctx.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of textos) {
      ctx.globalAlpha = Math.min(1, t.vida * 1.6);
      ctx.font = '800 ' + ((t.grande ? 17 : 15) * u) + 'px ui-rounded, "SF Pro Rounded", system-ui, sans-serif';
      ctx.lineWidth = 4 * u;
      ctx.strokeStyle = 'rgba(251,245,230,0.95)';
      const mitad = ctx.measureText(t.txt).width / 2 + 8;
      const x = Math.max(mitad, Math.min(W - mitad, t.x));
      ctx.strokeText(t.txt, x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.txt, x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------ HUD
  const hud = { puntos: -1, racha: -1, vidas: -1, doble: -1, t: -1 };
  const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5C13 9 15 11 22.5 12 15 13 13 15 12 22.5 11 15 9 13 1.5 12 9 11 11 9 12 1.5Z"/></svg>';
  function actualizarHud(forzar) {
    if (!j) return;
    if (forzar || hud.puntos !== j.puntos) { $('hudPuntos').textContent = j.puntos.toLocaleString('es-PE'); hud.puntos = j.puntos; }
    const m = mult();
    if (forzar || hud.racha !== m) {
      const r = $('hudRacha');
      r.textContent = '×' + m;
      const caja = r.parentNode;
      caja.classList.toggle('alta', m > 1);
      if (hud.racha !== -1 && m > hud.racha && !menosMov.matches) { caja.classList.add('pulso'); setTimeout(() => caja.classList.remove('pulso'), 160); }
      hud.racha = m;
    }
    if (forzar || hud.vidas !== j.vidas) {
      const v = $('hudVidas');
      v.innerHTML = '';
      for (let i = 0; i < 3; i++) {
        v.insertAdjacentHTML('beforeend', ESTRELLA);
        if (i >= j.vidas) v.lastChild.classList.add('perdida');
      }
      v.setAttribute('aria-label', 'Vidas: ' + Math.max(0, j.vidas));
      hud.vidas = j.vidas;
    }
  }
  let hudVivo = false;
  function hudTiempo() {
    if (!j || estado === 'inicio' || $('hud').hidden) { hudVivo = false; return; }
    hudVivo = true;
    const q = Math.max(0, 1 - j.t / ronda);
    const barra = $('hudTiempo');
    barra.style.transform = 'scaleX(' + q.toFixed(4) + ')';
    barra.classList.toggle('poco', q < 0.17);
    const d = $('doble');
    const activo = j.doble > 0 && estado !== 'fin';
    if (d.hidden === activo) d.hidden = !activo;
    if (activo) $('dobleBarra').style.transform = 'scaleX(' + (j.doble / 8).toFixed(3) + ')';
    requestAnimationFrame(hudTiempo);
  }

  function mostrarCuenta() {
    const c = $('cuenta');
    c.hidden = false;
    c.classList.toggle('ya', j.cuenta === 0);
    c.textContent = j.cuenta > 0 ? String(j.cuenta) : '¡Ya!';
    if (j.cuenta >= 0) sonido.cuenta(j.cuenta === 0);
  }

  // ------------------------------------------------ flujo de partida
  async function empezar() {
    audio(); // primer gesto: habilita el audio
    $('inicio').hidden = true;
    $('fin').hidden = true;
    $('hud').hidden = false;
    partida = null;
    nuevaPartida();
    actualizarHud(true);
    estado = 'cuenta';
    j.cuenta = 3;
    j.cuentaT = 0;
    mostrarCuenta();
    if (!hudVivo) hudTiempo();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    try {
      const r = await fetch('api/partidas', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jugador }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'sin partida');
      partida = d;
      if (d.ronda && estado === 'cuenta' && d.ronda !== ronda) { // la ronda la decide el servidor
        ronda = d.ronda;
        j.siEn = [0.25 + Math.random() * 0.12, 0.62 + Math.random() * 0.12].map((p) => p * ronda);
      }
    } catch (e) {
      partida = { error: e.message || 'Sin conexión' };
    }
  }

  function terminar(motivo) {
    if (estado !== 'jugando') return;
    estado = 'fin';
    j.motivo = motivo;
    sonido.fin();
    teclas.izq = teclas.der = false;
    setTimeout(mostrarFin, menosMov.matches ? 150 : 700);
  }

  function mostrarFin() {
    $('hud').hidden = true;
    $('doble').hidden = true;
    items = items.filter((i) => i.tipo !== 'nube');
    $('finTitulo').textContent = j.motivo === 'vidas' ? 'Te ganaron los juicios' : '¡Se acabó el tiempo!';
    $('finPuntos').textContent = j.puntos.toLocaleString('es-PE');
    $('finIdeas').textContent = String(j.ideas + j.audaces);
    $('finRacha').textContent = String(j.mejorRacha);
    $('finPuesto').textContent = '…';
    const cita = CITAS[Math.floor(Math.random() * CITAS.length)];
    const bq = $('finCita');
    bq.textContent = cita[0];
    const ci = document.createElement('cite');
    ci.textContent = cita[1];
    bq.appendChild(ci);
    prepararCompartir();
    estadoFin('Guardando tu puntaje…', '');
    $('fin').hidden = false;
    $('fin').scrollTop = 0;
    $('btnOtra').focus({ preventScroll: true });
    guardar();
  }

  function estadoFin(txt, clase) {
    const e = $('finEstado');
    e.textContent = txt;
    e.className = 'estado' + (clase ? ' ' + clase : '');
  }

  async function guardar() {
    const esperar = async () => { for (let i = 0; i < 40 && !partida; i++) await new Promise((r) => setTimeout(r, 150)); };
    await esperar();
    if (!partida || partida.error) {
      $('finPuesto').textContent = '—';
      estadoFin('No se pudo guardar: ' + ((partida && partida.error) || 'sin conexión') + '.', 'error');
      cargarTabla('tablaFin');
      return;
    }
    try {
      const r = await fetch('api/partidas/fin', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: partida.id, secreto: partida.secreto, jugador, nombre, motivo: j.motivo, puntos: j.puntos, ideas: j.ideas, audaces: j.audaces, combo: j.mejorRacha }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'error');
      $('finPuesto').textContent = '#' + d.puesto;
      $('finPuestoEt').textContent = 'de ' + d.total + ' hoy';
      estadoFin(d.record ? '¡Tu mejor puntaje! Quedó en la tabla.' : 'Guardado. Tu mejor puntaje sigue en la tabla.', d.record ? 'record' : '');
    } catch (e) {
      $('finPuesto').textContent = '—';
      estadoFin('No se pudo guardar: ' + e.message, 'error');
    }
    cargarTabla('tablaFin');
  }

  function pausar() {
    if (estado !== 'jugando' && estado !== 'cuenta') return;
    pausadoDesde = estado;
    estado = 'pausa';
    teclas.izq = teclas.der = false;
    $('pausa').hidden = false;
    $('btnSeguir').focus({ preventScroll: true });
  }
  function seguir() {
    if (estado !== 'pausa') return;
    $('pausa').hidden = true;
    estado = pausadoDesde || 'jugando';
    ultimo = performance.now();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ------------------------------------------------ compartir
  function textoCompartir() {
    const n = j.ideas + j.audaces;
    return 'Atrapé ' + n + (n === 1 ? ' idea' : ' ideas') + ' (' + j.puntos.toLocaleString('es-PE') + ' puntos) en Lluvia de ideas de JMD Learning 💡 ¿Me ganas?';
  }
  function prepararCompartir() {
    const t = textoCompartir();
    const e = encodeURIComponent;
    $('redWhatsapp').href = 'https://wa.me/?text=' + e(t + ' ' + URL_JUEGO);
    $('redFacebook').href = 'https://www.facebook.com/sharer/sharer.php?u=' + e(URL_JUEGO);
    $('redX').href = 'https://x.com/intent/tweet?text=' + e(t) + '&url=' + e(URL_JUEGO);
    $('redLinkedin').href = 'https://www.linkedin.com/sharing/share-offsite/?url=' + e(URL_JUEGO);
    $('btnCompartir').hidden = !navigator.share;
    $('compartirTitulo').hidden = !!navigator.share;
  }
  async function copiar(txt) {
    try {
      await navigator.clipboard.writeText(txt);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = txt;
      ta.setAttribute('readonly', '');
      ta.className = 'fuera-de-vista';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }
  let avisoT = 0;
  function aviso(txt) {
    const a = $('aviso');
    a.textContent = txt;
    a.classList.add('ver');
    clearTimeout(avisoT);
    avisoT = setTimeout(() => a.classList.remove('ver'), 2400);
  }

  // ------------------------------------------------ tabla
  const periodos = { tablaInicio: 'hoy', tablaFin: 'hoy' };
  async function cargarTabla(id) {
    const ol = $(id);
    try {
      const r = await fetch('api/tabla?periodo=' + periodos[id] + '&j=' + jugador, { cache: 'no-store' });
      const d = await r.json();
      ol.textContent = '';
      if (!d.filas || !d.filas.length) {
        const li = document.createElement('li');
        li.className = 'vacio';
        li.textContent = periodos[id] === 'hoy' ? 'Nadie ha jugado hoy todavía. ¡Estrena la tabla!' : 'Todavía no hay puntajes.';
        ol.appendChild(li);
        return;
      }
      let previo = 0;
      for (const f of d.filas) {
        if (f.puesto > previo + 1) { const c = document.createElement('li'); c.className = 'corte'; c.setAttribute('aria-hidden', 'true'); ol.appendChild(c); }
        previo = f.puesto;
        const li = document.createElement('li');
        if (f.yo) li.classList.add('yo');
        if (f.puesto === 1) li.classList.add('top1');
        const p = document.createElement('span'); p.className = 'p'; p.textContent = f.puesto;
        const n = document.createElement('span'); n.className = 'n'; n.textContent = f.nombre; n.title = f.nombre;
        const s = document.createElement('span'); s.className = 's'; s.textContent = f.puntos.toLocaleString('es-PE');
        li.append(p, n, s);
        ol.appendChild(li);
      }
    } catch (e) {
      ol.textContent = '';
      const li = document.createElement('li');
      li.className = 'vacio';
      li.textContent = 'No se pudo cargar la tabla.';
      ol.appendChild(li);
    }
  }
  function pestanas(panel, id) {
    const tabs = Array.from(panel.querySelectorAll('[role="tab"]'));
    const elegir = (b, foco) => {
      for (const x of tabs) { const sel = x === b; x.setAttribute('aria-selected', String(sel)); x.tabIndex = sel ? 0 : -1; }
      periodos[id] = b.dataset.periodo;
      if (foco) b.focus();
      cargarTabla(id);
    };
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => elegir(b));
      b.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); elegir(tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length], true); }
      });
    });
  }

  // ------------------------------------------------ nombre
  function pintarNombre() {
    const valido = largo(nombre) >= 2 && largo(nombre) <= 24;
    $('formNombre').hidden = valido;
    $('yaNombre').hidden = !valido;
    $('nombreActual').textContent = nombre;
  }
  function ayudaNombre(txt, error) {
    const a = $('nombreAyuda');
    a.textContent = txt;
    a.classList.toggle('error', !!error);
  }
  $('formNombre').addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = limpiarNombre($('nombre').value);
    if (largo(v) < 2) { ayudaNombre('Tu nombre necesita al menos 2 letras.', true); $('nombre').focus(); return; }
    if (largo(v) > 24) { ayudaNombre('Tu nombre puede tener hasta 24 caracteres.', true); $('nombre').focus(); return; }
    let final = v;
    try {
      const r = await fetch('api/nombre', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre: v }) });
      const d = await r.json();
      if (r.status === 400) { ayudaNombre(d.error || 'Elige otro nombre.', true); $('nombre').focus(); return; }
      if (r.ok && d.nombre) final = d.nombre;
    } catch (err) { /* sin conexión: el servidor lo revisa al guardar */ }
    nombre = final;
    ls.set('lluvia.nombre', nombre);
    ayudaNombre('Se verá en la tabla pública. De 2 a 24 caracteres.', false);
    pintarNombre();
    empezar();
  });
  $('btnCambiar').addEventListener('click', () => {
    $('nombre').value = nombre;
    $('formNombre').hidden = false;
    $('yaNombre').hidden = true;
    $('nombre').focus();
    $('nombre').select();
  });
  $('btnJugar').addEventListener('click', empezar);
  $('btnOtra').addEventListener('click', empezar);
  $('btnSeguir').addEventListener('click', seguir);
  $('btnPausa').addEventListener('click', pausar);
  function pintarSonido() {
    const b = $('btnSonido');
    b.classList.toggle('mudo', mudo);
    b.setAttribute('aria-label', mudo ? 'Activar sonido' : 'Silenciar sonido');
    b.setAttribute('aria-pressed', String(mudo));
  }
  function alternarSonido() {
    mudo = !mudo;
    ls.set('lluvia.mudo', mudo ? '1' : '0');
    pintarSonido();
    if (!mudo) sonido.idea(0);
  }
  $('btnSonido').addEventListener('click', alternarSonido);
  $('btnCompartir').addEventListener('click', async () => {
    try { await navigator.share({ title: 'Lluvia de ideas · JMD Learning', text: textoCompartir(), url: URL_JUEGO }); } catch (e) { /* canceló */ }
  });
  $('redCopiar').addEventListener('click', async () => {
    const ok = await copiar(textoCompartir() + ' ' + URL_JUEGO);
    aviso(ok ? 'Copiado. Pégalo donde quieras compartirlo.' : 'No se pudo copiar. El enlace es ' + URL_JUEGO);
  });

  // ------------------------------------------------ entrada
  function xDe(e) { return e.clientX - lienzo.getBoundingClientRect().left; }
  let arrastrando = false;
  lienzo.addEventListener('pointerdown', (e) => {
    if (estado !== 'jugando' && estado !== 'cuenta') return;
    arrastrando = true;
    try { lienzo.setPointerCapture(e.pointerId); } catch (err) { /* nada */ }
    chispa.objetivo = xDe(e);
  });
  lienzo.addEventListener('pointermove', (e) => {
    if (estado !== 'jugando' && estado !== 'cuenta') return;
    if (e.pointerType === 'mouse' || arrastrando) chispa.objetivo = xDe(e);
  });
  const soltarDedo = () => { arrastrando = false; };
  lienzo.addEventListener('pointerup', soltarDedo);
  lienzo.addEventListener('pointercancel', soltarDedo);

  window.addEventListener('keydown', (e) => {
    const k = e.key;
    const enJuego = estado === 'jugando' || estado === 'cuenta';
    if (enJuego && (k === 'ArrowLeft' || k === 'a' || k === 'A')) { teclas.izq = true; e.preventDefault(); }
    else if (enJuego && (k === 'ArrowRight' || k === 'd' || k === 'D')) { teclas.der = true; e.preventDefault(); }
    else if (k === 'p' || k === 'P' || k === 'Escape') { if (estado === 'pausa') seguir(); else if (enJuego) pausar(); }
    else if ((k === 'm' || k === 'M') && enJuego) alternarSonido();
    else if (enJuego && k === ' ') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') teclas.izq = false;
    if (k === 'ArrowRight' || k === 'd' || k === 'D') teclas.der = false;
  });
  window.addEventListener('blur', () => { teclas.izq = teclas.der = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pausar(); });
  window.addEventListener('resize', medir);

  // ------------------------------------------------ gancho de pruebas (solo con ?prueba=1)
  if (PRUEBA) {
    window.__lluvia = {
      estado: () => ({ estado, chispaX: chispa.x, t: j && j.t, ronda, puntos: j && j.puntos, ideas: j && j.ideas, audaces: j && j.audaces, vidas: j && j.vidas, racha: j && j.mejorRacha, items: items.length, partida: !!(partida && partida.id) }),
      piloto: (modo) => { piloto = modo || null; },
      jugador: () => jugador,
    };
  }

  // ------------------------------------------------ arranque
  pestanas($('inicio'), 'tablaInicio');
  pestanas($('fin'), 'tablaFin');
  pintarNombre();
  pintarSonido();
  medir();
  if (menosMov.matches) { // vitrina quieta
    j = { t: 0 };
    for (let i = 0; i < 5; i++) { const it = soltar(i === 2 ? 'audaz' : 'idea', true); it.y = azar(0.12, 0.6) * H; it.g = 0; it.vy = 0; it.vx = 0; it.vr = 0; }
  }
  cargarTabla('tablaInicio');
  requestAnimationFrame(cuadro);
})();
