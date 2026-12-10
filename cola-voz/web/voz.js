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
  // Las nueve voces del modelo CustomVoice y los ejemplos del Laboratorio de voz (ui.js), para que se vea igual.
  const VOCES = [['serena', 'Serena', 'mujer', 'cálida y suave'], ['vivian', 'Vivian', 'mujer', 'joven y brillante'],
    ['ono_anna', 'Anna', 'mujer', 'ligera y juguetona'], ['sohee', 'Sohee', 'mujer', 'cálida y expresiva'],
    ['uncle_fu', 'Fu', 'hombre', 'grave y madura'], ['ryan', 'Ryan', 'hombre', 'enérgica, con ritmo'],
    ['aiden', 'Aiden', 'hombre', 'soleada y nítida'], ['eric', 'Eric', 'hombre', 'viva, algo ronca'], ['dylan', 'Dylan', 'hombre', 'joven y clara']];
  const ESTILOS = [['Latino', 'Habla en español latinoamericano neutro, como hablante nativo, con dicción clara.'],
    ['Alegre', 'Alegre y cercano, como quien da una buena noticia.'], ['Serio', 'Tono serio y seguro, ritmo pausado.'],
    ['Susurro', 'Habla en voz baja, casi susurrando, con calma.']];
  const DESCRIPCIONES = [['Narradora', 'Mujer de unos 30 años, voz cálida y serena, ritmo pausado, sonríe al hablar.'],
    ['Locutor', 'Hombre adulto, voz grave y con cuerpo, enérgico, dicción muy clara, como locutor de radio.'],
    ['Joven', 'Chica joven, voz brillante y alegre, habla rápido y con mucha energía.'],
    ['Abuelo', 'Hombre mayor, voz ronca y suave, habla despacio, con calma y cariño.'],
    ['Noticiero', 'Presentadora de noticias, tono neutro y seguro, ritmo constante, voz clara.']];
  const NOMBRE_VOZ = Object.fromEntries(VOCES.map((v) => [v[0], v[1]]));
  const MAX_S = 25, MIN_S = 4;
  const params = new URLSearchParams(location.search);
  const CLASE = (params.get('clase') || 'cdv-01').replace(/[^a-z0-9-]/gi, '').slice(0, 20) || 'cdv-01';
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let cliente = guardado('cola-voz-cliente');
  if (!cliente || cliente.length < 8) {
    cliente = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    guardado('cola-voz-cliente', cliente);
  }
  const S = { modo: ['clonar', 'voces', 'describir'].includes(guardado('cola-voz-modo')) ? guardado('cola-voz-modo') : 'clonar',
    voz: NOMBRE_VOZ[guardado('cola-voz-voz')] ? guardado('cola-voz-voz') : 'serena', animo: 'Neutra', muestra: null, muestraURL: '', muestraDur: 0, grabando: null, enviando: false, encargos: [] };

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

  // ---------- modo: con mi voz, voces listas o describir ----------
  const BOTON = { clonar: 'Generar con mi voz', voces: '', describir: 'Generar con esa voz' };
  function pintaModo() {
    for (const b of document.querySelectorAll('.modos [data-modo]')) {
      const si = b.dataset.modo === S.modo;
      b.setAttribute('aria-selected', String(si)); b.tabIndex = si ? 0 : -1;
      $(`panel-${b.dataset.modo}`).hidden = !si;
    }
    refrescar();
  }
  document.querySelectorAll('.modos [data-modo]').forEach((b, i, todos) => {
    b.addEventListener('click', () => { S.modo = b.dataset.modo; guardado('cola-voz-modo', S.modo); aviso(''); pintaModo(); });
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      const sig = todos[(i + d + todos.length) % todos.length]; sig.click(); sig.focus(); e.preventDefault();
    });
  });
  function pintaVoces() {
    const caja = $('voces'); caja.innerHTML = '';
    for (const [id, nombre, genero, tono] of VOCES) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'voz'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(id === S.voz));
      b.append(Object.assign(document.createElement('b'), { textContent: nombre }), Object.assign(document.createElement('small'), { textContent: `${genero} · ${tono}` }));
      b.addEventListener('click', () => { S.voz = id; guardado('cola-voz-voz', id); pintaVoces(); refrescar(); });
      caja.appendChild(b);
    }
  }
  function chips(cont, campo, lista) {
    const caja = $(cont);
    for (const [et, txt] of lista) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip gris'; b.textContent = et;
      b.addEventListener('click', () => { $(campo).value = txt; refrescar(); $(campo).focus(); });
      caja.insertBefore(b, caja.querySelector('.cuenta'));
    }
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
    $('cuenta-desc').textContent = `${$('descripcion').value.length} / 300`;
    const listo = S.modo === 'clonar' ? !!S.muestra && $('permiso').checked
      : S.modo === 'voces' ? !!NOMBRE_VOZ[S.voz] : $('descripcion').value.trim().length >= 10;
    $('enviar').textContent = S.modo === 'voces' ? `Generar con ${NOMBRE_VOZ[S.voz] || 'esa voz'}` : BOTON[S.modo];
    $('enviar').disabled = S.enviando || !listo || $('texto').value.trim().length < 3 || !$('nombre').value.trim();
  }
  $('nombre').value = guardado('cola-voz-nombre') || '';
  $('nombre').addEventListener('input', () => { guardado('cola-voz-nombre', $('nombre').value.trim()); refrescar(); });
  $('texto').addEventListener('input', refrescar);
  $('permiso').addEventListener('change', refrescar);
  $('descripcion').addEventListener('input', refrescar);
  document.querySelectorAll('[data-plantilla]').forEach((b) => b.addEventListener('click', () => {
    const n = $('nombre').value.trim().split(/\s+/)[0] || '';
    $('texto').value = b.dataset.plantilla.replace('[tu nombre]', n || '[tu nombre]'); refrescar(); $('texto').focus();
  }));
  const aDataURL = (blob) => new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = mal; r.readAsDataURL(blob); });
  $('enviar').addEventListener('click', async () => {
    if ($('enviar').disabled) return;
    S.enviando = true; refrescar(); aviso('Enviando…', true);
    try {
      const cuerpo = { cliente, clase: CLASE, modo: S.modo, nombre: $('nombre').value.trim(), idioma: 'es', texto: $('texto').value };
      if (S.modo === 'clonar') {
        let audio = await aDataURL(S.muestra);
        if (/^data:(application\/octet-stream|);/.test(audio)) audio = audio.replace(/^data:[^;]*;/, 'data:audio/mp4;');
        Object.assign(cuerpo, { permiso: $('permiso').checked, frase: FRASES[S.animo], audio });
      } else if (S.modo === 'voces') Object.assign(cuerpo, { voz: S.voz, estilo: $('estilo').value.trim() });
      else cuerpo.descripcion = $('descripcion').value.trim();
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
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
      const md = document.createElement('span'); md.className = 'etq modo';
      md.textContent = e.modo === 'voces' ? `Voz: ${e.voz}` : e.modo === 'describir' ? 'Voz descrita' : 'Mi voz';
      if (e.modo === 'describir' && e.descripcion) md.title = e.descripcion;
      meta.appendChild(md);
      const et = document.createElement('span'); et.className = `etq ${e.estado}`;
      et.textContent = e.estado === 'en_cola' && e.puesto ? `En cola · puesto ${e.puesto}` : ETIQ[e.estado] || e.estado;
      meta.appendChild(et);
      if (e.estado === 'listo' && e.dur) meta.appendChild(Object.assign(document.createElement('span'), { textContent: `${e.dur.toFixed(1).replace('.', ',')} s de audio` }));
      if (e.estado === 'error' && e.error) meta.appendChild(Object.assign(document.createElement('span'), { textContent: e.error }));
      const acc = document.createElement('span'); acc.className = 'acciones';
      if (e.estado === 'listo') {
        const a = document.createElement('a'); a.href = e.audio; a.download = `${e.modo === 'voces' ? 'voz-' + (e.voz || '').toLowerCase() : e.modo === 'describir' ? 'voz-descrita' : 'mi-voz'}-${e.id.slice(0, 6)}.wav`; a.textContent = 'Descargar WAV'; acc.appendChild(a);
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
  chips('chips-estilo', 'estilo', ESTILOS); chips('chips-desc', 'descripcion', DESCRIPCIONES);
  pintaAnimos(); pintaVoces(); pintaModo(); cargar();
  setInterval(() => { if (!document.hidden) cargar(); }, 3000);
})();
