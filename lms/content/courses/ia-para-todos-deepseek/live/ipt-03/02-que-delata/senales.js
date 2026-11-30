// Marca una señal por clic en el párrafo y suma su etiqueta.
(() => {
  const nombres = ['Abre con una definición', 'Palabras comodín', 'Todo de a tres', 'Cautela de manual'];
  let i = 0;
  const etq = document.getElementById('etq'), sig = document.getElementById('sig');
  sig.addEventListener('click', () => {
    if (i >= nombres.length) return;
    document.querySelectorAll('mark.mk[data-s="' + i + '"]').forEach((m) => m.classList.add('on'));
    const s = document.createElement('span'); s.textContent = (i + 1) + ' · ' + nombres[i]; etq.appendChild(s);
    i += 1; if (i >= nombres.length) { sig.textContent = 'Listo: 4 señales'; sig.disabled = true; }
  });
  document.getElementById('rei').addEventListener('click', () => {
    i = 0; etq.textContent = ''; sig.disabled = false; sig.textContent = 'Siguiente señal';
    document.querySelectorAll('mark.mk').forEach((m) => m.classList.remove('on'));
  });
})();
