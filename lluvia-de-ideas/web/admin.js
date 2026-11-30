// Admin de Lluvia de ideas: la clave viene en ?k= y viaja en la cabecera X-Clave.
'use strict';
(function () {
  const k = new URLSearchParams(location.search).get('k') || '';
  const $ = (id) => document.getElementById(id);
  let pendiente = null;
  function estado(t, err) { const e = $('estado'); e.textContent = t; e.className = 'estado' + (err ? ' error' : ''); }
  async function api(ruta, cuerpo) {
    const r = await fetch(ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'X-Clave': k, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store' });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'error');
    return d;
  }
  function fila(m, i) {
    const li = document.createElement('li');
    const p = document.createElement('span'); p.className = 'p'; p.textContent = i + 1;
    const n = document.createElement('span'); n.className = 'n'; n.textContent = m.nombre + ' · ' + m.puntos.toLocaleString('es-PE') + ' pts · ' + (m.ideas + m.audaces) + ' ideas';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'red borrar'; b.textContent = 'Borrar';
    b.addEventListener('click', () => confirmar(b, '¿Seguro? Borrar «' + m.nombre + '»', async () => {
      const d = await api('api/admin/borrar', { jugador: m.jugador });
      estado('Borradas ' + d.borradas + ' marcas de «' + m.nombre + '».');
      cargar();
    }));
    li.append(p, n, b);
    return li;
  }
  // confirmación en dos toques, sin diálogos nativos
  function confirmar(boton, texto, accion) {
    if (pendiente === boton) { pendiente = null; accion().catch((e) => estado(e.message, true)); return; }
    if (pendiente) pendiente.textContent = pendiente.dataset.txt;
    pendiente = boton;
    boton.dataset.txt = boton.dataset.txt || boton.textContent;
    boton.textContent = texto;
    setTimeout(() => { if (pendiente === boton) { boton.textContent = boton.dataset.txt; pendiente = null; } }, 4000);
  }
  async function cargar() {
    try {
      const d = await api('api/admin/marcas');
      for (const id of ['hoy', 'siempre']) {
        const ol = $(id);
        ol.textContent = '';
        if (!d[id].length) { const li = document.createElement('li'); li.className = 'vacio'; li.textContent = 'Sin marcas.'; ol.appendChild(li); }
        d[id].forEach((m, i) => ol.appendChild(fila(m, i)));
      }
    } catch (e) { estado('No se pudo cargar: ' + e.message, true); }
  }
  $('btnRecargar').addEventListener('click', cargar);
  $('btnReiniciar').addEventListener('click', () => confirmar($('btnReiniciar'), '¿Seguro? Toca otra vez', async () => {
    const d = await api('api/admin/reiniciar-hoy', {});
    estado('Tabla de hoy reiniciada (' + d.borradas + ' marcas).');
    cargar();
  }));
  cargar();
})();
