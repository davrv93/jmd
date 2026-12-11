#!/usr/bin/env python3
"""Escenas LIVE de «Design Thinking con Claude» (dtc-01, dtc-02 y dtc-03): el Laboratorio de ideas.

Una idea del alumno madura en tres movimientos (Entender, Imaginar, Probar) y 13 estaciones. El laboratorio
(_comun/lab.js + lab.css, escritos a mano) guarda todo en el navegador y sigue de una sesión a otra.
Este generador escribe dos tipos de escena:
  - escenas del laboratorio: <body data-estacion="…">, abren el laboratorio en esa estación («ficha» = la idea
    consolidada en una página). Lo que se escribe, los pedidos para Claude y la galería están en lab.js;
  - láminas: bienvenida, principios, cómo pensamos, videos propios, repaso y simulador.

Fuentes de los clips: Klebahn, P. y Utley, J. (2021, 3 de septiembre). «Design Thinking: What is it and why should
I care?». Webinar de Stanford Online, Hasso Plattner Institute of Design (d.school). Los tiempos (hh:mm:ss) son los
del archivo ~/Downloads/videoplayback.mp4. El video se proyecta en vivo; no se publica.

Uso: python3 _fuente/dtc.py
"""
import html
import shutil
from pathlib import Path

CURSO = Path(__file__).resolve().parent.parent
LIVE = CURSO / "live"
e = html.escape

WEBINAR = ("Klebahn, P. y Utley, J. (2021, 3 de septiembre). <i>Design Thinking: What is it and why should I care?</i> "
           "Webinar de Stanford Online, Hasso Plattner Institute of Design (d.school), Stanford University. Los videos son propios de JMD Learning, narrados con voz sintética (Gemini) a partir de ese webinar y de las fuentes citadas en pantalla.")
PRACTICA = "Preguntas de práctica escritas para este curso: no son preguntas oficiales del examen DTPC®."
FASES = {"emp": "Empatizar", "def": "Definir", "ide": "Idear", "pro": "Prototipar", "eva": "Evaluar", "met": "El método"}
FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>'
H2 = 'class="seccion"'


# ------------------------------------------------------------------ piezas de las láminas
VIDEOS = {"00:00:56": "v1-que-es-design-thinking.mp4", "00:07:58": "v2-cybex-mirar-caras.mp4", "00:09:54": "v3-cybex-miedo-y-tubos.mp4",
          "00:19:04": "v4-diverger-antes.mp4", "00:15:03": "v6-crea-tus-datos.mp4", "00:35:34": "v7-westfield.mp4"}


def clip(inicio, fin, titulo, texto):
    """Video propio de JMD Learning (narrado, con fuentes en pantalla) en lugar del clip del webinar. Los tiempos del
    webinar quedan en un comentario: son la referencia del profe (ANALISIS-3-sesiones.md)."""
    archivo = VIDEOS[inicio]
    return (f'<!-- basado en el webinar {inicio} → {fin} --><figure class="video">'
            f'<video controls preload="metadata" playsinline src="/files/design-thinking-claude/materials/videos/{archivo}"></video>'
            f'<figcaption><b>{titulo}</b> {texto}</figcaption></figure>')


def revela(rid, pregunta, respuesta, boton="Ver la respuesta"):
    return f'''<section class="revela" id="{rid}" data-oculto>
  <p><b>{pregunta}</b></p>
  <div class="dentro">{respuesta}</div>
  <div class="fila" style="margin-top:12px"><button class="boton sec" type="button" data-revelar="{rid}">{boton}</button></div>
</section>'''


def apuesta(k, rotulo, ph, boton):
    return f'''<div class="campo"><label for="c-{k}">{rotulo}</label><input id="c-{k}" type="text" data-campo="{k}" maxlength="80" placeholder="{e(ph)}"></div>
<section class="galeria" data-muro="{k}">
  <div class="fila"><button class="boton" type="button" data-publicar>{boton} {FLECHA}</button><span class="quieto">Mira lo que apostó el grupo.</span></div>
</section>'''


def camino(hoy):
    li = []
    for c, sub in [("emp", "entender a alguien"), ("def", "el problema real"), ("ide", "muchas ideas"),
                   ("pro", "algo que se toca"), ("eva", "probar con gente")]:
        li.append(f'<li class="{c}{" hoy" if c in hoy else ""}"><b>{FASES[c]}</b><span>{sub}</span></li>')
    return '<ol class="camino" aria-label="Las cinco fases">' + "".join(li) + "</ol>"


def dxd(hoy):
    orden = ["dp", "cp", "ds", "cs"]
    txt = {"dp": ("Entender", "entrevistas y mapa de empatía · S1"), "cp": ("Definir", "punto de vista y pregunta · S1"),
           "ds": ("Idear", "lluvia de ideas y Crazy 8 · S2"), "cs": ("Elegir, prototipar y probar", "finalistas, MVP y prueba · S2 y S3")}
    primero = min(orden.index(h) for h in hoy)

    def celda(k):
        cls = "hoy" if k in hoy else ("hecho" if orden.index(k) < primero else "")
        return f'<div class="c {cls}">{txt[k][0]}<small>{txt[k][1]}</small></div>'
    return ('<div class="dxd" role="table" aria-label="Problema y solución, divergir y converger">'
            '<span></span><b>Divergir · abrir opciones</b><b>Converger · decidir</b>'
            f'<b class="lado">Problema</b>{celda("dp")}{celda("cp")}<b class="lado">Solución</b>{celda("ds")}{celda("cs")}</div>')


def reloj(seg, titulo, texto):
    return f'''<section class="reloj-caja" data-reloj="{seg}"><div><h2 class="h3">{titulo}</h2><p class="quieto">{texto}</p></div>
  <div class="reloj" aria-live="off">0:00</div>
  <div class="fila"><button class="boton" type="button" data-reloj-ir>Empezar</button><button class="boton texto" type="button" data-reloj-cero>Reiniciar</button></div></section>'''


def quiz(preguntas, modo="repaso"):
    # div, no <form>: el iframe del LIVE no tiene allow-forms y un submit nunca llega (lms-escenas-medios).
    out = [f'<div class="quiz" data-quiz="{modo}">']
    for n, (enun, ops, ok, porque) in enumerate(preguntas, 1):
        out.append(f'<div class="preg"><fieldset data-ok="{ok}"><legend>{n}. {enun}</legend>')
        for letra, op in zip("abcd", ops):
            out.append(f'<label><input type="radio" name="q{n}" value="{letra}"> <span>{op}</span></label>')
        out.append(f'<p class="porque">{porque}</p></fieldset></div>')
    out.append('<div class="fila" style="margin-top:14px"><button class="boton" type="button" data-corregir>Corregir</button><span data-quiz-res aria-live="polite"></span></div></div>')
    return "\n".join(out)


def pasos(items):
    return '<ol class="pasos">' + "".join(f"<li><div><b>{b}</b><span>{s}</span></div></li>" for b, s in items) + "</ol>"


def fuentes(*refs):
    return "Fuentes:<ol>" + "".join(f"<li>{r}</li>" for r in refs) + "</ol>"


# ------------------------------------------------------------------ escritura
def yaml(d, sid, titulo, fase_lms, paso, minutos, lo_logre, evidencia):
    (d / "escena.yaml").write_text(
        f'id: {sid}\ntitulo: "{titulo}"\nfase: {fase_lms}\npaso: "{paso}"\nduracion_min: {minutos}\n'
        f'lo_logre: {"true" if lo_logre else "false"}\nevidencia: {evidencia}\numbral_pct: 70\n'
        f'compuerta: {"lo_logre" if lo_logre else "ninguna"}\n', encoding="utf-8")


CABEZA = '''<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{titulo} · Laboratorio de ideas</title>
<!-- Generada por _fuente/dtc.py: edita ahí y vuelve a correrlo. Laboratorio: ../../comun/lab.js y lab.css -->
<link rel="stylesheet" href="../../comun/escena.css">
<link rel="stylesheet" href="../../comun/lab.css">
</head>
'''


def lamina(leccion, n, total, sid, titulo, fase_lms, paso, minutos, fase_dt, h1, sub, cuerpo, *, sesion,
           lo_logre=True, evidencia="ninguna", fuente=WEBINAR, css=(), js=()):
    d = LIVE / leccion / sid
    d.mkdir(parents=True, exist_ok=True)
    yaml(d, sid, titulo, fase_lms, paso, minutos, lo_logre, evidencia)
    cabeza = CABEZA.format(titulo=e(titulo))
    if css:
        cabeza = cabeza.replace("</head>", "".join(f'<link rel="stylesheet" href="../../comun/{c}">\n' for c in css) + "</head>")
    scripts = "".join(f'\n<script src="../../comun/{j}"></script>' for j in js)
    (d / "escena.html").write_text(cabeza + f'''<body data-escena="{sid}">
<main class="dt">
  <header class="cab"><h1>{h1}</h1><p class="dt-sub">{sub}</p></header>
{cuerpo}
  <div class="fuente">{fuente}</div>
</main>
<script src="../../comun/lab.js"></script>{scripts}
</body>
</html>
''', encoding="utf-8")


def laboratorio(leccion, sid, titulo, fase_lms, paso, minutos, estacion, *, anexo="", lo_logre=True, evidencia="ninguna"):
    d = LIVE / leccion / sid
    d.mkdir(parents=True, exist_ok=True)
    yaml(d, sid, titulo, fase_lms, paso, minutos, lo_logre, evidencia)
    extra = f'<section data-anexo hidden>\n{anexo}\n</section>\n' if anexo else ""
    (d / "escena.html").write_text(CABEZA.format(titulo=e(titulo)) + f'''<body data-escena="{sid}" data-estacion="{estacion}">
<div id="lab"></div>
{extra}<noscript><p style="padding:24px">El laboratorio necesita JavaScript.</p></noscript>
<script src="../../comun/rosa3d.js"></script>
<script src="../../comun/lab.js"></script>
</body>
</html>
''', encoding="utf-8")


def limpiar(leccion):
    """Borra las escenas generadas. Respeta las láminas de teoría animada (skill teoria-animada: 01a-…, 03a-…,
    04a-… en dtc-02), que se escriben a mano y cargan teoria.css: este generador no las conoce."""
    d = LIVE / leccion
    if d.exists():
        for x in d.iterdir():
            if x.is_dir() and not x.name.startswith("_"):
                html_escena = x / "escena.html"
                if html_escena.exists() and "teoria.css" in html_escena.read_text(encoding="utf-8"):
                    continue
                shutil.rmtree(x)


# ================================================================== SESIÓN 1 · Entender
def sesion1():
    L, T = "dtc-01", 9
    limpiar(L)
    lamina(L, 1, T, "00-bienvenida", "Bienvenida · el laboratorio", "experiencia", "", 3, "met",
           "Un laboratorio para que tu idea <em>se vuelva concreta</em>",
           "En tres sesiones, una idea tuya pasa de semilla a algo que una persona puede tocar y probar. El método es Design Thinking; Claude te acompaña en cada estación.",
           f'''<div class="rej cuatro">
  <article class="tarjeta"><h2 class="h3">Semilla</h2><p>Un problema que te importa y alguien a quien le duele.</p></article>
  <article class="tarjeta"><h2 class="h3">Brote</h2><p>Entiendes a una persona real: lo que dice, hace y siente.</p></article>
  <article class="tarjeta"><h2 class="h3">Toma forma</h2><p>Una pregunta bien planteada y una idea elegida entre muchas.</p></article>
  <article class="tarjeta fuerte"><h2 class="h3">Concreta</h2><p>Un MVP probado con gente, y lo que aprendiste.</p></article>
</div>
{camino(["emp", "def"])}
{pasos([("Abre claude.ai en otra pestaña", "Inicia sesión y crea un chat nuevo. Usa ese mismo chat en las tres sesiones: así Claude recuerda tu idea. La versión gratuita basta."),
        ("Ten a mano a alguien a quien entrevistar", "Un compañero, un familiar o un cliente por WhatsApp. Hoy hablas con una persona real."),
        ("Todo se guarda solo", "En este navegador. Al final de cada sesión descargas tu idea en un archivo.")])}''',
           sesion=1, lo_logre=False, fuente="Laboratorio de ideas · Design Thinking con Claude · JMD Learning.")

    lamina(L, 2, T, "01-principios", "Los principios, de la fuente", "conceptualizacion", "ver", 8, "met",
           "Tres fuentes, <em>una misma idea:</em> primero la persona",
           "La d.school de Stanford, IDEO y el Design Council británico describen el método con palabras distintas. Las tres empiezan por entender a alguien, y ninguna es una receta.",
           f'''{revela("r-variable", "Antes del video: según la investigación que citan, ¿qué variable influye más en lo buenas que son tus ideas?",
        "<p><b>Cuántas ideas tienes</b>. «Para tener una buena idea, necesitas muchas», dice Utley citando a Linus Pauling.</p>")}
{clip("00:00:56", "00:05:00", "Qué es y por qué te importa", "Jeremy Utley: «una manera de generar ideas y ver si sirven», para cualquier rol. Las cinco fases, y el aviso: no es una receta de pastel.")}
<div class="rej">
  <article class="tarjeta"><h2 class="h3">Cinco modos, siete mentalidades</h2><p>Empatizar, definir, idear, prototipar y evaluar. Las mentalidades: los valores humanos primero, colaboración radical, experimentar, mostrar en vez de contar, saber en qué parte del proceso estás, claridad y sesgo a la acción.</p><span class="de">d.school · Stanford</span></article>
  <article class="tarjeta"><h2 class="h3">Deseable, factible, viable</h2><p>Une lo que las personas necesitan con lo que la tecnología permite y lo que un negocio puede sostener. Pide empatía, optimismo, experimentación y colaboración.</p><span class="de">IDEO · Tim Brown, 2008</span></article>
  <article class="tarjeta"><h2 class="h3">El doble diamante</h2><p>Descubrir, definir, desarrollar y entregar: abrir y cerrar dos veces. El primer diamante es «diseñar lo correcto»; el segundo, «diseñar bien lo correcto».</p><span class="de">Design Council · 2005</span></article>
</div>
<p class="calma">Las tres coinciden en que se vuelve atrás cuando hace falta. El Design Council lo dice así: «no es un proceso lineal».</p>
<figure class="video"><video controls preload="metadata" playsinline src="/files/design-thinking-claude/materials/videos/v10-etapas-y-palabras-clave.mp4"></video><figcaption><b>Las cinco etapas y seis palabras clave</b> Qué se hace en cada etapa y qué significan empatía, insight, punto de vista, «¿cómo podríamos…?», prototipo e iteración. Fuentes en pantalla (1:41).</figcaption></figure>''',
           sesion=1, fuente=fuentes(
               WEBINAR,
               "Hasso Plattner Institute of Design at Stanford (d.school). <i>Bootcamp Bootleg</i> (CC BY-NC-SA 3.0) y <i>Design Thinking Bootleg</i> (2018).",
               "Brown, T. (2008). Design Thinking. <i>Harvard Business Review</i>, 86(6), 84–92.",
               "Design Council (2005, 2007). <i>The Double Diamond</i> y <i>Eleven lessons: managing design in eleven global brands</i>. Londres."))

    lamina(L, 3, T, "02-como-pensamos", "Cómo pensamos, y dónde ayuda la IA", "conceptualizacion", "ver", 6, "met",
           "Tu cerebro quiere <em>saltar a la solución</em>",
           "El método existe porque pensamos con atajos. Aquí van cuatro atajos que el Design Thinking frena y, en la tabla, dónde Claude ayuda de verdad y dónde no.",
           f'''<div class="rej dos">
  <article class="tarjeta"><h2 class="h3">Saltamos a la primera respuesta</h2><p>El «sistema 1» es rápido y automático, y da por hecho que lo que ve es todo lo que hay (Kahneman, 2011). <b>Freno:</b> empatizar antes de idear.</p></article>
  <article class="tarjeta"><h2 class="h3">Nos pegamos a lo primero que vemos</h2><p>Con un ejemplo delante, los diseñadores copian sus rasgos sin notarlo: es la fijación de diseño (Jansson y Smith, 1991). <b>Freno:</b> muchas ideas, y las tuyas primero.</p></article>
  <article class="tarjeta"><h2 class="h3">Abrir y cerrar a la vez no funciona</h2><p>Generar opciones y elegir entre ellas son dos modos distintos de pensar (Guilford, 1950). Una lluvia de ideas típica de empresa deja dos ideas (Utley). <b>Freno:</b> separar generar de decidir.</p></article>
  <article class="tarjeta"><h2 class="h3">Lo que decimos no es lo que hacemos</h2><p>En el centro comercial Westfield, 850 de 1000 personas dijeron que irían al jardín cervecero, y casi nadie subió (Utley). <b>Freno:</b> prototipar y observar.</p></article>
</div>
<h2 {H2}>Dónde mejora la IA, y dónde no</h2>
<table class="tabla-ia">
  <thead><tr><th>Fase</th><th class="th-tuyo">Sigue siendo tuyo</th><th class="th-claude">Claude mejora</th></tr></thead>
  <tbody>
    <tr><td>Empatizar</td><td class="tuyo">Entrevistar, observar y sentir con la persona.</td><td class="mas">Un guion de preguntas abiertas en un minuto. Ordena tus notas y marca lo que supones.</td></tr>
    <tr><td>Definir</td><td class="tuyo">Elegir la que refleja lo que viste.</td><td class="mas">Varias formas de plantear la pregunta, para comparar.</td></tr>
    <tr><td>Idear</td><td class="tuyo">Pensar primero. La IA hace que las ideas se parezcan entre sí y puede fijarte en las suyas.<small>Doshi y Hauser, 2024 · CHI 2024</small></td><td class="mas">Volumen y variedad: la IA generativa da ideas más rápidas y baratas, con mayor intención de compra promedio.<small>Girotra et al., 2023 (con GPT-4)</small></td></tr>
    <tr><td>Prototipar</td><td class="tuyo">Que sea barato y se pueda tirar.</td><td class="mas">Una pantalla que se puede tocar, en minutos. En tareas creativas: 12,2 % más tareas, 25,1 % más rápido y más de 40 % de mejor calidad.<small>Dell'Acqua et al., 2023</small></td></tr>
    <tr><td>Evaluar</td><td class="tuyo">Probar con personas y decidir. Fuera del alcance de la IA, quienes la usaron acertaron 19 puntos menos.<small>Dell'Acqua et al., 2023</small></td><td class="mas">El guion de prueba y la lectura de resultados.</td></tr>
  </tbody>
</table>
<p class="calma"><b>La regla del laboratorio:</b> primero tú, después Claude. Y la decisión siempre es tuya.</p>''',
           sesion=1, fuente=fuentes(
               "Kahneman, D. (2011). <i>Thinking, Fast and Slow</i>. Farrar, Straus and Giroux.",
               "Jansson, D. G. y Smith, S. M. (1991). Design fixation. <i>Design Studies</i>, 12(1), 3–11.",
               "Guilford, J. P. (1950). Creativity. <i>American Psychologist</i>, 5(9), 444–454.",
               "Girotra, K., Meincke, L., Terwiesch, C. y Ulrich, K. T. (2023). <i>Ideas are dimes a dozen: Large language models for idea generation in innovation</i>. Wharton School, SSRN 4526071.",
               "Doshi, A. R. y Hauser, O. P. (2024). Generative AI enhances individual creativity but reduces the collective diversity of novel content. <i>Science Advances</i>, 10(28).",
               "Wadinambiarachchi, S. et al. (2024). The effects of generative AI on design fixation and divergent thinking. <i>CHI 2024</i>, ACM.",
               "Dell'Acqua, F., McFowland, E., Mollick, E. et al. (2023). <i>Navigating the jagged technological frontier</i>. HBS Working Paper 24-013; <i>Organization Science</i> (2026).",
               WEBINAR))

    lamina(L, 4, T, "03-caso-cybex", "El caso Cybex: una emoción", "reflexion", "ver", 9, ["emp", "def"],
           "Bill no midió nada: <em>miró caras</em>",
           "Un ingeniero de Cybex, una de las grandes marcas de caminadoras, fue a un gimnasio con su cuaderno. Lo que vio cambió el producto.",
           f'''{clip("00:07:58", "00:09:54", "Observar en el gimnasio", "Perry Klebahn cuenta cómo Bill Pacheco se sentó a mirar. La gente se agarraba de las pantallas «como si su vida dependiera de ello».")}
<h2 class="h3">Antes de seguir: ¿qué emoción vio Bill?</h2>
{apuesta("adivina", "Mi apuesta, en una palabra", "Por ejemplo: aburrimiento", "Publicar mi apuesta")}
<section class="revela" id="r-bill" data-oculto>
  <p><b>Cuando todos hayan publicado, el profe sigue con el video.</b></p>
  <div class="dentro">
{clip("00:09:54", "00:14:55", "Miedo, tubos de PVC y un jefe que dice no", "La emoción era el miedo. Bill hizo dibujos y un prototipo con tubos de PVC. Su jefe respondió: «No me gusta nada de esta presentación». Bill soldó barras a dos máquinas y las puso en el gimnasio de un hotel.")}
<div class="rej">
  <article class="tarjeta"><h2 class="h3 con-punto f-emp">Empatizar</h2><p>Miró caras, no tiempos de uso.</p></article>
  <article class="tarjeta"><h2 class="h3 con-punto f-def">Definir</h2><p>Pasó de «¿cómo vendemos más?» a «la gente siente miedo en la máquina».</p></article>
  <article class="tarjeta"><h2 class="h3 con-punto f-ide">Idear</h2><p>Dibujos rápidos y muchas formas de dar dónde agarrarse.</p></article>
  <article class="tarjeta"><h2 class="h3 con-punto f-pro">Prototipar</h2><p>Tubos de PVC y barras soldadas: feo, rápido y barato.</p></article>
  <article class="tarjeta"><h2 class="h3 con-punto f-eva">Evaluar</h2><p>Dos máquinas lado a lado. ¿Cuántos eligieron la nueva? <b>Lo vemos en la sesión 3.</b></p></article>
</div>
<p class="calma">En la diapositiva del webinar, una usuaria dice: «Elegí esta máquina porque se siente más segura». El producto final fue la Cybex 770T (patente D625,372), con «20 % de crecimiento, dos años seguidos».</p>
  </div>
  <div class="fila" style="margin-top:12px"><button class="boton sec" type="button" data-revelar="r-bill">Ver qué vio Bill</button></div>
</section>''', sesion=1)

    laboratorio(L, "04-tu-reto", "Estación 1 · El tema de hoy", "experiencia", "reto", 4, "reto")
    laboratorio(L, "05-tu-entrevista", "Estación 2 · Entrevista a Rosa", "experimentacion", "entrevistar", 17, "entrevista")
    # Rosa, el avatar de práctica: su historia y su secreto viven aquí (los lee /escenario en el servidor), no en la página.
    shutil.copy(CURSO / "_fuente" / "rosa-escenario.json", LIVE / L / "05-tu-entrevista" / "escenario.json")
    laboratorio(L, "06-mapa-de-empatia", "Estación 3 · Mapa de empatía", "experimentacion", "mapa", 11, "mapa")
    laboratorio(L, "07-tu-pregunta", "Estación 4 · Tu pregunta", "experimentacion", "definir", 12, "pregunta", evidencia="hallazgo")
    laboratorio(L, "08-cierre", "Cierre · la ficha de tu idea", "reflexion", "", 5, "ficha", anexo=f'''<h2 {H2}>Para el viernes 4 de diciembre</h2>
{pasos([("Entrevista a dos personas reales", "Pacientes que faltan a sus citas, o personas que viven el problema de tu propia idea. Rosa fue la práctica: ahora, la realidad. ¿Dicen lo mismo que ella?"),
        ("Trae papel y un plumón", "En la sesión 2 dibujas 8 ideas en 8 minutos.")])}
<h2 {H2}>Tres preguntas de práctica</h2>
{quiz([
    ("¿Qué fase busca entender las emociones y necesidades de las personas?", ["Idear", "Empatizar", "Prototipar", "Evaluar"], "b",
     "Empatizar: observar, entrevistar y sentir con la persona, como Bill en el gimnasio o Doug Dietz con la niña."),
    ("¿Cuál es una buena pregunta de entrevista de empatía?", ["¿Te gustaría una app para tus citas?", "¿Usarías un recordatorio por WhatsApp?",
     "Cuéntame la última vez que faltaste a una cita.", "¿Verdad que es molesto olvidar las citas?"], "c",
     "Pide una historia concreta y no sugiere la respuesta ni la solución."),
    ("¿Qué produce la fase Definir?", ["Un prototipo", "Un punto de vista y una pregunta «¿Cómo podríamos…?»", "Una lista de 50 ideas", "Un informe de ventas"], "b",
     "Definir convierte lo que aprendiste en un problema accionable, centrado en la persona."),
])}
<p class="fuente">{PRACTICA}</p>''')


# ================================================================== SESIÓN 2 · Imaginar
def sesion2():
    L, T = "dtc-02", 8
    limpiar(L)
    # Minutos (75 en total) con las tres láminas de teoría: 01a (5), 03a (4) y 04a (5).
    lamina(L, 1, T, "00-repaso", "Repaso · tu pregunta", "experiencia", "", 3, ["ide", "pro"],
           "Hoy, de una pregunta a <em>algo que se toca</em>",
           "Tu pregunta de la sesión 1 es el punto de partida. Si las entrevistas de la semana te enseñaron algo, ajústala en el laboratorio.",
           f'''{camino(["ide", "pro"])}
<div class="rej dos">
  <article class="tarjeta"><h2 class="h3">Mi reto</h2><p data-ver="reto" data-vacio="Aún sin escribir"></p></article>
  <article class="tarjeta fuerte"><h2 class="h3">¿Cómo podríamos…?</h2><p data-ver="hmw" data-vacio="Aún sin escribir: complétala en la estación «Tu pregunta»"></p></article>
</div>
<p class="nota-profe"><b>Abre tu chat de Claude de la sesión 1.</b> Si no lo tienes, abre la ficha del laboratorio, cópiala para Claude y pégala en un chat nuevo junto con el pedido del coach.</p>''',
           sesion=2, lo_logre=False, fuente="Laboratorio de ideas · Design Thinking con Claude.")

    lamina(L, 2, T, "01-diverger-antes", "Diverger antes de converger", "conceptualizacion", "ver", 5, "ide",
           "Abre muchas puertas <em>antes</em> de elegir una",
           "En la solución convencional, el jefe da una idea y tú la ejecutas. El Design Thinking agrega dos pasos: generar muchas opciones antes de decidir, y hacerlo con el problema y también con la solución.",
           f'''{revela("r-dos", "Antes del video: ¿cuántas ideas deja, en promedio, una lluvia de ideas en una empresa?",
        "<p><b>Dos. Solo dos</b>, según Jeremy Utley. El video no cita el estudio; la lámina que sigue sí trae uno, y explica por qué el grupo rinde menos (Diehl y Stroebe, 1987). Por eso hoy la meta es cantidad: 15 ideas tuyas antes de juzgar.</p>")}
{clip("00:19:04", "00:23:30", "Dos avances sobre la solución convencional", "Diverger antes de converger, y separar «encontrar el problema» de «resolverlo». «Un problema bien planteado está medio resuelto» (John Dewey). El 2×2: ¿trabajas en el problema o en la solución? ¿Abres opciones o decides?")}
{dxd(["ds"])}
<p class="calma">Es el mismo doble diamante del Design Council: en la sesión 1 abriste y cerraste el problema; hoy abres la solución y la cierras.</p>''',
           sesion=2, fuente=fuentes(WEBINAR, "Design Council (2005). <i>The Double Diamond</i>."))

    laboratorio(L, "02-lluvia-de-ideas", "Estación 5 · Ideas", "experimentacion", "idear", 12, "ideas")
    laboratorio(L, "03-crazy-8", "Estación 6 · Crazy 8", "experimentacion", "idear", 10, "crazy8")
    laboratorio(L, "04-elige", "Estación 7 · Elegir", "experimentacion", "elegir", 8, "elegir")
    laboratorio(L, "05-tu-mvp", "Estación 8 · MVP", "experimentacion", "prototipar", 15, "mvp")
    laboratorio(L, "06-tu-incognita", "Estación 9 · Incógnita", "conceptualizacion", "aprender", 5, "incognita")
    laboratorio(L, "07-cierre", "Cierre · la ficha de tu idea", "reflexion", "", 3, "ficha", anexo=f'''<h2 {H2}>Para el viernes 11 de diciembre</h2>
{pasos([("Termina tu MVP", "Solo lo necesario para que alguien lo use cinco minutos."),
        ("Consigue dos personas para probarlo", "Del perfil de tu reto. Una puede ser por videollamada.")])}
<h2 {H2}>Tres preguntas de práctica</h2>
{quiz([
    ("En una sesión de ideación, ¿qué conviene hacer?", ["Evaluar cada idea apenas aparece", "Generar muchas ideas y aplazar el juicio", "Quedarse con la primera idea viable", "Que solo opine quien más sabe"], "b",
     "Idear es divergir: volumen primero, juicio después."),
    ("¿Para qué sirve un prototipo de baja fidelidad?", ["Para vender el producto terminado", "Para impresionar a los inversionistas", "Para reemplazar la prueba con usuarios", "Para aprender rápido y barato si una idea funciona"], "d",
     "Se construye para aprender: barato, rápido y desechable."),
    ("¿Qué significa converger?", ["Generar más opciones", "Entrevistar a más personas", "Elegir y decidir entre opciones", "Volver a empezar"], "c",
     "Converger es cerrar: elegir con criterios entre lo que se abrió al diverger."),
])}
<p class="fuente">{PRACTICA}</p>''')


# ================================================================== SESIÓN 3 · Probar
# Las preguntas del simulador viven en live/_comun/dtpc-banco.js (banco por módulo del temario) y la lógica en
# simulador.js: práctica de 10 en 15 minutos o examen de 40 en 60, sorteados del banco en cada intento.


def sesion3():
    # 11-12-2026: la sesión 2 llegó hasta Ideas (carrito de IDEO + SCAMPER con Claude). Elegir, MVP e incógnita
    # pasan a esta sesión, con los minutos de todo lo demás recortados para cerrar el ciclo en 75 minutos.
    L, T = "dtc-03", 14
    limpiar(L)
    lamina(L, 1, T, "00-repaso", "Repaso · dónde quedamos", "experiencia", "", 3, "eva",
           "Hoy cerramos el ciclo: <em>elegir, construir y probar</em>",
           "La semana pasada abrimos ideas para rediseñar el carrito del supermercado y Claude sumó diez con SCAMPER. Hoy una de esas ideas se vuelve MVP y se enfrenta a otra persona.",
           f'''{camino(["ide", "pro", "eva"])}
<div class="rej">
  <article class="tarjeta"><h2 class="h3">Dónde quedamos</h2><p>Ideas en el tablero, tuyas y de Claude. Faltó elegir, prototipar y nombrar la incógnita.</p></article>
  <article class="tarjeta fuerte"><h2 class="h3">Hoy, en 45 minutos</h2><p>Eliges una idea, armas su MVP, dices qué tiene que ser cierto y la pruebas en parejas.</p></article>
  <article class="tarjeta"><h2 class="h3">La última media hora</h2><p>Simulador del examen DTPC® y tu proyecto en 200 caracteres.</p></article>
</div>
<div class="campo"><label for="c-hmw">Mi pregunta de hoy</label><input id="c-hmw" type="text" data-campo="hmw" maxlength="200" placeholder="{e("¿Cómo podríamos rediseñar el carrito del supermercado para que comprar sea más cómodo y seguro?")}">
<p class="quieto">Si sigues con el caso de la clase, escribe la del carrito. Si traes tu propio reto, escribe la tuya. Claude la usa en las estaciones de hoy.</p></div>
<div class="campo"><label for="c-usuario">Para quién</label><input id="c-usuario" type="text" data-campo="usuario" maxlength="120" placeholder="{e("Personas que hacen la compra de la semana con niños")}"></div>
{dxd(["cs"])}''', sesion=3, lo_logre=False, fuente="Laboratorio de ideas · Design Thinking con Claude. Caso del carrito: IDEO para ABC Nightline (1999).")

    # El caso de la clase resuelto de punta a punta, para que vean a dónde llega una idea antes de seguir con la suya.
    # Ejemplo armado para la clase sobre el carrito de IDEO (1999): las frases de las personas son ilustrativas.
    CARRITO = [
        ("entender", "I · Entender", [
            ("emp", "Tu reto", "Hacer la compra de la semana con niños es incómodo y poco seguro. Para: personas que compran con niños."),
            ("emp", "Entrevista", "Se observó y se preguntó en la tienda. «Dejo el carrito al inicio del pasillo y voy por las cosas a pie.»"),
            ("emp", "Mapa de empatía", "Dice: «no cabe por el pasillo». Hace: deja el carrito y camina. Siente: miedo de que el niño se pare en el asiento."),
            ("def", "Tu pregunta", "¿Cómo podríamos rediseñar el carrito para que comprar con niños sea más cómodo y seguro?")]),
        ("imaginar", "II · Imaginar", [
            ("ide", "Ideas", "Muchas ideas sin juzgar: canastas que se sacan, asiento con barra, ganchos para bolsas, escáner en el mango. Claude sumó diez con SCAMPER."),
            ("ide", "Crazy 8", "Ocho dibujos en ocho minutos. El que más gustó: un armazón sin canasta fija, con canastas de mano encajadas."),
            ("ide", "Elegir", "Tres criterios por separado. Finalistas: canastas que se sacan, asiento seguro y ruedas que giran de lado."),
            ("pro", "MVP", "Un armazón de tubos con dos canastas de mano y un asiento de cartón. Feo, barato y usable cinco minutos."),
            ("pro", "Incógnita", "Lo que tiene que ser cierto: que la gente saque la canasta y deje el armazón estacionado sin que nadie se lo explique.")]),
        ("probar", "III · Probar", [
            ("eva", "Guion de prueba", "«Haz tu compra como siempre.» Nada de explicar: se mira dónde duda."),
            ("eva", "La prueba", "Le gustó llevar la canasta al pasillo. El asiento le pareció frágil. Preguntó: «¿y las bolsas dónde van?»"),
            ("eva", "Iterar", "Un solo cambio por vuelta: ganchos para las bolsas en el armazón y barra en el asiento. Se prueba otra vez."),
            ("eva", "Tu proyecto", "Un carrito con canastas que se sacan: compras a pie por el pasillo y tu hijo va seguro.")])]
    num, grupos = 0, []
    for mov, rotulo, ests in CARRITO:
        lis = []
        for fase, nombre, texto in ests:
            num += 1
            lis.append(f'<li class="f-{fase}"><b><span class="punto f-{fase}"></span>{num} · {e(nombre)}</b><p>{e(texto)}</p></li>')
        grupos.append(f'<section class="flor-mov" data-mov="{mov}"><h2>{e(rotulo)}</h2><ol>{"".join(lis)}</ol></section>')
    petalos = "".join(f'<g transform="rotate({a})"><path class="fl-petalo" d="M0 0C-15 -16 -13 -46 0 -54C13 -46 15 -16 0 0Z"/></g>' for a in range(0, 360, 45))
    dentro = "".join(f'<g transform="rotate({a + 22.5})"><path class="fl-petalo dentro" d="M0 0C-15 -16 -13 -46 0 -54C13 -46 15 -16 0 0Z"/></g>' for a in range(0, 360, 45))
    HOJA = "M0 0C14 -20 40 -20 48 -7C36 7 13 9 0 0Z"
    lamina(L, 2, T, "00-semilla-a-flor", "El carrito, de semilla a flor", "experiencia", "", 3, "eva",
           "El carrito, <em>de semilla a flor</em>",
           "Las 13 estaciones del laboratorio con el caso de la clase ya resuelto. Cada estación hace crecer la idea; al final se abre. Hoy la tuya recorre el mismo camino.",
           f'''<section class="flor" id="flor" data-paso="13" aria-label="El caso del carrito, estación por estación">
  <figure class="flor-planta">
    <svg viewBox="0 0 240 330" role="img" aria-label="Una flor que crece con cada estación">
      <path class="fl-tierra" d="M34 306Q120 288 206 306"/>
      <ellipse class="fl-semilla" cx="120" cy="302" rx="7" ry="5"/>
      <g class="fl-cabeza">
        <path class="fl-tallo" pathLength="1" d="M120 300C116 250 128 196 120 108"/>
        <g transform="translate(119 262) scale(-1 1)"><path class="fl-hoja h1" d="{HOJA}"/></g>
        <g transform="translate(122 228)"><path class="fl-hoja h2" d="{HOJA}"/></g>
        <g transform="translate(123 192) scale(-.85 .85)"><path class="fl-hoja h3" d="{HOJA}"/></g>
        <g transform="translate(122 158) scale(.8)"><path class="fl-hoja h4" d="{HOJA}"/></g>
        <g transform="translate(120 104)">{petalos}{dentro}
          <g><path class="fl-capullo" d="M0 6C-13 -2 -11 -22 0 -32C11 -22 13 -2 0 6Z"/></g>
          <g><circle class="fl-centro" r="12"/></g>
        </g>
      </g>
    </svg>
    <figcaption><b id="flor-etapa">Flor abierta</b><span id="flor-cuenta">13 estaciones</span></figcaption>
  </figure>
  <div class="flor-lado">
    <div class="flor-grupos">{"".join(grupos)}</div>
    <p class="flor-cierre">Una idea no nace lista: madura estación por estación.</p>
  </div>
</section>''', sesion=3, lo_logre=False, css=("flor.css",), js=("flor.js",),
           fuente="Ejemplo armado para la clase a partir del caso del carrito de IDEO para ABC Nightline (1999). Las frases de las personas son ilustrativas.")

    # Banco de práctica: 100 problemas con para quién, pregunta, solución y MVP (live/_comun/problemas-100.js).
    # Quien no trae un reto propio elige uno y lo guarda en su laboratorio con «Usar como mi reto».
    lamina(L, 3, T, "00-un-problema-para-ti", "100 problemas para practicar", "experiencia", "", 2, "emp",
           "100 problemas <em>para practicar</em>",
           "Si no traes un reto propio, elige uno. Piensa primero cómo lo resolverías; después abre la solución y el MVP que la pondría a prueba esta semana.",
           '''<section class="p100" id="p100"><noscript><p class="p100-vacio">La lista de problemas necesita JavaScript.</p></noscript></section>''',
           sesion=3, lo_logre=False, css=("flor.css", "problemas.css"), js=("gsap.min.js", "problemas-100.js", "problemas.js"),
           fuente="Ejemplos armados para la clase: sirven para practicar, no son estudios de mercado.")

    laboratorio(L, "00a-elige", "Estación 7 · Elegir", "experimentacion", "elegir", 6, "elegir")
    laboratorio(L, "00b-tu-mvp", "Estación 8 · MVP", "experimentacion", "prototipar", 10, "mvp")
    laboratorio(L, "00c-tu-incognita", "Estación 9 · Incógnita", "conceptualizacion", "aprender", 4, "incognita")

    lamina(L, 5, T, "01-crear-datos", "Crea tus propios datos", "conceptualizacion", "ver", 3, "eva",
           "El jefe opinaba; Bill <em>trajo datos</em>",
           "En la sesión 1 quedó una pregunta: Bill puso dos caminadoras lado a lado en un hotel. ¿Cuántas personas eligieron la nueva?",
           f'''{apuesta("apuesta_cybex", "De 30 personas, ¿cuántas eligieron la nueva?", "Por ejemplo: 18 de 30", "Publicar mi apuesta")}
<section class="revela" id="r-28" data-oculto>
  <p><b>Cuando todos hayan publicado, el profe pone el video.</b></p>
  <div class="dentro">
{clip("00:15:03", "00:18:34", "Crear tus propios datos", "Jeremy Utley: el jefe reaccionaba a una idea sin información. Los diseñadores «encuentran maneras ingeniosas de crear datos nuevos».")}
<div class="rej">
  <article class="tarjeta fuerte"><h2 class="h3">28 de 30</h2><p>eligieron la máquina nueva. La gente «votó con los pies».</p></article>
  <article class="tarjeta"><h2 class="h3">El jefe opinaba sin datos</h2><p>«Reacciona a una idea, pero no tiene información», dice Utley.</p></article>
  <article class="tarjeta"><h2 class="h3">Menos del 27 %</h2><p>de los niños necesitó sedación para la resonancia en UPMC con la GE Adventure Series. Antes se sedaba a casi todos los menores de 9 años.</p></article>
</div>
  </div>
  <div class="fila" style="margin-top:12px"><button class="boton sec" type="button" data-revelar="r-28">Ver la respuesta</button></div>
</section>''', sesion=3, fuente=fuentes(WEBINAR, "All.Can (2019). GE Healthcare Adventure Series; Milwaukee Journal Sentinel (21-01-2016)."))

    lamina(L, 6, T, "02-la-gente-miente", "Lo que dicen y lo que hacen", "reflexion", "ver", 4, "eva",
           "Preguntar «¿vendrías?» <em>no es probar</em>",
           "Un centro comercial preguntó a mil personas si subirían a un jardín cervecero en el cuarto piso. 850 dijeron que sí.",
           f'''{revela("r-westfield", "Antes del video: construyeron el jardín cervecero. ¿Qué pasó con la gente en el cuarto piso?",
        "<p><b>Casi nada cambió.</b> No subió más gente, las rentas siguieron cayendo y los locatarios se iban. La gente «no miente por malicia»: no puede imaginar la verdad o no quiere decirle que no a quien pregunta.</p>")}
{clip("00:35:34", "00:40:33", "Westfield, San Francisco, 2016", "La reunión de emergencia, la encuesta y el fracaso. La prueba que debieron hacer: cortinas, un practicante, una jarra de cerveza y un cactus, y contar quién sube al cuarto piso.")}
<div class="rej dos">
  <article class="tarjeta"><h2 class="h3">Lo que dicen: «¿Vendrías?», «¿Te gusta?», «¿Lo comprarías?»</h2><p>Responder que sí no cuesta nada.</p></article>
  <article class="tarjeta fuerte"><h2 class="h3">Lo que hacen: ¿subieron?, ¿eligieron la máquina?</h2><p>Mide una acción: un clic, un paso, un pago, un mensaje.</p></article>
</div>
<p class="cuidado">En el video aparece la frase del «caballo más rápido» atribuida a Henry Ford. No hay registro de que Ford la dijera: úsala como dicho, no como cita.</p>''', sesion=3)

    laboratorio(L, "03-guion-de-prueba", "Estación 10 · Guion de prueba", "experimentacion", "preparar", 5, "guion")
    laboratorio(L, "04-prueba-en-vivo", "Estación 11 · La prueba", "experimentacion", "probar", 10, "prueba")
    laboratorio(L, "05-iterar", "Estación 12 · Iterar", "conceptualizacion", "iterar", 4, "iterar")

    lamina(L, 10, T, "06-simulador-dtpc", "Simulador DTPC®", "experimentacion", "simulador", 14, "met",
           "Simulador del examen <em>DTPC®</em>",
           "El examen de CertiProf: 40 preguntas de opción múltiple en 60 minutos, sin libro abierto. Se aprueba con 32 (80 %). "
           "En clase haces la práctica de 10 en 15 minutos; el examen completo queda para la semana.",
           '''<div id="sim" aria-live="polite"></div>
<noscript><p>El simulador necesita JavaScript.</p></noscript>
<section class="galeria" id="sim-grupo" data-muro="dtpc_puntaje" hidden>
  <div class="galeria-cab"><h2 class="h3">El grupo</h2><p class="quieto">Publica tu puntaje y mira cómo le fue al resto. Solo se ve durante la clase.</p></div>
  <div class="fila"><button class="boton" type="button" data-publicar>Publicar mi puntaje ''' + FLECHA + '''</button></div>
</section>''', sesion=3, evidencia="hallazgo", css=("simulador.css",), js=("dtpc-banco.js", "simulador.js"),
           fuente=PRACTICA + " El banco tiene 68 preguntas por módulo del temario público del DTPC® (innovación, era digital, Lean y Agile, "
           "definiciones clave y las cinco fases con sus técnicas) y cada intento sortea otras. Escritas a partir de la d.school, IDEO (Brown, 2008), "
           "el Design Council (2005), Christensen (1997), Eberle (1971), Cooper (1999), Nielsen (2000), Ries (2011) y el webinar de Klebahn y Utley (2021). "
           "Formato del examen según certiprof.com, consultado en diciembre de 2026.")

    laboratorio(L, "07-tu-pitch", "Estación 13 · Tu proyecto", "experiencia", "presentar", 5, "pitch", evidencia="hallazgo")
    laboratorio(L, "08-cierre", "Cierre · tu idea, concreta", "reflexion", "", 2, "ficha", anexo=pasos([
        ("Sigue iterando", "Una prueba más con otra persona vale más que una semana de planes."),
        ("Repasa con tu ficha", "Cada concepto del examen tiene un ejemplo tuyo: tu insight, tu pregunta, tu MVP.")]))


if __name__ == "__main__":
    sesion1()
    sesion2()
    sesion3()
    for l in ("dtc-01", "dtc-02", "dtc-03"):
        print(l, sorted(p.name for p in (LIVE / l).iterdir()))
