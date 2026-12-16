// /habla: frases con una voz que el instructor publicó (la suya). Sin cuenta ni enlace: cada navegador tiene un id
// aleatorio y solo ve sus frases. La voz elegida va en el hash (#v=<slug>).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let cliente = '';
  try { cliente = localStorage.getItem('habla-cliente') || ''; } catch {}
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(cliente)) {
    const b = new Uint8Array(15); crypto.getRandomValues(b);
    cliente = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { localStorage.setItem('habla-cliente', cliente); } catch {}
  }
  const S = { voces: [], slug: '', panel: null, firma: '' };
  async function api(ruta, op = {}) {
    const r = await fetch(ruta, { cache: 'no-store', ...op });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || `Error ${r.status}`), { status: r.status });
    return d;
  }
  const post = (ruta, cuerpo) => api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
  const base = () => `api/voces-publicas/${S.slug}`;

  function ponerEstado(d) {
    const est = $('estado'); const ent = d && d.entrenador;
    est.className = 'estado ' + (!d ? 'mal' : ent.pausado ? 'mal' : ent.conectado ? 'ok' : '');
    est.querySelector('span').textContent = !d ? 'Sin conexión. Reintentando…' : ent.pausado ? 'En pausa por el instructor'
      : ent.conectado ? `Laptop del instructor conectada${d.cola ? ` · ${d.cola} frase${d.cola === 1 ? '' : 's'} en cola` : ''}`
      : 'La laptop del instructor está apagada: las frases esperan en la cola';
  }
  function pintaVoces() {
    $('elegir').hidden = S.voces.length < 2;
    const caja = $('voces'); caja.textContent = '';
    for (const v of S.voces) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = v.nombre;
      b.setAttribute('aria-pressed', String(v.slug === S.slug));
      b.addEventListener('click', () => { location.hash = `v=${v.slug}`; });
      caja.appendChild(b);
    }
  }
  async function cargar() {
    if (!S.slug) return;
    try {
      const d = await api(`${base()}?c=${cliente}`);
      ponerEstado(d);
      $('titulo').textContent = `Habla con la voz de ${d.voz.nombre}`;
      document.title = `Voz de ${d.voz.nombre} · JMD Learning`;
      const f = JSON.stringify(d.textos.map((t) => [t.n, t.estado, Math.round((t.avance || 0) * 10), t.puesto, Math.round(t.espera_s / 10)]).concat([d.entrenador]));
      if (f !== S.firma) { S.firma = f; S.panel.pintar(d); }
    } catch (x) {
      if (x.status === 404) { $('aviso').textContent = x.message; $('panel').hidden = true; S.slug = ''; }
      else ponerEstado(null);
    }
  }
  async function iniciar() {
    try {
      const d = await api('api/voces-publicas');
      S.voces = d.voces; ponerEstado({ ...d, cola: 0 });
    } catch { ponerEstado(null); setTimeout(iniciar, 8000); return; }
    if (!S.voces.length) { $('aviso').textContent = 'Todavía no hay voces publicadas. Vuelve más tarde.'; return; }
    const pedida = (/^#v=([a-z0-9-]{2,30})$/.exec(location.hash) || [])[1];
    S.slug = S.voces.some((v) => v.slug === pedida) ? pedida : S.voces[0].slug;
    S.firma = '';
    pintaVoces();
    $('panel').hidden = false;
    if (!S.panel) {
      S.panel = window.PanelFrases($('panel'), {
        pedir: (c) => post(`${base()}/textos?c=${cliente}`, c),
        quitar: (n) => post(`${base()}/textos/${n}/borrar?c=${cliente}`),
      });
    }
    cargar();
  }
  window.addEventListener('hashchange', iniciar);
  iniciar();
  setInterval(() => { if (!document.hidden && S.panel && S.panel.pendientes()) cargar(); }, 4000);
  setInterval(() => { if (!document.hidden && S.panel && !S.panel.pendientes()) cargar(); }, 30000);
})();
