// Entrena tu voz: el alumno pone su nombre, recibe un enlace personal (#t=<token>), sube o graba sus muestras y sigue
// desde ese enlace el entrenamiento que hace la laptop del instructor hasta escuchar el resultado.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const OTROS = [
    'Cuando era niño, los domingos tenían un olor especial: pan recién horneado, café de olla y la radio encendida en la cocina. Mi abuela cantaba bajito mientras doblaba la ropa, y yo creía que esa canción la había inventado ella. Años después la escuché en una tienda y me quedé quieto, sonriendo, sin poder explicarle a nadie por qué.',
    '¿Te ha pasado que aprendes algo nuevo y de pronto lo ves en todas partes? Eso me pasó con la programación. Primero fue una página sencilla, después un formulario, y un día me di cuenta de que ya podía resolver problemas reales de mi trabajo. No fue magia: fueron muchas noches de práctica, errores y café.',
    'Buenas tardes a todos y bienvenidos. Hoy vamos a conversar sobre cómo organizar mejor nuestro tiempo. La primera regla es muy simple: anota todo. La segunda, un poco más difícil: decide qué no vas a hacer. Y la tercera, la que más cuesta, es descansar sin culpa. ¿Empezamos?',
    'El mercado se despierta temprano. A las seis ya hay frutas apiladas como pequeñas montañas de colores: mangos, granadillas, plátanos y paltas. La señora del puesto de la esquina siempre me guarda las mejores y me dice: «llévate estas, casero, que están dulcecitas». Y siempre tiene razón.',
    'Hay días en que todo sale mal: se va la luz, el bus no pasa y la lluvia te sorprende sin paraguas. Pero también hay días en que un desconocido te sonríe, alguien te devuelve la billetera que perdiste o tu hijo te abraza sin motivo. Yo prefiero acordarme de esos.',
  ];
  // Primero, el paseo con Toby en partes de ~1 min: cada grabación toma una y la siguiente aparece sola.
  const TOBY = [
    "Esta mañana desperté a las siete y quince. Abrí los ojos lentamente, miré por la ventana y descubrí que el cielo estaba completamente despejado. Los rayos del sol iluminaban las plantas del jardín, mientras una pequeña brisa movía las hojas de los árboles.\nDe pronto, escuché un ruido cerca de la puerta.\n—¿Toby? ¿Eres tú?\n¡Por supuesto que era él! Mi perro estaba esperando su paseo de la mañana. Movía la cola de un lado a otro, daba pequeños saltos y me miraba con una expresión muy divertida.\n—Buenos días, compañero. ¿Estás listo para salir?\nAntes de salir, preparé algunas cosas: una botella de agua, tres galletas para perros, una bolsa pequeña, las llaves y mi teléfono. Revisé mis bolsillos una vez más. Todo estaba listo.\nSalimos de casa a las 7:45 de la mañana. La temperatura era de 22 grados y el parque estaba a unos 350 metros de distancia.",
    "Durante el camino encontramos una bicicleta roja, un automóvil amarillo y una camioneta azul. También vimos a una señora que regaba sus flores, a un joven que llevaba una mochila y a dos niños que jugaban con una pelota.\n—¡Mira, Toby! ¡Una mariposa!\nToby levantó las orejas, observó la mariposa durante unos segundos y continuó caminando como si nada hubiera ocurrido.\nAl llegar al parque, decidí recorrer un sendero diferente. Había tres caminos disponibles: el camino A, el camino B y el camino C. Elegimos el segundo.\nMientras caminábamos, empecé a contar nuestros pasos: uno, dos, tres, cuatro, cinco, seis, siete, ocho, nueve y diez. Después continué contando de diez en diez: veinte, treinta, cuarenta, cincuenta, sesenta, setenta, ochenta, noventa y cien.\n¡Qué rápido pasa el tiempo cuando uno está disfrutando!\nCerca de una fuente encontramos una pequeña tienda. Compré una botella de agua por S/ 2,50 y un paquete de galletas por S/ 3,80. En total, gasté seis soles con treinta céntimos.",
    "La persona que atendía la tienda me preguntó:\n—¿Desea algo más?\n—No, muchas gracias. Eso sería todo.\n—Que tenga un excelente día.\n—Igualmente, hasta luego.\nContinuamos nuestro recorrido. Había rosas, girasoles, margaritas y pequeños arbustos. Escuché el canto de los pájaros, el sonido del agua y el crujido de las ramas bajo mis zapatos.\nToby encontró una pelota cerca de un árbol. Era pequeña, redonda, verde y ligeramente sucia.\n—Espera… ¿De dónde salió esa pelota?\nMiré alrededor, pero no encontré a nadie cerca. Dejamos la pelota donde estaba y seguimos caminando tranquilamente.\nUn poco más adelante, encontramos un cartel que decía: «Zona de descanso». Debajo aparecían algunas letras: A, E, I, O, U. También había otras: B, C, D, F, G, H, J, K, L, M, N, Ñ, P, Q, R, S, T, V, W, X, Y, Z.",
    "Me senté en una banca y respiré profundamente. Toby se acomodó a mi lado.\n—Tranquilo, amigo. Tenemos tiempo.\nPensé en lo agradable que era aquella mañana. No necesitábamos hacer nada extraordinario: caminar, respirar, escuchar y disfrutar eran suficientes.\nDespués de recorrer aproximadamente un kilómetro y medio, decidimos regresar a casa. En el camino recordé que mañana tenía algunas tareas pendientes: ordenar mi habitación, preparar el desayuno, comprar frutas y llamar a un amigo.\nCuando llegamos, Toby bebió agua, comió sus galletas y se acostó sobre su manta favorita.\n—Hasta mañana, pequeño aventurero.\nCerró los ojos lentamente. Yo sonreí, preparé una taza de café y me senté junto a la ventana.\nA veces, los mejores momentos del día son precisamente los más sencillos.",
  ];
  const TEXTOS = [
    ...TOBY.map((texto, i) => ({ texto, titulo: `Toby, parte ${i + 1} de ${TOBY.length}` })),
    ...OTROS.map((texto) => ({ texto, titulo: '' })),
  ];
  const MAX_GRAB = 180, MIN_GRAB = 8, META = 180, MINIMO = 60, MAX_ARCHIVO = 15 * 1024 * 1024;
  const guardado = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  const misVoces = () => { try { return JSON.parse(guardado('entrena-voces') || '[]'); } catch { return []; } };
  const recordar = (token, nombre) => guardado('entrena-voces', JSON.stringify([{ token, nombre, creado: Date.now() },
    ...misVoces().filter((v) => v.token !== token)].slice(0, 10)));
  const olvidar = (token) => guardado('entrena-voces', JSON.stringify(misVoces().filter((v) => v.token !== token)));
  const tokenURL = () => (/^#t=([A-Za-z0-9_-]{24})$/.exec(location.hash) || [])[1] || '';
  const segundos = (s) => { s = Math.round(s || 0); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`; };
  const minutos = (m) => (m < 60 ? `${Math.max(1, Math.round(m))} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${Math.round(m % 60)} min` : ''}`);
  const mb = (b) => `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
  const dec = (x) => (x == null ? '–' : x.toFixed(2).replace('.', ','));
  const S = { token: '', e: null, subiendo: [], subiendoConv: [], grabando: null, texto: 0, firma: '' };
  const pendientes = (e) => !!e && [...(e.conversiones || []), ...(e.textos || []), e.paquete || {}].some((c) => c.estado === 'en_cola' || c.estado === 'procesando');
  function pintaPaquete(e) {
    const q = e.paquete;
    const fecha = (ms) => new Date(ms).toLocaleString('es-PE', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
    const listo = q && q.estado === 'listo';
    const enCurso = q && (q.estado === 'en_cola' || q.estado === 'procesando');
    $('paquete-pedir').hidden = listo || enCurso;
    $('paquete-bajar').hidden = !listo;
    $('paquete-barra').hidden = !(q && q.estado === 'procesando');
    if (q && q.estado === 'procesando') $('paquete-barra-i').style.width = `${Math.max(5, Math.round(q.avance * 100))}%`;
    if (listo) { $('paquete-bajar').href = q.url; $('paquete-bajar').textContent = `Descargar mi voz (.zip, ${Math.round(q.bytes / 1048576)} MB)`; }
    $('paquete-txt').textContent = !q ? ''
      : q.estado === 'en_cola' ? `Pedido. La laptop del instructor lo prepara en cuanto pueda${e.entrenador.conectado ? '' : ' (ahora está apagada)'}; puedes cerrar la página y volver con tu enlace.`
      : q.estado === 'procesando' ? `Preparando y subiendo tu archivo… ${Math.round(q.avance * 100)} %`
      : q.estado === 'listo' ? `Listo. Puedes bajarlo hasta el ${fecha(q.caduca)}; después vuelve a pedirlo.`
      : q.error || 'No se pudo preparar. Vuelve a pedirlo.';
  }
  $('paquete-pedir').addEventListener('click', async () => {
    $('paquete-pedir').disabled = true;
    try { const e = await postJSON(`api/entrenos/${S.token}/paquete`); S.firma = ''; pinta(e); }
    catch (x) { $('paquete-txt').textContent = x.message; }
    finally { $('paquete-pedir').disabled = false; }
  });
  let frases = null;
  function panelFrases() {
    if (!frases) frases = window.PanelFrases($('panel-frases'), {
      pedir: (c) => postJSON(`api/entrenos/${S.token}/textos`, c).then((e) => { S.e = e; S.firma = ''; return e; }),
      quitar: (n) => postJSON(`api/entrenos/${S.token}/textos/${n}/borrar`).then((e) => { S.e = e; S.firma = ''; return e; }),
    });
    return frases;
  }

  function ponTexto() {
    const x = TEXTOS[S.texto];
    $('texto-titulo').textContent = x.titulo ? `Lee en voz alta · ${x.titulo}` : 'Lee en voz alta';
    $('texto-leer').textContent = x.texto;
  }

  async function api(ruta, op = {}) {
    const r = await fetch(ruta, { cache: 'no-store', ...op });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || `Error ${r.status}`), { status: r.status });
    return d;
  }
  const postJSON = (ruta, cuerpo) => api(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
  const aviso = (id, t, bien) => { $(id).textContent = t || ''; $(id).classList.toggle('bien', !!bien); };

  function ponerEstado(d) {
    const est = $('estado');
    const ent = d && d.entrenador;
    const con = ent && ent.conectado;
    est.className = 'estado ' + (!d ? 'mal' : ent.pausado ? 'mal' : con ? 'ok' : '');
    est.querySelector('span').textContent = !d ? 'Sin conexión. Reintentando…'
      : ent.pausado ? 'Entrenamientos en pausa por el instructor'
      : con ? `Laptop del instructor conectada${d.cola != null ? ` · ${d.cola} en cola` : ''}`
      : 'La laptop del instructor está apagada: las voces esperan en la cola';
  }

  // ---------- vista inicial ----------
  function vistaInicio() {
    $('vista-inicio').hidden = false; $('vista-entreno').hidden = true;
    $('nombre').value = guardado('entrena-nombre') || '';
    const voces = misVoces();
    $('mis-voces').hidden = !voces.length;
    const ul = $('mis-voces-lista'); ul.textContent = '';
    for (const v of voces) {
      const li = document.createElement('li');
      const a = document.createElement('a'); a.className = 'enlace'; a.href = `#t=${v.token}`; a.textContent = v.nombre;
      const s = document.createElement('span'); s.className = 'meta'; s.textContent = `Empezada el ${new Date(v.creado).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })}`;
      li.append(a, s); ul.appendChild(li);
    }
    api('api/entrenos-estado').then(ponerEstado).catch(() => ponerEstado(null));
  }
  $('empezar').addEventListener('click', async () => {
    const nombre = $('nombre').value.trim();
    if (nombre.length < 2) { aviso('aviso-inicio', 'Escribe tu nombre.'); $('nombre').focus(); return; }
    if (!$('permiso').checked) { aviso('aviso-inicio', 'Marca la casilla: aquí solo se entrena tu propia voz.'); return; }
    $('empezar').disabled = true; aviso('aviso-inicio', '');
    try {
      const d = await postJSON('api/entrenos', { nombre, permiso: true });
      guardado('entrena-nombre', nombre); recordar(d.token, nombre);
      location.hash = `t=${d.token}`;
    } catch (x) { aviso('aviso-inicio', x.message); }
    finally { $('empezar').disabled = false; }
  });

  // ---------- vista del entrenamiento ----------
  function etapaDe(e) {
    if (e.estado === 'borrador' || e.estado === 'error') return 'muestras';
    if (e.estado === 'en_cola') return 'cola';
    if (e.estado === 'procesando') return e.fase || 'preparando';
    return 'listo';
  }
  function pintaEtapas(e) {
    const orden = ['muestras', 'cola', 'preparando', 'entrenando', 'probando', 'listo'];
    const i = orden.indexOf(etapaDe(e));
    document.querySelectorAll('#etapas li').forEach((li, j) => {
      li.dataset.paso = j < i || e.estado === 'listo' ? 'hecho' : j === i ? 'actual' : '';
      if (j === i && e.estado !== 'listo') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }
  function textoEstado(e) {
    const t = $('estado-txt'); t.textContent = '';
    const b = (s) => { const x = document.createElement('b'); x.textContent = s; return x; };
    const sinMac = !e.entrenador.conectado ? ' La laptop del instructor está apagada ahora: tu voz sigue en la cola y avanza cuando la encienda.' : '';
    if (e.estado === 'borrador') t.append('Sube o graba tus muestras y pulsa ', b('Entrenar mi voz'), '.');
    else if (e.estado === 'error') t.append('No se pudo entrenar. Revisa el aviso, agrega más muestras si hace falta y vuelve a enviarla.');
    else if (e.estado === 'en_cola') t.append(e.puesto === 1 ? b('Eres la siguiente voz. ') : b(`Vas en el puesto ${e.puesto}. `),
      `Espera estimada: ${minutos(e.espera_min)}. Puedes cerrar esta página y volver con tu enlace.${sinMac}`);
    else if (e.estado === 'procesando') {
      const f = { preparando: 'Preparando tus muestras: limpiando silencios y cortándolas en trozos.', entrenando: 'Entrenando tu voz. Es la parte larga.',
        probando: 'Probando tu modelo: convirtiendo una frase con y sin entrenar, y midiendo cuánto se parece a ti.' }[e.fase] || 'Trabajando…';
      t.append(b(`${f} `), `Faltan cerca de ${minutos(e.espera_min)}.`);
    } else t.append(b('¡Tu voz está entrenada! '), 'Escucha el resultado abajo.');
    const barra = e.estado === 'procesando';
    $('barra').hidden = !barra;
    if (barra) $('barra-i').style.width = `${Math.round((e.fase === 'entrenando' ? e.avance : e.fase === 'probando' ? 1 : e.avance) * 100)}%`;
    aviso('aviso-error', e.estado === 'error' ? e.error : '');
  }

  function totalVoz(e) { return (e ? e.muestras.reduce((s, m) => s + (m.dur || 0), 0) : 0) + S.subiendo.reduce((s, m) => s + (m.dur || 0), 0); }
  function pintaMeta(e) {
    const t = totalVoz(e);
    $('meta-i').style.width = `${Math.min(100, (t / (META + 120)) * 100)}%`;
    const txt = $('meta-txt');
    txt.textContent = t < MINIMO ? `${segundos(t)} de voz · mínimo 1 minuto, lo ideal son 3 a 5`
      : t < META ? `${segundos(t)} de voz · ya alcanza; con 3 minutos o más sale mejor` : `${segundos(t)} de voz · muy bien`;
    txt.classList.toggle('bien', t >= MINIMO);
    $('entrenar').disabled = !e || !e.muestras.length || S.subiendo.length > 0;
  }
  function pintaMuestras(e) {
    const ul = $('lista-muestras'); ul.textContent = '';
    const fila = (nombre, meta, extra) => {
      const li = document.createElement('li');
      const p = document.createElement('p'); p.className = 'nom'; p.textContent = nombre;
      li.appendChild(p);
      if (extra.boton) li.appendChild(extra.boton); else li.appendChild(document.createElement('span'));
      const m = document.createElement('span'); m.className = 'meta'; m.textContent = meta; li.appendChild(m);
      if (extra.barra != null) { const b = document.createElement('div'); b.className = 'barra'; const i = document.createElement('i'); i.style.width = `${extra.barra}%`; b.appendChild(i); li.appendChild(b); }
      ul.appendChild(li);
    };
    for (const m of e.muestras) {
      const bt = document.createElement('button'); bt.type = 'button'; bt.className = 'peligro'; bt.textContent = 'Quitar';
      bt.addEventListener('click', () => quitar(m.n, bt));
      fila(m.nombre, [m.dur ? segundos(m.dur) : 'duración por medir', mb(m.bytes)].join(' · '), { boton: bt });
    }
    for (const s of S.subiendo) fila(s.nombre, `${s.dur ? segundos(s.dur) + ' · ' : ''}${mb(s.bytes)} · subiendo ${Math.round(s.avance * 100)} %`, { barra: Math.round(s.avance * 100) });
    if (!e.muestras.length && !S.subiendo.length) { const li = document.createElement('li'); li.className = 'vacio'; li.textContent = 'Todavía no hay muestras.'; ul.appendChild(li); }
    pintaMeta(e);
  }

  function pintaResultado(e) {
    const r = e.resultado || {};
    const a = r.audios || {};
    for (const n of ['tuya', 'fuente', 'antes', 'despues']) {
      const el = $(`a-${n}`);
      el.closest('figure').hidden = !a[n];
      if (a[n] && el.getAttribute('src') !== a[n]) el.src = a[n];
    }
    $('fuente-nombre').textContent = r.fuente_voz ? `dicha por la voz «${r.fuente_voz}»` : 'otra voz';
    $('resultado-intro').textContent = 'Una misma frase, dicha por otra persona, convertida a tu voz: primero con el modelo general y después con el modelo entrenado con tus muestras. Escúchalas en orden.';
    const s = r.similitud || {};
    const hay = s.antes != null && s.despues != null;
    $('parecido').hidden = !hay;
    if (hay) {
      for (const k of ['antes', 'despues', 'fuente']) {
        $(`m-${k}`).style.width = `${Math.max(0, Math.min(1, s[k] || 0)) * 100}%`;
        $(`v-${k}`).textContent = dec(s[k]);
      }
      const gano = s.despues - s.antes;
      $('parecido-txt').textContent = (gano >= 0.08 ? `Entrenar subió el parecido en ${dec(gano)}: el modelo aprendió tu timbre.`
        : gano > 0.02 ? 'Entrenar mejoró un poco el parecido. Con más minutos de voz, y más variados, mejora más.'
        : 'El entrenamiento casi no cambió el parecido. Suele pasar con poca voz o con ruido de fondo: prueba con más minutos en un lugar callado.')
        + ' La escala va de 0 (nada) a 1 (idéntico); dos grabaciones distintas de una misma persona suelen dar entre 0,5 y 0,8.';
    }
    const d = [];
    if (r.voz_s) d.push(`${segundos(r.voz_s)} de tu voz`);
    if (r.clips) d.push(`${r.clips} trozos`);
    if (r.pasos) d.push(`${r.pasos} pasos de entrenamiento`);
    if (r.minutos) d.push(`${minutos(r.minutos)} en la laptop del instructor`);
    $('detalle').textContent = (d.length ? `Se entrenó con ${d.join(' · ')}.` : '') + (r.aviso ? ` ${r.aviso}` : '')
      + (e.modelo ? '' : ' Tu modelo no quedó guardado, así que no puedes convertir otros audios. Pídele al instructor que la vuelva a entrenar.');
  }

  // ---------- convertir otros audios ----------
  // Cada fila se rehace solo si cambió; las demás no se tocan (mover un <audio> en el DOM lo pausa).
  function pintaConv(e) {
    const ul = $('lista-conv');
    const el = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
    const previas = new Map([...ul.children].filter((li) => li.dataset.firma).map((li) => [li.dataset.firma, li]));
    const filas = [];
    for (const c of [...(e.conversiones || [])].reverse()) {
      const firma = JSON.stringify([c.n, c.estado, Math.round((c.avance || 0) * 100), c.puesto, c.espera_min, c.error, c.audio, e.entrenador.conectado]);
      if (previas.has(firma)) { filas.push(previas.get(firma)); continue; }
      const li = el('li'); li.dataset.firma = firma;
      li.appendChild(el('p', 'nom', c.nombre));
      if (c.estado !== 'procesando') {
        const bt = el('button', 'peligro', 'Quitar'); bt.type = 'button';
        bt.addEventListener('click', () => quitarConv(c.n, bt));
        li.appendChild(bt);
      } else li.appendChild(el('span'));
      let meta;
      if (c.estado === 'en_cola') meta = el('span', 'meta', `${c.puesto === 1 ? 'Es el siguiente' : `En cola, puesto ${c.puesto}`} · listo en unos ${minutos(c.espera_min)}${e.entrenador.conectado ? '' : ', cuando se encienda la laptop del instructor'}`);
      else if (c.estado === 'procesando') meta = el('span', 'meta', `Convirtiendo a tu voz… ${Math.round((c.avance || 0) * 100)} % · faltan unos ${minutos(c.espera_min)}`);
      else if (c.estado === 'error') meta = el('span', 'meta mal', c.error || 'No se pudo convertir.');
      else meta = el('span', 'meta', `Con tu voz · ${segundos(c.dur)}${c.recortado ? ' · se convirtió el primer minuto' : ''}`);
      li.appendChild(meta);
      if (c.estado === 'procesando') { const b = el('div', 'barra'); const i = el('i'); i.style.width = `${Math.round((c.avance || 0) * 100)}%`; b.appendChild(i); li.appendChild(b); }
      if (c.estado === 'listo' && c.audio) {
        const a = el('audio'); a.controls = true; a.preload = 'none'; a.src = c.audio; li.appendChild(a);
        const acc = el('div', 'acciones');
        const d = el('a', 'enlace', 'Descargar'); d.href = c.audio; d.download = `${c.nombre.replace(/\.[a-z0-9]{2,5}$/i, '')} - con mi voz.m4a`;
        acc.appendChild(d); li.appendChild(acc);
      }
      filas.push(li);
    }
    for (const s of S.subiendoConv) {
      const li = el('li'); li.appendChild(el('p', 'nom', s.nombre)); li.appendChild(el('span'));
      li.appendChild(el('span', 'meta', `${mb(s.bytes)} · subiendo ${Math.round(s.avance * 100)} %`));
      const b = el('div', 'barra'); const i = el('i'); i.style.width = `${Math.round(s.avance * 100)}%`; b.appendChild(i); li.appendChild(b);
      filas.unshift(li);
    }
    if (!filas.length) filas.push(el('li', 'vacio', 'Todavía no convertiste ningún audio.'));
    const quedan = new Set(filas);
    for (const li of [...ul.children]) if (!quedan.has(li)) li.remove();
    filas.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
  }
  function subirConv(f, dur) {
    const s = { nombre: f.name, bytes: f.size, avance: 0 };
    S.subiendoConv.push(s); pintaConv(S.e);
    return new Promise((ok) => {
      const x = new XMLHttpRequest();
      x.open('POST', `api/entrenos/${S.token}/conversiones?nombre=${encodeURIComponent(f.name)}&dur=${dur ? dur.toFixed(1) : 0}`);
      x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
      let ultimo = 0;
      x.upload.onprogress = (ev) => { if (ev.lengthComputable) { s.avance = ev.loaded / ev.total; if (Date.now() - ultimo > 250) { ultimo = Date.now(); pintaConv(S.e); } } };
      const fin = (e, error) => {
        S.subiendoConv = S.subiendoConv.filter((y) => y !== s);
        if (e) { S.firma = ''; pinta(e); }
        else pintaConv(S.e);
        if (error) aviso('aviso-conv', error);
        ok();
      };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch {}
        if (x.status === 201) fin(d); else fin(null, d.error || (x.status === 413 ? `«${f.name}» pesa demasiado.` : `No se pudo subir «${f.name}».`));
      };
      x.onerror = () => fin(null, `Se cortó la conexión subiendo «${f.name}». Vuelve a intentarlo.`);
      x.send(f);
    });
  }
  async function agregarConv(lista) {
    aviso('aviso-conv', '');
    const f = lista[0];
    if (!f) return;
    if (f.size > MAX_ARCHIVO) { aviso('aviso-conv', `«${f.name}» pesa ${mb(f.size)}: el tope es 15 MB. Recórtalo o súbelo como mp3/m4a.`); return; }
    if (f.type && !/^(audio|video)\//.test(f.type)) { aviso('aviso-conv', `«${f.name}» no es un audio.`); return; }
    const dur = await duracion(f);
    if (dur && dur < 1) { aviso('aviso-conv', `«${f.name}» dura menos de un segundo.`); return; }
    await subirConv(f, dur);
    if (dur > (S.e.max_conv_seg || 60) + 0.5 && !$('aviso-conv').textContent) aviso('aviso-conv', `Dura ${segundos(dur)}: se convierte el primer minuto.`, true);
  }
  $('subir-conv').addEventListener('change', (ev) => { const l = [...(ev.target.files || [])]; ev.target.value = ''; agregarConv(l); });
  const zonaConv = $('soltar-conv');
  zonaConv.addEventListener('dragover', (ev) => { ev.preventDefault(); zonaConv.dataset.encima = 'true'; });
  zonaConv.addEventListener('dragleave', () => { zonaConv.dataset.encima = 'false'; });
  zonaConv.addEventListener('drop', (ev) => { ev.preventDefault(); zonaConv.dataset.encima = 'false'; agregarConv([...(ev.dataTransfer.files || [])]); });
  async function quitarConv(n, bt) {
    bt.disabled = true;
    try { const e = await postJSON(`api/entrenos/${S.token}/conversiones/${n}/borrar`); S.firma = ''; pinta(e); }
    catch (x) { aviso('aviso-conv', x.message); bt.disabled = false; }
  }

  function pinta(e) {
    S.e = e;
    $('titulo-voz').textContent = `La voz de ${e.nombre}`;
    document.title = `${e.nombre} · Entrena tu voz`;
    pintaEtapas(e); textoEstado(e);
    const editable = e.estado === 'borrador' || e.estado === 'error';
    $('panel-muestras').hidden = !editable;
    if (editable) pintaMuestras(e);
    $('panel-resultado').hidden = e.estado !== 'listo';
    if (e.estado === 'listo') pintaResultado(e);
    $('panel-convertir').hidden = !(e.estado === 'listo' && e.modelo);
    $('panel-frases-caja').hidden = $('panel-convertir').hidden;
    $('panel-paquete').hidden = $('panel-convertir').hidden;
    if (!$('panel-paquete').hidden) pintaPaquete(e);
    if (!$('panel-frases-caja').hidden) panelFrases().pintar(e);
    if (!$('panel-convertir').hidden) pintaConv(e);
    $('borrar').disabled = e.estado === 'procesando';
    ponerEstado({ entrenador: e.entrenador });
  }

  async function cargar() {
    if (!S.token) return;
    try {
      const e = await api(`api/entrenos/${S.token}`);
      const firma = JSON.stringify([e.estado, e.fase, Math.round((e.avance || 0) * 100), e.puesto, e.espera_min, e.muestras.length, e.error, e.entrenador,
        e.modelo, (e.conversiones || []).map((c) => [c.n, c.estado, Math.round((c.avance || 0) * 100), c.puesto, c.espera_min]),
        (e.textos || []).map((t) => [t.n, t.estado, Math.round((t.avance || 0) * 10), t.puesto, Math.round(t.espera_s / 10)]),
        e.paquete && [e.paquete.estado, Math.round((e.paquete.avance || 0) * 100), e.paquete.error]]);
      if (firma !== S.firma) { S.firma = firma; pinta(e); }
      recordar(S.token, e.nombre);
    } catch (x) {
      if (x.status === 404) {
        olvidar(S.token);
        $('estado-txt').textContent = 'No encuentro ese entrenamiento: el enlace está incompleto o la voz se borró.';
        $('panel-muestras').hidden = true; $('panel-resultado').hidden = true; $('panel-convertir').hidden = true; $('panel-frases-caja').hidden = true; $('panel-paquete').hidden = true;
        S.token = '';
      } else ponerEstado(null);
    }
  }

  function vistaEntreno(token) {
    S.token = token; S.firma = ''; S.e = null;
    $('vista-inicio').hidden = true; $('vista-entreno').hidden = false;
    const url = `${location.origin}${location.pathname}#t=${token}`;
    $('enlace').value = url;
    $('whatsapp').href = `https://wa.me/?text=${encodeURIComponent(`Mi entrenamiento de voz en JMD Learning: ${url}`)}`;
    $('confirmar').hidden = true;
    ponTexto();
    cargar();
  }
  $('copiar').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('enlace').value); }
    catch { $('enlace').select(); document.execCommand && document.execCommand('copy'); }
    $('copiar').textContent = 'Copiado'; setTimeout(() => { $('copiar').textContent = 'Copiar'; }, 1800);
  });
  $('otro-texto').addEventListener('click', () => { S.texto = (S.texto + 1) % TEXTOS.length; ponTexto(); });

  // ---------- subir muestras ----------
  function duracion(blob) {
    return new Promise((ok) => {
      const u = URL.createObjectURL(blob);
      const a = document.createElement(/^video\//.test(blob.type) ? 'video' : 'audio');
      const fin = (d) => { clearTimeout(t); URL.revokeObjectURL(u); ok(isFinite(d) && d > 0 ? d : 0); };
      const t = setTimeout(() => fin(0), 6000);
      a.preload = 'metadata';
      a.onloadedmetadata = () => fin(a.duration); a.onerror = () => fin(0);
      a.src = u;
    });
  }
  function subir(blob, nombre, dur) {
    const s = { nombre, bytes: blob.size, dur, avance: 0 };
    S.subiendo.push(s); pintaMuestras(S.e);
    return new Promise((ok) => {
      const x = new XMLHttpRequest();
      x.open('POST', `api/entrenos/${S.token}/muestras?nombre=${encodeURIComponent(nombre)}&dur=${dur ? dur.toFixed(1) : 0}`);
      x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
      let ultimo = 0;
      x.upload.onprogress = (ev) => { if (ev.lengthComputable) { s.avance = ev.loaded / ev.total; if (Date.now() - ultimo > 250) { ultimo = Date.now(); pintaMuestras(S.e); } } };
      const fin = (e, error) => {
        S.subiendo = S.subiendo.filter((y) => y !== s);
        if (e) { S.e = e; S.firma = ''; }
        if (error) aviso('aviso-muestras', error);
        pintaMuestras(S.e); ok();
      };
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch {}
        if (x.status === 201) fin(d); else fin(null, d.error || (x.status === 413 ? `«${nombre}» pesa demasiado.` : `No se pudo subir «${nombre}».`));
      };
      x.onerror = () => fin(null, `Se cortó la conexión subiendo «${nombre}». Vuelve a intentarlo.`);
      x.send(blob);
    });
  }
  async function agregarArchivos(lista) {
    aviso('aviso-muestras', '');
    for (const f of lista) {
      if (f.size > MAX_ARCHIVO) { aviso('aviso-muestras', `«${f.name}» pesa ${mb(f.size)}: el tope es 15 MB. Súbelo como mp3/m4a o en partes.`); continue; }
      if (f.type && !/^(audio|video)\//.test(f.type)) { aviso('aviso-muestras', `«${f.name}» no es un audio.`); continue; }
      const dur = await duracion(f);
      await subir(f, f.name, dur);
    }
  }
  $('subir').addEventListener('change', (ev) => { const l = [...(ev.target.files || [])]; ev.target.value = ''; agregarArchivos(l); });
  const zona = $('soltar');
  zona.addEventListener('dragover', (ev) => { ev.preventDefault(); zona.dataset.encima = 'true'; });
  zona.addEventListener('dragleave', () => { zona.dataset.encima = 'false'; });
  zona.addEventListener('drop', (ev) => { ev.preventDefault(); zona.dataset.encima = 'false'; agregarArchivos([...(ev.dataTransfer.files || [])]); });

  async function quitar(n, bt) {
    bt.disabled = true;
    try { S.e = await postJSON(`api/entrenos/${S.token}/muestras/${n}/borrar`); S.firma = ''; pintaMuestras(S.e); }
    catch (x) { aviso('aviso-muestras', x.message); bt.disabled = false; }
  }
  $('entrenar').addEventListener('click', async () => {
    if (totalVoz(S.e) > 0 && totalVoz(S.e) < MINIMO && S.e.muestras.every((m) => m.dur > 0)) {
      aviso('aviso-muestras', `Llevas ${segundos(totalVoz(S.e))} de voz. Necesito al menos 1 minuto; graba o sube un poco más.`); return;
    }
    $('entrenar').disabled = true;
    try { const e = await postJSON(`api/entrenos/${S.token}/enviar`); S.firma = ''; pinta(e); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (x) { aviso('aviso-muestras', x.message); $('entrenar').disabled = false; }
  });

  // ---------- grabar aquí ----------
  function tipoGrabacion() {
    for (const t of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) return t;
    }
    return '';
  }
  async function grabar() {
    aviso('aviso-muestras', '');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      aviso('aviso-muestras', 'Este navegador no puede grabar. Usa Chrome, Edge, Firefox o Safari actualizados, o sube tus audios.'); return;
    }
    let flujo;
    try { flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }); }
    catch { aviso('aviso-muestras', 'No pude usar el micrófono. Dale permiso en el candado de la barra de direcciones y vuelve a intentar.'); return; }
    const tipo = tipoGrabacion();
    const rec = tipo ? new MediaRecorder(flujo, { mimeType: tipo }) : new MediaRecorder(flujo);
    const trozos = [];
    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) trozos.push(ev.data); };
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const an = ac.createAnalyser(); an.fftSize = 512;
    ac.createMediaStreamSource(flujo).connect(an);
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
      $('crono').textContent = `${segundos(s)} / 3 min`;
      if (s >= MAX_GRAB) return parar();
      g.raf = requestAnimationFrame(tic);
    };
    rec.onstop = () => {
      cancelAnimationFrame(g.raf); flujo.getTracks().forEach((t) => t.stop()); ac.close().catch(() => {});
      const dur = (performance.now() - t0) / 1000;
      S.grabando = null;
      $('grabar').dataset.grabando = 'false'; $('grabar-txt').textContent = 'Grabar otra'; $('crono').textContent = 'hasta 3 min';
      if (dur < MIN_GRAB) { aviso('aviso-muestras', `Grabaste ${Math.round(dur)} s. Graba al menos 30 s seguidos.`); return; }
      if (pico < 6) { aviso('aviso-muestras', 'No se oyó nada. Revisa que el micrófono correcto esté activo y graba otra vez.'); return; }
      const t = rec.mimeType || tipo || 'audio/webm';
      const n = (S.e ? S.e.muestras.length : 0) + S.subiendo.length + 1;
      subir(new Blob(trozos, { type: t }), `Grabación ${n}`, dur);
      S.texto = (S.texto + 1) % TEXTOS.length; ponTexto();
    };
    rec.start(1000);
    $('grabar').dataset.grabando = 'true'; $('grabar-txt').textContent = 'Detener';
    tic();
  }
  function parar() { if (S.grabando && S.grabando.rec.state !== 'inactive') S.grabando.rec.stop(); }
  $('grabar').addEventListener('click', () => (S.grabando ? parar() : grabar()));

  // ---------- borrar ----------
  $('borrar').addEventListener('click', () => { $('confirmar').hidden = false; $('si-borrar').focus(); });
  $('no-borrar').addEventListener('click', () => { $('confirmar').hidden = true; });
  $('si-borrar').addEventListener('click', async () => {
    $('si-borrar').disabled = true;
    try { await postJSON(`api/entrenos/${S.token}/borrar`); olvidar(S.token); location.hash = ''; }
    catch (x) { aviso('aviso-error', x.message); }
    finally { $('si-borrar').disabled = false; $('confirmar').hidden = true; }
  });

  function enrutar() { const t = tokenURL(); if (t) vistaEntreno(t); else { S.token = ''; vistaInicio(); } }
  window.addEventListener('hashchange', enrutar);
  enrutar();
  setInterval(() => {
    if (document.hidden) return;
    if (S.token && S.e && !S.subiendo.length && !S.subiendoConv.length && (S.e.estado !== 'listo' || pendientes(S.e))) cargar();
    else if (!S.token) api('api/entrenos-estado').then(ponerEstado).catch(() => ponerEstado(null));
  }, 10000);
  setInterval(() => { if (!document.hidden && S.token && S.e && ((frases && frases.pendientes()) || (S.e.paquete && ['en_cola', 'procesando'].includes(S.e.paquete.estado))) && !S.subiendo.length && !S.subiendoConv.length) cargar(); }, 4000);
})();
