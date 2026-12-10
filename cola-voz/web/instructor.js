// Vista del instructor de la cola de voz: todos los audios de la clase, con nombre, texto, voz y estado.
// La clave llega en el enlace (#k=…, no viaja al servidor ni queda en los logs) o se escribe a mano; vive en sessionStorage.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const sesion = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { return null; } };
  const enHash = /(?:^#|&)k=([^&]+)/.exec(location.hash);
  if (enHash) { sesion('cola-voz-instructor', decodeURIComponent(enHash[1])); history.replaceState(null, '', location.pathname + location.search); }
  let clave = sesion('cola-voz-instructor') || '';
  const S = { filtro: 'todos', buscar: '', clase: '', datos: null };
  const ESTADO = { en_cola: 'En cola', procesando: 'Generando…', listo: 'Listo', error: 'No salió' };
  const hora = (ms) => (ms ? new Date(ms).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : '');
  const el = (tag, props = {}, ...hijos) => { const n = Object.assign(document.createElement(tag), props); n.append(...hijos.filter(Boolean)); return n; };

  async function admin(ruta, cuerpo) {
    const r = await fetch(`api/admin/${ruta}`, { method: 'POST', headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}) });
    if (r.status === 401) throw Object.assign(new Error('Esa clave no es la de instructor.'), { clave: true });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }

  function pedirClave(msg) {
    $('entrar').classList.remove('oculto'); $('panel').classList.add('oculto'); $('resumen').classList.add('oculto'); $('pausa').hidden = true;
    $('aviso-clave').textContent = msg || ''; $('clave').focus();
  }
  async function entrar() {
    clave = $('clave').value.trim();
    if (!clave) return;
    sesion('cola-voz-instructor', clave);
    $('entrar').classList.add('oculto');
    await cargar();
  }
  $('entrar-btn').addEventListener('click', entrar);
  $('clave').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });

  function pasaFiltro(e) {
    if (S.filtro === 'listo' && e.estado !== 'listo') return false;
    if (S.filtro === 'cola' && e.estado !== 'en_cola' && e.estado !== 'procesando') return false;
    if (S.filtro === 'error' && e.estado !== 'error') return false;
    if (S.clase && e.clase !== S.clase) return false;
    const q = S.buscar.toLowerCase();
    return !q || `${e.nombre} ${e.texto} ${e.voz} ${e.descripcion}`.toLowerCase().includes(q);
  }
  const FUENTE = { mia: 'su propia voz', mujer: 'voz de mujer', hombre: 'voz de hombre' };
  const comoSe = (e) => e.modo === 'lectura' ? `Lectura · ${FUENTE[e.fuente] || ''}` : (e.modo === 'voces' ? `Voz: ${e.voz}` : e.modo === 'describir' ? 'Voz descrita' : 'Su propia voz') + (e.idioma === 'en' ? ' · inglés' : '');

  function pintar() {
    const d = S.datos; if (!d) return;
    const todos = d.encargos;
    const alumnos = new Set(todos.map((e) => e.alumno)).size;
    const cuenta = (f) => todos.filter(f).length;
    $('resumen').replaceChildren(
      el('div', {}, el('b', { textContent: String(alumnos) }), el('span', { textContent: alumnos === 1 ? 'alumno' : 'alumnos' })),
      el('div', {}, el('b', { textContent: String(cuenta((e) => e.estado === 'listo')) }), el('span', { textContent: 'audios listos' })),
      el('div', {}, el('b', { textContent: String(cuenta((e) => e.estado === 'en_cola' || e.estado === 'procesando')) }), el('span', { textContent: 'en cola ahora' })),
      el('div', {}, el('b', { textContent: String(cuenta((e) => e.modo === 'clonar')) }), el('span', { textContent: 'con su propia voz' })),
      el('div', {}, el('b', { textContent: String(cuenta((e) => e.estado === 'error')) }), el('span', { textContent: 'no salieron' })));
    const clases = [...new Set(todos.map((e) => e.clase))].sort();
    const sel = $('clase');
    if (sel.options.length - 1 !== clases.length) {
      sel.replaceChildren(el('option', { value: '', textContent: 'Todas las clases' }), ...clases.map((c) => el('option', { value: c, textContent: c })));
      sel.value = S.clase;
    }
    const ul = $('audios');
    const lista = todos.filter(pasaFiltro);
    const firmaLista = JSON.stringify(lista.map((e) => [e.id, e.estado, e.puesto, e.compartir, e.dur, Math.round((e.avance || 0) * 50)]));
    if (firmaLista === S.firmaLista) return;
    S.firmaLista = firmaLista;
    // No se redibuja un audio que está sonando: se conservan los nodos por id.
    const previos = new Map([...ul.querySelectorAll('li[data-id]')].map((li) => [li.dataset.id, li]));
    const nuevos = lista.map((e) => {
      const firma = JSON.stringify([e.estado, e.puesto, e.compartir, e.dur, Math.round((e.avance || 0) * 50)]);
      const viejo = previos.get(e.id);
      if (viejo && viejo.dataset.firma === firma) return viejo;
      const li = el('li'); li.dataset.id = e.id; li.dataset.firma = firma;
      li.append(el('div', { className: 'quien' }, e.nombre, el('small', { textContent: `${e.clase} · ${hora(e.creado)}${e.terminado ? ' → ' + hora(e.terminado) : ''}` })));
      const acc = el('span', { className: 'acciones' });
      if (e.audio) acc.append(el('a', { href: e.audio, download: `${e.nombre.replace(/[^\p{L}\p{N}]+/gu, '-')}-${e.id.slice(0, 6)}.${e.audio.split('.').pop()}`, textContent: 'Descargar' }));
      if (e.estado !== 'procesando') {
        const b = el('button', { type: 'button', textContent: 'Borrar' });
        let armado = 0;
        b.addEventListener('click', async () => {
          if (!armado) { b.textContent = '¿Borrar? Toca otra vez'; armado = setTimeout(() => { armado = 0; b.textContent = 'Borrar'; }, 3000); return; }
          clearTimeout(armado);
          try { await admin(`borrar/${e.id}`); } catch (x) { b.textContent = x.message; return; }
          cargar();
        });
        acc.append(b);
      }
      li.append(acc, el('p', { className: 'txt', textContent: e.texto.length > 320 ? `${e.texto.slice(0, 320)}… (${e.texto.length} caracteres)` : e.texto }));
      if (e.modo === 'describir' && e.descripcion) li.append(el('p', { className: 'extra', textContent: `Voz descrita: ${e.descripcion}` }));
      if (e.estilo) li.append(el('p', { className: 'extra', textContent: `Estilo: ${e.estilo}` }));
      const meta = el('div', { className: 'meta' },
        el('span', { className: `etq ${e.estado}`, textContent: e.estado === 'en_cola' && e.puesto ? `En cola · puesto ${e.puesto}` : ESTADO[e.estado] || e.estado }),
        el('span', { className: 'etq modo', textContent: comoSe(e) }),
        e.dur ? el('span', { textContent: e.dur >= 90 ? `${(e.dur / 60).toFixed(1).replace('.', ',')} min` : `${e.dur.toFixed(1).replace('.', ',')} s` }) : null,
        e.estado === 'procesando' && e.avance ? el('span', { textContent: `${Math.round(e.avance * 100)} %` }) : null,
        el('span', { textContent: e.compartir ? 'Compartido con la clase' : 'Solo el alumno' }),
        e.error ? el('span', { textContent: e.error }) : null);
      li.append(meta);
      if (e.audio) li.append(el('audio', { controls: true, preload: 'none', src: e.audio }));
      return li;
    });
    if (!nuevos.length) nuevos.push(el('li', { className: 'vacio', textContent: todos.length ? 'Nada con ese filtro.' : 'Todavía nadie pidió un audio.' }));
    ul.replaceChildren(...nuevos);
  }

  async function cargar() {
    if (!clave) return pedirClave();
    try {
      const d = await admin('encargos');
      S.datos = d;
      $('panel').classList.remove('oculto'); $('resumen').classList.remove('oculto'); $('entrar').classList.add('oculto');
      const con = d.trabajador && d.trabajador.conectado;
      $('estado').className = 'estado ' + (d.pausado || !con ? 'mal' : 'ok');
      $('estado').querySelector('span').textContent = d.pausado ? 'Cola en pausa: nadie más entra' : con ? `Tu laptop está generando · ${d.trabajador.info || ''}` : 'Tu laptop no está conectada: los pedidos esperan';
      $('pausa').hidden = false; $('pausa').setAttribute('aria-pressed', String(!!d.pausado));
      $('pausa').textContent = d.pausado ? 'Abrir la cola' : 'Pausar la cola';
      pintar();
    } catch (x) {
      if (x.clave) { sesion('cola-voz-instructor', null); clave = ''; return pedirClave(x.message); }
      $('estado').className = 'estado mal'; $('estado').querySelector('span').textContent = 'Sin conexión. Reintentando…';
    }
  }
  $('pausa').addEventListener('click', async () => {
    try { await admin('pausa', { pausado: $('pausa').getAttribute('aria-pressed') !== 'true' }); } catch {}
    cargar();
  });
  document.querySelectorAll('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    S.filtro = b.dataset.filtro;
    document.querySelectorAll('[data-filtro]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    pintar();
  }));
  $('buscar').addEventListener('input', () => { S.buscar = $('buscar').value.trim(); pintar(); });
  $('clase').addEventListener('change', () => { S.clase = $('clase').value; pintar(); });
  cargar();
  setInterval(() => { if (!document.hidden && clave) cargar(); }, 4000);
})();
