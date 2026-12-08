'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const CLASE = (qs.get('clase') || 'tpe-02').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'tpe-02';
  if (qs.get('vista') === 'galeria') document.body.classList.add('proyectar');
  const esInstructor = qs.has('instructor');

  const TIPOS = [
    ['estilo', 'Estilo de dibujo'], ['ropa', 'Ropa'], ['color', 'Colores'], ['escena', 'Ponerlo en un lugar'],
  ];
  const ESTILOS = [
    ['anime', 'Anime'], ['comic', 'Cómic'], ['acuarela', 'Acuarela'], ['libro', 'Libro infantil'],
    ['plastilina', 'Plastilina 3D'], ['pixel', 'Pixel art'], ['neon', 'Neón'],
  ];
  const CAMBIOS = [
    ['poco', 'Poco', 'Fuerza 0,45: respeta casi todo tu dibujo; cambia el acabado.'],
    ['medio', 'Medio', 'Fuerza 0,60: conserva la forma y cambia bastante el estilo.'],
    ['mucho', 'Mucho', 'Fuerza 0,75: el modelo inventa más; tu personaje puede cambiar.'],
  ];
  const DETALLE = {
    estilo: ['Detalle (opcional)', 'Ej.: líneas gruesas, colores pastel'],
    ropa: ['¿Qué ropa le pones?', 'Ej.: chaqueta de explorador verde y botas marrones'],
    color: ['¿Qué colores?', 'Ej.: paleta de atardecer, naranja y morado'],
    escena: ['¿Dónde está?', 'Ej.: en un mercado de Lima al amanecer'],
  };
  const FUENTES = [['moodboard', 'Mi moodboard'], ['dibujo', 'Un dibujo de mi personaje']];
  const CAMBIOS_MOOD = {
    poco: 'Peso 0,35: manda tu descripción; del moodboard toma sobre todo los colores.',
    medio: 'Peso 0,50: equilibrio entre tu descripción y el ambiente del moodboard.',
    mucho: 'Peso 0,70: manda el moodboard (texturas, luz, objetos); tu descripción pesa menos.',
  };
  const NOMBRE_TIPO = Object.fromEntries([...TIPOS, ['moodboard', 'Desde el moodboard']]);
  const NOMBRE_ESTILO = Object.fromEntries(ESTILOS);
  const ESTADOS = { en_cola: 'En cola', procesando: 'Generando', listo: 'Listo', error: 'No salió', rechazado: 'Retirado' };

  const sel = { fuente: 'moodboard', tipo: 'estilo', estilo: 'anime', cambio: 'medio' };
  const tipoEfectivo = () => (sel.fuente === 'moodboard' ? 'moodboard' : sel.tipo);
  let imagen = '';          // dataURL ya reducido
  let claveAdmin = '';
  let ultimo = null;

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

  function opciones(cont, lista, clave, alCambiar) {
    cont.innerHTML = '';
    for (const [valor, texto] of lista) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = texto;
      b.setAttribute('aria-pressed', String(sel[clave] === valor));
      b.addEventListener('click', () => {
        sel[clave] = valor;
        for (const x of cont.children) x.setAttribute('aria-pressed', String(x === b));
        alCambiar && alCambiar();
      });
      cont.appendChild(b);
    }
  }
  function ponerDetalle() {
    const mood = sel.fuente === 'moodboard';
    const [et, ej] = mood ? ['Describe a tu personaje (obligatorio)', 'Ej.: una lechuza que camina en dos patas, curiosa, con lentes de bronce y una bolsa de cartas']
      : DETALLE[sel.tipo];
    $('lbl-detalle').textContent = et;
    $('detalle').placeholder = ej;
    $('campo-tipo').hidden = mood;
    $('lbl-subir').textContent = mood ? 'Tu moodboard de la sesión 1' : 'El dibujo o la hoja de tu personaje';
    $('ayuda-subir').textContent = mood
      ? 'El collage de referencias que armaste con la artista: colores, texturas, luz y objetos.'
      : 'La foto de tu dibujo en papel también sirve: con buena luz y de frente.';
    $('lbl-cambio').textContent = mood ? '¿Cuánto manda tu moodboard?' : '¿Cuánto se aleja de tu dibujo?';
    $('ayuda-detalle').textContent = mood
      ? 'Qué es, qué forma tiene y qué lleva. Si es un animal, dilo primero y cómo se para. En español: la laptop lo traduce.'
      : 'Escríbelo en español: la laptop lo traduce para el modelo.';
    ponerCambio();
  }
  function ponerCambio() {
    $('ayuda-cambio').textContent = sel.fuente === 'moodboard' ? CAMBIOS_MOOD[sel.cambio] : CAMBIOS.find((c) => c[0] === sel.cambio)[2];
  }
  opciones($('op-fuente'), FUENTES, 'fuente', ponerDetalle);
  opciones($('op-tipo'), TIPOS, 'tipo', ponerDetalle);
  opciones($('op-estilo'), ESTILOS, 'estilo');
  opciones($('op-cambio'), CAMBIOS.map((c) => [c[0], c[1]]), 'cambio', ponerCambio);
  ponerDetalle();
  ponerCambio();

  // Reduce la hoja a 1024 px por lado como máximo antes de enviarla (las fotos del celular pesan mucho).
  async function cargarImagen(archivo) {
    if (!archivo || !/^image\/(png|jpeg|webp)$/.test(archivo.type)) {
      return aviso('Sube una imagen PNG, JPG o WEBP.', 'mal');
    }
    const url = URL.createObjectURL(archivo);
    try {
      const img = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = url; });
      const k = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);   // lo transparente pasa a blanco
      g.drawImage(img, 0, 0, c.width, c.height);
      imagen = c.toDataURL('image/jpeg', 0.92);
      $('vista-previa').src = imagen; $('vista-previa').hidden = false;
      $('txt-subir').textContent = 'Toca para cambiar la imagen';
      aviso('', '');
    } catch {
      aviso('No se pudo leer esa imagen. Prueba con otra.', 'mal');
    } finally { URL.revokeObjectURL(url); }
  }
  $('archivo').addEventListener('change', (e) => cargarImagen(e.target.files[0]));
  const zona = $('zona-subir');
  zona.addEventListener('dragover', (e) => { e.preventDefault(); zona.classList.add('encima'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('encima'));
  zona.addEventListener('drop', (e) => { e.preventDefault(); zona.classList.remove('encima'); cargarImagen(e.dataTransfer.files[0]); });

  function aviso(txt, tipo) { const a = $('aviso'); a.textContent = txt; a.className = 'aviso ' + (tipo || ''); }

  async function enviar() {
    const nombre = $('nombre').value.trim();
    if (!nombre) return aviso('Escribe tu nombre.', 'mal'), $('nombre').focus();
    if (!imagen) return aviso(sel.fuente === 'moodboard' ? 'Primero sube tu moodboard.' : 'Primero sube el dibujo de tu personaje.', 'mal');
    if (sel.fuente === 'moodboard' && $('detalle').value.trim().length < 3) return aviso('Describe a tu personaje en una frase.', 'mal'), $('detalle').focus();
    const btn = $('enviar');
    btn.disabled = true; aviso('Enviando…', '');
    try {
      const r = await fetch('api/encargos', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clase: CLASE, nombre, cliente, tipo: tipoEfectivo(), estilo: sel.estilo, cambio: sel.cambio,
          detalle: $('detalle').value.trim(), imagen }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'No se pudo enviar.');
      misIds.add(d.id); almacen.set('mios.' + CLASE, [...misIds]);
      aviso(d.posicion > 1 ? `Listo: vas en el puesto ${d.posicion} de la cola.` : 'Listo: eres el siguiente.', 'ok');
      refrescar();
    } catch (e) { aviso(e.message, 'mal'); }
    finally { btn.disabled = false; }
  }
  $('enviar').addEventListener('click', enviar);
  $('detalle').addEventListener('keydown', (e) => { if (e.key === 'Enter') enviar(); });

  function tarjeta(e, conAdmin) {
    const t = document.createElement('article');
    t.className = 'tarjeta';
    const par = document.createElement('button');
    par.type = 'button'; par.className = 'par';
    par.setAttribute('aria-label', `Ver en grande la variación de ${e.nombre}`);
    const a = new Image(); a.src = e.entrada; a.alt = e.tipo === 'moodboard' ? 'Moodboard' : 'Hoja original'; a.loading = 'lazy';
    par.appendChild(a);
    if (e.salida) {
      const b = new Image(); b.src = e.salida; b.alt = 'Variación generada'; b.loading = 'lazy';
      par.appendChild(b);
      par.addEventListener('click', () => abrirVisor(e));
    } else {
      const h = document.createElement('div'); h.className = 'hueco';
      h.innerHTML = e.estado === 'procesando' ? '<div><span class="girando"></span><br>Generando…</div>'
        : e.estado === 'en_cola' ? `<div>Puesto ${e.posicion}</div>` : '<div>—</div>';
      par.appendChild(h);
      par.style.cursor = 'default';
    }
    t.appendChild(par);
    const pie = document.createElement('div'); pie.className = 'pie';
    const quien = document.createElement('span'); quien.className = 'quien'; quien.textContent = e.nombre;
    const que = document.createElement('span'); que.className = 'que';
    que.textContent = `${NOMBRE_TIPO[e.tipo] || e.tipo} · ${NOMBRE_ESTILO[e.estilo] || e.estilo} · ${e.cambio}` + (e.detalle ? ` · «${e.detalle}»` : '');
    const et = document.createElement('span'); et.className = 'etiqueta ' + e.estado;
    et.textContent = (ESTADOS[e.estado] || e.estado) + (e.estado === 'listo' && e.segundos ? ` · ${e.segundos} s` : '') + (e.nota ? ` · ${e.nota}` : '');
    pie.append(quien, que, et);
    const acc = document.createElement('div'); acc.className = 'acciones';
    if (e.salida) {
      const d = document.createElement('a'); d.href = e.salida; d.download = `personaje-${e.id}.png`; d.textContent = 'Descargar';
      acc.appendChild(d);
    }
    if (conAdmin && claveAdmin) {
      for (const [acc2, txt] of [['ocultar', 'Ocultar'], ['reintentar', 'Reintentar']]) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = txt;
        b.addEventListener('click', () => admin(`${acc2}/${e.id}`));
        acc.appendChild(b);
      }
    }
    if (acc.children.length) pie.appendChild(acc);
    t.appendChild(pie);
    return t;
  }

  function abrirVisor(e) {
    $('visor-a').src = e.entrada; $('visor-b').src = e.salida;
    $('visor-a').alt = e.tipo === 'moodboard' ? 'Moodboard' : 'Hoja original';
    $('visor-a').nextElementSibling.textContent = e.tipo === 'moodboard' ? 'Moodboard' : 'Original';
    $('visor-txt').textContent = `${e.nombre} · ${NOMBRE_ESTILO[e.estilo] || e.estilo} · ${e.cambio}`;
    $('visor').hidden = false; $('visor-cerrar').focus();
  }
  $('visor-cerrar').addEventListener('click', () => { $('visor').hidden = true; });
  $('visor').addEventListener('click', (ev) => { if (ev.target === $('visor')) $('visor').hidden = true; });
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') $('visor').hidden = true; });

  function pintar(d) {
    const firma = JSON.stringify([d.encargos.map((e) => [e.id, e.estado, e.posicion]), d.trabajador, d.pausado, !!claveAdmin]);
    if (firma === ultimo) return;
    ultimo = firma;
    const ct = $('chip-trab');
    ct.className = 'chip ' + (d.trabajador.activo ? 'ok' : 'mal');
    $('txt-trab').textContent = d.pausado ? 'Cola en pausa' : d.trabajador.activo ? 'Laptop del instructor conectada' : 'Laptop del instructor desconectada';
    $('n-cola').textContent = d.cola;
    const mios = d.encargos.filter((e) => misIds.has(e.id)).reverse();
    const cm = $('mios'); cm.innerHTML = '';
    if (!mios.length) cm.innerHTML = '<p class="vacio">Aún no envías nada. Sube tu hoja y elige una variación.</p>';
    for (const e of mios) cm.appendChild(tarjeta(e, false));
    const gal = d.encargos.filter((e) => e.estado === 'listo' || (claveAdmin && e.estado !== 'rechazado')).reverse();
    const cg = $('galeria'); cg.innerHTML = '';
    if (!gal.length) cg.innerHTML = '<p class="vacio">La galería se llena cuando salen las primeras imágenes.</p>';
    for (const e of gal) cg.appendChild(tarjeta(e, true));
    $('btn-pausa').textContent = d.pausado ? 'Abrir cola' : 'Pausar cola';
    $('btn-pausa').dataset.pausado = d.pausado ? '1' : '';
  }

  async function refrescar() {
    try {
      const r = await fetch(`api/encargos?clase=${encodeURIComponent(CLASE)}`, { cache: 'no-store' });
      if (r.ok) pintar(await r.json());
    } catch {}
  }

  async function admin(ruta, cuerpo) {
    const r = await fetch('api/admin/' + ruta, {
      method: 'POST', headers: { Authorization: 'Bearer ' + claveAdmin, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo || {}),
    });
    if (!r.ok) { claveAdmin = ''; sessionStorage.removeItem('colaP.clave'); $('btn-pausa').hidden = true; }
    ultimo = null; refrescar();
    return r.ok;
  }

  if (esInstructor) {
    $('barra-instructor').hidden = false;
    claveAdmin = sessionStorage.getItem('colaP.clave') || '';
    const entrar = async () => {
      claveAdmin = $('clave').value.trim();
      if (await admin('comprobar')) {
        sessionStorage.setItem('colaP.clave', claveAdmin);
        $('clave').value = ''; $('clave').hidden = true; $('btn-clave').hidden = true; $('btn-pausa').hidden = false;
      } else { $('clave').value = ''; $('clave').placeholder = 'Clave incorrecta'; }
    };
    $('btn-clave').addEventListener('click', entrar);
    $('clave').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });
    $('btn-pausa').addEventListener('click', () => admin('pausa', { pausado: !$('btn-pausa').dataset.pausado }));
    if (claveAdmin) { $('clave').hidden = true; $('btn-clave').hidden = true; $('btn-pausa').hidden = false; }
  }

  refrescar();
  setInterval(() => { if (!document.hidden) refrescar(); }, 3000);
})();
