/* Claude Web · taller de Design Thinking.
   Chat con la interfaz de Claude, equivalencia de poder entre modelos y motor interno DeepSeek.
   Sin clave funciona con las plantillas del taller: cada herramienta produce un artefacto real. */
(() => {
'use strict';

const $ = (id) => document.getElementById(id);
const clon = (o) => JSON.parse(JSON.stringify(o));

/* ─────────────── modelos: poder y equivalencia ─────────────── */

const MODELOS = [
  { id: 'opus', nombre: 'Opus 5.5', poder: 100, interno: 'deepseek-v4-pro', rol: 'lo más capaz',
    precio: { claudeIn: 4, claudeOut: 20, dsIn: 0.66, dsOut: 1.98 },
    para: 'cuando el problema es ambiguo y hay que pensar de verdad' },
  { id: 'sonnet', nombre: 'Sonnet 5.5', poder: 92, interno: 'deepseek-v4-pro', rol: 'equilibrio',
    precio: { claudeIn: 2, claudeOut: 10, dsIn: 0.66, dsOut: 1.98 },
    para: 'el 90 % del taller: idear, sintetizar, redactar' },
  { id: 'haiku', nombre: 'Haiku 5.5', poder: 74, interno: 'deepseek-flash', rol: 'rápido y barato',
    precio: { claudeIn: 0.1, claudeOut: 0.5, dsIn: 0.15, dsOut: 0.6 },
    para: 'clasificar, resumir, generar muchas variantes' },
  { id: 'fable', nombre: 'Fable 5.2', poder: 96, interno: 'deepseek-v4-pro', rol: 'razonamiento largo',
    precio: { claudeIn: 8, claudeOut: 40, dsIn: 0.66, dsOut: 1.98 },
    para: 'cuando hay que sostener un argumento largo' },
];

const MODELO_POR_ID = (id) => MODELOS.find((m) => m.id === id) ?? MODELOS[1];

/* ─────────────── estado ─────────────── */

const S = {
  chats: [],
  actual: null,
  modelo: 'sonnet',
  fase: 0,
  clave: '',
  modeloInterno: '',
  ocupado: false,
  idea: '',
  codigo: false,     // modo código: pide un archivo HTML que funciona
  yo: null,          // sesión del LMS ({ name, staff }) o null
  sesionVista: false,
  vista: 'chat',     // chat | trabajos
  apiTrabajos: true, // false si el LMS todavía no tiene /claude-web/trabajos (404): se guarda en el navegador
};

const FASES = [
  { id: 'reto', nombre: '1 · El reto', ayuda: '¿Cómo podríamos…?' },
  { id: 'idear', nombre: '2 · Idear', ayuda: 'SCAMPER y 10 ideas' },
  { id: 'elegir', nombre: '3 · Elegir', ayuda: 'matriz de 3 criterios' },
  { id: 'prototipo', nombre: '4 · Prototipo', ayuda: 'MVP en 15 minutos' },
  { id: 'probar', nombre: '5 · Probar', ayuda: 'el supuesto que hunde' },
];

const HERRAMIENTAS = [
  { id: 'reto', etiqueta: 'Formular el reto', texto: 'Ayúdame a formular mi reto con el formato ¿Cómo podríamos…? Mi idea es: ' },
  { id: 'idear', etiqueta: '10 ideas con SCAMPER', texto: 'Genera 10 ideas nuevas con SCAMPER para esta idea: ' },
  { id: 'elegir', etiqueta: 'Matriz de 3 criterios', texto: 'Ármame la matriz para elegir entre estas ideas, con 3 criterios y voto por criterio: ' },
  { id: 'prototipo', etiqueta: 'MVP en 15 minutos', texto: 'Diseña el MVP de baja fidelidad para esta idea, dime cuál de los cuatro tipos conviene: ' },
  { id: 'probar', etiqueta: 'El supuesto que hunde', texto: 'Ubica mis supuestos por importancia y evidencia y dime cuál pruebo primero: ' },
  { id: 'guion', etiqueta: 'Guion de prueba', texto: 'Escribe el guion de la prueba de 5 preguntas para validar esta idea: ' },
  { id: 'codigo', etiqueta: 'Pídele código', texto: 'Hazme un prototipo que funcione, en un solo archivo HTML, para esta idea: ', codigo: true },
];

const SISTEMA = `Eres Claude, en un taller de Design Thinking para hispanohablantes. Trabajas en cinco fases:
reto, idear, elegir, prototipo y probar. Respondes en español neutro, claro y práctico, con tablas y listas
cortas. Nunca das una lista de ideas sin criterio: siempre separas divergir de converger. Cuando falten datos,
haces una pregunta concreta en vez de inventar. Máximo 250 palabras salvo que pidan una tabla.`;

/* Modo código (fase Prototipo y «Pídele código»): un solo archivo HTML que se puede probar.
   Dentro del LMS el servidor añade sus propias reglas; con clave propia van estas. */
const SISTEMA_CODIGO_BASE = `Eres Claude, en un taller de Design Thinking para hispanohablantes. En este paso conviertes la idea
del alumno en un prototipo que se puede tocar y enseñar hoy a un usuario: poco alcance, una sola decisión que probar.`;
const REGLAS_CODIGO = `MODO CÓDIGO. Entrega UN solo archivo HTML completo dentro de un bloque \`\`\`html, autocontenido:
CSS en <style> y JavaScript en <script> dentro del mismo archivo; sin librerías, fuentes, imágenes ni datos
externos (nada de http:// ni https://; si hace falta una imagen, dibújala con SVG o CSS). Pensado primero
para el celular (360 px) y que también se vea bien en pantalla grande. Todos los textos de la interfaz en
español. No uses alert, confirm ni prompt: muestra los mensajes dentro de la página. Usa datos de ejemplo
realistas. Después del bloque escribe 2 o 3 líneas: qué hace y qué probar primero con un usuario.`;

const CLAVE_LS = 'claudeweb.deepseek.clave';
const MODELO_LS = 'claudeweb.deepseek.modelo';
const CHATS_LS = 'claudeweb.chats';
const TRABAJOS_LS = 'claudeweb.trabajos';
const MAX_HTML = 200 * 1024;   // el mismo tope del servidor
const MAX_LOCALES = 20;

/* ─────────────── markdown mínimo ─────────────── */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let ultimaFuente = '';
function md(texto) {
  ultimaFuente = String(texto);
  const lineas = String(texto).replace(/\r/g, '').split('\n');
  const salida = [];
  let i = 0;
  const enLinea = (t) => esc(t)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*([^*]+)\*/g, '<i>$1</i>');

  while (i < lineas.length) {
    const l = lineas[i];
    if (!l.trim()) { i++; continue; }
    const valla = /^\s*```\s*([\w+-]*)/.exec(l);
    if (valla) {
      const codigo = [];
      i++;
      while (i < lineas.length && !/^\s*```\s*$/.test(lineas[i])) { codigo.push(lineas[i]); i++; }
      i++;   // la valla de cierre (si el modelo la cortó, se acaba el texto)
      const lengua = (valla[1] || '').toLowerCase();
      salida.push(`<pre class="bloque" data-lengua="${esc(lengua)}"><code>${esc(codigo.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\|/.test(l) && /^\|[-: |]+\|?\s*$/.test(lineas[i + 1] ?? '')) {
      const cab = l.split('|').slice(1, -1).map((c) => c.trim());
      i += 2;
      const filas = [];
      while (i < lineas.length && /^\|/.test(lineas[i])) {
        filas.push(lineas[i].split('|').slice(1, -1).map((c) => c.trim()));
        i++;
      }
      salida.push('<table><thead><tr>' + cab.map((c) => `<th>${enLinea(c)}</th>`).join('') + '</tr></thead><tbody>' +
        filas.map((f) => '<tr>' + f.map((c) => `<td>${enLinea(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
      continue;
    }
    if (/^#{1,3}\s/.test(l)) {
      salida.push(`<h3>${enLinea(l.replace(/^#{1,3}\s/, ''))}</h3>`);
      i++; continue;
    }
    if (/^\s*[-*]\s/.test(l)) {
      const items = [];
      while (i < lineas.length && /^\s*[-*]\s/.test(lineas[i])) { items.push(enLinea(lineas[i].replace(/^\s*[-*]\s/, ''))); i++; }
      salida.push('<ul>' + items.map((x) => `<li>${x}</li>`).join('') + '</ul>');
      continue;
    }
    if (/^\s*\d+[.)]\s/.test(l)) {
      const items = [];
      while (i < lineas.length && /^\s*\d+[.)]\s/.test(lineas[i])) { items.push(enLinea(lineas[i].replace(/^\s*\d+[.)]\s/, ''))); i++; }
      salida.push('<ol>' + items.map((x) => `<li>${x}</li>`).join('') + '</ol>');
      continue;
    }
    const parrafo = [];
    while (i < lineas.length && lineas[i].trim() && !/^(\||#{1,3}\s|\s*[-*]\s|\s*\d+[.)]\s|\s*```)/.test(lineas[i])) {
      parrafo.push(enLinea(lineas[i])); i++;
    }
    salida.push('<p>' + parrafo.join('<br>') + '</p>');
  }
  return salida.join('');
}

/* ─────────────── plantillas del taller (sin clave) ─────────────── */

const sujeto = (texto) => {
  const limpio = String(texto || S.idea || 'tu idea').replace(/^.*?:\s*/, '').trim();
  return limpio.length > 90 ? limpio.slice(0, 90) + '…' : (limpio || 'tu idea');
};

const PLANTILLAS = {
  reto: (idea) => ({
    titulo: 'El reto, formulado',
    html: md(`### Reto
**¿Cómo podríamos** ayudar a las personas a ${sujeto(idea)} **sin** que tengan que cambiar lo que ya hacen**?**

| pieza | tu respuesta |
|---|---|
| Usuario | (escríbelo: ¿quién exactamente?) |
| Necesidad | lo que intenta lograr, no lo que pide |
| Insight | lo que descubriste que no esperabas |
| Restricción | tiempo, dinero o miedo que no se puede ignorar |

**Antes de seguir:** si el reto cabe en dos ideas distintas, todavía no es un reto: es una solución.`),
  }),
  idear: (idea) => ({
    titulo: '10 ideas con SCAMPER',
    html: md(`### Diez ideas, sin juzgar todavía
A partir de «${sujeto(idea)}», y aplicando SCAMPER:

| n.º | verbo | idea |
|---|---|---|
| 1 | Sustituir | cambiar el canal por el que llega (WhatsApp en vez de app) |
| 2 | Combinar | juntarlo con algo que ya usan todos los días (la boleta, el cuaderno) |
| 3 | Adaptar | copiar la mecánica de otro sector (turnos de banco, fila de farmacia) |
| 4 | Modificar | exagerar: ¿y si fuera 10 veces más rápido? |
| 5 | Poner en otro uso | ¿quién más lo usaría? ¿el que no sabe leer? |
| 6 | Eliminar | quitar el paso que todos dan por obligatorio |
| 7 | Reordenar | hacer el pago al final, o la prueba antes de registrarse |
| 8 | Invertir | que el cliente no busque: que le llegue |
| 9 | Analogía | ¿cómo lo resolvería un mercado de abastos? |
| 10 | Ridícula | la idea que da vergüenza: ¿qué la hace imposible? |

**Regla del taller:** primero las tuyas, después estas. Si ya tienes 5 propias, suma 10 y pasa a elegir.`),
  }),
  elegir: (idea) => ({
    titulo: 'Matriz de decisión',
    html: md(`### Elegir sin que lo original pierda
Criterios (los tres que se defienden en el taller):

| criterio | qué mide | peso |
|---|---|---|
| Deseabilidad | ¿alguien lo pediría hoy? | 40 % |
| Factibilidad | ¿se puede hacer en 15 minutos de maqueta? | 35 % |
| Aprendizaje | ¿qué aprendo si sale mal? | 25 % |

Puntúa de 1 a 5 **por criterio**, no por idea (así lo original no se hunde de golpe):

| idea | deseabilidad | factibilidad | aprendizaje | total |
|---|---|---|---|---|
| ${sujeto(idea)} |  |  |  |  |
| (idea 2) |  |  |  |  |
| (idea 3) |  |  |  |  |

**Trampa conocida:** al elegir en grupo gana la más familiar, no la mejor (Rietzschel y otros). Por eso se
vota criterio por criterio y se deja una idea «rara» viva hasta el final.`),
  }),
  prototipo: (idea) => ({
    titulo: 'Tu MVP en 15 minutos',
    html: md(`### Prototipo de baja fidelidad
Para «${sujeto(idea)}» elige **uno** de los cuatro:

| tipo | qué haces en 15 min | cuándo conviene |
|---|---|---|
| Maqueta | dibujas 4 pantallas en papel | para ver si se entiende sin explicar |
| Conserje | tú haces a mano lo que haría el sistema | para probar si de verdad lo usan |
| Pantalla | una sola pantalla falsa, con datos inventados | para probar la decisión, no el diseño |
| Mago de Oz | parece automático, detrás estás tú | para medir si pagan o vuelven |

**Guion de 15 minutos:** 3 min elegir tipo · 8 min construirlo feo · 2 min escribir la pregunta que quieres
responder · 2 min ensayar cómo lo presentas sin explicar de más.

**No** es un prototipo si no puedes ponerlo delante de alguien hoy.`),
  }),
  probar: (idea) => ({
    titulo: 'El supuesto que hunde',
    html: md(`### Dónde está tu riesgo
Ubica cada supuesto en el 2×2 **importancia** (si es falso, ¿se cae todo?) × **evidencia** (cuánto sabes hoy):

| supuesto | importancia | evidencia | ¿probar primero? |
|---|---|---|---|
| La gente quiere ${sujeto(idea)} | alta | baja | **sí** |
| Lo usaría todas las semanas | alta | media | después |
| Pagaría por esto | media | baja | depende |
| Se entiende sin explicación | media | alta | no |

**Regla:** se prueba el de arriba a la izquierda — alto impacto y poca evidencia. Todo lo demás es perder
la semana en lo que ya sabes.`),
  }),
  guion: (idea) => ({
    titulo: 'Guion de prueba',
    html: md(`### Cinco preguntas, ninguna sobre tu idea
1. Cuéntame la última vez que tuviste este problema. ¿Qué hiciste?
2. ¿Qué fue lo más molesto de eso?
3. ¿Qué haces hoy para resolverlo? (busca el workaround)
4. Si esto existiera, ¿cuándo lo usarías? ¿qué tendría que pasar para que no lo uses?
5. ¿A quién le pagarías por esto hoy?

**Después:** muestra el prototipo y cállate. Observa dónde duda, no lo que dice.
Cierra con: «¿qué te faltó para confiar?».`),
  }),
};

/* Prototipo de ejemplo del modo código sin motor: una pantalla que funciona, para que el taller
   enseñe el artefacto aunque no haya clave. */
function plantillaCodigo(idea) {
  const tema = sujeto(idea).replace(/[<>&"`$\\]/g, '');
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${tema}</title>
<style>
  :root { --tinta: #1f1e1d; --tenue: #6f6a63; --acento: #d97757; --fondo: #faf9f5; --linea: #e8e4da; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.5 system-ui, sans-serif; color: var(--tinta); background: var(--fondo); }
  main { max-width: 480px; margin: 0 auto; padding: 20px 16px 32px; }
  h1 { font-size: 22px; line-height: 1.25; margin: 0 0 4px; }
  .sub { color: var(--tenue); margin: 0 0 18px; }
  .opcion { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; background: #fff;
    border: 1px solid var(--linea); border-radius: 14px; padding: 14px; margin-bottom: 10px; font: inherit; cursor: pointer; }
  .opcion[aria-pressed="true"] { border-color: var(--acento); box-shadow: 0 0 0 3px #d9775722; }
  .punto { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--linea); flex: none; }
  .opcion[aria-pressed="true"] .punto { background: var(--acento); border-color: var(--acento); }
  .opcion small { display: block; color: var(--tenue); }
  button.cta { width: 100%; border: 0; border-radius: 12px; padding: 14px; font: 600 16px system-ui; color: #fff;
    background: var(--acento); margin-top: 6px; cursor: pointer; }
  button.cta:disabled { opacity: .45; cursor: default; }
  .aviso { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: #eef6ee; color: #1f5130; display: none; }
  .aviso.ver { display: block; }
  :focus-visible { outline: 2px solid var(--acento); outline-offset: 2px; }
</style>
</head>
<body>
<main>
  <h1>${tema}</h1>
  <p class="sub">Elige una opción. Es un prototipo: nada se guarda.</p>
  <div id="opciones"></div>
  <button class="cta" id="seguir" disabled>Continuar</button>
  <div class="aviso" id="aviso" role="status"></div>
</main>
<script>
  const opciones = [
    { t: 'Lo quiero hoy', d: 'Te avisamos en cuanto esté listo' },
    { t: 'Lo quiero esta semana', d: 'Eliges el día y la hora' },
    { t: 'Solo estoy mirando', d: 'Te mostramos cómo funciona' },
  ];
  let elegida = -1;
  const caja = document.getElementById('opciones');
  opciones.forEach((o, i) => {
    const b = document.createElement('button');
    b.className = 'opcion';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = '<span class="punto"></span><span><b></b><small></small></span>';
    b.querySelector('b').textContent = o.t;
    b.querySelector('small').textContent = o.d;
    b.onclick = () => {
      elegida = i;
      caja.querySelectorAll('.opcion').forEach((x, j) => x.setAttribute('aria-pressed', String(j === i)));
      document.getElementById('seguir').disabled = false;
    };
    caja.appendChild(b);
  });
  document.getElementById('seguir').onclick = () => {
    const a = document.getElementById('aviso');
    a.textContent = 'Listo: elegiste «' + opciones[elegida].t + '». En la prueba real, aquí mides si la persona entendió sin ayuda.';
    a.classList.add('ver');
  };
</script>
</body>
</html>`;
  return `Aquí tienes un prototipo de una sola pantalla para «${tema}». Pruébalo en la vista previa.

\`\`\`html
${html}
\`\`\`

**Qué hace:** muestra tres opciones y confirma la elección dentro de la página.
**Qué probar primero:** dáselo a alguien sin explicar nada y mira si elige en menos de 10 segundos.
*(Plantilla del taller: con la clase en el LMS o con tu clave, Claude escribe uno a la medida de tu idea.)*`;
}

/* ─────────────── motor real (DeepSeek) ─────────────── */

/** Dentro del LMS: la clave de la clase la pone el servidor. El navegador no ve ninguna clave. */
async function preguntaAula(mensajes, modelo) {
  try {
    const r = await fetch('/api/v1/claude-web/chat', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        modelo: S.modeloInterno || modelo.interno,
        mensajes: mensajes.map((m) => ({ rol: m.role === 'user' ? 'yo' : 'claude', texto: m.content })),
        sistema: S.codigo ? SISTEMA_CODIGO_BASE : SISTEMA,
        modo: S.codigo ? 'codigo' : 'chat',
      }),
    });
    if (r.status === 401) { S.yo = null; S.sesionVista = true; }
    if (!r.ok) return null;
    const d = await r.json();
    return d.texto || null;
  } catch {
    return null;
  }
}

async function preguntaDeepSeek(mensajes, modelo) {
  if (!S.clave) return null;
  const cuerpo = {
    model: S.modeloInterno || modelo.interno,
    temperature: 0.6,
    max_tokens: S.codigo ? 6000 : 900,
    messages: [{ role: 'system', content: S.codigo ? SISTEMA_CODIGO_BASE + '\n\n' + REGLAS_CODIGO : SISTEMA }, ...mensajes],
  };
  const r = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.clave },
    body: JSON.stringify(cuerpo),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const d = await r.json();
  return d.choices?.[0]?.message?.content?.trim() ?? null;
}

/* ─────────────── detectar la herramienta por el texto ─────────────── */

function herramientaDe(texto) {
  const t = texto.toLowerCase();
  if (/scamper|10 ideas|diez ideas|genera ideas|lluvia de ideas/.test(t)) return 'idear';
  if (/matriz|elegir|elegir entre|criterios|prioriza/.test(t)) return 'elegir';
  if (/mvp|prototipo|maqueta|mago de oz|conserje|pantalla/.test(t)) return 'prototipo';
  if (/supuesto|riesgo|qué pruebo|que pruebo|importancia|evidencia/.test(t)) return 'probar';
  if (/guion|entrevista|preguntas|prueba con usuarios/.test(t)) return 'guion';
  if (/reto|cómo podríamos|como podriamos|formula|pov|punto de vista/.test(t)) return 'reto';
  return null;
}

/* ─────────────── render ─────────────── */

function chatActual() { return S.chats.find((c) => c.id === S.actual) ?? null; }

function guarda() {
  try { localStorage.setItem(CHATS_LS, JSON.stringify(S.chats.slice(0, 30))); } catch { /* sin espacio */ }
}

function pintaChats() {
  const ul = $('chats');
  ul.innerHTML = '';
  for (const c of S.chats) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.textContent = c.titulo;
    b.addEventListener('click', () => { S.actual = c.id; pintaTodo(); });
    li.appendChild(b);
    ul.appendChild(li);
  }
}

function pintaMensajes() {
  const chat = chatActual();
  const hilo = $('hilo');
  if (!hilo) return;
  hilo.innerHTML = '';
  if (!chat) return;
  const hayConversacion = chat.mensajes.some((m) => m.rol === 'yo');

  if (!hayConversacion) {
    const rec = document.createElement('div');
    rec.className = 'recibimiento';
    rec.innerHTML = `<span class="sol-grande">✻</span>
      <h1>¿En qué te ayudo hoy?</h1>
      <p>Taller de Design Thinking · idea → ideas → elección → MVP → prueba</p>`;
    hilo.appendChild(rec);
    return;
  }

  for (const m of chat.mensajes) {
    if (m.bienvenida && hayConversacion) continue;
    hilo.appendChild(nodoMensaje(m));
  }
  hilo.scrollTop = hilo.scrollHeight;
}

const PALABRAS_PENSANDO = ['Pensando', 'Elaborando', 'Considerando', 'Ordenando las ideas', 'Eligiendo qué contar'];

/** Línea de pensamiento con el brillo de Claude y palabras que rotan. */
function pensar(contenedor) {
  const caja = document.createElement('span');
  caja.className = 'pensando';
  const palabra = document.createElement('span');
  palabra.textContent = PALABRAS_PENSANDO[0];
  const puntos = document.createElement('span');
  puntos.className = 'puntos';
  caja.append(palabra, puntos);
  contenedor.appendChild(caja);

  let i = 0;
  const reloj = setInterval(() => {
    i = (i + 1) % PALABRAS_PENSANDO.length;
    palabra.textContent = PALABRAS_PENSANDO[i];
  }, 900);
  const animacion = setInterval(() => {
    puntos.textContent = '…'.slice(0, (puntos.textContent.length % 3) + 1);
  }, 380);

  return {
    caja,
    parar() { clearInterval(reloj); clearInterval(animacion); caja.remove(); },
  };
}

/** Máquina de escribir: escribe el texto plano rápido y al final lo formatea.
    (Re-renderizar tablas en cada tick se atasca; así el efecto es fluido.) */
function aPlano(markdown) {
  return String(markdown)
    .replace(/```\s*([\w+-]*)[^\n]*\n([\s\S]*?)(```|$)/g, (_, l, c) =>
      `[código ${l || ''} · ${c.split('\n').length} líneas]\n`)
    .replace(/^#{1,3}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\|\s?/gm, '')
    .replace(/\s?\|/g, '  ')
    .replace(/^\s*[-*]\s+/gm, '· ')
    .replace(/^\s*(\d+)[.)]\s+/gm, '$1. ')
    .replace(/^[-:\s|]+$/gm, '')      // fuera las líneas separadoras de tabla
    .replace(/\n{3,}/g, '\n\n');
}

async function maquinaDeEscribir(contenedor, fuente, rapidez = 4) {
  const texto = String(fuente ?? '');
  const plano = aPlano(texto);
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducido) { contenedor.innerHTML = md(texto); return; }

  contenedor.classList.add('escribiendo-texto');
  const trozo = document.createElement('span');
  const cursor = document.createElement('span');
  cursor.className = 'cursor';
  contenedor.append(trozo, cursor);

  for (let i = 0; i < plano.length; i += rapidez) {
    trozo.textContent = plano.slice(0, i + rapidez);
    const hilo = $('hilo');
    if (hilo && i % 40 === 0) hilo.scrollTop = hilo.scrollHeight;
    await new Promise((r) => setTimeout(r, 9));
  }

  contenedor.classList.remove('escribiendo-texto');
  contenedor.innerHTML = md(texto);
  const hilo = $('hilo');
  if (hilo) hilo.scrollTop = hilo.scrollHeight;
}

function nodoMensaje(m) {
  const d = document.createElement('div');
  d.className = 'msg' + (m.rol === 'yo' ? ' yo' : '');
  const cuerpo = document.createElement('div');
  cuerpo.className = 'cuerpo';

  if (m.rol === 'yo') {
    cuerpo.textContent = m.texto ?? '';
    d.appendChild(cuerpo);
    return d;
  }

  const firma = document.createElement('div');
  firma.className = 'firma';
  firma.innerHTML = '<span class="sol">✻</span> Claude';
  const texto = document.createElement('div');
  texto.className = 'texto-claude';
  texto.innerHTML = m.html ?? md(m.texto ?? '');
  cuerpo.append(firma, texto);

  const acc = document.createElement('div');
  acc.className = 'acciones';
  const copiar = document.createElement('button');
  copiar.type = 'button';
  copiar.textContent = 'Copiar';
  copiar.addEventListener('click', async () => {
    await navigator.clipboard.writeText(texto.innerText);
    copiar.textContent = 'Copiado';
    setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
  });
  const bajar = document.createElement('button');
  bajar.type = 'button';
  bajar.textContent = 'Descargar .md';
  bajar.addEventListener('click', () => descarga(`taller-${Date.now()}.md`, texto.innerText));
  acc.append(copiar, bajar);
  cuerpo.appendChild(acc);
  if (m.fuente) montaArtefacto(cuerpo, texto, m.fuente, m.prompt || '');

  d.appendChild(cuerpo);
  return d;
}

function pintaModelo() {
  const m = MODELO_POR_ID(S.modelo);
  const n = $('modelo-nombre');
  const r = $('modelo-real');
  if (n) n.textContent = m.nombre;
  if (r) r.textContent = '';
}

function pintaTablaModelos() {
  const t = $('tabla-modelos');
  t.innerHTML = `<thead><tr><th>Claude</th><th>Poder</th><th>Equivale a</th></tr></thead><tbody>` +
    MODELOS.map((m) => `<tr class="${m.id === S.modelo ? 'act' : ''}">
      <td>${esc(m.nombre)}</td><td>${m.poder}</td><td class="ds">${esc(m.interno)}</td></tr>`).join('') +
    `</tbody>`;
  const opus = MODELOS[0].precio;
  $('nota-precios').textContent = `Precio real por millón de tokens: Opus ${opus.claudeIn}/${opus.claudeOut} · ` +
    `V4 Pro ${opus.dsIn}/${opus.dsOut}. El mismo trabajo cuesta ~6× menos en DeepSeek. ` +
    `Índice de poder estimado por rol y precio, no es benchmark.`;
}

function pintaFases() {
  const ol = $('fases');
  ol.innerHTML = '';
  FASES.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = i === S.fase ? 'activa' : '';
    const b = document.createElement('button');
    b.innerHTML = `<span class="n">0${i + 1}</span><span>${esc(f.nombre.replace(/^\d+\s*·\s*/, ''))}<br><small class="mini">${esc(f.ayuda)}</small></span>`;
    b.addEventListener('click', () => {
      S.fase = i;
      S.codigo = f.id === 'prototipo';
      const h = HERRAMIENTAS.find((x) => x.id === (S.codigo ? 'codigo' : f.id));
      $('entrada').value = h ? h.texto : '';
      if (S.vista !== 'chat') volverAlChat();
      $('entrada').focus();
      pintaFases();
      pintaCodigo();
      ajustaAlto();
    });
    li.appendChild(b);
    ol.appendChild(li);
  });
}

function pintaHerramientas() {
  const c = $('herramientas');
  c.innerHTML = '';
  for (const h of HERRAMIENTAS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = h.etiqueta;
    b.addEventListener('click', () => {
      S.codigo = !!h.codigo;
      pintaCodigo();
      $('entrada').value = h.texto;
      $('entrada').focus();
      ajustaAlto();
    });
    c.appendChild(b);
  }
}

function pintaIdea() {
  const el = $('idea-texto');
  if (el) el.textContent = S.idea || 'Aún sin definir.';
}

function pintaTodo() {
  pintaChats();
  pintaMensajes();
  pintaModelo();
  pintaTablaModelos();
  pintaFases();
  const m = MODELO_POR_ID(S.modelo);
  const e = $('estado');
  if (e) e.textContent = S.yo ? 'clase del LMS · DeepSeek' : S.clave ? `DeepSeek · ${S.modeloInterno || m.interno}` : 'plantillas del taller';
}

/* ─────────────── envío ─────────────── */

function nuevoChat(titulo = 'Chat nuevo') {
  const chat = { id: 'c' + Date.now(), titulo, mensajes: [] };
  S.chats.unshift(chat);
  S.actual = chat.id;
  guarda();
  pintaTodo();
  return chat;
}

function aseguraChat() { return chatActual() ?? nuevoChat('Taller de Design Thinking'); }

async function enviar(texto) {
  const limpio = texto.trim();
  if (!limpio || S.ocupado) return;
  const chat = aseguraChat();
  const ideaDetectada = /(?:esta idea|mi idea)\s*:?\s*(.+)$/i.exec(limpio);
  if (ideaDetectada && ideaDetectada[1]) { S.idea = ideaDetectada[1].trim().slice(0, 160); pintaIdea(); }
  chat.mensajes.push({ rol: 'yo', texto: limpio });
  if (chat.mensajes.length === 1) {
    chat.titulo = limpio.length > 42 ? limpio.slice(0, 42) + '…' : limpio;
  }
  pintaMensajes();
  guarda();

  S.ocupado = true;
  $('enviar').disabled = true;

  const hilo = $('hilo');
  const nodo = document.createElement('div');
  nodo.className = 'msg';
  const cuerpo = document.createElement('div');
  cuerpo.className = 'cuerpo';
  const firma = document.createElement('div');
  firma.className = 'firma';
  firma.innerHTML = '<span class="sol">✻</span> Claude';
  const salida = document.createElement('div');
  salida.className = 'texto-claude';
  cuerpo.append(firma, salida);
  nodo.appendChild(cuerpo);
  hilo.appendChild(nodo);
  hilo.scrollTop = hilo.scrollHeight;

  const pensando = pensar(salida);
  await new Promise((r) => setTimeout(r, 620));   // que se vean las palabras del pensamiento

  const modelo = MODELO_POR_ID(S.modelo);
  let fuente = null;

  try {
    const historial = chat.mensajes.slice(-8).map((m) => ({ role: m.rol === 'yo' ? 'user' : 'assistant', content: m.texto ?? m.plain ?? '' }));
    fuente = await preguntaAula(historial, modelo) ?? await preguntaDeepSeek(historial, modelo);
  } catch (e) {
    const e2 = $('estado');
    if (e2) e2.textContent = `motor real no disponible (${e.message}) · plantillas`;
  }

  if (!fuente && S.codigo) fuente = plantillaCodigo(limpio);
  if (!fuente) {
    const herramienta = herramientaDe(limpio);
    if (herramienta) {
      const plantilla = PLANTILLAS[herramienta](limpio);
      fuente = ultimaFuente;   // md() acaba de procesarla al construir plantilla.html
      if (herramienta === 'reto') {
        const m = limpio.match(/(?:idea es|para)\s*:?\s*(.+)$/i);
        if (m) { S.idea = m[1].trim(); pintaIdea(); }
      }
    } else {
      fuente = `No he reconocido una herramienta del taller, así que te contesto con el método.

**Para avanzar, elige una:** formular el reto · 10 ideas con SCAMPER · matriz de 3 criterios · MVP en 15 minutos · el supuesto que hunde · guion de prueba.

*(Si quieres respuestas escritas por un modelo, abre ⚙︎ y pega una clave.)*`;
    }
  }

  pensando.parar();
  const rapidez = fuente.length > 1200 ? 5 : 3;
  await maquinaDeEscribir(salida, fuente, rapidez);

  const acc = document.createElement('div');
  acc.className = 'acciones';
  const copiar = document.createElement('button');
  copiar.type = 'button';
  copiar.textContent = 'Copiar';
  copiar.addEventListener('click', async () => {
    await navigator.clipboard.writeText(salida.innerText);
    copiar.textContent = 'Copiado';
    setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
  });
  const bajar = document.createElement('button');
  bajar.type = 'button';
  bajar.textContent = 'Descargar .md';
  bajar.addEventListener('click', () => descarga(`taller-${Date.now()}.md`, salida.innerText));
  acc.append(copiar, bajar);
  cuerpo.appendChild(acc);
  const art = montaArtefacto(cuerpo, salida, fuente, limpio);

  chat.mensajes.push({ rol: 'claude', html: salida.innerHTML, plain: salida.innerText,
    fuente: art && fuente.length < 120000 ? fuente : undefined, prompt: art ? limpio.slice(0, 4000) : undefined });
  guarda();

  S.ocupado = false;
  $('enviar').disabled = false;
  $('entrada').focus();
}

/* ─────────────── artefactos: el código que corre ─────────────── */

/* El prototipo corre en un iframe con sandbox="allow-scripts" y SIN allow-same-origin: su origen es opaco,
   así que no ve las cookies ni el almacenamiento del LMS. Además va con esta CSP: sin red (ni fetch, ni
   CDN, ni imágenes de fuera); solo estilos y scripts del propio archivo, e imágenes y fuentes data:/blob:. */
const CSP_ARTEFACTO = "default-src 'none'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; " +
  "script-src 'unsafe-inline'; font-src data:";

const LENGUAS = { html: 'html', htm: 'html', xhtml: 'html', css: 'css', js: 'js', javascript: 'js', mjs: 'js' };

/** Bloques con valla de la respuesta. Tolera la última valla sin cerrar (el modelo llegó al tope). */
function bloquesDe(fuente) {
  const out = [];
  const re = /^[ \t]*```[ \t]*([\w+-]*)[^\n]*\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|(?![\s\S]))/gm;
  let m;
  while ((m = re.exec(fuente))) {
    const codigo = m[2].replace(/\n$/, '');
    let lengua = LENGUAS[(m[1] || '').toLowerCase()] || '';
    if (!lengua && /^\s*</.test(codigo)) lengua = 'html';
    if (lengua) out.push({ lengua, codigo });
    if (m[0].length === 0) re.lastIndex++;
  }
  return out;
}

function tituloDe(doc) {
  const m = /<title[^>]*>([^<]{1,120})<\/title>/i.exec(doc);
  const t = m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim() : '';
  return t || 'Prototipo';
}

/** Une los bloques en un solo documento: el HTML más largo, con el CSS en <head> y el JS antes de </body>. */
function extraeArtefacto(fuente) {
  const bloques = bloquesDe(String(fuente || ''));
  const html = bloques.filter((b) => b.lengua === 'html').sort((a, b) => b.codigo.length - a.codigo.length)[0];
  const css = bloques.filter((b) => b.lengua === 'css').map((b) => b.codigo).join('\n');
  const js = bloques.filter((b) => b.lengua === 'js').map((b) => b.codigo).join('\n');
  if (!html && !js) return null;
  let doc = html ? html.codigo.trim() : '';
  if (!/<!doctype|<html[\s>]|<body[\s>]/i.test(doc)) {
    doc = `<!doctype html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>Prototipo</title>\n</head>\n<body>\n${doc}\n</body>\n</html>`;
  }
  if (css) {
    const estilo = `<style>\n${css}\n</style>\n`;
    doc = /<\/head>/i.test(doc) ? doc.replace(/<\/head>/i, () => estilo + '</head>') : estilo + doc;
  }
  if (js) {
    const guion = `<script>\n${js}\n<\/script>\n`;
    doc = /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, () => guion + '</body>') : doc + '\n' + guion;
  }
  return { doc, titulo: tituloDe(doc) };
}

/** La CSP va como PRIMER elemento (justo tras el doctype): así nada del prototipo corre antes que ella. */
function conCSP(doc) {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${CSP_ARTEFACTO}">`;
  const d = String(doc).replace(/^﻿?\s*/, '');
  const tipo = /^<!doctype[^>]*>/i.exec(d);
  return tipo ? tipo[0] + meta + d.slice(tipo[0].length) : meta + d;
}

function iframeAislado(doc, titulo) {
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');   // nunca allow-same-origin
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.title = titulo || 'Vista previa';
  f.srcdoc = conCSP(doc);
  return f;
}

const kb = (n) => (n < 1024 ? n + ' B' : (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB');
const bytesDe = (t) => new Blob([t]).size;
const nombreArchivo = (t) => (String(t || 'prototipo').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'prototipo') + '.html';

function abreEnPestana(doc, titulo) {
  const envoltura = `<!doctype html><html lang="es"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titulo)} · vista previa</title>` +
    `<style>html,body{margin:0;height:100%;background:#fff}iframe{border:0;width:100%;height:100%;display:block}</style></head>` +
    `<body><iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${esc(titulo)}" srcdoc="${esc(conCSP(doc))}"></iframe></body></html>`;
  const url = URL.createObjectURL(new Blob([envoltura], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function boton(texto, fn, clase = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = texto;
  if (clase) b.className = clase;
  b.addEventListener('click', fn);
  return b;
}

/** Tarjeta del artefacto: pestañas «Vista previa» / «Código» y acciones. opciones.guardar = datos para guardar. */
function nodoArtefacto(t, opciones = {}) {
  const caja = document.createElement('section');
  caja.className = 'artefacto';
  caja.setAttribute('aria-label', 'Artefacto: ' + t.titulo);

  const cab = document.createElement('header');
  cab.className = 'art-cab';
  cab.innerHTML = `<span class="art-icono" aria-hidden="true">&lt;/&gt;</span>
    <span class="art-nombre"><b></b><small></small></span>`;
  cab.querySelector('b').textContent = t.titulo;
  cab.querySelector('small').textContent = `HTML · ${kb(bytesDe(t.doc))}`;
  const pestanas = document.createElement('div');
  pestanas.className = 'art-pestanas';
  pestanas.setAttribute('role', 'tablist');
  pestanas.setAttribute('aria-label', 'Ver como');
  const panel = document.createElement('div');
  panel.className = 'art-panel' + (opciones.grande ? ' grande' : '');
  panel.setAttribute('role', 'tabpanel');
  const sufijo = Math.random().toString(36).slice(2, 8);
  panel.id = 'art-panel-' + sufijo;

  const pre = document.createElement('pre');
  pre.className = 'art-codigo';
  pre.tabIndex = 0;
  pre.textContent = t.doc;
  let iframe = null;

  const tabs = ['Vista previa', 'Código'].map((nombre, i) => {
    const b = boton(nombre, () => elige(i));
    b.setAttribute('role', 'tab');
    b.id = `art-tab-${sufijo}-${i}`;
    b.setAttribute('aria-controls', panel.id);
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); elige(1 - i); tabs[1 - i].focus(); }
    });
    return b;
  });
  function elige(i) {
    tabs.forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; });
    panel.setAttribute('aria-labelledby', tabs[i].id);
    panel.replaceChildren();
    if (i === 0) { iframe = iframe || iframeAislado(t.doc, t.titulo); panel.appendChild(iframe); }
    else panel.appendChild(pre);
  }
  pestanas.append(...tabs);
  cab.appendChild(pestanas);

  const acc = document.createElement('footer');
  acc.className = 'art-acciones';
  const copiar = boton('Copiar', async () => {
    try { await navigator.clipboard.writeText(t.doc); copiar.textContent = 'Copiado'; }
    catch { copiar.textContent = 'No se pudo copiar'; }
    setTimeout(() => { copiar.textContent = 'Copiar'; }, 1500);
  });
  acc.append(
    copiar,
    boton('Descargar .html', () => descarga(nombreArchivo(t.titulo), t.doc, 'text/html')),
    boton('Abrir en pestaña', () => abreEnPestana(t.doc, t.titulo)),
  );
  if (opciones.guardar) acc.appendChild(boton('Guardar en trabajos', () => abreGuardar(opciones.guardar), 'principal'));

  caja.append(cab, panel, acc);
  elige(0);
  return caja;
}

/** Tras una respuesta: si trae código que corre, pliega los bloques del texto y monta el artefacto. */
function montaArtefacto(cuerpo, texto, fuente, prompt) {
  const art = extraeArtefacto(fuente);
  if (!art) return null;
  texto.querySelectorAll('pre.bloque').forEach((pre) => {
    const l = LENGUAS[pre.dataset.lengua] || (/^\s*</.test(pre.textContent) ? 'html' : '');
    if (!l) return;
    const nota = document.createElement('p');
    nota.className = 'plegado';
    nota.textContent = `${l.toUpperCase()} · ${pre.textContent.split('\n').length} líneas · está en el artefacto de abajo`;
    pre.replaceWith(nota);
  });
  cuerpo.appendChild(nodoArtefacto(art, {
    guardar: { doc: art.doc, titulo: art.titulo, prompt, fase: FASES[S.fase]?.id || 'libre', modelo: MODELO_POR_ID(S.modelo).nombre },
  }));
  return art;
}

/* ─────────────── trabajos de la clase ─────────────── */

const API_TRABAJOS = '/api/v1/claude-web/trabajos';
const ENTRAR = '/?next=%2Fclaude-web%2F';
const NOMBRE_FASE = (id) => (FASES.find((f) => f.id === id)?.nombre.replace(/^\d+\s*·\s*/, '') ?? 'Libre');

async function api(metodo, ruta, cuerpo) {
  const r = await fetch(ruta, {
    method: metodo,
    credentials: 'same-origin',
    headers: metodo === 'GET' ? {} : { 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  let d = null;
  try { d = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) {
    const e = new Error(d?.error?.message || `Error ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return d;
}

async function revisaSesion() {
  try {
    const r = await fetch('/api/v1/me', { credentials: 'same-origin' });
    if (r.ok) {
      const d = await r.json();
      const roles = Array.isArray(d.roles) ? d.roles : [];
      S.yo = { nombre: String(d.name || ''), staff: roles.includes('admin') || roles.includes('instructor') };
    } else {
      S.yo = null;
    }
  } catch {
    S.yo = null;
  }
  S.sesionVista = true;
  pintaCuenta();
}

function pintaCuenta() {
  const nombre = S.yo?.nombre.split(/\s+/)[0] || '';
  const n = $('cuenta-nombre');
  const ini = $('cuenta-inicial');
  if (n) n.textContent = nombre ? `${nombre} · taller` : 'Taller';
  if (ini) ini.textContent = (nombre || 'T').charAt(0).toUpperCase();
}

function leeLocales() {
  try {
    const l = JSON.parse(localStorage.getItem(TRABAJOS_LS) ?? '[]');
    return Array.isArray(l) ? l : [];
  } catch { return []; }
}
function guardaLocales(lista) {
  localStorage.setItem(TRABAJOS_LS, JSON.stringify(lista.slice(0, MAX_LOCALES)));
}

function avisa(texto, tipo = '') {
  const a = $('aviso');
  if (!a) return;
  a.textContent = texto;
  a.className = 'aviso-flotante ver ' + tipo;
  clearTimeout(avisa.reloj);
  avisa.reloj = setTimeout(() => { a.className = 'aviso-flotante'; }, 3200);
}

/** Confirmación dentro de la app (nunca window.confirm). Devuelve una promesa con true o false. */
function confirmar({ titulo, texto, accion = 'Aceptar', peligro = false }) {
  const dlg = $('dlg-confirmar');
  $('conf-titulo').textContent = titulo;
  $('conf-texto').textContent = texto;
  const si = $('conf-si');
  si.textContent = accion;
  si.classList.toggle('peligro', peligro);
  return new Promise((resolver) => {
    const fin = (v) => {
      si.onclick = null; $('conf-no').onclick = null; dlg.onclose = null;
      if (dlg.open) dlg.close();
      resolver(v);
    };
    si.onclick = () => fin(true);
    $('conf-no').onclick = () => fin(false);
    dlg.onclose = () => fin(false);
    dlg.showModal();
    $('conf-no').focus();
  });
}

let porGuardar = null;
function abreGuardar(t) {
  porGuardar = t;
  $('g-titulo').value = t.titulo && t.titulo !== 'Prototipo' ? t.titulo : (S.idea ? sujeto(S.idea).slice(0, 80) : 'Prototipo');
  $('g-fase').value = t.fase || 'prototipo';
  $('g-compartir').checked = false;
  $('g-error').textContent = '';
  const enLMS = !!S.yo && !t.soloLocal && S.apiTrabajos;
  $('g-compartir-fila').hidden = !enLMS;
  $('g-donde').textContent = enLMS
    ? 'Se guarda en los trabajos de la clase. Si lo compartes, tu grupo lo ve con tu primer nombre.'
    : 'Sin sesión del LMS se guarda solo en este navegador (Mis trabajos). Inicia sesión para compartirlo con la clase.';
  $('dlg-guardar').showModal();
  $('g-titulo').select();
}

async function guardaTrabajo() {
  const t = porGuardar;
  if (!t) return;
  const titulo = $('g-titulo').value.replace(/\s+/g, ' ').trim();
  const err = $('g-error');
  if (!titulo) { err.textContent = 'Ponle un título.'; $('g-titulo').focus(); return; }
  if (bytesDe(t.doc) > MAX_HTML) { err.textContent = `El prototipo pesa ${kb(bytesDe(t.doc))}; el máximo es 200 KB.`; return; }
  const datos = { titulo, fase: $('g-fase').value, prompt: String(t.prompt || '').slice(0, 4000), html: t.doc, modelo: t.modelo || MODELO_POR_ID(S.modelo).nombre };
  const btn = $('g-guardar');
  btn.disabled = true;
  try {
    if (S.yo && !t.soloLocal && S.apiTrabajos) {
      try {
        await api('POST', API_TRABAJOS, { ...datos, compartido: $('g-compartir').checked });
        $('dlg-guardar').close();
        avisa('Guardado en Trabajos de la clase.');
        if (t.alGuardar) t.alGuardar();
        return;
      } catch (e) {
        if (e.status === 404 || e.status === 405) S.apiTrabajos = false;   // LMS sin la ruta: al navegador
        else if (e.status === 401) S.yo = null;   // la sesión venció: cae a este navegador
        else { err.textContent = e.message; return; }
      }
    }
    const lista = leeLocales();
    if (lista.length >= MAX_LOCALES) { err.textContent = `En este navegador caben ${MAX_LOCALES} trabajos. Elimina alguno para guardar otro.`; return; }
    lista.unshift({ id: 'l' + Date.now(), ...datos, creado_en: new Date().toISOString(), local: true });
    try { guardaLocales(lista); } catch { err.textContent = 'El navegador no tiene espacio para guardarlo. Descárgalo como .html.'; return; }
    $('dlg-guardar').close();
    avisa('Guardado en Mis trabajos (solo en este navegador).');
  } finally {
    btn.disabled = false;
  }
}

/* ── vista de trabajos ── */

const T = { lista: [], locales: [], filtro: 'todos', cohorte: '', html: new Map(), error: '' };
let observador = null;

function pintaVista() {
  const enTrabajos = S.vista === 'trabajos';
  $('hilo').hidden = enTrabajos;
  $('compuesta').hidden = enTrabajos;
  $('trabajos').hidden = !enTrabajos;
  $('li-trabajos')?.classList.toggle('activa', enTrabajos);
  $('btn-trabajos-cab')?.setAttribute('aria-pressed', String(enTrabajos));
}

function volverAlChat() {
  S.vista = 'chat';
  pintaVista();
  $('entrada').focus();
}

async function abreTrabajos() {
  S.vista = 'trabajos';
  pintaVista();
  const c = $('trabajos');
  c.innerHTML = '<p class="cargando" role="status">Cargando trabajos…</p>';
  if (window.innerWidth <= 900) $('barra-lateral').classList.add('oculta');
  await revisaSesion();
  await cargaTrabajos();
  pintaGaleria();
}

async function cargaTrabajos() {
  T.locales = leeLocales();
  T.lista = [];
  T.error = '';
  if (!S.yo || !S.apiTrabajos) return;
  try {
    const q = T.cohorte ? '?cohorte=' + encodeURIComponent(T.cohorte) : '';
    const d = await api('GET', API_TRABAJOS + q);
    T.lista = d.trabajos || [];
    S.yo.staff = !!d.personal;
  } catch (e) {
    if (e.status === 401) { S.yo = null; pintaCuenta(); }
    else if (e.status === 404 || e.status === 405) S.apiTrabajos = false;
    else T.error = e.message;
  }
}

function fechaCorta(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) + ' · ' +
    d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

async function htmlDe(t) {
  if (t.local) return t.html;
  if (T.html.has(t.id)) return T.html.get(t.id);
  const d = await api('GET', `${API_TRABAJOS}/${encodeURIComponent(t.id)}`);
  T.html.set(t.id, d.html);
  if (d.prompt !== undefined) t.prompt = d.prompt;
  return d.html;
}

function cabeceraTrabajos(titulo, sub, alVolver, textoVolver) {
  const h = document.createElement('header');
  h.className = 'tr-cab';
  h.appendChild(boton(textoVolver, alVolver, 'volver'));
  const h1 = document.createElement('h1');
  h1.textContent = titulo;
  h1.tabIndex = -1;
  const p = document.createElement('p');
  p.className = 'tr-sub';
  p.textContent = sub;
  h.append(h1, p);
  return h;
}

function tarjeta(t) {
  const a = document.createElement('article');
  a.className = 'tarjeta';
  const mini = document.createElement('div');
  mini.className = 'mini-vista';
  mini.setAttribute('aria-hidden', 'true');
  const pie = document.createElement('div');
  pie.className = 'tarjeta-pie';
  const b = document.createElement('b');
  b.textContent = t.titulo;
  const s = document.createElement('small');
  s.textContent = [t.local ? 'Tú' : (t.mio ? 'Tú' : t.autor), NOMBRE_FASE(t.fase), fechaCorta(t.creado_en)].filter(Boolean).join(' · ');
  pie.append(b, s);
  if (t.compartido) {
    const sello = document.createElement('span');
    sello.className = 'sello';
    sello.textContent = 'Compartido';
    pie.appendChild(sello);
  }
  const abrir = document.createElement('button');
  abrir.type = 'button';
  abrir.className = 'tarjeta-abrir';
  abrir.setAttribute('aria-label', `Abrir «${t.titulo}»`);
  abrir.addEventListener('click', () => abreTrabajo(t));
  a.append(mini, pie, abrir);
  a._trabajo = t;
  observador?.observe(a);
  return a;
}

function cargaMini(a) {
  const t = a._trabajo;
  const mini = a.querySelector('.mini-vista');
  if (!t || mini.dataset.cargada) return;
  mini.dataset.cargada = '1';
  htmlDe(t).then((html) => {
    const f = iframeAislado(html, t.titulo);
    f.tabIndex = -1;
    f.setAttribute('loading', 'lazy');
    mini.appendChild(f);
  }).catch(() => { mini.classList.add('sin-vista'); mini.textContent = 'Sin vista previa'; });
}

function rejilla(lista) {
  const g = document.createElement('div');
  g.className = 'rejilla';
  lista.forEach((t) => g.appendChild(tarjeta(t)));
  return g;
}

function irAPrototipo() {
  S.fase = FASES.findIndex((f) => f.id === 'prototipo');
  S.codigo = true;
  volverAlChat();
  $('entrada').value = HERRAMIENTAS.find((h) => h.id === 'codigo').texto + (S.idea || '');
  pintaFases();
  pintaCodigo();
  ajustaAlto();
}

function pintaGaleria() {
  observador?.disconnect();
  observador = 'IntersectionObserver' in window
    ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { cargaMini(e.target); observador.unobserve(e.target); } }), { rootMargin: '200px' })
    : null;
  const c = $('trabajos');
  c.replaceChildren();
  c.appendChild(cabeceraTrabajos('Trabajos de la clase',
    S.yo ? 'Los prototipos que guardaste tú y los que tu clase compartió.' : 'Los prototipos que le pediste a Claude, para verlos y enseñarlos.',
    volverAlChat, '← Volver al chat'));

  if (!S.yo) {
    const cta = document.createElement('div');
    cta.className = 'llamado';
    cta.innerHTML = `<p><b>Inicia sesión en el LMS para guardar y ver los trabajos de la clase.</b>
      Sin sesión, lo que guardes queda solo en este navegador.</p>`;
    const a = document.createElement('a');
    a.className = 'btn principal';
    a.href = ENTRAR;
    a.textContent = 'Iniciar sesión';
    cta.appendChild(a);
    c.appendChild(cta);
  }
  if (T.error) {
    const e = document.createElement('p');
    e.className = 'llamado error';
    e.setAttribute('role', 'alert');
    e.textContent = 'No se pudieron cargar los trabajos: ' + T.error;
    c.appendChild(e);
  }

  if (S.yo && S.apiTrabajos) {
    const barra = document.createElement('div');
    barra.className = 'filtros';
    barra.setAttribute('role', 'group');
    barra.setAttribute('aria-label', 'Filtrar');
    const cuenta = { todos: T.lista.length, mios: T.lista.filter((t) => t.mio).length, clase: T.lista.filter((t) => !t.mio).length };
    [['todos', 'Todos'], ['mios', 'Míos'], ['clase', S.yo.staff ? 'De alumnos' : 'De la clase']].forEach(([id, texto]) => {
      const b = boton(`${texto} · ${cuenta[id]}`, () => { T.filtro = id; pintaGaleria(); });
      b.setAttribute('aria-pressed', String(T.filtro === id));
      barra.appendChild(b);
    });
    if (S.yo.staff) {
      const cohortes = [...new Set(T.lista.flatMap((t) => t.cohortes || []))].sort();
      if (cohortes.length || T.cohorte) {
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Grupo');
        sel.innerHTML = '<option value="">Todos los grupos</option>' +
          [...new Set([...cohortes, T.cohorte].filter(Boolean))].map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('');
        sel.value = T.cohorte;
        sel.addEventListener('change', async () => { T.cohorte = sel.value; await cargaTrabajos(); pintaGaleria(); });
        barra.appendChild(sel);
      }
    }
    c.appendChild(barra);
    const lista = T.lista.filter((t) => T.filtro === 'todos' || (T.filtro === 'mios' ? t.mio : !t.mio));
    if (lista.length) c.appendChild(rejilla(lista));
    else if (!T.error) c.appendChild(vacio(T.filtro === 'clase'
      ? 'Nadie de la clase ha compartido un trabajo todavía.'
      : 'Todavía no tienes trabajos guardados.'));
  }

  if (T.locales.length || !S.yo || !S.apiTrabajos) {
    const h2 = document.createElement('h2');
    h2.className = 'tr-seccion';
    h2.textContent = 'Mis trabajos (solo en este navegador)';
    c.appendChild(h2);
    if (T.locales.length) c.appendChild(rejilla(T.locales));
    else c.appendChild(vacio('Todavía no hay trabajos guardados en este navegador.'));
  }
  c.querySelector('h1')?.focus();
}

function vacio(texto) {
  const v = document.createElement('div');
  v.className = 'vacio';
  const p = document.createElement('p');
  p.innerHTML = `<b></b><br>Pide un prototipo en la fase <b>4 · Prototipo</b> y pulsa <b>Guardar en trabajos</b> debajo de la vista previa.`;
  p.querySelector('b').textContent = texto;
  v.append(p, boton('Pedir un prototipo', irAPrototipo, 'btn principal'));
  return v;
}

async function abreTrabajo(t) {
  const c = $('trabajos');
  c.replaceChildren(cabeceraTrabajos(t.titulo,
    [t.local ? 'Solo en este navegador' : (t.mio ? 'Tuyo' : t.autor), NOMBRE_FASE(t.fase), t.modelo, fechaCorta(t.creado_en)].filter(Boolean).join(' · '),
    () => pintaGaleria(), '← Trabajos'));
  const cargando = document.createElement('p');
  cargando.className = 'cargando';
  cargando.textContent = 'Cargando…';
  c.appendChild(cargando);
  let html;
  try { html = await htmlDe(t); } catch (e) {
    cargando.textContent = e.status === 404 ? 'Este trabajo ya no existe o dejó de estar compartido.' : 'No se pudo abrir: ' + e.message;
    cargando.setAttribute('role', 'alert');
    return;
  }
  cargando.remove();
  const nodo = nodoArtefacto({ doc: html, titulo: t.titulo }, { grande: true });
  c.appendChild(nodo);

  const fila = document.createElement('div');
  fila.className = 'tr-acciones';
  const editable = t.local || t.puede_editar;
  if (!t.local && editable) {
    const etiqueta = document.createElement('label');
    etiqueta.className = 'interruptor';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.setAttribute('role', 'switch');
    chk.checked = !!t.compartido;
    const txt = document.createElement('span');
    txt.textContent = 'Compartir con la clase';
    etiqueta.append(chk, txt);
    chk.addEventListener('change', async () => {
      chk.disabled = true;
      try {
        const d = await api('PATCH', `${API_TRABAJOS}/${encodeURIComponent(t.id)}`, { compartido: chk.checked });
        t.compartido = d.compartido;
        avisa(d.compartido ? 'Tu clase ya puede verlo.' : 'Dejó de estar compartido.');
      } catch (e) {
        chk.checked = !chk.checked;
        avisa(e.message, 'malo');
      } finally { chk.disabled = false; }
    });
    fila.appendChild(etiqueta);
  }
  if (t.local && S.yo && S.apiTrabajos) {
    fila.appendChild(boton('Guardar en el LMS', () => abreGuardar({
      doc: html, titulo: t.titulo, prompt: t.prompt, fase: t.fase, modelo: t.modelo,
      alGuardar: () => { /* queda también en el navegador; el alumno decide si lo borra */ },
    }), 'btn'));
  }
  if (editable) {
    fila.appendChild(boton('Eliminar', async () => {
      const ok = await confirmar({
        titulo: '¿Eliminar este trabajo?',
        texto: t.local ? `«${t.titulo}» se borra de este navegador. No se puede deshacer.`
          : `«${t.titulo}» se borra para ti y para la clase. No se puede deshacer.`,
        accion: 'Eliminar', peligro: true,
      });
      if (!ok) return;
      try {
        if (t.local) guardaLocales(leeLocales().filter((x) => x.id !== t.id));
        else await api('DELETE', `${API_TRABAJOS}/${encodeURIComponent(t.id)}`);
        T.html.delete(t.id);
        avisa('Trabajo eliminado.');
        await cargaTrabajos();
        pintaGaleria();
      } catch (e) { avisa(e.message, 'malo'); }
    }, 'btn peligro'));
  }
  if (fila.children.length) c.insertBefore(fila, nodo);   // las acciones a la vista, antes del prototipo

  if (t.prompt) {
    const det = document.createElement('details');
    det.className = 'tr-prompt';
    const sum = document.createElement('summary');
    sum.textContent = 'Prompt usado';
    const p = document.createElement('p');
    p.textContent = t.prompt;
    det.append(sum, p);
    c.appendChild(det);
  }
  c.querySelector('h1')?.focus();
}

/* ── modo código ── */

function pintaCodigo() {
  const b = $('btn-codigo');
  if (b) { b.setAttribute('aria-pressed', String(S.codigo)); b.classList.toggle('activo', S.codigo); }
  $('entrada').placeholder = S.codigo ? 'Describe la pantalla que quieres probar con un usuario…' : '¿En qué te ayudo hoy?';
}

/* ─────────────── utilidades ─────────────── */

function descarga(nombre, contenido, tipo = 'text/markdown') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenido], { type: tipo + ';charset=utf-8' }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function ajustaAlto() {
  const t = $('entrada');
  t.style.height = 'auto';
  t.style.height = Math.min(180, t.scrollHeight) + 'px';
}

/* ─────────────── eventos ─────────────── */

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const texto = $('entrada').value;
  $('entrada').value = '';
  ajustaAlto();
  enviar(texto);
});

$('entrada').addEventListener('input', ajustaAlto);
$('entrada').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); $('form').requestSubmit(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); $('form').requestSubmit(); }
});

$('btn-barra').addEventListener('click', () => $('barra-lateral').classList.toggle('oculta'));
$('btn-herramientas').addEventListener('click', () => {
  const primera = HERRAMIENTAS[0];
  $('entrada').value = primera.texto;
  $('entrada').focus();
  ajustaAlto();
});
addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    $('entrada').value = HERRAMIENTAS[0].texto;
    $('entrada').focus();
    ajustaAlto();
  }
});

$('btn-nuevo').addEventListener('click', () => { nuevoChat(); if (S.vista !== 'chat') volverAlChat(); });
$('btn-codigo').addEventListener('click', () => { S.codigo = !S.codigo; pintaCodigo(); $('entrada').focus(); });
$('btn-trabajos').addEventListener('click', abreTrabajos);
$('btn-trabajos-cab').addEventListener('click', () => (S.vista === 'trabajos' ? volverAlChat() : abreTrabajos()));
$('g-guardar').addEventListener('click', guardaTrabajo);
$('g-cancelar').addEventListener('click', () => $('dlg-guardar').close());
$('g-titulo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); guardaTrabajo(); } });

$('selector-modelo').addEventListener('click', () => {
  const lista = $('lista-modelos');
  lista.innerHTML = '';
  for (const m of MODELOS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<b>${esc(m.nombre)} · poder ${m.poder}</b><small>≈ ${esc(m.interno)}</small><em>${esc(m.para)}</em>`;
    b.addEventListener('click', () => {
      S.modelo = m.id;
      S.modeloInterno = '';
      $('dlg-modelos').close();
      pintaTodo();
    });
    lista.appendChild(b);
  }
  $('dlg-modelos').showModal();
});

$('btn-ajustes').addEventListener('click', () => {
  $('in-clave').value = S.clave;
  $('in-modelo').value = S.modeloInterno || MODELO_POR_ID(S.modelo).interno;
  $('estado-motor').textContent = S.clave ? 'Clave guardada en este navegador.' : 'Motor: plantillas del taller.';
  $('dlg-ajustes').showModal();
});
$('btn-cerrar').addEventListener('click', () => $('dlg-ajustes').close());
$('btn-guardar').addEventListener('click', () => {
  S.clave = $('in-clave').value.trim();
  S.modeloInterno = $('in-modelo').value;
  localStorage.setItem(CLAVE_LS, S.clave);
  localStorage.setItem(MODELO_LS, S.modeloInterno);
  $('dlg-ajustes').close();
  pintaTodo();
});
$('btn-probar').addEventListener('click', async () => {
  const clave = $('in-clave').value.trim();
  $('estado-motor').textContent = 'Probando…';
  if (!clave) { $('estado-motor').textContent = 'Sin clave: se usan las plantillas del taller.'; return; }
  try {
    const r = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + clave },
      body: JSON.stringify({ model: $('in-modelo').value, max_tokens: 8, messages: [{ role: 'user', content: 'di ok' }] }),
    });
    $('estado-motor').textContent = r.ok ? 'Conexión correcta. Guarda para usar el modelo.' : 'Error ' + r.status + ' (clave o saldo).';
  } catch (e) {
    $('estado-motor').textContent = 'Sin conexión: ' + e.message;
  }
});

/* ─────────────── arranque ─────────────── */

(function arranque() {
  if (new URLSearchParams(location.search).has('visor')) document.body.classList.add('visor');
  S.clave = localStorage.getItem(CLAVE_LS) ?? '';
  S.modeloInterno = localStorage.getItem(MODELO_LS) ?? '';
  try { S.chats = JSON.parse(localStorage.getItem(CHATS_LS) ?? '[]'); } catch { S.chats = []; }
  if (!Array.isArray(S.chats) || !S.chats.length) {
    nuevoChat('Taller de Design Thinking');
    const chat = chatActual();
    chat.mensajes.push({
      rol: 'claude',
      html: md(`Hola. Hoy trabajamos **de una pregunta a algo que se toca**: idea → ideas → elección → MVP → prueba.

**Por dónde empezar:** elige una herramienta abajo o cuéntame tu idea en una línea. Yo te ayudo a formular el reto con el formato *¿Cómo podríamos…?*

| fase | lo que sacas |
|---|---|
| 1 · El reto | una pregunta que no esconde una solución |
| 2 · Idear | 10 ideas con SCAMPER, después de las tuyas |
| 3 · Elegir | matriz de 3 criterios, voto por criterio |
| 4 · Prototipo | un MVP feo que puedas enseñar hoy |
| 5 · Probar | el supuesto que hunde tu idea |`),
      plain: 'Hola. Hoy trabajamos de una pregunta a algo que se toca.',
      bienvenida: true,
    });
    guarda();
  } else {
    S.actual = S.chats[0].id;
  }
  pintaHerramientas();
  pintaTodo();
  pintaCodigo();
  pintaCuenta();
  ajustaAlto();
  $('entrada').focus();
  revisaSesion().then(pintaTodo);
  if (location.hash === '#trabajos') abreTrabajos();
})();

/* ?demo=1 · envía una petición de ejemplo para revisar el resultado */
if (new URLSearchParams(location.search).has('demo')) {
  setTimeout(() => enviar('Genera 10 ideas con SCAMPER para esta idea: una app que ayuda a reciclar en casa'), 80);
}

/* ─────────────── pruebas automáticas (?test=1) ─────────────── */

if (new URLSearchParams(location.search).has('test')) {
  const res = [];
  const prueba = (nombre, fn) => { try { fn(); res.push('PASS ' + nombre); } catch (e) { res.push('FAIL ' + nombre + ' :: ' + e.message); } };
  const igual = (a, b, m) => { if (a !== b) throw new Error((m || '') + ' esperaba ' + b + ' y obtuve ' + a); };

  prueba('cuatro modelos con poder y equivalente', () => {
    igual(MODELOS.length, 4);
    for (const m of MODELOS) { if (typeof m.poder !== 'number' || !m.interno) throw new Error('modelo incompleto: ' + m.id); }
    igual(MODELOS[3].poder < MODELOS[0].poder, true);  // Fable 96 < Opus 100
    igual(MODELOS[2].interno, 'deepseek-flash');
  });
  prueba('cada herramienta tiene plantilla', () => {
    for (const h of HERRAMIENTAS) if (!h.codigo && !PLANTILLAS[h.id]) throw new Error('falta plantilla ' + h.id);
  });
  prueba('plantilla de reto pide usuario y necesidad', () => {
    const h = PLANTILLAS.reto('mi idea es una app para reciclar').html;
    if (!/Usuario/.test(h) || !/Necesidad/.test(h)) throw new Error('sin estructura');
    if (!/reciclar/.test(h)) throw new Error('no usa la idea');
  });
  prueba('plantilla de idear trae 10 filas', () => {
    igual((PLANTILLAS.idear('x').html.match(/<tr>/g) ?? []).length, 11);  // cabecera + 10
  });
  prueba('detector de herramientas', () => {
    igual(herramientaDe('genera 10 ideas con SCAMPER'), 'idear');
    igual(herramientaDe('armame la matriz de criterios'), 'elegir');
    igual(herramientaDe('diseña el MVP'), 'prototipo');
    igual(herramientaDe('cuál es el supuesto que hunde'), 'probar');
    igual(herramientaDe('guion de entrevista'), 'guion');
    igual(herramientaDe('ayúdame con el reto'), 'reto');
    igual(herramientaDe('hola'), null);
  });
  prueba('markdown: tabla y lista', () => {
    const h = md('| a | b |\n|---|---|\n| 1 | 2 |\n\n- uno\n- dos');
    if (!/<table>/.test(h) || !/<ul>/.test(h)) throw new Error('no renderiza');
  });
  prueba('markdown escapa el HTML', () => {
    const h = md('<script>alert(1)</script>');
    if (/<script>/.test(h)) throw new Error('no escapó');
  });
  prueba('markdown: bloque de código escapado', () => {
    const h = md('Mira:\n```html\n<p>hola</p>\n```\nfin');
    if (!/<pre class="bloque" data-lengua="html"><code>&lt;p&gt;hola&lt;\/p&gt;<\/code><\/pre>/.test(h)) throw new Error(h);
    if (!/<p>fin<\/p>/.test(h)) throw new Error('se comió el texto de después');
  });
  prueba('artefacto: html con css y js aparte', () => {
    const a = extraeArtefacto('x\n```html\n<!doctype html><html><head><title>Mi app</title></head><body><p>hola</p></body></html>\n```\n```css\np{color:red}\n```\n```js\nconsole.log("$&")\n```');
    if (!a) throw new Error('sin artefacto');
    igual(a.titulo, 'Mi app');
    if (!/<style>\np\{color:red\}\n<\/style>\n<\/head>/.test(a.doc)) throw new Error('css: ' + a.doc);
    if (!/console\.log\("\$&"\)\n<\/script>\n<\/body>/.test(a.doc)) throw new Error('js: ' + a.doc);
  });
  prueba('artefacto: fragmento sin valla cerrada', () => {
    const a = extraeArtefacto('```html\n<button>Hola</button>');
    if (!a || !/<!doctype html>/.test(a.doc) || !/<button>Hola<\/button>/.test(a.doc)) throw new Error('no lo envuelve');
  });
  prueba('artefacto: texto sin código no crea nada', () => {
    igual(extraeArtefacto('solo texto\n```bash\nls\n```'), null);
  });
  prueba('CSP como primer elemento', () => {
    const d = conCSP('<!doctype html><html><head><script>1</script></head></html>');
    if (!/^<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none';/.test(d)) throw new Error(d);
    if (!/^<meta http-equiv/.test(conCSP('<p>x</p>'))) throw new Error('sin doctype');
  });
  prueba('plantilla de código trae un artefacto', () => {
    const a = extraeArtefacto(plantillaCodigo('una app para reciclar'));
    if (!a || !/reciclar/.test(a.titulo)) throw new Error('sin artefacto');
  });
  prueba('nombre de archivo', () => igual(nombreArchivo('Citas a tiempo: versión 2'), 'citas-a-tiempo-version-2.html'));
  prueba('un chat nuevo entra en la lista', () => {
    const antes = S.chats.length;
    nuevoChat('prueba');
    igual(S.chats.length, antes + 1);
    igual(chatActual().titulo, 'prueba');
  });

  const pre = document.createElement('pre');
  pre.id = 'test-out';
  pre.textContent = res.join('\n') + '\n' + (res.some((r) => r.startsWith('FAIL')) ? 'RESULTADO: FALLA' : 'RESULTADO: OK');
  pre.style.cssText = 'position:fixed;left:0;bottom:0;right:0;max-height:40%;overflow:auto;background:#000;color:#0f0;font:11px monospace;padding:8px;z-index:99';
  document.body.appendChild(pre);
}

})();
