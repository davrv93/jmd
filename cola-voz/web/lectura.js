// «Lee con tu voz»: muestra de voz (grabada o subida) + texto largo → lectura completa generada en la laptop del instructor.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const MAX_S = 25, MIN_S = 4, MAX_TEXTO = 5000;
  const CLASE = (new URLSearchParams(location.search).get('clase') || 'cdv-02').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'cdv-02';
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let cliente = guardado('cola-voz-cliente');
  if (!cliente || cliente.length < 8) {
    cliente = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    guardado('cola-voz-cliente', cliente);
  }
  const S = { fuente: ['mia', 'mujer', 'hombre'].includes(guardado('cola-voz-fuente')) ? guardado('cola-voz-fuente') : 'mia',
    muestra: null, muestraURL: '', grabando: null, enviando: false, textoClase: '' };
  const aviso = (t, bien) => { $('aviso').textContent = t || ''; $('aviso').classList.toggle('bien', !!bien); };
  const avisoMic = (t, bien) => { $('aviso-mic').textContent = t || ''; $('aviso-mic').classList.toggle('bien', !!bien); };
  const el = (tag, props = {}, ...hijos) => { const n = Object.assign(document.createElement(tag), props); n.append(...hijos.filter(Boolean)); return n; };
  const coma = (x, d = 1) => x.toFixed(d).replace('.', ',');

  // ---------- con qué voz ----------
  function pintaFuente() {
    for (const b of document.querySelectorAll('[data-fuente]')) {
      const si = b.dataset.fuente === S.fuente;
      b.setAttribute('aria-selected', String(si)); b.tabIndex = si ? 0 : -1;
      $(`panel-${b.dataset.fuente}`).hidden = !si;
    }
    refrescar();
  }
  document.querySelectorAll('[data-fuente]').forEach((b, i, todos) => {
    b.addEventListener('click', () => { S.fuente = b.dataset.fuente; guardado('cola-voz-fuente', S.fuente); aviso(''); pintaFuente(); });
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const sig = todos[(i + d + todos.length) % todos.length]; sig.click(); sig.focus(); e.preventDefault();
    });
  });

  // ---------- grabación ----------
  function ponerMuestra(blob, dur) {
    if (S.muestraURL) URL.revokeObjectURL(S.muestraURL);
    S.muestra = blob; S.muestraURL = URL.createObjectURL(blob);
    $('muestra-audio').src = S.muestraURL;
    $('muestra-dur').textContent = dur ? `${coma(dur)} s` : '';
    $('muestra').classList.remove('oculto');
    refrescar();
  }
  function tipoGrabacion() {
    for (const t of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
    }
    return '';
  }
  async function empezar() {
    avisoMic('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      avisoMic('Este navegador no puede grabar. Usa Chrome, Edge, Firefox o Safari actualizados, o sube un audio.'); return;
    }
    let flujo;
    try { flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
    catch { avisoMic('No pude usar el micrófono. Dale permiso en el candado de la barra de direcciones y vuelve a intentar.'); return; }
    const tipo = tipoGrabacion();
    const rec = tipo ? new MediaRecorder(flujo, { mimeType: tipo }) : new MediaRecorder(flujo);
    const trozos = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) trozos.push(e.data); };
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const an = ctx.createAnalyser(); an.fftSize = 512;
    ctx.createMediaStreamSource(flujo).connect(an);
    const datos = new Uint8Array(an.fftSize);
    const t0 = performance.now();
    let pico = 0;
    const g = { rec, raf: 0 };
    S.grabando = g;
    const tic = () => {
      an.getByteTimeDomainData(datos);
      let m = 0; for (const v of datos) m = Math.max(m, Math.abs(v - 128));
      pico = Math.max(pico, m);
      $('nivel').style.width = Math.min(100, m / 1.1) + '%';
      const s = (performance.now() - t0) / 1000;
      $('crono').textContent = `${Math.floor(s)} s / ${MAX_S} s`;
      if (s >= MAX_S) return parar();
      g.raf = requestAnimationFrame(tic);
    };
    rec.onstop = () => {
      cancelAnimationFrame(g.raf); flujo.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {});
      const dur = (performance.now() - t0) / 1000;
      S.grabando = null;
      $('grabar').dataset.grabando = 'false'; $('grabar-txt').textContent = 'Grabar otra vez'; $('crono').textContent = 'hasta 25 s';
      if (dur < MIN_S) { avisoMic(`Grabaste ${dur.toFixed(0)} s. Lee la frase completa: de 10 a 15 s.`); return; }
      if (pico < 6) { avisoMic('No se oyó nada. Revisa que el micrófono correcto esté activo y graba otra vez.'); return; }
      ponerMuestra(new Blob(trozos, { type: rec.mimeType || tipo || 'audio/webm' }), dur);
      avisoMic(dur < 9 ? 'Lista. Si puedes, graba de 10 a 15 s: la voz sale más parecida.' : 'Lista. Escúchala antes de seguir.', true);
    };
    rec.start(250);
    $('grabar').dataset.grabando = 'true'; $('grabar-txt').textContent = 'Detener';
    tic();
  }
  function parar() { if (S.grabando && S.grabando.rec.state !== 'inactive') S.grabando.rec.stop(); }
  $('grabar').addEventListener('click', () => (S.grabando ? parar() : empezar()));
  $('subir').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) { avisoMic('Ese archivo pesa más de 6 MB. Recórtalo a 10–15 s o graba aquí.'); return; }
    if (!/^audio\//.test(f.type) && !/\.(m4a|mp3|wav|ogg|webm|aac)$/i.test(f.name)) { avisoMic('Sube un audio: m4a, mp3, wav, ogg o webm.'); return; }
    const a = new Audio(); const u = URL.createObjectURL(f);
    a.onloadedmetadata = () => { const d = isFinite(a.duration) ? a.duration : 0; URL.revokeObjectURL(u); ponerMuestra(f, d);
      avisoMic(d > 25 ? 'Audio cargado. Se usarán los mejores 12 s.' : 'Audio cargado. Escúchalo antes de seguir.', true); };
    a.onerror = () => { URL.revokeObjectURL(u); ponerMuestra(f, 0); };
    a.src = u;
  });

  // ---------- texto ----------
  function estimar() {
    const n = $('texto').value.trim().length;
    $('cuenta').textContent = `${$('texto').value.length} / ${MAX_TEXTO}`;
    if (!n) { $('estimado').textContent = ''; return; }
    const audio = n / 13;                          // ~13 caracteres por segundo hablado (texto de la clase: 3.459 → 263 s)
    const generar = Math.max(1, Math.round(Math.ceil(n / 100) * 7 / 60));   // ~7 s por tramo, revisión de whisper incluida
    $('estimado').textContent = `Unos ${coma(audio / 60)} min de audio. La laptop tarda cerca de ${generar} min en leerlo, más la espera de la cola.`;
  }
  function refrescar() {
    estimar();
    const listo = S.fuente === 'mia' ? !!S.muestra && $('permiso').checked : true;
    $('enviar').textContent = S.fuente === 'mia' ? 'Leer con mi voz' : S.fuente === 'mujer' ? 'Leer con la voz de mujer' : 'Leer con la voz de hombre';
    $('enviar').disabled = S.enviando || !listo || $('texto').value.trim().length < 20 || !$('nombre').value.trim();
  }
  fetch('web/lectura.txt', { cache: 'no-cache' }).then((r) => r.text()).then((t) => {
    S.textoClase = t.trim();
    const propio = guardado('cola-voz-lectura-texto');
    $('texto').value = propio || S.textoClase; refrescar();
  }).catch(() => {});
  $('texto').addEventListener('input', () => { guardado('cola-voz-lectura-texto', $('texto').value === S.textoClase ? '' : $('texto').value); refrescar(); });
  $('restaurar').addEventListener('click', () => { $('texto').value = S.textoClase; guardado('cola-voz-lectura-texto', ''); refrescar(); });
  $('nombre').value = guardado('cola-voz-nombre') || '';
  $('nombre').addEventListener('input', () => { guardado('cola-voz-nombre', $('nombre').value.trim()); refrescar(); });
  $('permiso').addEventListener('change', refrescar);
  if (guardado('cola-voz-compartir') === 'no') $('compartir').checked = false;
  $('compartir').addEventListener('change', () => guardado('cola-voz-compartir', $('compartir').checked ? 'si' : 'no'));

  const aDataURL = (blob) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(blob); });
  $('enviar').addEventListener('click', async () => {
    if ($('enviar').disabled) return;
    S.enviando = true; refrescar(); aviso('Enviando…', true);
    try {
      const cuerpo = { cliente, clase: CLASE, modo: 'lectura', fuente: S.fuente, idioma: 'es', nombre: $('nombre').value.trim(),
        texto: $('texto').value, compartir: $('compartir').checked };
      if (S.fuente === 'mia') {
        let audio = await aDataURL(S.muestra);
        if (/^data:(application\/octet-stream|);/.test(audio)) audio = audio.replace(/^data:[^;]*;/, 'data:audio/mp4;');
        Object.assign(cuerpo, { permiso: true, frase: $('frase').textContent, audio });
      }
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar. Inténtalo otra vez.');
      aviso(d.puesto > 1 ? `En cola: vas en el puesto ${d.puesto}. Puedes dejar esta página abierta.` : 'Eres el siguiente. Puedes dejar esta página abierta.', true);
      await cargar();
    } catch (e) { aviso(e.message); }
    S.enviando = false; refrescar();
  });

  // ---------- tus lecturas y la cola ----------
  const VOZ = { mia: 'Tu voz', mujer: 'Voz de mujer', hombre: 'Voz de hombre' };
  function pintaLista(lecturas) {
    const ul = $('lista');
    const sonando = [...ul.querySelectorAll('audio')].find((a) => !a.paused);
    if (sonando) return false;                            // no cortar a quien está escuchando: se reintenta en 3 s
    ul.replaceChildren(...(lecturas.length ? lecturas.map((e) => {
      const li = el('li');
      li.append(el('p', { className: 'txt corto', textContent: e.texto }));
      const meta = el('div', { className: 'meta' },
        el('span', { className: 'etq modo', textContent: VOZ[e.fuente] || 'Lectura' }),
        el('span', { className: `etq ${e.estado}`, textContent: e.estado === 'en_cola' ? (e.puesto ? `En cola · puesto ${e.puesto}` : 'En cola')
          : e.estado === 'procesando' ? `Leyendo… ${Math.round((e.avance || 0) * 100)} %` : e.estado === 'listo' ? 'Lista' : 'No salió' }),
        e.estado === 'listo' && e.dur ? el('span', { textContent: `${coma(e.dur / 60)} min` }) : null,
        e.error ? el('span', { textContent: e.error }) : null);
      const acc = el('span', { className: 'acciones' });
      if (e.estado === 'listo') acc.append(el('a', { href: e.audio, download: `lectura-${e.id.slice(0, 6)}.m4a`, textContent: 'Descargar' }));
      const cp = el('button', { type: 'button', className: 'compartido', textContent: e.compartir ? 'Compartida' : 'Solo yo' });
      cp.setAttribute('aria-pressed', String(!!e.compartir));
      cp.addEventListener('click', async () => {
        await fetch(`api/encargos/${e.id}/compartir`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cliente, compartir: !e.compartir }) }).catch(() => {});
        cargar();
      });
      acc.append(cp);
      if (e.estado !== 'procesando') {
        const b = el('button', { type: 'button', textContent: 'Borrar' });
        b.addEventListener('click', async () => { await fetch(`api/encargos/${e.id}/borrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cliente }) }).catch(() => {}); cargar(); });
        acc.append(b);
      }
      meta.append(acc);
      li.append(meta);
      if (e.estado === 'procesando') { const barra = el('div', { className: 'barra' }, el('i')); barra.firstChild.style.width = `${Math.round((e.avance || 0) * 100)}%`; li.append(barra); }
      if (e.estado === 'listo') li.append(el('audio', { controls: true, preload: 'none', src: e.audio }));
      return li;
    }) : [el('li', { className: 'vacio', textContent: 'Todavía no pediste ninguna lectura.' })]));
  }
  const comoSe = (e) => (e.modo === 'lectura' ? `Lectura · ${(VOZ[e.fuente] || '').replace('Tu voz', 'su voz').toLowerCase()}` : e.modo === 'voces' ? `Voz: ${e.voz}` : e.modo === 'describir' ? 'Voz descrita' : 'Su voz');
  function pintaCola(c) {
    const ol = $('cola');
    const filas = c.activos.map((e, i) => el('li', { className: e.mio ? 'mio' : '' },
      el('span', { className: 'pos', textContent: e.estado === 'procesando' ? '▶' : String(c.activos.filter((x) => x.estado !== 'procesando').indexOf(e) + 1) }),
      el('span', { className: 'quien', textContent: e.mio ? `${e.nombre} (tú)` : e.nombre }),
      el('span', { className: 'como', textContent: comoSe(e) }),
      el('span', { className: `etq ${e.estado}`, textContent: e.estado === 'procesando' ? 'Generando…' : 'En cola' })));
    ol.replaceChildren(...(filas.length ? filas : [el('li', { className: 'vacio', textContent: 'No hay nadie esperando: tu lectura empieza de inmediato.' })]));
  }
  let firma = '';
  async function cargar() {
    try {
      const r = await fetch(`api/encargos?cliente=${encodeURIComponent(cliente)}`, { cache: 'no-store' });
      const d = await r.json();
      const con = d.trabajador && d.trabajador.conectado;
      $('estado').className = 'estado ' + (d.pausado || !con ? 'mal' : 'ok');
      $('estado').querySelector('span').textContent = d.pausado ? 'Cola en pausa' : con ? `Laptop del instructor conectada · ${d.cola} en cola` : 'La laptop del instructor no está conectada: tu pedido espera en la cola';
      const lecturas = d.encargos.filter((e) => e.modo === 'lectura').reverse();
      const nueva = JSON.stringify([lecturas.map((e) => [e.id, e.estado, e.puesto, e.compartir, Math.round((e.avance || 0) * 50)]), d.clase.activos]);
      if (nueva !== firma) { if (pintaLista(lecturas) !== false) firma = nueva; pintaCola(d.clase); }
    } catch {
      $('estado').className = 'estado mal'; $('estado').querySelector('span').textContent = 'Sin conexión. Reintentando…';
    }
  }
  pintaFuente(); cargar();
  setInterval(() => { if (!document.hidden) cargar(); }, 3000);
})();
