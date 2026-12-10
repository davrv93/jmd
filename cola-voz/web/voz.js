// Grabadora de la cola de voz: graba en el navegador, encola en la laptop del instructor y muestra los audios de este navegador.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const FRASES = {
    Neutra: 'Hoy quiero contarte algo sencillo: cada voz tiene su ritmo, su calor y su manera de sonreír. Esta es la mía.',
    Alegre: 'Qué buena noticia: por fin abrimos el nuevo grupo y ya quiero contarte todo lo que vamos a hacer juntos.',
    Seria: 'Antes de empezar, te pido un momento de atención. Lo que voy a explicarte es importante y conviene hacerlo con calma.',
    Susurro: 'Acércate un poco, que te cuento un secreto: las mejores ideas llegan cuando todo está en silencio.',
  };
  const MAX_S = 25, MIN_S = 4;
  const params = new URLSearchParams(location.search);
  const CLASE = (params.get('clase') || 'cdv-01').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'cdv-01';
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let cliente = guardado('cola-voz-cliente');
  if (!cliente || cliente.length < 8) {
    cliente = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    guardado('cola-voz-cliente', cliente);
  }
  const S = { animo: 'Neutra', muestra: null, muestraURL: '', muestraDur: 0, grabando: null, enviando: false, encargos: [] };

  // ---------- ánimos y frase ----------
  function pintaAnimos() {
    const caja = $('animos'); caja.innerHTML = '';
    for (const a of Object.keys(FRASES)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = a; b.setAttribute('aria-pressed', String(a === S.animo));
      b.addEventListener('click', () => { S.animo = a; pintaAnimos(); });
      caja.appendChild(b);
    }
    $('frase').textContent = FRASES[S.animo];
  }

  // ---------- grabación ----------
  const avisoMic = (t, bien) => { $('aviso-mic').textContent = t || ''; $('aviso-mic').classList.toggle('bien', !!bien); };
  function ponerMuestra(blob, dur) {
    if (S.muestraURL) URL.revokeObjectURL(S.muestraURL);
    S.muestra = blob; S.muestraURL = URL.createObjectURL(blob); S.muestraDur = dur || 0;
    $('muestra-audio').src = S.muestraURL;
    $('muestra-dur').textContent = dur ? `${dur.toFixed(1).replace('.', ',')} s` : '';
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
    catch (e) { avisoMic('No pude usar el micrófono. Dale permiso en el candado de la barra de direcciones y vuelve a intentar.'); return; }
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
    const g = { rec, flujo, ctx, t0, timer: 0, raf: 0 };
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
      avisoMic(dur < 9 ? 'Lista. Si puedes, graba de 10 a 15 s: la voz sale más parecida.' : 'Lista. Escúchala antes de seguir.', dur >= 9);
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
    a.onloadedmetadata = () => { const d = isFinite(a.duration) ? a.duration : 0; URL.revokeObjectURL(u); ponerMuestra(f, d); avisoMic('Audio cargado. Escúchalo antes de seguir.', true); };
    a.onerror = () => { URL.revokeObjectURL(u); ponerMuestra(f, 0); };
    a.src = u;
  });

  // ---------- texto y envío ----------
  const aviso = (t, bien) => { $('aviso').textContent = t || ''; $('aviso').classList.toggle('bien', !!bien); };
  function refrescar() {
    $('cuenta').textContent = `${$('texto').value.length} / 300`;
    $('enviar').disabled = S.enviando || !S.muestra || !$('permiso').checked || $('texto').value.trim().length < 3 || !$('nombre').value.trim();
  }
  $('nombre').value = guardado('cola-voz-nombre') || '';
  $('nombre').addEventListener('input', () => { guardado('cola-voz-nombre', $('nombre').value.trim()); refrescar(); });
  $('texto').addEventListener('input', refrescar);
  $('permiso').addEventListener('change', refrescar);
  document.querySelectorAll('[data-plantilla]').forEach((b) => b.addEventListener('click', () => {
    const n = $('nombre').value.trim().split(/\s+/)[0] || '';
    $('texto').value = b.dataset.plantilla.replace('[tu nombre]', n || '[tu nombre]'); refrescar(); $('texto').focus();
  }));
  const aDataURL = (blob) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(blob); });
  $('enviar').addEventListener('click', async () => {
    if ($('enviar').disabled) return;
    S.enviando = true; refrescar(); aviso('Enviando…', true);
    try {
      let audio = await aDataURL(S.muestra);
      if (/^data:(application\/octet-stream|);/.test(audio)) audio = audio.replace(/^data:[^;]*;/, 'data:audio/mp4;');
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cliente, clase: CLASE, nombre: $('nombre').value.trim(), idioma: 'es', permiso: $('permiso').checked,
          frase: FRASES[S.animo], texto: $('texto').value, audio }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar. Inténtalo otra vez.');
      aviso(d.puesto ? `En cola: vas en el puesto ${d.puesto}.` : 'En cola.', true);
      await cargar();
    } catch (e) { aviso(e.message); }
    S.enviando = false; refrescar();
  });

  // ---------- lista ----------
  const ETIQ = { en_cola: 'En cola', procesando: 'Generando…', listo: 'Listo', error: 'No salió' };
  function pintaLista() {
    const ul = $('lista'); ul.innerHTML = '';
    const lista = S.encargos.slice().reverse();
    if (!lista.length) { const li = document.createElement('li'); li.className = 'vacio'; li.textContent = 'Todavía no pediste ningún audio.'; ul.appendChild(li); return; }
    for (const e of lista) {
      const li = document.createElement('li');
      const p = document.createElement('p'); p.className = 'txt'; p.textContent = e.texto; li.appendChild(p);
      const meta = document.createElement('div'); meta.className = 'meta';
      const et = document.createElement('span'); et.className = `etq ${e.estado}`;
      et.textContent = e.estado === 'en_cola' && e.puesto ? `En cola · puesto ${e.puesto}` : ETIQ[e.estado] || e.estado;
      meta.appendChild(et);
      if (e.estado === 'listo' && e.dur) meta.appendChild(Object.assign(document.createElement('span'), { textContent: `${e.dur.toFixed(1).replace('.', ',')} s de audio` }));
      if (e.estado === 'error' && e.error) meta.appendChild(Object.assign(document.createElement('span'), { textContent: e.error }));
      const acc = document.createElement('span'); acc.className = 'acciones';
      if (e.estado === 'listo') {
        const a = document.createElement('a'); a.href = e.audio; a.download = `mi-voz-${e.id.slice(0, 6)}.wav`; a.textContent = 'Descargar WAV'; acc.appendChild(a);
      }
      if (e.estado !== 'procesando') {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Borrar';
        b.addEventListener('click', async () => {
          await fetch(`api/encargos/${e.id}/borrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cliente }) }).catch(() => {});
          cargar();
        });
        acc.appendChild(b);
      }
      meta.appendChild(acc);
      li.appendChild(meta);
      if (e.estado === 'listo') { const au = document.createElement('audio'); au.controls = true; au.preload = 'none'; au.src = e.audio; li.appendChild(au); }
      ul.appendChild(li);
    }
  }
  let firma = '';
  async function cargar() {
    try {
      const r = await fetch(`api/encargos?cliente=${encodeURIComponent(cliente)}`, { cache: 'no-store' });
      const d = await r.json();
      const est = $('estado');
      const con = d.trabajador && d.trabajador.conectado;
      est.className = 'estado ' + (d.pausado ? 'mal' : con ? 'ok' : 'mal');
      est.querySelector('span').textContent = d.pausado ? 'Cola en pausa' : con ? `Laptop del instructor conectada · ${d.cola} en cola` : 'La laptop del instructor no está conectada: tu pedido espera en la cola';
      const nueva = JSON.stringify(d.encargos.map((e) => [e.id, e.estado, e.puesto]));
      if (nueva !== firma) { firma = nueva; S.encargos = d.encargos; pintaLista(); }
    } catch {
      $('estado').className = 'estado mal'; $('estado').querySelector('span').textContent = 'Sin conexión. Reintentando…';
    }
  }
  pintaAnimos(); refrescar(); cargar();
  setInterval(() => { if (!document.hidden) cargar(); }, 3000);
})();
