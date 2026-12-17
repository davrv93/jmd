// Teoría: barra de lectura, minutos que quedan y la sección actual marcada en el índice.
(function () {
  'use strict';
  const barra = document.getElementById('progreso');
  const quedan = document.getElementById('quedan');
  const palabras = (document.querySelector('.lectura').innerText || '').split(/\s+/).length;
  const MIN_TOTAL = Math.max(1, Math.round(palabras / 220));
  const enlaces = new Map([...document.querySelectorAll('.indice a')].map((a) => [a.getAttribute('href').slice(1), a]));
  const secciones = [...document.querySelectorAll('.lectura section[id]')];
  function pintar() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const f = max > 0 ? Math.min(1, scrollY / max) : 1;
    barra.style.width = `${f * 100}%`;
    const m = Math.round(MIN_TOTAL * (1 - f));
    quedan.textContent = f < 0.02 ? `Lectura de unos ${MIN_TOTAL} minutos` : m > 0 ? `Te quedan unos ${m} min` : 'Llegaste al final';
    let actual = '';
    for (const s of secciones) if (s.getBoundingClientRect().top < innerHeight * 0.35) actual = s.id;
    for (const [id, a] of enlaces) if (id === actual) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  }
  addEventListener('scroll', () => requestAnimationFrame(pintar), { passive: true });
  addEventListener('resize', pintar);
  pintar();
})();
