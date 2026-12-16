// Vista del instructor · «Entrena tu voz»: cada voz con su estado, su enlace, el parecido y el antes/después.
// Usa la misma clave de instructor que instructor.js (sessionStorage).
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const clave = () => { try { return sessionStorage.getItem('cola-voz-instructor') || ''; } catch { return ''; } };
  const el = (tag, props = {}, ...hijos) => { const n = Object.assign(document.createElement(tag), props); n.append(...hijos.filter(Boolean)); return n; };
  const ESTADO = { borrador: 'Subiendo muestras', en_cola: 'En cola', procesando: 'Entrenando', listo: 'Lista', error: 'No salió' };
  const FASE = { preparando: 'preparando', entrenando: 'entrenando', probando: 'probando' };
  const fecha = (ms) => (ms ? new Date(ms).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const min1 = (s) => String(Math.round((s || 0) / 6) / 10).replace('.', ',');
  const dec = (x) => (x == null ? '–' : x.toFixed(2).replace('.', ','));
  let firma = '';
  const convTexto = (cs = []) => {
    if (!cs.length) return 'sin audios convertidos';
    const n = (k) => cs.filter((c) => c.estado === k).length;
    return [`${n('listo')} convertido${n('listo') === 1 ? '' : 's'}`, n('en_cola') && `${n('en_cola')} en cola`, n('procesando') && 'convirtiendo uno', n('error') && `${n('error')} con error`]
      .filter(Boolean).join(' · ');
  };
  async function admin(ruta, cuerpo) {
    const r = await fetch(`api/admin/entrenos/${ruta}`, { method: 'POST', headers: { Authorization: `Bearer ${clave()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  }
  function pintar(d) {
    $('entrenos').classList.remove('oculto');
    const con = d.entrenador.conectado;
    $('entrenos-estado').textContent = `${con ? 'entrenador conectado' : 'entrenador apagado'} · ~${d.minutos_por_voz} min por voz`;
    $('entrenos-pausa').setAttribute('aria-pressed', String(!!d.pausado));
    $('entrenos-pausa').textContent = d.pausado ? 'Reanudar entrenamientos' : 'Pausar entrenamientos';
    const f = JSON.stringify(d.entrenos.map((e) => [e.id, e.estado, e.fase, Math.round(e.avance * 20), e.puesto, e.muestras_total, e.error, e.modelo,
      (e.conversiones || []).map((c) => [c.n, c.estado]), !!e.publica, (e.textos || []).length]));
    if (f === firma) return;
    firma = f;
    const items = d.entrenos.map((e) => {
      const li = el('li');
      const enlace = new URL(e.enlace, location.href).href;
      li.append(el('div', { className: 'quien' }, e.nombre, el('small', { textContent: `empezó ${fecha(e.creado)}${e.terminado ? ' · terminó ' + fecha(e.terminado) : ''}` })));
      const acc = el('span', { className: 'acciones' });
      const copiar = el('button', { type: 'button', textContent: 'Copiar enlace' });
      copiar.addEventListener('click', async () => { try { await navigator.clipboard.writeText(enlace); copiar.textContent = 'Copiado'; } catch { copiar.textContent = enlace; } });
      acc.append(copiar, el('a', { href: enlace, target: '_blank', rel: 'noopener', textContent: 'Abrir' }));
      if (e.estado === 'error' && e.muestras_total) {
        const b = el('button', { type: 'button', textContent: 'Reintentar' });
        b.addEventListener('click', async () => { try { await admin(`reintentar/${e.id}`); firma = ''; cargar(); } catch (x) { b.textContent = x.message; } });
        acc.append(b);
      }
      if (e.estado === 'listo' && e.modelo) {   // publicada: cualquiera genera frases con ella en /habla
        const b = el('button', { type: 'button', textContent: e.publica ? 'Quitar de /habla' : 'Publicar en /habla' });
        b.addEventListener('click', async () => {
          try { await admin(`publicar/${e.id}`, { publica: !e.publica, nombre: e.nombre }); firma = ''; cargar(); } catch (x) { b.textContent = x.message; }
        });
        acc.append(b);
        if (e.publica) acc.append(el('a', { href: new URL(`habla#v=${e.publica.slug}`, location.href).href, target: '_blank', rel: 'noopener', textContent: 'Ver /habla' }));
      }
      if (e.estado !== 'procesando') {
        const b = el('button', { type: 'button', textContent: 'Borrar' });
        let armado = 0;
        b.addEventListener('click', async () => {
          if (!armado) { b.textContent = '¿Borrar? Toca otra vez'; armado = setTimeout(() => { armado = 0; b.textContent = 'Borrar'; }, 3000); return; }
          clearTimeout(armado);
          try { await admin(`borrar/${e.id}`); firma = ''; cargar(); } catch (x) { b.textContent = x.message; }
        });
        acc.append(b);
      }
      li.append(acc);
      const s = (e.resultado && e.resultado.similitud) || {};
      li.append(el('div', { className: 'meta' },
        el('span', { className: `etq ${e.estado === 'procesando' ? 'procesando' : e.estado}`, textContent: e.estado === 'en_cola' ? `En cola · puesto ${e.puesto}` : e.estado === 'procesando' ? `Entrenando · ${FASE[e.fase] || ''} ${Math.round(e.avance * 100)} %` : ESTADO[e.estado] }),
        el('span', { textContent: `${e.muestras_total} muestra${e.muestras_total === 1 ? '' : 's'}${e.dur_total ? ` · ${min1(e.dur_total)} min` : ''}` }),
        e.resultado ? el('span', { textContent: `parecido ${dec(s.antes)} → ${dec(s.despues)} · ${min1(e.resultado.voz_s)} min de voz · ${e.resultado.minutos} min` }) : null,
        e.estado === 'listo' ? el('span', { textContent: e.modelo ? `modelo guardado · ${convTexto(e.conversiones)}` : 'sin modelo guardado' }) : null,
        e.publica ? el('span', { textContent: `publicada en /habla como «${e.publica.nombre}»` }) : null,
        e.error ? el('span', { textContent: e.error }) : null));
      const a = (e.resultado && e.resultado.audios) || {};
      if (a.antes || a.despues) {
        li.append(el('div', { className: 'par' },
          ...[['tuya', 'Su voz'], ['antes', 'Sin entrenar'], ['despues', 'Entrenada']].filter(([k]) => a[k])
            .map(([k, t]) => el('figure', {}, t, el('audio', { controls: true, preload: 'none', src: a[k] })))));
      }
      return li;
    });
    $('entrenos-lista').replaceChildren(...(items.length ? items : [el('li', { className: 'vacio', textContent: 'Todavía nadie empezó a entrenar su voz.' })]));
  }
  async function cargar() {
    if (!clave()) return;
    try { pintar(await admin('lista')); } catch {}
  }
  $('entrenos-pausa').addEventListener('click', async () => {
    try { await admin('pausa', { pausado: $('entrenos-pausa').getAttribute('aria-pressed') !== 'true' }); } catch {}
    cargar();
  });
  cargar();
  setInterval(() => { if (!document.hidden) cargar(); }, 8000);
})();
