// Pestañas A/B/C y voto local (no se guarda nada).
(() => {
  const tabs = document.querySelectorAll('.tab');
  tabs.forEach((t) => t.addEventListener('click', () => {
    tabs.forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    document.querySelectorAll('.panel').forEach((p) => { p.hidden = p.dataset.p !== t.dataset.v; });
  }));
  const txt = {
    A: 'A es el original: correcto, pero abre con una definición, cuelga la cita al final y apila «pueden», «permite» y «se requiere». Suena a manual.',
    B: 'B ya respira: abre con una escena cotidiana, pone a Becker como sujeto y mete una oración corta. Mejor, aunque todavía explica más de lo que muestra.',
    C: 'C es la que más suena a persona: un caso concreto, frases muy cortas y una posición clara. Ojo: su caso es ilustrativo, no un dato real.'
  };
  const r = document.getElementById('resp');
  document.querySelectorAll('[data-voto]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-voto]').forEach((x) => x.classList.toggle('ok', x === b));
    r.hidden = false; r.textContent = txt[b.dataset.voto];
  }));
})();
