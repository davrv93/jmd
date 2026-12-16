// Panel «Frases con la voz» (16-12-2026): escribir una frase corta, elegir cómo se dice (botones de estilo o una
// descripción propia) y recibir el audio con la voz entrenada. Lo usan habla.html (voz publicada por el instructor) y
// entrena.html (la voz propia del alumno). El que lo monta da el adaptador: pedir(cuerpo) y quitar(n) devuelven el
// estado nuevo; pintar(estado) recibe { textos, estilos, max_texto, max_describe, entrenador }.
window.PanelFrases = function PanelFrases(raiz, adaptador) {
  'use strict';
  const q = (sel) => raiz.querySelector(sel);
  const el = (tag, cls, txt) => { const x = document.createElement(tag); if (cls) x.className = cls; if (txt != null) x.textContent = txt; return x; };
  const S = { estilo: 'natural', describir: false, d: null, enviando: false };
  const segundos = (s) => { s = Math.round(s || 0); return s < 60 ? `${Math.max(1, s)} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`; };

  raiz.innerHTML = `
    <label class="rotulo" for="fr-texto">Escribe lo que quieres que diga</label>
    <textarea id="fr-texto" rows="3" maxlength="200" placeholder="¡Hola! Bienvenidos a la clase de hoy."></textarea>
    <div class="fila fr-cuenta"><span class="fr-contador">0 / 200</span><span class="fr-dur"></span></div>
    <span class="sub">¿Cómo lo dice?</span>
    <div class="fila fr-estilos" role="group" aria-label="Estilo"></div>
    <p class="nota fr-pista">«Natural» copia la forma de hablar de esta voz y es el que más se le parece. Los demás estilos cambian la emoción, pero suenan algo menos a la persona.</p>
    <div class="fr-describe" hidden>
      <label class="sub" for="fr-describe">Descríbelo con tus palabras</label>
      <input id="fr-describe" type="text" maxlength="140" placeholder="Emocionado, como anunciando un gol en la final">
    </div>
    <button type="button" class="primario fr-pedir">Decirlo con esta voz</button>
    <p class="aviso fr-aviso" role="status"></p>
    <span class="sub fr-titulo-lista" hidden>Tus frases</span>
    <ul class="lista frases"></ul>`;

  const texto = q('#fr-texto'), describe = q('#fr-describe');
  function contar() {
    const n = texto.value.length, max = (S.d && S.d.max_texto) || 200;
    q('.fr-contador').textContent = `${n} / ${max}`;
    q('.fr-dur').textContent = n > 3 ? `≈ ${segundos(n / 14)} de audio` : '';
  }
  texto.addEventListener('input', contar);
  texto.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) pedir(); });

  function pintaEstilos(estilos) {
    const caja = q('.fr-estilos');
    if (caja.childElementCount) return;
    const boton = (id, nombre) => {
      const b = el('button', 'chip', nombre); b.type = 'button'; b.dataset.estilo = id;
      b.addEventListener('click', () => { S.estilo = id; S.describir = id === '*'; marcar(); if (S.describir) describe.focus(); });
      caja.appendChild(b);
    };
    for (const [id, nombre] of Object.entries(estilos)) boton(id, nombre);
    boton('*', 'Descríbelo tú…');
    marcar();
  }
  function marcar() {
    raiz.querySelectorAll('.fr-estilos .chip').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.estilo === S.estilo)));
    q('.fr-describe').hidden = !S.describir;
  }

  async function pedir() {
    if (S.enviando) return;
    const t = texto.value.trim();
    const aviso = q('.fr-aviso');
    aviso.textContent = ''; aviso.classList.remove('bien');
    if (t.length < 2) { aviso.textContent = 'Escribe lo que quieres que diga.'; texto.focus(); return; }
    const desc = S.describir ? describe.value.trim() : '';
    if (S.describir && desc.length < 3) { aviso.textContent = 'Describe cómo quieres que lo diga, o elige un botón.'; describe.focus(); return; }
    S.enviando = true; q('.fr-pedir').disabled = true;
    try {
      const d = await adaptador.pedir({ texto: t, estilo: S.describir ? 'natural' : S.estilo, describe: desc });
      texto.value = ''; contar();
      aviso.textContent = 'Listo, ya está en la cola. Aparece abajo en cuanto la laptop la genere.'; aviso.classList.add('bien');
      pintar(d);
    } catch (x) { aviso.textContent = x.message; }
    finally { S.enviando = false; q('.fr-pedir').disabled = false; }
  }
  q('.fr-pedir').addEventListener('click', pedir);

  // Cada fila se rehace solo si cambió (mover un <audio> lo pausa).
  function pintar(d) {
    S.d = d;
    pintaEstilos(d.estilos || {});
    contar();
    const ul = q('.frases');
    const conectado = d.entrenador && d.entrenador.conectado;
    const previas = new Map([...ul.children].filter((li) => li.dataset.firma).map((li) => [li.dataset.firma, li]));
    const filas = [];
    for (const t of d.textos || []) {
      const firma = JSON.stringify([t.n, t.estado, Math.round((t.avance || 0) * 10), t.puesto, Math.round(t.espera_s / 10), t.error, t.audio, conectado]);
      if (previas.has(firma)) { filas.push(previas.get(firma)); continue; }
      const li = el('li'); li.dataset.firma = firma;
      li.appendChild(el('p', 'txt', `«${t.texto}»`));
      const meta = el('span', 'meta');
      meta.appendChild(el('span', 'fr-estilo', t.describe ? `Descrito: ${t.describe}` : (d.estilos || {})[t.estilo] || t.estilo));
      if (t.estado === 'en_cola') meta.appendChild(el('span', '', `${t.puesto === 1 ? 'Es la siguiente' : `En cola, puesto ${t.puesto}`} · en unos ${segundos(t.espera_s)}${conectado ? '' : ' cuando se encienda la laptop del instructor'}`));
      else if (t.estado === 'procesando') meta.appendChild(el('span', '', `Generando… unos ${segundos(t.espera_s)}`));
      else if (t.estado === 'error') meta.appendChild(el('span', 'mal', t.error || 'No se pudo generar.'));
      else meta.appendChild(el('span', '', segundos(t.dur)));
      li.appendChild(meta);
      if (t.estado === 'procesando') { const b = el('div', 'barra'); const i = el('i'); i.style.width = `${Math.max(8, Math.round((t.avance || 0) * 100))}%`; b.appendChild(i); li.appendChild(b); }
      if (t.estado === 'listo' && t.audio) { const a = el('audio'); a.controls = true; a.preload = 'none'; a.src = t.audio; li.appendChild(a); }
      const acc = el('div', 'acciones');
      if (t.estado === 'listo' && t.audio) {
        const dl = el('a', 'enlace', 'Descargar'); dl.href = t.audio;
        dl.download = `${t.texto.replace(/[^\p{L}\p{N} ]+/gu, '').trim().slice(0, 40) || 'frase'}.m4a`;
        acc.appendChild(dl);
        const otra = el('button', 'enlace fr-repetir', 'Usar este texto'); otra.type = 'button';
        otra.addEventListener('click', () => { texto.value = t.texto; contar(); texto.focus(); });
        acc.appendChild(otra);
      }
      if (t.estado !== 'procesando') {
        const bt = el('button', 'peligro', 'Quitar'); bt.type = 'button';
        bt.addEventListener('click', async () => {
          bt.disabled = true;
          try { pintar(await adaptador.quitar(t.n)); } catch (x) { q('.fr-aviso').textContent = x.message; bt.disabled = false; }
        });
        acc.appendChild(bt);
      }
      li.appendChild(acc);
      filas.push(li);
    }
    q('.fr-titulo-lista').hidden = !filas.length;
    const quedan = new Set(filas);
    for (const li of [...ul.children]) if (!quedan.has(li)) li.remove();
    filas.forEach((li, i) => { if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null); });
  }
  const pendientes = () => !!S.d && (S.d.textos || []).some((t) => t.estado === 'en_cola' || t.estado === 'procesando');
  return { pintar, pendientes };
};
