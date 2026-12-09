'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const CLASE = (qs.get('clase') || 'tpe-02').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'tpe-02';
  if (qs.get('vista') === 'galeria') document.body.classList.add('proyectar');
  const esInstructor = qs.has('instructor');
  const G = window.gsap;
  const anima = !!G && !(window.Bocetos && window.Bocetos.quieto);
  const SVG = (id, cls = 'ico') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${id}"/></svg>`;

  // ---------- opciones ----------
  const FUENTES = [
    ['moodboard', 'Moodboard', 'mood', 'El collage de la sesión 1. La IA toma de él colores, texturas y luz; tu texto dice quién es el personaje.'],
    ['dibujo', 'Dibujo', 'lapiz', 'Un dibujo de tu personaje. La IA parte de tus líneas y las transforma.'],
  ];
  const TIPOS = [
    ['estilo', 'Estilo', 'pincel', 'Mismo personaje, otro acabado de dibujo.'],
    ['ropa', 'Ropa', 'polo', 'Cámbiale la ropa; descríbela abajo.'],
    ['color', 'Colores', 'paleta', 'Otra paleta; di cuáles colores abajo.'],
    ['escena', 'Lugar', 'lugar', 'Ponlo en un lugar; descríbelo abajo.'],
  ];
  const ESTILOS = [
    ['anime', 'Anime', '#3aa7e8', 'Líneas limpias y sombras planas (modelo ToonYou).'],
    ['comic', 'Cómic', '#e8423a', 'Tinta negra gruesa, colores planos y trama de puntos.'],
    ['acuarela', 'Acuarela', '#7fb7a4', 'Manchas suaves de color sobre papel con textura.'],
    ['libro', 'Libro infantil', '#e9a23b', 'Ilustración de cuento: gouache y colores cálidos.'],
    ['plastilina', 'Plastilina', '#c46bd1', 'Figura de plastilina en 3D, con luz de estudio.'],
    ['pixel', 'Pixel art', '#4fbf5a', 'Sprite de videojuego de 16 bits, pocos colores.'],
    ['neon', 'Neón', '#ff3fa4', 'Contornos que brillan sobre fondo oscuro.'],
  ];
  const CAMBIOS = {
    moodboard: [['poco', 'Poco', 'Peso 0,35: manda tu texto; del moodboard toma sobre todo los colores.'],
                ['medio', 'Medio', 'Peso 0,50: equilibrio entre tu texto y el ambiente del moodboard.'],
                ['mucho', 'Mucho', 'Peso 0,70: manda el moodboard (texturas, luz, objetos); tu texto pesa menos.']],
    dibujo: [['poco', 'Poco', 'Fuerza 0,45: respeta casi todo tu dibujo; cambia el acabado.'],
             ['medio', 'Medio', 'Fuerza 0,60: conserva la forma y cambia bastante el estilo.'],
             ['mucho', 'Mucho', 'Fuerza 0,75: la IA inventa más; tu personaje puede cambiar.']],
  };
  const TEXTO = {
    moodboard: ['Tu personaje', 'Ej.: una lechuza que camina en dos patas, curiosa, con lentes de bronce y una bolsa de cartas',
      'Qué es, qué forma tiene y qué lleva. Si es un animal, dilo primero. En español: la laptop lo traduce.'],
    estilo: ['Detalle (opcional)', 'Ej.: líneas gruesas, colores pastel', 'En español: la laptop lo traduce.'],
    ropa: ['¿Qué ropa le pones?', 'Ej.: chaqueta de explorador verde y botas marrones', 'En español: la laptop lo traduce.'],
    color: ['¿Qué colores?', 'Ej.: paleta de atardecer, naranja y morado', 'En español: la laptop lo traduce.'],
    escena: ['¿Dónde está?', 'Ej.: en un mercado de Lima al amanecer', 'En español: la laptop lo traduce.'],
  };
  const NOMBRE_TIPO = { moodboard: 'Personaje', tablero: 'Moodboard', animar: 'Animación', ...Object.fromEntries(TIPOS.map((t) => [t[0], t[1]])) };
  // [clave, nombre, icono, ayuda, qué tocar, grupo]
  const MOVIMIENTOS = [
    ['caminar', 'Camina', 'correr', 'Ciclo de 6 cuadros de perfil, dibujados por la IA uno por uno. Cerca de 1 minuto.', 'Toca a tu personaje'],
    ['correr', 'Corre', 'correr', 'Ciclo de carrera de 6 cuadros de perfil, con los brazos bombeando. Cerca de 1 minuto y medio.', 'Toca a tu personaje'],
    ['saltar', 'Salta', 'subir', 'Se agacha, salta y aterriza: 6 cuadros de frente. Cerca de 1 minuto y medio.', 'Toca a tu personaje'],
    ['saludar', 'Saluda', 'mano', 'Saluda con la mano: 6 cuadros de frente. Cerca de 1 minuto y medio.', 'Toca a tu personaje'],
    ['hablar', 'Habla', 'hablar', 'Dice tu frase con voz, la boca se abre con el volumen y sale un globo de cómic. Unos segundos.', 'Toca su boca'],
    ['poses', 'Hoja de poses', 'poses', 'Frente, tres cuartos, perfil y espalda en una sola hoja. Cerca de 1 minuto.', 'Toca a tu personaje'],
  ];
  const NOMBRE_MOV = { lado: 'Corre de lado', frente: 'Corre hacia ti', ...Object.fromEntries(MOVIMIENTOS.map((m) => [m[0], m[1]])) };
  const VOCES = [
    ['serena', 'Cálida', 'Voz de mujer, cálida y suave.'],
    ['vivian', 'Joven', 'Voz de mujer, joven y brillante.'],
    ['uncle_fu', 'Grave', 'Voz de hombre, grave y madura.'],
    ['ryan', 'Con energía', 'Voz de hombre, enérgica y con ritmo.'],
  ];
  const NOMBRE_ESTILO = Object.fromEntries(ESTILOS.map((e) => [e[0], e[1]]));
  const ESTADOS = {
    en_cola: ['En cola', 'reloj', 'Esperando su turno en la laptop.'],
    procesando: ['Dibujando', 'lapiz', 'La laptop lo está generando ahora.'],
    listo: ['Listo', 'check', 'Toca la imagen para verla en grande.'],
    error: ['No salió', 'x', 'La laptop no pudo generarla. Envíalo otra vez.'],
    rechazado: ['Retirado', 'x', 'El instructor lo retiró.'],
  };

  const sel = { intensidad: 'medio', fuente: 'moodboard', tipo: 'estilo', estilo: 'anime', cambio: 'medio', mov: 'caminar', voz: 'serena' };
  const tipoEfectivo = () => (sel.fuente === 'moodboard' ? 'moodboard' : sel.tipo);
  let imagen = '';
  let claveAdmin = '';

  const almacen = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('colaP.' + k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem('colaP.' + k, JSON.stringify(v)); } catch {} },
  };
  let cliente = almacen.get('cliente', '');
  if (!cliente) {
    cliente = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    almacen.set('cliente', cliente);
  }
  const misIds = new Set(almacen.get('mios.' + CLASE, []));
  $('nombre').value = almacen.get('nombre', '');
  $('nombre').addEventListener('input', () => almacen.set('nombre', $('nombre').value.trim()));

  // ---------- globos de ayuda (tooltips como globos de cómic) ----------
  const globo = $('globo');
  let duenoGlobo = null;
  function mostrarGlobo(el) {
    const txt = el.dataset.tip;
    if (!txt) return;
    duenoGlobo = el;
    globo.textContent = txt;
    globo.hidden = false;
    const r = el.getBoundingClientRect();
    const g = globo.getBoundingClientRect();
    const x = Math.min(Math.max(8, r.left + r.width / 2 - 24), window.innerWidth - g.width - 8);
    let y = r.top - g.height - 12;
    const abajo = y < 6;
    globo.classList.toggle('abajo', abajo);
    if (abajo) y = r.bottom + 12;
    globo.style.left = x + 'px'; globo.style.top = y + 'px';
    globo.style.setProperty('--cola-x', Math.min(g.width - 24, Math.max(10, r.left + r.width / 2 - x - 6)) + 'px');
    if (anima) G.fromTo(globo, { scale: 0.85, autoAlpha: 0, transformOrigin: abajo ? '20px 0%' : '20px 100%' }, { scale: 1, autoAlpha: 1, duration: 0.18, ease: 'back.out(2.4)' });
  }
  function ocultarGlobo(el) { if (!el || el === duenoGlobo) { globo.hidden = true; duenoGlobo = null; } }
  document.addEventListener('pointerover', (e) => { const el = e.target.closest('[data-tip]'); if (el && el !== duenoGlobo) mostrarGlobo(el); });
  document.addEventListener('pointerout', (e) => { const el = e.target.closest('[data-tip]'); if (el && !el.contains(e.relatedTarget)) ocultarGlobo(el); });
  document.addEventListener('focusin', (e) => { const el = e.target.closest('[data-tip]'); if (el) mostrarGlobo(el); });
  document.addEventListener('focusout', (e) => { const el = e.target.closest('[data-tip]'); if (el) ocultarGlobo(el); });
  window.addEventListener('scroll', () => ocultarGlobo(), { passive: true });

  // ---------- controles ----------
  function grupo(cont, lista, clave, pintarBoton, alCambiar) {
    cont.innerHTML = '';
    for (const item of lista) {
      const b = document.createElement('button');
      b.type = 'button';
      pintarBoton(b, item);
      b.setAttribute('aria-pressed', String(sel[clave] === item[0]));
      b.addEventListener('click', () => {
        sel[clave] = item[0];
        for (const x of cont.children) x.setAttribute('aria-pressed', String(x === b));
        if (anima) G.fromTo(b, { scale: 0.9 }, { scale: 1, duration: 0.35, ease: 'elastic.out(1.2, 0.5)' });
        alCambiar && alCambiar();
      });
      cont.appendChild(b);
    }
  }
  const conIcono = (b, [, txt, ico, tip]) => { b.innerHTML = `${SVG(ico)}<span>${txt}</span>`; b.dataset.tip = tip; };

  function pintarFuente() {
    const mood = sel.fuente === 'moodboard';
    const [lbl, ej, ayuda] = TEXTO[mood ? 'moodboard' : sel.tipo];
    $('lbl-paso2').textContent = lbl;
    $('detalle').placeholder = ej;
    $('ayuda-detalle').textContent = ayuda;
    $('op-tipo').hidden = mood;
    if (!imagen) $('lbl-subir').textContent = mood ? 'Sube tu moodboard' : 'Sube el dibujo de tu personaje';
    $('ayuda-subir').textContent = imagen ? '' : mood ? 'El collage de la sesión 1: colores, texturas, luz y objetos.' : 'Una foto de frente y con buena luz también sirve.';
    $('lbl-cambio-txt').textContent = mood ? '¿Cuánto manda tu moodboard?' : '¿Cuánto se aleja de tu dibujo?';
    grupo($('op-cambio'), CAMBIOS[sel.fuente], 'cambio', (b, [, txt, tip]) => { b.textContent = txt; b.dataset.tip = tip; });
    $('lbl-cambio').dataset.tip = mood
      ? 'El peso dice cuánto copia la IA del moodboard frente a lo que escribiste.'
      : 'La fuerza dice cuánto ruido se agrega a tu dibujo antes de redibujarlo: más fuerza, más cambio.';
  }
  grupo($('op-fuente'), FUENTES, 'fuente', conIcono, () => {
    pintarFuente();
    if (anima && sel.fuente === 'dibujo') G.from('#op-tipo button', { y: -6, autoAlpha: 0, duration: 0.25, stagger: 0.04 });
  });
  grupo($('op-tipo'), TIPOS, 'tipo', conIcono, pintarFuente);
  grupo($('op-estilo'), ESTILOS, 'estilo', (b, [, txt, color, tip]) => {
    b.innerHTML = `<span class="muestra" style="background:${color}"></span><span>${txt}</span>`; b.dataset.tip = tip;
  });
  pintarFuente();

  const det = $('detalle');
  det.addEventListener('input', () => {
    const n = det.value.length;
    $('contador').textContent = `${n}/160`;
    $('contador').classList.toggle('lleno', n >= 150);
  });
  det.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) enviar(); });

  // ---------- asistente de 3 pasos ----------
  let pasoActual = 1;
  function irA(n, foco) {
    pasoActual = n; almacen.set('paso', n);
    for (const i of [1, 2, 3]) {
      $('tab-' + i).setAttribute('aria-selected', String(i === n));
      $('panel-' + i).hidden = i !== n;
    }
    if (anima) G.from('#panel-' + n + ' > *', { y: 10, autoAlpha: 0, duration: 0.3, stagger: 0.04, ease: 'power2.out' });
    if (foco) $('tab-' + n).focus();
  }
  for (const i of [1, 2, 3]) $('tab-' + i).addEventListener('click', () => irA(i));
  $('pasos').addEventListener('keydown', (ev) => {
    const d = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
    if (d) { ev.preventDefault(); irA(((pasoActual - 1 + d + 3) % 3) + 1, true); }
  });
  $('saltar-2').addEventListener('click', () => irA(2));
  $('tema').addEventListener('input', () => {
    const n = $('tema').value.length;
    $('contador-tema').textContent = `${n}/160`; $('contador-tema').classList.toggle('lleno', n >= 150);
  });
  const aviso1 = (t, tipo) => { const a = $('aviso-1'); a.textContent = t; a.className = 'aviso ' + (tipo || ''); };
  $('enviar-tablero').addEventListener('click', async () => {
    const nombre = $('nombre').value.trim(), tema = $('tema').value.trim();
    if (tema.length < 3) { $('tema').focus(); return aviso1('Escribe de qué trata tu mundo.', 'mal'); }
    if (!nombre) { $('nombre').focus(); return aviso1('Firma con tu nombre arriba.', 'mal'); }
    const btn = $('enviar-tablero'); btn.disabled = true; aviso1('Enviando…');
    try {
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: 'tablero', detalle: tema }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      aviso1(d.posicion > 1 ? `Enviado: vas en el puesto ${d.posicion}. Cuando salga, aparece aquí abajo.` : 'Enviado: eres el siguiente. Cuando salga, aparece aquí abajo.', 'ok');
      refrescar();
    } catch (e) { aviso1(e.message, 'mal'); }
    finally { btn.disabled = false; }
  });
  let moodElegido = '';
  async function usarMoodboard(e) {
    if (sel.fuente !== 'moodboard') $('op-fuente').children[0].click();
    irA(2);
    try {
      const r = await fetch(e.salida); if (!r.ok) throw new Error();
      const b = await r.blob();
      await cargarImagen(new File([b], 'moodboard.png', { type: b.type || 'image/png' }));
      moodElegido = e.id; ultimoListas = ''; pintarListas(ultimosDatos);
      aviso('Moodboard listo. Ahora describe a tu personaje.', 'ok');
      det.focus();
    } catch { aviso('No se pudo traer ese moodboard. Intenta otra vez.', 'mal'); }
  }
  // «Mi versión»: un personaje de la galería entra al paso 2 como dibujo de partida.
  async function usarComoDibujo(e) {
    if (sel.fuente !== 'dibujo') $('op-fuente').children[1].click();
    irA(2);
    try {
      const r = await fetch(e.salida); if (!r.ok) throw new Error();
      const b = await r.blob();
      await cargarImagen(new File([b], 'personaje.png', { type: b.type || 'image/png' }));
      aviso(`Partes del personaje de ${e.nombre}. Elige qué cambiar, el estilo y cuánto se aleja.`, 'ok');
      det.focus();
    } catch { aviso('No se pudo traer ese personaje. Intenta otra vez.', 'mal'); }
  }
  function ficha(e, txt, alElegir, elegido) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'ficha' + (elegido ? ' elegida' : '');
    b.innerHTML = `<img alt="" loading="lazy" src="${e.salida}"><span>${SVG(elegido ? 'check' : 'avion')}${txt}</span>`;
    b.dataset.tip = e.detalle ? `«${e.detalle}»` : '';
    b.addEventListener('click', () => alElegir(e));
    return b;
  }
  let ultimoListas = '', ultimosDatos = null;
  function pintarListas(d) {
    if (!d) return;
    const mios = d.encargos.filter((e) => misIds.has(e.id)).reverse();
    const tableros = mios.filter((e) => e.tipo === 'tablero' && e.estado === 'listo');
    const personajes = mios.filter((e) => e.estado === 'listo' && e.tipo !== 'tablero' && e.tipo !== 'animar');
    const enCurso = (f) => mios.some((e) => f(e) && (e.estado === 'en_cola' || e.estado === 'procesando'));
    const firma = JSON.stringify([tableros.map((e) => e.id), personajes.map((e) => e.id), moodElegido,
      enCurso((e) => e.tipo === 'tablero'), enCurso((e) => e.tipo !== 'tablero' && e.tipo !== 'animar')]);
    if (firma === ultimoListas) return;
    ultimoListas = firma;
    const l1 = $('lista-1'); l1.innerHTML = '';
    if (tableros.length) l1.insertAdjacentHTML('beforeend', '<p class="rotulo-chico">Tus moodboards · toca uno para usarlo</p>');
    for (const e of tableros) {
      const par = document.createElement('div'); par.className = 'ficha-par';
      par.appendChild(ficha(e, 'Usar en el paso 2', usarMoodboard, e.id === moodElegido));
      const bc = document.createElement('button'); bc.type = 'button'; bc.className = 'btn-linea btn-corregir';
      bc.innerHTML = `${SVG('lapiz')}<span>Corregir</span>`;
      bc.addEventListener('click', () => abrirCorrector(e));
      const bp = document.createElement('button'); bp.type = 'button'; bp.className = 'btn-linea';
      bp.innerHTML = `${SVG('prompt')}<span>Prompts</span>`; bp.dataset.tip = 'Prompts: el texto exacto de cada pieza.';
      bp.addEventListener('click', () => abrirPrompts(e));
      par.appendChild(bc); par.appendChild(bp); l1.appendChild(par);
    }
    if (enCurso((e) => e.tipo === 'tablero')) l1.insertAdjacentHTML('beforeend', '<p class="nota">Tu moodboard se está dibujando…</p>');
    const l2 = $('lista-2'); l2.innerHTML = '';
    l2.hidden = !tableros.length;
    for (const e of tableros) l2.appendChild(ficha(e, e.id === moodElegido ? 'Elegido' : 'Usar', usarMoodboard, e.id === moodElegido));
    const l3 = $('lista-3'); l3.innerHTML = '';
    for (const e of personajes) {
      const par = document.createElement('div'); par.className = 'ficha-par';
      par.appendChild(ficha(e, 'Animar', abrirEstudio, false));
      const bm = document.createElement('button'); bm.type = 'button'; bm.className = 'btn-linea';
      bm.innerHTML = `${SVG('lapiz')}<span>Modificar</span>`; bm.dataset.tip = 'Cambia un detalle y conserva lo demás (FLUX.2 klein).';
      bm.addEventListener('click', () => abrirRetoque(e));
      par.appendChild(bm); l3.appendChild(par);
    }
    $('vacio-3').hidden = personajes.length > 0;
    $('vacio-3').textContent = enCurso((e) => e.tipo !== 'tablero' && e.tipo !== 'animar')
      ? 'Tu personaje se está dibujando. Aparece aquí en cuanto esté listo.'
      : 'Aún no tienes personajes listos. Créalo en el paso 2: tarda unos 30 segundos.';
  }

  // ---------- subir imagen (se reduce a 1024 px antes de enviar) ----------
  async function cargarImagen(archivo) {
    if (!archivo || !/^image\/(png|jpeg|webp)$/.test(archivo.type)) return aviso('Sube una imagen PNG, JPG o WEBP.', 'mal');
    const url = URL.createObjectURL(archivo);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
      const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      imagen = c.toDataURL('image/jpeg', 0.92);
      const vp = $('vista-previa');
      vp.src = imagen; vp.hidden = false;
      $('zona-subir').classList.add('con-imagen');
      $('lbl-subir').textContent = 'Cambiar imagen';
      pintarFuente();
      aviso('', '');
      if (anima) G.fromTo(vp, { rotation: -4, scale: 0.8, autoAlpha: 0 }, { rotation: 0, scale: 1, autoAlpha: 1, duration: 0.5, ease: 'back.out(1.8)' });
    } catch {
      aviso('No se pudo leer esa imagen. Prueba con otra.', 'mal');
    } finally { URL.revokeObjectURL(url); }
  }
  $('archivo').addEventListener('change', (e) => { moodElegido = ''; cargarImagen(e.target.files[0]); });
  const zona = $('zona-subir');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
  zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('encima'); cargarImagen(e.dataTransfer.files[0]); });

  function aviso(txt, tipo) {
    const a = $('aviso'); a.textContent = txt; a.className = 'aviso ' + (tipo || '');
    if (anima && txt && tipo === 'mal') G.fromTo(a, { x: -5 }, { x: 0, duration: 0.4, ease: 'elastic.out(1.4, 0.3)' });
  }

  // Avioncito de papel que vuela del botón a «Tus versiones», en arco.
  function volarAvion() {
    if (!anima) return;
    const b = $('enviar').getBoundingClientRect();
    const d = $('mios').getBoundingClientRect();
    const av = document.createElement('div');
    av.className = 'avion'; av.innerHTML = SVG('avion', '');
    document.body.appendChild(av);
    const x0 = b.left + b.width / 2 - 15, y0 = b.top - 10, x1 = d.left + 40, y1 = d.top + 10;
    const v = { t: 0 };
    G.set(av, { left: 0, top: 0, x: x0, y: y0 });
    G.timeline({ onComplete: () => av.remove() })
      .to(v, { t: 1, duration: 0.9, ease: 'power1.inOut', onUpdate() {
        const t = v.t;
        G.set(av, { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 110, rotation: -25 + 45 * t });
      } })
      .to(av, { duration: 0.2, scale: 0.4, autoAlpha: 0 });
  }

  async function enviar() {
    const nombre = $('nombre').value.trim();
    if (!imagen) return aviso(sel.fuente === 'moodboard' ? 'Primero sube tu moodboard.' : 'Primero sube el dibujo de tu personaje.', 'mal');
    if (sel.fuente === 'moodboard' && det.value.trim().length < 3) { det.focus(); return aviso('Describe a tu personaje en una frase.', 'mal'); }
    if (!nombre) { $('nombre').focus(); return aviso('Firma tu pedido con tu nombre.', 'mal'); }
    const btn = $('enviar');
    btn.disabled = true; aviso('Enviando…', '');
    if (anima) G.fromTo(btn, { scaleX: 1.12, scaleY: 0.85 }, { scaleX: 1, scaleY: 1, duration: 0.5, ease: 'elastic.out(1.2, 0.4)' });
    try {
      const r = await fetch('api/encargos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: tipoEfectivo(), estilo: sel.estilo, cambio: sel.cambio,
          detalle: det.value.trim(), imagen }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      if (window.innerWidth < 860) $('mios').scrollIntoView({ behavior: anima ? 'smooth' : 'auto', block: 'start' });
      else volarAvion();
      aviso(d.posicion > 1 ? `Enviado: vas en el puesto ${d.posicion}.` : 'Enviado: eres el siguiente.', 'ok');
      refrescar();
    } catch (e) { aviso(e.message, 'mal'); }
    finally { btn.disabled = false; }
  }
  $('enviar').addEventListener('click', enviar);

  // ---------- viñetas (se actualizan en su sitio, sin repintar todo) ----------
  const vinetas = new Map();   // "m:id" o "g:id" -> { el, estado, posicion, lapiz, conAdmin }
  function escapar(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function crearVineta(e, conAdmin) {
    const el = document.createElement('article');
    el.className = 'vineta' + (['caminar', 'correr', 'saltar', 'saludar'].includes(e.movimiento) ? ' ciclo' : '');
    el.style.rotate = ((parseInt(e.id.slice(-2), 36) % 5) - 2) * 0.4 + 'deg';
    el.innerHTML = `
      <button type="button" class="par" aria-label="Ver en grande la versión de ${escapar(e.nombre)}">
        <div class="hueco"></div>
        ${e.entrada ? `<img class="ref" alt="${e.tipo === 'moodboard' ? 'Moodboard' : e.tipo === 'animar' ? 'Imagen animada' : 'Referencia'}" loading="lazy" src="${e.entrada}">` : ''}
        ${e.tipo === 'animar' ? `<span class="cinta">${SVG({ hablar: 'hablar', poses: 'poses', saltar: 'subir', saludar: 'mano' }[e.movimiento] || 'correr')}${NOMBRE_MOV[e.movimiento] || ''}</span>` : ''}
      </button>
      <div class="pie">
        <span class="quien"></span>
        <span class="que"></span>
        <div class="fila"><span class="estado"></span><span class="acciones"></span></div>
        <div class="avance" hidden><span class="avance-txt"></span><span class="avance-pct"></span><span class="avance-barra"><i></i></span></div>
      </div>`;
    el.querySelector('.quien').textContent = e.nombre;
    const que = e.tipo === 'animar'
      ? `Animación · ${NOMBRE_MOV[e.movimiento] || e.movimiento}` + (e.frase ? ` · «${e.frase}»` : '')
      : e.tipo === 'tablero' && e.base ? `Moodboard · corrige ${PIEZAS[e.pieza] || e.pieza} · «${e.correccion}»`
      : e.tipo === 'tablero' ? `Moodboard · «${e.detalle}»`
      : `${NOMBRE_TIPO[e.tipo] || e.tipo} · ${NOMBRE_ESTILO[e.estilo] || e.estilo} · ${e.cambio}` + (e.detalle ? ` · «${e.detalle}»` : '');
    const queTotal = e.retoque ? `${e.tipo === 'animar' ? 'Hoja de poses' : NOMBRE_TIPO[e.tipo] || e.tipo} · modifica: «${e.retoque}»` : que;
    el.querySelector('.que').textContent = queTotal;
    el.querySelector('.que').title = queTotal;
    el.querySelector('.par').addEventListener('click', () => { if (el._e && el._e.salida) abrirVisor(el._e); });
    return { el, estado: '', posicion: 0, lapiz: null, conAdmin };
  }
  // Avance en vivo del pedido que la laptop está haciendo: fase, imagen y paso de difusión.
  function textoAvance(p) {
    if (!p) return ['La laptop está trabajando…', null];
    const pct = p.total ? Math.min(100, Math.round((p.hecho || 0) / p.total * 100)) : null;
    return [p.fase || 'Trabajando…', pct];
  }
  function pintarBarra(barra, pct) {
    barra.classList.toggle('sin-dato', pct === null);
    barra.querySelector('i').style.setProperty('--p', (pct ?? 0) + '%');
  }
  function pintarAvance(el, e) {
    const av = el.querySelector('.avance');
    if (!av) return;
    av.hidden = e.estado !== 'procesando';
    if (av.hidden) return;
    const [fase, pct] = textoAvance(e.progreso);
    av.querySelector('.avance-txt').textContent = fase;
    av.querySelector('.avance-pct').textContent = pct === null ? '' : pct + ' %';
    pintarBarra(av.querySelector('.avance-barra'), pct);
  }
  function actualizarVineta(v, e, celebrable) {
    v.el._e = e;
    pintarAvance(v.el, e);
    if (v.estado === e.estado && !(e.estado === 'en_cola' && v.posicion !== e.posicion)) return;
    const par = v.el.querySelector('.par');
    if (v.lapiz) { v.lapiz.quitar(); v.lapiz = null; }
    let slot = par.children[0];
    if (e.estado === 'listo') {
      let img;
      if (e.tipo === 'animar' && e.movimiento !== 'poses') {   // en bucle y sin sonido en la viñeta; con sonido en el visor
        img = document.createElement('video');
        Object.assign(img, { className: 'resultado', muted: true, loop: true, autoplay: true, playsInline: true, preload: 'metadata', src: e.salida });
        img.setAttribute('aria-label', 'Animación generada');
      } else {
        img = new Image(); img.className = 'resultado' + (e.movimiento === 'poses' ? ' ancha' : ''); img.src = e.salida;
        img.alt = e.movimiento === 'poses' ? 'Hoja de poses: frente, tres cuartos, perfil y espalda' : 'Versión generada';
      }
      slot.replaceWith(img);
      if (anima && celebrable && v.estado) celebrar(v.el, img);
    } else {
      if (slot.tagName === 'IMG' || slot.tagName === 'VIDEO') { const h = document.createElement('div'); h.className = 'hueco'; slot.replaceWith(h); slot = h; }
      slot.innerHTML = e.estado === 'en_cola' ? `<span class="puesto">#${e.posicion}<small>en cola</small></span>` : '';
      if (e.estado === 'procesando' && window.Bocetos) v.lapiz = window.Bocetos.lapiz(slot);
      if (e.estado === 'error' || e.estado === 'rechazado') slot.innerHTML = `<span class="sello">${ESTADOS[e.estado][0]}</span>`;
    }
    par.disabled = e.estado !== 'listo';
    const [txt, ico, tip] = ESTADOS[e.estado] || [e.estado, 'reloj', ''];
    const est = v.el.querySelector('.estado');
    est.className = 'estado ' + e.estado;
    est.innerHTML = `${SVG(ico)}${txt}${e.estado === 'listo' && e.segundos ? ` · ${Math.round(e.segundos)} s` : ''}`;
    est.dataset.tip = e.nota ? `${tip} (${e.nota})` : tip;
    const acc = v.el.querySelector('.acciones');
    acc.innerHTML = '';
    if (e.salida) {
      const video = e.tipo === 'animar' && e.movimiento !== 'poses';
      acc.insertAdjacentHTML('beforeend', `<a class="btn-linea" href="${e.salida}" download="personaje-${e.id}.${video ? 'mp4' : 'png'}" data-tip="${video ? 'Descarga el video (MP4).' : 'Descarga la imagen.'}">${SVG('bajar')}<span class="sr">Descargar</span></a>`);
      const bm = document.createElement('button'); bm.type = 'button'; bm.className = 'btn-linea';
      bm.innerHTML = `${SVG('chispa')}<span class="sr">Cómo se hizo</span>`; bm.dataset.tip = 'Cómo se hizo: la traza técnica paso a paso.';
      bm.addEventListener('click', () => abrirMagia(e));
      acc.appendChild(bm);
      const bp = document.createElement('button'); bp.type = 'button'; bp.className = 'btn-linea';
      bp.innerHTML = `${SVG('prompt')}<span class="sr">Prompts</span>`; bp.dataset.tip = 'Prompts: el texto exacto que recibió cada modelo.';
      bp.addEventListener('click', () => abrirPrompts(e));
      acc.appendChild(bp);
      if (e.hoja) acc.insertAdjacentHTML('beforeend', `<a class="btn-linea" href="${e.hoja}" download="sprites-${e.id}.png" data-tip="Descarga los 6 cuadros en una fila (hoja de sprites) para usarlos en un juego o editor.">${SVG('mood')}<span class="sr">Hoja de sprites</span></a>`);
      if (e.tipo === 'tablero' && !v.conAdmin) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea btn-animar';
        b.innerHTML = `${SVG('avion')}<span>Usar</span>`; b.dataset.tip = 'Úsalo como referencia para crear tu personaje (paso 2).';
        b.addEventListener('click', () => usarMoodboard(e));
        acc.appendChild(b);
        const bc = document.createElement('button'); bc.type = 'button'; bc.className = 'btn-linea';
        bc.innerHTML = `${SVG('lapiz')}<span class="sr">Corregir</span>`; bc.dataset.tip = 'Corrige una pieza del collage con la misma semilla.';
        bc.addEventListener('click', () => abrirCorrector(e));
        acc.appendChild(bc);
      } else if (e.tipo !== 'animar' && !v.conAdmin) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea btn-animar';
        b.innerHTML = `${SVG('correr')}<span>Animar</span>`; b.dataset.tip = 'Haz que corra o que hable.';
        b.addEventListener('click', () => abrirEstudio(e));
        acc.appendChild(b);
      }
      if (v.conAdmin && e.tipo === 'tablero') {          // galería: cualquiera puede partir del moodboard de otro
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea btn-animar';
        b.innerHTML = `${SVG('mood')}<span>Crear</span>`;
        b.dataset.tip = 'Hacer personaje: crea el tuyo con este moodboard como referencia (paso 2).';
        b.addEventListener('click', () => usarMoodboard(e));
        acc.appendChild(b);
      } else if (v.conAdmin && e.tipo !== 'animar') {     // galería: animar o hacer tu versión de un personaje
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea btn-animar';
        b.innerHTML = `${SVG('correr')}<span>Animar</span>`; b.dataset.tip = 'Anima este personaje: camina, corre, habla o su hoja de poses.';
        b.addEventListener('click', () => abrirEstudio(e));
        acc.appendChild(b);
        const bv = document.createElement('button'); bv.type = 'button'; bv.className = 'btn-linea';
        bv.innerHTML = `${SVG('lapiz')}<span class="sr">Mi versión</span>`; bv.dataset.tip = 'Mi versión: parte de este personaje como dibujo y crea el tuyo (paso 2).';
        bv.addEventListener('click', () => usarComoDibujo(e));
        acc.appendChild(bv);
      }
      if (!v.conAdmin && misIds.has(e.id) && e.tipo !== 'tablero' && (e.tipo !== 'animar' || e.movimiento === 'poses')) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea';
        b.innerHTML = `${SVG('lapiz')}<span class="sr">Modificar</span>`;
        b.dataset.tip = e.tipo === 'animar' ? 'Modifica la hoja de poses: «capa violeta», «sin sombrero»…' : 'Modifica tu personaje: «capa violeta», «que sonría»…';
        b.addEventListener('click', () => abrirRetoque(e));
        acc.appendChild(b);
      }
    }
    if (v.conAdmin && claveAdmin) {
      for (const [accion, ico2, tip2] of [['ocultar', 'ojo', 'Ocultar de la galería'], ['reintentar', 'reloj', 'Volver a ponerlo en la cola']]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-linea';
        b.innerHTML = `${SVG(ico2)}<span class="sr">${tip2}</span>`; b.dataset.tip = tip2;
        b.addEventListener('click', () => admin(`${accion}/${e.id}`));
        acc.appendChild(b);
      }
    }
    v.estado = e.estado; v.posicion = e.posicion;
  }
  // «¡Listo!»: estallido de cómic y la imagen que se descubre de izquierda a derecha.
  function celebrar(el, img) {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('class', 'estallido'); s.setAttribute('viewBox', '0 0 92 70'); s.setAttribute('aria-hidden', 'true');
    const pts = [];
    for (let i = 0; i < 20; i++) { const r = i % 2 ? 22 : 36; const a = (i / 20) * Math.PI * 2; pts.push(`${(46 + Math.cos(a) * r * 1.25).toFixed(1)},${(35 + Math.sin(a) * r * 0.9).toFixed(1)}`); }
    s.innerHTML = `<polygon points="${pts.join(' ')}"/><text x="46" y="41" text-anchor="middle">¡Listo!</text>`;
    el.appendChild(s);
    G.timeline({ onComplete: () => s.remove() })
      .from(s, { scale: 0, rotation: -25, transformOrigin: '50% 50%', duration: 0.45, ease: 'back.out(3)' })
      .fromTo(img, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.7, ease: 'power2.out' }, 0)
      .fromTo(el, { y: 0 }, { y: -6, duration: 0.12, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0)
      .to(s, { autoAlpha: 0, scale: 0.6, duration: 0.3 }, 1.8);
  }

  let primeraVez = true;
  function sincronizar(cont, lista, prefijo, conAdmin) {
    const vivos = new Set();
    const nuevas = [];
    lista.forEach((e, i) => {
      const k = prefijo + e.id; vivos.add(k);
      let v = vinetas.get(k);
      if (!v) { v = crearVineta(e, conAdmin); vinetas.set(k, v); nuevas.push(v.el); }
      actualizarVineta(v, e, !primeraVez);
      if (cont.children[i] !== v.el) cont.insertBefore(v.el, cont.children[i] || null);
    });
    for (const [k, v] of vinetas) if (k.startsWith(prefijo) && !vivos.has(k)) { if (v.lapiz) v.lapiz.quitar(); v.el.remove(); vinetas.delete(k); }
    if (anima && nuevas.length) G.from(nuevas, { y: 18, autoAlpha: 0, duration: 0.45, stagger: 0.06, ease: 'back.out(1.6)' });
  }

  function abrirVisor(e) {
    const mood = e.tipo === 'moodboard';
    $('visor-a').closest('figure').hidden = !e.entrada;
    $('visor-a').src = e.entrada; $('visor-a').alt = mood ? 'Moodboard' : 'Referencia';
    $('visor-a-txt').textContent = mood ? 'Moodboard' : 'Referencia';
    const video = e.tipo === 'animar' && e.movimiento !== 'poses';
    $('visor-b').hidden = video; $('visor-v').hidden = !video;
    if (video) { $('visor-v').src = e.salida; $('visor-v').muted = false; $('visor-v').play().catch(() => {}); }
    else { $('visor-b').src = e.salida; $('visor-v').removeAttribute('src'); }
    $('visor').classList.toggle('con-poses', e.movimiento === 'poses');
    $('visor-txt').textContent = e.tipo === 'tablero' ? `${e.nombre} · Moodboard` : e.tipo === 'animar' ? `${e.nombre} · ${NOMBRE_MOV[e.movimiento] || ''}` : `${e.nombre} · ${NOMBRE_ESTILO[e.estilo] || e.estilo} · ${e.cambio}`;
    $('visor').hidden = false; $('visor-cerrar').focus();
    if (anima) G.from('#visor figure', { y: 30, rotation: (i) => (i ? 3 : -3), autoAlpha: 0, duration: 0.4, stagger: 0.08, ease: 'back.out(1.5)' });
  }
  const cerrarVisor = () => { $('visor').hidden = true; $('visor-v').pause(); };
  $('visor-cerrar').addEventListener('click', cerrarVisor);
  $('visor').addEventListener('click', (ev) => { if (ev.target === $('visor')) cerrarVisor(); });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { cerrarVisor(); cerrarEstudio(); cerrarMagia(); cerrarPrompts(); cerrarRetoque(); cerrarCorrector(); ocultarGlobo(); } });

  // ---------- corrector del moodboard ----------
  const PIEZAS = { mundo: 'Mundo', personaje: 'Habitantes', objetos: 'Objetos', material: 'Patrón', luz: 'Luz y color', forma: 'Stickers' };
  // Mismos rectángulos que moodboard.py (LAYOUT), en píxeles del tablero de 1024×768, en orden de pegado.
  const LAYOUT = [['luz', 26, 484, 380, 222], ['mundo', 22, 80, 470, 352], ['objetos', 760, 22, 226, 226],
    ['personaje', 512, 60, 224, 280], ['forma', 688, 300, 200, 200], ['material', 438, 392, 230, 230]];
  const corr = { base: null, pieza: '', info: {}, analisis: '', sondeo: 0 };
  const avisoCorr = (t, tipo) => { const a = $('aviso-corr'); a.textContent = t; a.className = 'aviso ' + (tipo || ''); };
  function pintarZonas(resaltada) {
    const svg = $('corr-zonas'); svg.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    for (const [k, x, y, w, h] of LAYOUT) {
      const g = document.createElementNS(ns, 'g');
      const inf = corr.info[k] || {};
      g.setAttribute('class', 'zona' + (inf.alerta ? ' alerta' : '') + (k === corr.pieza ? ' elegida' : '') + (k === resaltada ? ' sugerida' : ''));
      g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button');
      g.setAttribute('aria-label', `${PIEZAS[k]}${inf.alerta ? ' (salió borrosa)' : ''}`);
      g.innerHTML = `<rect x="${x - 8}" y="${y - 8}" width="${w + 16}" height="${h + 40}" rx="6"/>` +
        `<text x="${x + 6}" y="${y + 26}">${PIEZAS[k]}${inf.alerta ? ' · ¿borrosa?' : ''}</text>`;
      const elegir = () => elegirPieza(k);
      g.addEventListener('click', elegir);
      g.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); elegir(); } });
      svg.appendChild(g);
    }
  }
  function pintarChipsPiezas() {
    const c = $('corr-piezas'); c.innerHTML = '';
    for (const [k, txt] of [['', 'Que elija el asistente'], ...Object.entries(PIEZAS)]) {
      const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = `<span>${txt}</span>${corr.info[k]?.alerta ? ' <b class="punto-alerta" aria-label="borrosa">!</b>' : ''}`;
      b.setAttribute('aria-pressed', String(corr.pieza === k));
      b.addEventListener('click', () => elegirPieza(k));
      c.appendChild(b);
    }
  }
  function elegirPieza(k) {
    corr.pieza = k; corr.analisis = ''; $('corr-analisis').hidden = true; avisoCorr('');
    pintarZonas(); pintarChipsPiezas();
    const inf = corr.info[k];
    $('corr-actual').hidden = !inf;
    if (inf) $('corr-actual').innerHTML = `<b>Prompt actual de «${PIEZAS[k]}»</b> · semilla ${escapar(inf.semilla)}<br><code>${escapar(inf.prompt)}</code>`;
  }
  async function abrirCorrector(e) {
    corr.base = e; corr.pieza = ''; corr.info = {}; corr.analisis = '';
    $('corr-img').src = e.salida; $('corr-texto').value = ''; $('contador-corr').textContent = '0/160';
    $('corr-analisis').hidden = true; $('corr-actual').hidden = true; avisoCorr('');
    $('corr-asistente').textContent = 'Revisando las piezas…';
    $('corrector').hidden = false; $('corr-cerrar').focus();
    if (anima) G.from('#corrector .corrector', { y: 24, autoAlpha: 0, duration: 0.35, ease: 'back.out(1.6)' });
    pintarZonas(); pintarChipsPiezas();
    try {
      const d = await (await fetch(`api/encargos/${encodeURIComponent(e.id)}/traza`, { cache: 'no-store' })).json();
      for (const p of d.pasos || []) if (p.det && PIEZAS[p.det.clave]) corr.info[p.det.clave] = p.det;
    } catch {}
    const n = Object.keys(corr.info).length;
    const malas = Object.entries(corr.info).filter(([, v]) => v.alerta).map(([k]) => k);
    $('corr-analizar').disabled = n < 6;
    if (n < 6) $('corr-asistente').textContent = 'Este moodboard es de antes de las piezas: genera uno nuevo en el paso 1 para corregirlo por partes.';
    else if (malas.length) {
      $('corr-asistente').innerHTML = `${SVG('chispa')} Te sugiero corregir <b>${malas.map((k) => PIEZAS[k]).join('</b> y <b>')}</b>: salió con menos de la mitad de nitidez que las demás. Tócala y di qué quieres ver.`;
      elegirPieza(malas[0]);
    } else $('corr-asistente').innerHTML = `${SVG('chispa')} Las 6 piezas salieron nítidas. Toca la que no te convenza, o escribe qué cambiar y dejo que el asistente la elija.`;
    pintarZonas(); pintarChipsPiezas();
  }
  const cerrarCorrector = () => { $('corrector').hidden = true; clearTimeout(corr.sondeo); };
  $('corr-cerrar').addEventListener('click', cerrarCorrector);
  $('corrector').addEventListener('click', (ev) => { if (ev.target === $('corrector')) cerrarCorrector(); });
  $('corr-texto').addEventListener('input', () => {
    const n = $('corr-texto').value.length;
    $('contador-corr').textContent = `${n}/160`; corr.analisis = ''; $('corr-analisis').hidden = true;
  });
  function mostrarAnalisis(r) {
    corr.pieza = r.pieza;
    $('corr-asistente').innerHTML = `${SVG('chispa')} Corrijo <b>${escapar(PIEZAS[r.pieza])}</b>: ${escapar(r.motivo)}. Las otras 5 piezas quedan idénticas.`;
    pintarZonas(r.pieza); pintarChipsPiezas();
    $('corr-expl').textContent = r.explicacion;
    const resto = r.agregar && r.prompt.startsWith(r.agregar) ? r.prompt.slice(r.agregar.length) : r.prompt;
    $('corr-nuevo').innerHTML = (r.agregar && r.prompt.startsWith(r.agregar) ? `<ins>${escapar(r.agregar)}</ins>` : '') + escapar(resto);
    $('corr-quita').innerHTML = r.quitar.length ? r.quitar.map((q) => `<del>${escapar(q)}</del>`).join(' ') : '—';
    $('corr-neg').innerHTML = r.negativoExtra ? `… <ins>${escapar(r.negativoExtra)}</ins>` : '— (sin cambios)';
    $('corr-semilla').textContent = r.semilla != null ? `${r.semilla} (la misma)` : '—';
    $('corr-notas').innerHTML = (r.traduccion ? [`Tu pedido en inglés: «${r.traduccion}»`] : []).concat(r.notas).map((t) => `<li>${escapar(t)}</li>`).join('');
    $('corr-analisis').hidden = false;
    if (anima) G.from('#corr-analisis > *', { y: 8, autoAlpha: 0, duration: 0.3, stagger: 0.05 });
  }
  $('corr-analizar').addEventListener('click', async () => {
    const texto = $('corr-texto').value.trim();
    if (texto.length < 3) { $('corr-texto').focus(); return avisoCorr('Cuenta qué quieres cambiar.', 'mal'); }
    const btn = $('corr-analizar'); btn.disabled = true; avisoCorr('La laptop está analizando tu pedido…');
    try {
      const r = await fetch('api/analisis', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cliente, base: corr.base.id, pieza: corr.pieza, texto }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo analizar.');
      const id = d.id, t0 = Date.now();
      const esperar = async () => {
        const x = await (await fetch(`api/analisis/${id}?cliente=${encodeURIComponent(cliente)}`, { cache: 'no-store' })).json().catch(() => ({}));
        if (x.estado === 'listo') { corr.analisis = id; avisoCorr(''); mostrarAnalisis(x.resultado); btn.disabled = false; return; }
        if (x.estado === 'error' || !x.estado) { avisoCorr(x.nota || 'No se pudo analizar.', 'mal'); btn.disabled = false; return; }
        if (Date.now() - t0 > 180_000) { avisoCorr('La laptop está ocupada. Intenta en un momento.', 'mal'); btn.disabled = false; return; }
        if (Date.now() - t0 > 6000) avisoCorr('La laptop termina un dibujo y luego analiza el tuyo…');
        corr.sondeo = setTimeout(esperar, 1000);
      };
      esperar();
    } catch (err) { avisoCorr(err.message, 'mal'); btn.disabled = false; }
  });
  const INTENSIDADES = [['retoque', 'Retoque', 'Parte de la imagen actual y la cambia poco (img2img, fuerza 0,55). Ideal para quitar o agregar un detalle.'],
    ['medio', 'Medio', 'Parte de la imagen actual y la cambia más (img2img, fuerza 0,65): conserva la composición.'],
    ['rehacer', 'Rehacer', 'La vuelve a dibujar desde cero con DreamLite y la misma semilla: puede salir muy distinta.']];
  const pintarIntensidad = () => { $('corr-intensidad-ayuda').textContent = INTENSIDADES.find((x) => x[0] === sel.intensidad)[2]; };
  grupo($('corr-intensidad'), INTENSIDADES, 'intensidad', (b, [, txt, tip]) => { b.textContent = txt; b.dataset.tip = tip; }, pintarIntensidad);
  pintarIntensidad();
  $('corr-enviar').addEventListener('click', async () => {
    if (!corr.analisis) return avisoCorr('Analiza el prompt primero.', 'mal');
    const nombre = $('nombre').value.trim() || corr.base.nombre;
    const btn = $('corr-enviar'); btn.disabled = true; avisoCorr('Enviando…');
    try {
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: 'tablero', analisis: corr.analisis, intensidad: sel.intensidad }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      cerrarCorrector(); irA(1);
      aviso1(`Corrección enviada${d.posicion > 1 ? `: vas en el puesto ${d.posicion}` : ''}. Sale como un moodboard nuevo, aquí abajo.`, 'ok');
      refrescar();
    } catch (err) { avisoCorr(err.message, 'mal'); }
    finally { btn.disabled = false; }
  });

  // ---------- cómo se hizo: traza técnica ----------
  const ETIQUETAS = { modelo: 'Modelo', red: 'Red', muestreador: 'Muestreador', pasos: 'Pasos', cfg: 'CFG', resolucion: 'Resolución',
    ip_adapter: 'IP-Adapter', prompt: 'Prompt', negativo: 'Prompt negativo', semilla: 'Semilla', dispositivo: 'Dispositivo',
    tecnica: 'Técnica', por_que: 'Por qué', entrada: 'Entrada', salida: 'Salida', filtro: 'Filtro', fuerza: 'Fuerza',
    controlnet: 'ControlNet', esqueletos: 'Esqueletos', metodo: 'Método', toque: 'Tu toque', proceso: 'Proceso', cuadros: 'Cuadros',
    recorte: 'Recorte', estabilizar: 'Estabilizar', color: 'Color', escena: 'Escena', video: 'Video', vae: 'VAE', formato: 'Formato',
    total: 'Total', clave: 'Pieza', nitidez: 'Nitidez', alerta: 'Alerta', antes: 'Prompt anterior', correccion: 'Tu corrección',
    agregar: 'Agrega', quitar: 'Quita', evitar: 'Evita', pieza: 'Pieza', tema: 'Tema', semilla_tablero: 'Semilla del tablero',
    reutilizadas: 'Reutilizadas', paleta: 'Paleta', voz: 'Voz', boca: 'Boca', globo: 'Globo', piernas: 'Piernas', cuerpo: 'Cuerpo', fondo: 'Fondo' };
  const hora = (ms) => new Date(ms).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  async function abrirMagia(e) {
    const sec = $('magia-traza');
    sec.hidden = !e;
    $('t-magia-txt').textContent = e ? `Cómo se hizo · ${e.nombre}` : 'Cómo funciona';
    $('magia').hidden = false; $('magia-cerrar').focus();
    $('magia').querySelector('.magia-cuerpo').scrollTop = 0;
    if (anima) G.from('#magia .magia', { y: 24, autoAlpha: 0, duration: 0.35, ease: 'back.out(1.6)' });
    if (!e) return;
    const ol = $('traza'); ol.innerHTML = '<li class="nota">Leyendo la traza…</li>';
    $('magia-res').innerHTML = '';
    try {
      const r = await fetch(`api/encargos/${encodeURIComponent(e.id)}/traza`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const d = await r.json();
      const espera = d.tomado && d.creado ? Math.max(0, (d.tomado - d.creado) / 1000) : 0;
      $('magia-res').innerHTML = `
        <span><b>${escapar(NOMBRE_TIPO[d.tipo] || d.tipo)}</b>${e.movimiento ? ' · ' + escapar(NOMBRE_MOV[e.movimiento] || e.movimiento) : ''}</span>
        <span>Pedido ${hora(d.creado)}</span>
        <span>En cola ${espera.toFixed(1)} s</span>
        <span>En la laptop ${Number(d.segundos || 0).toFixed(1)} s</span>
        ${d.semilla ? `<span>Semilla <code>${d.semilla}</code></span>` : ''}`;
      ol.innerHTML = '';
      const pasos = [{ paso: 'Cola FIFO en el servidor', seg: espera, det: { detalle: `id ${d.id}; la laptop lo tomó a las ${d.tomado ? hora(d.tomado) : '—'}` } }, ...d.pasos];
      if (!d.pasos.length) pasos.push({ paso: 'Sin traza', seg: 0, det: { detalle: 'Este pedido se hizo antes de que la laptop anotara sus pasos.' } });
      const max = Math.max(...pasos.map((p) => p.seg), 0.1);
      pasos.forEach((p, i) => {
        const li = document.createElement('li');
        const filas = Object.entries(p.det || {}).map(([k, v]) =>
          `<dt>${escapar(ETIQUETAS[k] || k.replace(/_/g, ' '))}</dt><dd${/prompt|negativo/.test(k) ? ' class="mono"' : ''}>${escapar(v)}</dd>`).join('');
        li.innerHTML = `<details${i > 0 && i <= 3 ? ' open' : ''}>
          <summary><span class="t-paso">${escapar(p.paso)}</span><span class="t-seg">${Number(p.seg).toFixed(p.seg < 10 ? 2 : 1)} s</span>
          <span class="t-barra" style="--w:${Math.max(2, (p.seg / max) * 100)}%"></span></summary>
          <dl>${filas}</dl></details>`;
        ol.appendChild(li);
      });
      if (anima) G.from('#traza > li', { x: -10, autoAlpha: 0, duration: 0.3, stagger: 0.05, ease: 'power2.out' });
    } catch { ol.innerHTML = '<li class="nota">No se pudo leer la traza.</li>'; }
  }
  const cerrarMagia = () => { $('magia').hidden = true; };

  // ---------- modificar un personaje o su hoja de poses (FLUX.2 klein en la laptop) ----------
  const EJ_RETOQUE = { personaje: ['cambia la capa a violeta', 'quítale el sombrero', 'que sonría', 'ponle botas rojas'],
    hoja: ['cambia la capa a violeta', 'quítale el sombrero', 'ponle una bufanda roja'] };
  let retoqueBase = null;
  function abrirRetoque(e) {
    retoqueBase = e;
    const hoja = e.tipo === 'animar';
    $('t-retoque-txt').textContent = hoja ? 'Modifica tu hoja de poses' : 'Modifica tu personaje';
    $('retoque').querySelector('.retoque').classList.toggle('ancha', hoja);
    $('retoque-img').src = e.salida;
    $('retoque-texto').value = '';
    $('aviso-retoque').textContent = ''; $('aviso-retoque').className = 'aviso';
    const ej = $('retoque-ej'); ej.innerHTML = '';
    for (const t of EJ_RETOQUE[hoja ? 'hoja' : 'personaje']) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = t;
      b.addEventListener('click', () => { $('retoque-texto').value = t; $('retoque-texto').focus(); });
      ej.appendChild(b);
    }
    $('retoque').hidden = false; $('retoque-texto').focus();
    if (anima) G.from('#retoque .retoque', { y: 24, autoAlpha: 0, duration: 0.35, ease: 'back.out(1.6)' });
  }
  const cerrarRetoque = () => { $('retoque').hidden = true; };
  $('retoque-cerrar').addEventListener('click', cerrarRetoque);
  $('retoque').addEventListener('click', (ev) => { if (ev.target === $('retoque')) cerrarRetoque(); });
  $('retoque-enviar').addEventListener('click', async () => {
    const texto = $('retoque-texto').value.trim();
    const av = $('aviso-retoque');
    if (texto.length < 3) { av.textContent = 'Escribe qué le cambias.'; av.className = 'aviso mal'; return; }
    const btn = $('retoque-enviar'); btn.disabled = true; av.textContent = 'Enviando…'; av.className = 'aviso';
    try {
      const nombre = $('nombre').value.trim() || retoqueBase.nombre;
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: 'retoque', base: retoqueBase.id, texto }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      cerrarRetoque();
      const msg = `Modificación enviada${d.posicion > 1 ? `: vas en el puesto ${d.posicion}` : ''}. Sale como una versión nueva.`;
      irA(3); const a3 = $('aviso-3'); a3.textContent = msg; a3.className = 'aviso ok';
      refrescar();
    } catch (err) { av.textContent = err.message; av.className = 'aviso mal'; }
    finally { btn.disabled = false; }
  });

  // ---------- prompts de cada generación (salen de la misma traza) ----------
  const CAMPOS_PROMPT = [['entrada', 'Lo que escribiste'], ['salida', 'Traducción al inglés'], ['correccion', 'Tu corrección'],
    ['antes', 'Prompt anterior'], ['prompt', 'Positivo'], ['negativo', 'Negativo']];
  async function abrirPrompts(e) {
    $('t-prompts-txt').textContent = `Prompts · ${e.nombre}`;
    const lista = $('prompts-lista'); lista.innerHTML = '<p class="nota">Leyendo…</p>';
    $('prompts').hidden = false; $('prompts-cerrar').focus();
    if (anima) G.from('#prompts .magia', { y: 24, autoAlpha: 0, duration: 0.35, ease: 'back.out(1.6)' });
    try {
      const r = await fetch(`api/encargos/${encodeURIComponent(e.id)}/traza`, { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const d = await r.json();
      const pasos = (d.pasos || []).filter((p) => p.det && (p.det.prompt || p.det.entrada));
      lista.innerHTML = '';
      if (!pasos.length) {
        lista.innerHTML = `<p class="nota">${d.pasos?.length ? 'Este paso no usa prompts de texto (recorte, títere o video).' : 'Este pedido se hizo antes de que la laptop anotara sus prompts.'}</p>`;
        return;
      }
      for (const p of pasos) {
        const art = document.createElement('article'); art.className = 'prompt-paso';
        const sem = p.det.semilla ? ` · semilla ${String(p.det.semilla).split(' ')[0]}` : '';
        art.innerHTML = `<h3>${escapar(p.paso)}<small>${escapar((p.det.modelo || '').split(/[:(]/)[0].trim())}${escapar(sem)}</small></h3>`;
        for (const [k, rot] of CAMPOS_PROMPT) {
          if (!p.det[k]) continue;
          const div = document.createElement('div'); div.className = 'prompt-campo' + (k === 'negativo' ? ' neg' : '');
          div.innerHTML = `<b>${rot}</b><pre>${escapar(p.det[k])}</pre>`;
          const bc = document.createElement('button'); bc.type = 'button'; bc.className = 'btn-linea';
          bc.innerHTML = `${SVG('copiar')}<span class="sr">Copiar</span>`; bc.dataset.tip = `Copiar ${rot.toLowerCase()}`;
          bc.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(p.det[k]); bc.dataset.tip = 'Copiado'; bc.innerHTML = `${SVG('check')}<span class="sr">Copiado</span>`; }
            catch { bc.dataset.tip = 'No se pudo copiar: selecciónalo a mano.'; }
          });
          div.appendChild(bc);
          art.appendChild(div);
        }
        lista.appendChild(art);
      }
      if (anima) G.from('#prompts-lista > article', { y: 8, autoAlpha: 0, duration: 0.3, stagger: 0.04, ease: 'power2.out' });
    } catch { lista.innerHTML = '<p class="nota">No se pudieron leer los prompts.</p>'; }
  }
  const cerrarPrompts = () => { $('prompts').hidden = true; };
  $('prompts-cerrar').addEventListener('click', cerrarPrompts);
  $('prompts').addEventListener('click', (ev) => { if (ev.target === $('prompts')) cerrarPrompts(); });
  $('btn-magia').addEventListener('click', () => abrirMagia(null));
  $('magia-cerrar').addEventListener('click', cerrarMagia);
  $('magia').addEventListener('click', (ev) => { if (ev.target === $('magia')) cerrarMagia(); });

  // ---------- estudio de animación ----------
  let origen = null, punto = null;
  function pintarMov() {
    const m = MOVIMIENTOS.find((x) => x[0] === sel.mov);
    $('lbl-toque').textContent = m[4] + ' en la imagen';
    $('ayuda-mov').textContent = m[3];
    $('ayuda-toque').textContent = punto ? '¡Listo! Puedes tocar otra vez para corregir.' : m[4] + ' ↓';
    $('zona-habla').hidden = sel.mov !== 'hablar';
  }
  grupo($('op-mov'), MOVIMIENTOS, 'mov', conIcono, pintarMov);
  grupo($('op-voz'), VOCES, 'voz', (b, [, txt, tip]) => { b.innerHTML = `${SVG('hablar')}<span>${txt}</span>`; b.dataset.tip = tip; });
  $('frase').addEventListener('input', () => {
    const n = $('frase').value.length;
    $('contador-frase').textContent = `${n}/120`; $('contador-frase').classList.toggle('lleno', n >= 110);
  });
  $('toque').addEventListener('click', (ev) => {
    const r = $('estudio-img').getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    punto = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 };
    const mira = $('mira');
    $('aviso-anim').textContent = '';
    mira.hidden = false; mira.style.left = x * 100 + '%'; mira.style.top = y * 100 + '%';
    if (anima) G.fromTo(mira, { scale: 1.8, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.35, ease: 'back.out(2.5)' });
    pintarMov();
  });
  function abrirEstudio(e) {
    origen = e; punto = null;
    $('estudio-img').src = e.salida; $('mira').hidden = true; $('aviso-anim').textContent = '';
    pintarMov();
    $('estudio').hidden = false; $('estudio-cerrar').focus();
    if (anima) G.from('#estudio .estudio', { y: 24, rotation: -1.5, autoAlpha: 0, duration: 0.4, ease: 'back.out(1.6)' });
  }
  function cerrarEstudio() { $('estudio').hidden = true; }
  $('estudio-cerrar').addEventListener('click', cerrarEstudio);
  $('estudio').addEventListener('click', (ev) => { if (ev.target === $('estudio')) cerrarEstudio(); });
  $('animar-enviar').addEventListener('click', async () => {
    const av = $('aviso-anim');
    const decir = (t, tipo) => { av.textContent = t; av.className = 'aviso ' + (tipo || ''); };
    if (!punto) { if (anima) G.fromTo('#toque', { x: -6 }, { x: 0, duration: 0.45, ease: 'elastic.out(1.4, 0.3)' }); return decir(MOVIMIENTOS.find((x) => x[0] === sel.mov)[4] + ' en la imagen.', 'mal'); }
    const frase = $('frase').value.trim();
    if (sel.mov === 'hablar' && frase.length < 2) { $('frase').focus(); return decir('Escribe qué dice tu personaje.', 'mal'); }
    const nombre = $('nombre').value.trim() || origen.nombre;
    const btn = $('animar-enviar'); btn.disabled = true; decir('Enviando…');
    try {
      const r = await fetch('api/encargos', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: 'animar', origen: origen.id, movimiento: sel.mov, punto, frase, voz: sel.voz }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      cerrarEstudio();
      aviso(d.posicion > 1 ? `Animación enviada: vas en el puesto ${d.posicion}.` : 'Animación enviada: eres el siguiente.', 'ok');
      $('mios').scrollIntoView({ behavior: anima ? 'smooth' : 'auto', block: 'start' });
      refrescar();
    } catch (err) { decir(err.message, 'mal'); }
    finally { btn.disabled = false; }
  });

  // ---------- estado del servidor ----------
  let ultimo = '';
  function pintarColaActiva(d) {
    const caja = $('cola-activa');
    const act = d.encargos.find((e) => e.estado === 'procesando');
    const espera = d.encargos.filter((e) => e.estado === 'en_cola').sort((a, b) => a.posicion - b.posicion);
    caja.hidden = !act && !espera.length;
    if (caja.hidden) return;
    const que = (e) => e.retoque ? 'modifica' : e.tipo === 'animar' ? (NOMBRE_MOV[e.movimiento] || 'animación').toLowerCase()
      : e.tipo === 'tablero' ? 'moodboard' : 'personaje';
    let html = '';
    if (act) {
      const [fase, pct] = textoAvance(act.progreso);
      html += `<div class="ahora">${SVG('laptop')}<span><b>Ahora:</b> ${escapar(act.nombre)} · ${escapar(que(act))} · ${escapar(fase)}</span>
        <span class="avance-barra"><i></i></span><b>${pct === null ? '' : pct + ' %'}</b></div>`;
    }
    if (espera.length) {
      const nombres = espera.slice(0, 5).map((e) => `${escapar(e.nombre)} (${escapar(que(e))})`).join(', ');
      html += `<span class="siguen"><b>Siguen ${espera.length}:</b> ${nombres}${espera.length > 5 ? '…' : ''}</span>`;
    }
    caja.innerHTML = html;
    if (act) pintarBarra(caja.querySelector('.avance-barra'), textoAvance(act.progreso)[1]);
  }
  function pintar(d) {
    ultimosDatos = d; pintarListas(d); pintarColaActiva(d);
    for (const v of vinetas.values()) { const e = d.encargos.find((x) => x.id === v.el._e?.id); if (e) pintarAvance(v.el, e); }
    const firma = JSON.stringify([d.encargos.map((e) => [e.id, e.estado, e.posicion]), d.trabajador.activo, d.trabajador.trabajando, d.pausado, !!claveAdmin]);
    if (firma === ultimo) return;
    ultimo = firma;
    const ct = $('chip-trab');
    ct.className = 'pildora ' + (d.pausado ? 'mal' : d.trabajador.activo ? 'ok' : 'mal');
    $('txt-trab').textContent = d.pausado ? 'Cola en pausa' : !d.trabajador.activo ? 'Laptop desconectada'
      : d.trabajador.trabajando ? 'Laptop dibujando' : 'Laptop conectada';
    const nc = $('n-cola');
    if (nc.textContent !== String(d.cola)) {
      nc.textContent = d.cola;
      if (anima && !primeraVez) G.fromTo(nc, { y: -8, scale: 1.4 }, { y: 0, scale: 1, duration: 0.4, ease: 'bounce.out' });
    }
    const mios = d.encargos.filter((e) => misIds.has(e.id)).reverse();
    sincronizar($('mios'), mios, 'm:', false);
    $('vacio-mios').hidden = mios.length > 0;
    const gal = d.encargos.filter((e) => e.estado === 'listo' || (claveAdmin && e.estado !== 'rechazado')).reverse();
    sincronizar($('galeria'), gal, 'g:', true);
    $('vacio-gal').hidden = gal.length > 0;
    const bp = $('btn-pausa');
    bp.innerHTML = d.pausado ? `${SVG('play')}<span>Abrir cola</span>` : `${SVG('pausa')}<span>Pausar cola</span>`;
    bp.dataset.pausado = d.pausado ? '1' : '';
    primeraVez = false;
  }
  async function refrescar() {
    try {
      const r = await fetch(`api/encargos?clase=${encodeURIComponent(CLASE)}`, { cache: 'no-store' });
      if (r.ok) pintar(await r.json());
    } catch {}
  }

  // ---------- instructor ----------
  async function admin(ruta, cuerpo) {
    const r = await fetch('api/admin/' + ruta, {
      method: 'POST', headers: { Authorization: 'Bearer ' + claveAdmin, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
    if (!r.ok) { claveAdmin = ''; sessionStorage.removeItem('colaP.clave'); $('btn-pausa').hidden = true; }
    for (const [k, v] of vinetas) if (k.startsWith('g:')) v.estado = '';   // repinta las acciones de la galería
    ultimo = ''; refrescar();
    return r.ok;
  }
  if (esInstructor) {
    $('barra-instructor').hidden = false;
    claveAdmin = sessionStorage.getItem('colaP.clave') || '';
    const listo = () => { $('clave').hidden = true; $('btn-clave').hidden = true; $('btn-pausa').hidden = false; };
    const entrar = async () => {
      claveAdmin = $('clave').value.trim();
      if (await admin('comprobar')) { sessionStorage.setItem('colaP.clave', claveAdmin); $('clave').value = ''; listo(); }
      else { $('clave').value = ''; $('clave').placeholder = 'Clave incorrecta'; }
    };
    $('btn-clave').addEventListener('click', entrar);
    $('clave').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });
    $('btn-pausa').addEventListener('click', () => admin('pausa', { pausado: !$('btn-pausa').dataset.pausado }));
    if (claveAdmin) listo();
  }

  // ---------- arranque ----------
  if (window.Bocetos) window.Bocetos.papel();
  if (anima) {
    G.from('.cab > *', { y: -10, autoAlpha: 0, duration: 0.4, stagger: 0.08, ease: 'power2.out' });
    G.from('.pedido .paso, .pedido .enviar', { x: -14, autoAlpha: 0, duration: 0.4, stagger: 0.07, delay: 0.1, ease: 'power2.out' });
    G.from('.rotulo', { scaleX: 0, transformOrigin: 'left center', duration: 0.5, delay: 0.3, stagger: 0.1, ease: 'power3.out' });
    G.from('.num', { scale: 0, rotation: -90, duration: 0.5, delay: 0.25, stagger: 0.08, ease: 'back.out(2)' });
  }
  irA(Math.min(3, Math.max(1, Number(almacen.get('paso', 1)) || 1)));
  refrescar();
  setInterval(() => { if (!document.hidden) refrescar(); }, 3000);
})();
