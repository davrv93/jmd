// La carta 10: mesa de cartas boca abajo que se voltean todas juntas.
// Las posiciones van con letras (A, B, C…) para no confundirlas con el número que sale al voltear.
(() => {
  'use strict';
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123';
  const $ = (id) => document.getElementById(id);
  const mesa = $('mesa'), pips = $('pips'), contador = $('contador'), aviso = $('aviso');
  const hoja = $('hoja'), velo = $('velo'), error = $('error');
  const quieto = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let estado = null;       // último /api/estado
  let puestos = [];        // [{boton, duenio}]
  let elegida = 0;         // carta que se está por elegir en la hoja
  let volteando = false;   // ya empezó la animación de esta ronda
  let rondaVista = 0;

  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { return null; } };
  const miCarta = () => estado ? Number(guardado('cartas_mia_r' + estado.ronda)) || 0 : 0;
  const datos = () => { try { return JSON.parse(guardado('cartas_datos') || '{}'); } catch (_) { return {}; } };
  const letra = (n) => LETRAS[n - 1] || String(n);

  function el(tag, clase, texto) {
    const e = document.createElement(tag);
    if (clase) e.className = clase;
    if (texto != null) e.textContent = texto;
    return e;
  }

  function armarMesa(total) {
    mesa.textContent = ''; pips.textContent = ''; puestos = [];
    for (let i = 1; i <= total; i++) {
      const puesto = el('div', 'puesto');
      const boton = el('button', 'carta libre'); boton.type = 'button'; boton.dataset.carta = i;
      const giro = el('span', 'giro');
      const dorso = el('span', 'dorso'); dorso.append(el('span', 'letra', letra(i)));
      const cara = el('span', 'cara');
      giro.append(dorso, cara); boton.append(giro);
      const duenio = el('span', 'duenio');
      puesto.append(boton, duenio); mesa.append(puesto);
      puestos.push({ boton, duenio, cara });
      pips.append(el('i'));
    }
  }

  function pintar() {
    const e = estado, mia = miCarta();
    if (puestos.length !== e.total) armarMesa(e.total);
    const faltan = e.total - e.elegidas;
    e.cartas.forEach((c, i) => {
      const { boton, duenio } = puestos[i];
      const tomada = !!c.nombre, esMia = mia === c.carta;
      boton.classList.toggle('libre', !tomada && !e.revelado && !mia);
      boton.classList.toggle('tomada', tomada && !esMia);
      boton.classList.toggle('mia', esMia);
      boton.disabled = tomada || e.revelado || !!mia;
      const quien = esMia ? 'Tú' : tomada ? c.nombre : (e.revelado ? 'nadie' : (mia ? '' : 'libre'));
      duenio.textContent = quien;
      duenio.className = 'duenio' + (esMia ? ' mia' : (!tomada && !e.revelado && !mia ? ' libre' : ''));
      boton.setAttribute('aria-label', `Carta ${letra(c.carta)}, ${esMia ? 'es la tuya' : tomada ? 'la eligió ' + c.nombre : 'libre'}`);
    });
    [...pips.children].forEach((p, i) => p.classList.toggle('lleno', i < e.elegidas));
    $('huella').textContent = e.huella;

    if (e.revelado) {
      contador.innerHTML = '';
      contador.append(el('b', '', `${e.elegidas} de ${e.total}`), ' cartas elegidas · volteadas');
      if (!volteando) voltear();
      return;
    }
    contador.innerHTML = '';
    if (faltan === e.total) contador.append('Nadie ha elegido todavía. ', el('b', '', 'Toca una carta.'));
    else contador.append(el('b', '', `${e.elegidas} de ${e.total}`), ` cartas elegidas · falta${faltan === 1 ? '' : 'n'} ${faltan}`);

    if (mia) {
      mostrarAviso('', `Elegiste la carta ${letra(mia)}`, [
        faltan === 1 ? 'Falta una sola carta. Cuando alguien la elija, se voltean todas.' : `Faltan ${faltan} cartas. Cuando se elijan todas, se voltean solas: deja esta página abierta.`,
      ], botonCompartir());
    } else {
      aviso.hidden = true;
    }
  }

  function mostrarAviso(clase, titulo, parrafos, extra) {
    aviso.className = 'aviso' + (clase ? ' ' + clase : '');
    aviso.textContent = '';
    aviso.append(el('h2', '', titulo));
    parrafos.filter(Boolean).forEach((t) => aviso.append(el('p', '', t)));
    if (extra) aviso.append(extra);
    aviso.hidden = false;
  }

  function botonCompartir() {
    const b = el('button', 'boton suave', 'Compartir el enlace'); b.type = 'button';
    b.addEventListener('click', async () => {
      const url = location.href.split('#')[0].split('?')[0];
      try {
        if (navigator.share) { await navigator.share({ title: 'La carta 10', text: 'Elige tu carta en el sorteo de JMD Learning: solo una es el 10.', url }); return; }
        await navigator.clipboard.writeText(url); b.textContent = 'Enlace copiado';
      } catch (_) { /* el usuario cerró el menú de compartir */ }
    });
    return b;
  }

  function voltear() {
    volteando = true;
    const e = estado, gan = e.ganador ? e.ganador.carta : 0;
    e.cartas.forEach((c, i) => {
      const { boton, cara } = puestos[i];
      cara.textContent = '';
      cara.append(el('span', 'esq a', c.numero), el('span', 'num', c.numero), el('span', 'esq b', c.numero));
      boton.classList.toggle('ganadora', c.carta === gan);
      boton.setAttribute('aria-label', `Carta ${letra(c.carta)}: ${c.numero}${c.nombre ? ', de ' + c.nombre : ''}`);
    });
    // Primero todas las demás, en orden; la del 10 al final y con una pausa.
    const orden = e.cartas.map((c) => c.carta).filter((n) => n !== gan);
    if (gan) orden.push(gan);
    const paso = quieto ? 0 : 230, pausa = quieto ? 0 : 1100;
    orden.forEach((n, k) => {
      const t = k * paso + (n === gan ? pausa : 0);
      setTimeout(() => puestos[n - 1].boton.classList.add('volteada'), t);
    });
    const total = orden.length * paso + pausa + (quieto ? 0 : 700);
    setTimeout(() => { mesa.classList.add('resuelta'); resultado(); }, total);
    verificar();
  }

  function resultado() {
    const e = estado, mia = miCarta(), g = e.ganador;
    const miNumero = mia ? e.cartas[mia - 1].numero : 0;
    if (g && mia && g.carta === mia) {
      const d = datos();
      const texto = `Hola, gané el sorteo de la carta 10 de JMD Learning (carta ${letra(mia)}). Soy ${d.nombre || ''}.`;
      const a = el('a', 'boton', 'Avisar por WhatsApp');
      a.href = `https://wa.me/${e.whatsapp}?text=${encodeURIComponent(texto)}`; a.target = '_blank'; a.rel = 'noopener';
      mostrarAviso('gano', '¡Ganaste! Te tocó el 10', [`Tu premio: ${e.premio}.`, 'Escríbenos para coordinar la entrega.'], a);
    } else if (g && g.nombre) {
      mostrarAviso('', `Ganó ${g.nombre}`, [`El 10 estaba en la carta ${letra(g.carta)}.`, mia ? `Tu carta era el ${miNumero}. ¡Gracias por jugar!` : '']);
    } else if (g) {
      mostrarAviso('', 'Nadie eligió el 10', [`El 10 estaba en la carta ${letra(g.carta)}, que quedó libre.`, mia ? `Tu carta era el ${miNumero}.` : '']);
    }
  }

  async function verificar() {
    const e = estado;
    if (!e.texto_mazo) return;
    $('texto-mazo').textContent = e.texto_mazo;
    $('verificacion').hidden = false;
    const v = $('verifica');
    try {
      const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(e.texto_mazo));
      const hex = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const ok = hex === e.huella;
      v.textContent = ok ? '✓ La huella coincide: el mazo no cambió desde el inicio.' : '✗ La huella no coincide.';
      v.classList.toggle('mal', !ok);
    } catch (_) { v.textContent = ''; }
  }

  // ── Hoja para elegir ──
  function abrirHoja(n) {
    elegida = n;
    const d = datos();
    $('nombre').value = d.nombre || ''; $('whatsapp').value = d.whatsapp || '';
    $('hoja-titulo').textContent = `Elegir la carta ${letra(n)}`;
    $('confirmar').textContent = `Elegir la carta ${letra(n)}`;
    error.hidden = true; hoja.hidden = false; velo.hidden = false;
    ($('nombre').value ? $('confirmar') : $('nombre')).focus();
  }
  function cerrarHoja() {
    hoja.hidden = true; velo.hidden = true;
    const b = puestos[elegida - 1]; if (b && !b.boton.disabled) b.boton.focus();
  }
  mesa.addEventListener('click', (ev) => {
    const b = ev.target.closest('.carta');
    if (!b || b.disabled || !estado || estado.revelado || miCarta()) return;
    abrirHoja(Number(b.dataset.carta));
  });
  $('cancelar').addEventListener('click', cerrarHoja);
  velo.addEventListener('click', cerrarHoja);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !hoja.hidden) cerrarHoja(); });

  hoja.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const boton = $('confirmar');
    const nombre = $('nombre').value.trim(), whatsapp = $('whatsapp').value.trim();
    error.hidden = true; boton.disabled = true;
    try {
      const r = await fetch('api/elegir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nombre, whatsapp, carta: elegida }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        error.textContent = j.error || 'No se pudo elegir la carta.'; error.hidden = false;
        if (j.motivo === 'tomada' || j.motivo === 'revelado') cargar();
        return;
      }
      guardado('cartas_datos', JSON.stringify({ nombre, whatsapp }));
      guardado('cartas_mia_r' + estado.ronda, String(j.carta));
      hoja.hidden = true; velo.hidden = true;
      await cargar();
      if (j.repetido && j.carta !== elegida) mostrarAviso('', `Ese WhatsApp ya eligió la carta ${letra(j.carta)}`, ['Cada persona elige una sola carta. Esa sigue siendo la tuya.'], botonCompartir());
    } catch (_) {
      error.textContent = 'Sin conexión. Vuelve a intentarlo.'; error.hidden = false;
    } finally { boton.disabled = false; }
  });

  // ── Estado del servidor ──
  let reloj = 0;
  async function cargar() {
    clearTimeout(reloj);
    try {
      const r = await fetch('api/estado', { cache: 'no-store' });
      const e = await r.json();
      if (rondaVista && e.ronda !== rondaVista) { volteando = false; mesa.classList.remove('resuelta'); puestos = []; $('verificacion').hidden = true; } // nueva ronda desde el panel
      rondaVista = e.ronda;
      estado = e;
      pintar();
    } catch (_) {
      contador.textContent = 'Sin conexión. Reintentando…';
    }
    if (!document.hidden) reloj = setTimeout(cargar, estado && estado.revelado ? 15000 : 2000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cargar(); else clearTimeout(reloj); });
  cargar();
})();
