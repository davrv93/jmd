(() => {
  'use strict';
  const LETRAS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123';
  const $ = (id) => document.getElementById(id);
  let clave = '';
  try { clave = sessionStorage.getItem('cartas_clave') || ''; } catch (_) { /* sin almacenamiento */ }

  const llamar = async (ruta, cuerpo) => {
    const r = await fetch('api/admin/' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'X-Clave': clave, 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Error'), { estado: r.status });
    return j;
  };
  const td = (t, clase) => { const c = document.createElement('td'); c.textContent = t; if (clase) c.className = clase; return c; };
  const hora = (iso) => new Date(iso).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });
  const fallo = (m) => { const e = $('error-panel'); e.textContent = m; e.hidden = !m; };

  let reloj = 0;
  async function cargar() {
    clearTimeout(reloj);
    try {
      const j = await llamar('participantes');
      $('entrar').hidden = true; $('panel').hidden = false; fallo('');
      const r = $('resumen'); r.textContent = '';
      const b = document.createElement('b'); b.textContent = `${j.participantes.length} de ${j.total}`;
      r.append(`Ronda ${j.ronda} · `, b, ' cartas elegidas · ', j.revelado ? 'cartas volteadas' : 'boca abajo');
      const filas = $('filas'); filas.textContent = '';
      if (!j.participantes.length) { const tr = document.createElement('tr'); const c = td('Nadie ha elegido todavía.', 'vacio'); c.colSpan = 5; tr.append(c); filas.append(tr); }
      j.participantes.slice().sort((a, b) => a.carta - b.carta).forEach((p) => {
        const tr = document.createElement('tr');
        if (p.numero === j.ganadora) tr.className = 'gana';
        tr.append(td(LETRAS[p.carta - 1]), td(p.nombre), td(p.whatsapp), td(hora(p.creado)), td(j.revelado ? String(p.numero) + (p.numero === j.ganadora ? ' · gana' : '') : '—'));
        filas.append(tr);
      });
      $('revelar').hidden = j.revelado;
    } catch (e) {
      if (e.estado === 401) { $('panel').hidden = true; $('entrar').hidden = false; clave = ''; return; }
      fallo('Sin conexión con el sorteo.');
    }
    reloj = setTimeout(cargar, 4000);
  }

  $('entrar').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clave = $('clave').value;
    try { sessionStorage.setItem('cartas_clave', clave); } catch (_) { /* sin almacenamiento */ }
    await cargar();
    const e = $('error-entrar'); e.hidden = !$('panel').hidden; e.textContent = 'Clave incorrecta.';
  });
  const abrir = (id) => { $('caja-revelar').hidden = id !== 'caja-revelar'; $('caja-nueva').hidden = id !== 'caja-nueva'; };
  $('revelar').addEventListener('click', () => abrir('caja-revelar'));
  $('nueva').addEventListener('click', () => { $('texto-nueva').value = ''; abrir('caja-nueva'); $('texto-nueva').focus(); });
  document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => abrir('')));
  $('si-revelar').addEventListener('click', async () => {
    try { await llamar('revelar', {}); abrir(''); cargar(); } catch (e) { fallo(e.message); }
  });
  $('si-nueva').addEventListener('click', async () => {
    try { await llamar('reiniciar', { confirmar: $('texto-nueva').value.trim().toUpperCase() }); abrir(''); cargar(); } catch (e) { fallo(e.message); }
  });
  if (clave) cargar();
})();
