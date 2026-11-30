/* Entrevista a Rosa · página (personaje FICTICIO de práctica, curso «Design Thinking con Claude»).
 * Cada pregunta se clasifica en el navegador (clasificador.js, fastText) y rosa.js elige la respuesta del banco; solo
 * si el clasificador duda se consulta /api/rosa (DeepSeek). Voz: SpeechRecognition continuo (es-PE → es-419) con
 * envío tras ~800 ms de silencio, interrupción (si hablas mientras Rosa habla, se calla) y speechSynthesis con voz
 * femenina en español. Sin reconocimiento de voz o sin micrófono: siempre se puede escribir.
 * Pruebas: con ?prueba=1 queda window.__prueba (oir, escribir, estado) para inyectar frases sin micrófono.
 */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var PRUEBA = /[?&]prueba=1\b/.test(location.search);
  var SILENCIO_MS = 800;
  var RECO_FALSO = PRUEBA && /[?&]reco=1\b/.test(location.search);   // pruebas: un SpeechRecognition simulado

  var el = {
    log: $("#log"), parcial: $("#parcial"), aviso: $("#aviso"), consejo: $("#consejo"), campo: $("#campo"), form: $("#formulario"),
    duplex: $("#chkDuplex"), llamada: $("#btnLlamada"), txtLlamada: $("#txtLlamada"), muda: $("#btnMuda"), terminar: $("#btnTerminar"), tema: $("#btnTema"),
    chipRep: $("#chipRep"), chipIns: $("#chipIns"), retrato: $("#retrato"), caja: $("#caja3d"), celebra: $("#celebra"),
    cara: $(".rosa-cara"), boca: $(".rosa-cara .boca"), bocaA: $(".rosa-cara .boca-abierta"),
    inicio: $("#inicio"), empezarVoz: $("#btnEmpezarVoz"), empezarTexto: $("#btnEmpezarTexto"), notaVoz: $("#notaVoz"),
    resumen: $("#resumen"), cifras: $("#cifras"), tipos: $("#tipos"), resConsejo: $("#resConsejo"),
    copiar: $("#btnCopiar"), reiniciar: $("#btnReiniciar"), volver: $("#btnVolver")
  };

  var modelo = null, dm = null, r3d = null, ocupado = false, llamadaOn = false, muda = false;
  var cola = [];                     // preguntas que llegaron mientras se resolvía otra
  var latencias = [];                // ms desde «pregunta lista» hasta «respuesta elegida»

  function guardar(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* sin almacenamiento */ } }
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ahora() { return (window.performance || Date).now(); }

  // ------------------------------------------------------------------ tema
  function pintarTema() {
    var osc = document.documentElement.getAttribute("data-tema") === "dark";
    el.tema.setAttribute("aria-label", osc ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  }
  el.tema.addEventListener("click", function () {
    var t = document.documentElement.getAttribute("data-tema") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-tema", t); guardar("entrevista-tema", t); pintarTema();
  });
  pintarTema();

  // ------------------------------------------------------------------ cara (SVG y 3D)
  var BOCAS = { neutra: "M52 75q8 1 16 0", tranquila: "M52 74q8 4 16 0", pensativa: "M53 75q7-1 14 1", dudosa: "M52 75q8 0 16-1",
    sorprendida: "M55 74q5 4 10 0", emocionada: "M51 73q9 7 18 0", aliviada: "M52 74q8 5 16 0", seria: "M52 75q8 0 16 0",
    molesta: "M52 76q8-2 16 0", nerviosa: "M51 75q4.5-2 9 0t9 0", incomoda: "M52 76q8-3 16 0", avergonzada: "M53 75q6 2 13-1", triste: "M52 77q8-5 16 0" };
  var gestoActual = "neutra";
  function gesto(g) {
    g = BOCAS[g] ? g : "neutra"; gestoActual = g;
    el.cara.setAttribute("data-gesto", g); el.boca.setAttribute("d", BOCAS[g]);
    if (r3d) try { r3d.gesto(g); } catch (e) { /* 3D perdido */ }
  }
  function boca(n) {
    el.bocaA.setAttribute("ry", (n * 4.5).toFixed(2));
    if (r3d) try { r3d.boca(n); } catch (e) { /* 3D perdido */ }
  }
  function montar3D() {
    if (!window.Rosa3D || !window.Rosa3D.disponible()) return;
    window.Rosa3D.montar(el.caja, { modelo: "rosa.glb", motor: "rosa3d-motor.js", alPerder: function () { r3d = null; el.caja.classList.remove("con-3d"); } })
      .then(function (r) {
        r3d = r; el.caja.classList.add("con-3d"); r3d.gesto(gestoActual);
        if (dm && dm.estado.revelado) r3d.descubierto({ inmediato: true });
      }, function () { r3d = null; });
  }

  // ------------------------------------------------------------------ voz de Rosa
  var VOZ_FEM = /(paulina|m[oó]nica|sabina|helena|laura|dalia|elvira|paloma|luciana|francisca|marisol|soledad|ximena|camila|valeria|renata|elena|lucia|google espa[nñ]ol|female|mujer)/i;
  function vozRosa() {
    if (!window.speechSynthesis) return null;
    var vs = window.speechSynthesis.getVoices().filter(function (v) { return /^es/i.test(v.lang); });
    return vs.filter(function (v) { return VOZ_FEM.test(v.name) && /(PE|419|MX|US|CO|AR|CL)/i.test(v.lang); })[0] ||
      vs.filter(function (v) { return VOZ_FEM.test(v.name); })[0] || vs.filter(function (v) { return !/(jorge|diego|juan|carlos|enrique|pablo|male)/i.test(v.name); })[0] || null;
  }
  try { if (window.speechSynthesis) { window.speechSynthesis.getVoices(); window.speechSynthesis.onvoiceschanged = function () { }; } } catch (e) { /* sin voz */ }

  var hablando = false, hablaTexto = "", bocaT = null, hablaId = 0;
  function callar() {
    hablaId++;
    clearInterval(bocaT); bocaT = null;
    if (hablando) { hablando = false; alTerminarHabla(); }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { /* sin voz */ }
    boca(0); el.caja.classList.remove("hablando");
    if (r3d) try { r3d.hablando(false); } catch (e) { /* 3D */ }
  }
  function hablar(texto) {
    callar();
    if (muda || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
    var v = vozRosa(), id = hablaId;
    // en frases: Chrome corta las locuciones largas (~15 s)
    var frases = String(texto).replace(/«|»/g, "").match(/[^.!?…]+[.!?…]*/g) || [texto];
    hablando = true; hablaTexto = texto; el.caja.classList.add("hablando");
    pausarOido();
    if (r3d) try { r3d.hablando(true); } catch (e) { /* 3D */ }
    var abierto = 0;
    bocaT = setInterval(function () { abierto = abierto * 0.55 + (0.2 + Math.random() * 0.8) * 0.45; boca(abierto); }, 90);
    var pend = frases.length;
    frases.forEach(function (f) {
      var u = new SpeechSynthesisUtterance(f.trim());
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "es-PE";
      u.rate = 1.04; u.pitch = v && VOZ_FEM.test(v.name) ? 1.05 : 1.15;
      u.onboundary = function () { if (id === hablaId) boca(1); };
      u.onend = u.onerror = function () {
        if (id !== hablaId) return;
        if (--pend <= 0) { clearInterval(bocaT); bocaT = null; boca(0); hablando = false; el.caja.classList.remove("hablando"); if (r3d) try { r3d.hablando(false); } catch (e) { /* 3D */ } alTerminarHabla(); }
      };
      window.speechSynthesis.speak(u);
    });
  }

  // ------------------------------------------------------------------ transcripción
  function burbuja(quien, texto, extra) {
    var vac = el.log.querySelector(".vacio"); if (vac) vac.remove();
    var b = document.createElement("div"); b.className = "b " + quien + (extra && extra.clase ? " " + extra.clase : "");
    var q = document.createElement("span"); q.className = "quien"; q.textContent = extra && extra.rotulo || (quien === "tu" ? "Tú" : "Rosa");
    var p = document.createElement("p"); p.textContent = texto;
    b.appendChild(q); b.appendChild(p);
    if (extra && extra.tip) { var t = document.createElement("span"); t.className = "tip"; t.textContent = extra.tip; b.appendChild(t); }
    el.log.appendChild(b); el.log.scrollTop = el.log.scrollHeight;
    if (window.innerWidth < 860 && b.scrollIntoView) b.scrollIntoView({ block: "end", behavior: "smooth" });
    return b;
  }
  function vacio() { el.log.textContent = ""; var p = document.createElement("p"); p.className = "vacio"; p.textContent = "Rosa espera tu primera pregunta."; el.log.appendChild(p); }
  function avisar(t) { el.aviso.textContent = t || ""; el.aviso.hidden = !t; }
  function consejo(t, clase) { el.consejo.textContent = t; el.consejo.className = "consejo" + (clase ? " " + clase : ""); }

  function pintarChips() {
    var E = dm.estado, ins = dm.insight();
    el.chipRep.textContent = "Repreguntas: " + E.repreguntas;
    el.chipIns.textContent = "Insight: " + (ins === "descubierto" ? "descubierto" : ins === "asomo" ? "asomó" : "oculto");
    el.chipIns.className = "chip" + (ins === "descubierto" ? " si" : ins === "asomo" ? " pista" : "");
  }

  function celebrar() {
    el.retrato.classList.add("descubierto");
    if (r3d) try { r3d.descubierto(); } catch (e) { /* 3D */ }
    el.celebra.hidden = false;
    setTimeout(function () { el.celebra.hidden = true; }, 4200);
  }

  function baliza(via) {
    if (PRUEBA) return;
    try { navigator.sendBeacon("api/turno", new Blob([JSON.stringify({ via: via })], { type: "application/json" })); } catch (e) { /* sin baliza */ }
  }

  // ------------------------------------------------------------------ una pregunta
  var COACH_CLASE = { cerrada: "ojo", solucion: "ojo", consejo: "ojo", fuera: "ojo", historia: "bien", porque: "bien", sentimiento: "bien", despues: "bien", eco: "bien" };
  function mostrar(t, tip) {
    burbuja("tu", t.p, { tip: tip });
    var rot = "Rosa" + (t.emocion ? " · " + t.emocion : "");
    burbuja("rosa", t.r, { rotulo: rot });
    gesto(t.g); pintarChips();
    consejo(t.coach || "", t.revelaAhora ? "bien" : COACH_CLASE[t.tipo] || "");
    if (t.revelaAhora) celebrar();
    hablar(t.r);
  }

  function preguntar(texto, fuente) {
    texto = String(texto || "").replace(/\s+/g, " ").trim();
    if (texto.length < 2 || !dm) return Promise.resolve(null);
    if (ocupado) { cola.push([texto, fuente]); return Promise.resolve(null); }
    ocupado = true;
    var t0 = ahora();
    var pred = modelo.predecir(texto);
    var r = dm.turno(texto, pred);
    if (!r.ia) {
      var ms = ahora() - t0; latencias.push(ms); r.msTotal = ms;
      mostrar(r, r.coach || etiquetaTipo(r)); baliza("local"); ocupado = false; siguiente();
      return Promise.resolve(r);
    }
    // el clasificador duda: Rosa «piensa» y se consulta al servidor
    var bt = burbuja("tu", texto);
    var pensando = burbuja("rosa", "…", { rotulo: "Rosa · se queda pensando", clase: "pensando" });
    gesto("pensativa"); consejo("Rosa está pensando…");
    var ctl = window.AbortController ? new AbortController() : null, corte = setTimeout(function () { if (ctl) ctl.abort(); }, 10000);
    return fetch("api/rosa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(r.pedido), signal: ctl && ctl.signal })
      .then(function (res) { return res.json().catch(function () { return null; }).then(function (b) { return res.ok ? b : null; }); })
      .catch(function () { return null; })
      .then(function (res) {
        clearTimeout(corte);
        var ms = ahora() - t0;
        var t = dm.cerrarIA(r, res, ms); t.msTotal = ms;
        bt.remove(); pensando.remove();
        mostrar(t, t.coach || "");
        baliza(t.via === "ia" ? "ia" : "ia-fallo");
        ocupado = false; siguiente();
        return t;
      });
  }
  function siguiente() { if (cola.length) { var x = cola.shift(); preguntar(x[0], x[1]); } }

  var NOMBRE_TIPO = { historia: "Abierta: pide una historia", porque: "Repregunta: ¿por qué?", sentimiento: "Repregunta: sentimientos",
    despues: "Repregunta: ¿qué hiciste después?", eco: "Eco", tema: "Contexto", datos: "Dato", cerrada: "Cerrada", solucion: "Propone una solución",
    consejo: "Le pide ideas", saludo: "Saludo", despedida: "Despedida", es_ia: "¿Eres IA?", fuera: "Fuera de tema", no_entendi: "No entendida" };
  function etiquetaTipo(t) { return (NOMBRE_TIPO[t.tipo] || t.tipo) + (t.via === "ia" ? " · Rosa lo pensó con IA" : ""); }

  // ------------------------------------------------------------------ texto
  el.form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var q = el.campo.value; el.campo.value = "";
    callar();
    preguntar(q, "texto");
  });

  // ------------------------------------------------------------------ modo llamada (reconocimiento continuo)
  var Reco = window.SpeechRecognition || window.webkitSpeechRecognition;
  var reco = null, idioma = "es-PE", desde = 0, vistos = 0, ultimoTxt = "", silT = null, reinicios = [], quiereOir = false;
  // Medio dúplex (por defecto): con parlantes el micrófono oye a Rosa y lo toma como pregunta del alumno.
  // Mientras Rosa habla se detiene el reconocimiento; vuelve con una sesión nueva ~0,5 s después de que calla.
  var duplex = leer("entrevista-duplex") === "1", pausado = false, volverT = null, finHabla = 0;
  el.duplex.checked = duplex;
  el.duplex.addEventListener("change", function () { duplex = el.duplex.checked; guardar("entrevista-duplex", duplex ? "1" : "0"); });
  function pausarOido() {
    if (duplex || !llamadaOn) return;
    pausado = true; clearTimeout(volverT); clearTimeout(silT);
    ultimoTxt = ""; el.parcial.hidden = true; el.parcial.textContent = "";
    if (reco) { try { reco.abort(); } catch (e) { /* ya */ } }
  }
  function reanudarOido() {
    clearTimeout(volverT);
    if (!pausado) return;
    volverT = setTimeout(function () { pausado = false; if (llamadaOn && quiereOir && !reco && (!PRUEBA || RECO_FALSO)) iniciarReco(); }, 900);
  }
  function palabras(t) { return t.split(/\s+/).filter(Boolean); }
  function esEco(t) {
    // ¿es la propia voz de Rosa que el micrófono recoge? El eco repite SECUENCIAS de su frase; una pregunta del
    // alumno puede compartir palabras sueltas («qué», «después») pero no pares seguidos. Se comparan bigramas.
    var r = RosaDM.normalizar(hablaTexto).split(" ").filter(Boolean), w = RosaDM.normalizar(t).split(" ").filter(Boolean);
    if (!r.length || !w.length) return false;
    if (w.length === 1) return r.indexOf(w[0]) >= 0;
    var pares = {}, c = 0;
    for (var i = 0; i + 1 < r.length; i++) pares[r[i] + " " + r[i + 1]] = 1;
    for (var j = 0; j + 1 < w.length; j++) if (pares[w[j] + " " + w[j + 1]]) c++;
    return c / (w.length - 1) >= 0.5;
  }
  function pintarLlamada(estado) {
    el.llamada.setAttribute("aria-pressed", String(llamadaOn));
    el.llamada.classList.toggle("oyendo", llamadaOn && estado === "oyendo");
    var t = !llamadaOn ? ["Modo llamada", ""] : estado === "rosa" ? ["Rosa habla…", " (toca para interrumpir)"] : ["Te escucho…", " (toca para colgar)"];
    if (el.txtLlamada.dataset.t !== t[0] + t[1]) {
      el.txtLlamada.dataset.t = t[0] + t[1]; el.txtLlamada.textContent = t[0];
      if (t[1]) { var x = document.createElement("span"); x.className = "extra"; x.textContent = t[1]; el.txtLlamada.appendChild(x); }
      el.llamada.setAttribute("aria-label", !llamadaOn ? "Activar el modo llamada: hablar con Rosa por voz" : "Colgar: apagar el micrófono");
    }
  }
  function alTerminarHabla() { desde = vistos; ultimoTxt = ""; finHabla = Date.now(); reanudarOido(); if (llamadaOn) pintarLlamada("oyendo"); }

  function enviarVoz() {
    var q = ultimoTxt; desde = vistos; ultimoTxt = "";
    el.parcial.hidden = true; el.parcial.textContent = "";
    if (palabras(q).length >= 1 && q.length >= 3) preguntar(q, "voz");
  }
  function iniciarReco() {
    if (!Reco || reco) return;
    try {
      reco = new Reco(); reco.lang = idioma; reco.continuous = true; reco.interimResults = true; reco.maxAlternatives = 1;
    } catch (e) { reco = null; sinVoz("Este navegador no reconoce voz: escribe tus preguntas."); return; }
    desde = 0; vistos = 0;
    reco.onresult = function (e) {
      vistos = e.results.length;
      var fin = "", par = "";
      for (var i = desde; i < e.results.length; i++) {
        var x = e.results[i][0] ? e.results[i][0].transcript : "";
        if (e.results[i].isFinal) fin += " " + x; else par += " " + x;
      }
      var txt = (fin + par).replace(/\s+/g, " ").trim();
      if (!txt) return;
      if (pausado) return;
      if (hablando && !duplex) return;                     // medio dúplex: nunca se toma la voz de Rosa
      if (!hablando && Date.now() - finHabla < 2500 && esEco(txt)) return;   // cola del eco (el parlante va atrasado)
      if (hablando) {
        if (esEco(txt) || palabras(txt).length < 3) return;
        callar();                                            // interrupción: el alumno habla encima de Rosa
        desde = Math.max(0, e.results.length - 1);
        txt = (e.results[e.results.length - 1][0] || {}).transcript || txt;
      }
      ultimoTxt = txt.trim();
      el.parcial.hidden = false; el.parcial.textContent = ultimoTxt;
      clearTimeout(silT); silT = setTimeout(enviarVoz, SILENCIO_MS);
    };
    reco.onerror = function (e) {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        quiereOir = false; apagarLlamada();
        avisar("No tengo permiso para usar tu micrófono. Escribe tus preguntas abajo, o actívalo en el candado de la barra de direcciones y vuelve a tocar «Modo llamada».");
      } else if (e.error === "language-not-supported" && idioma !== "es-419") {
        idioma = "es-419";
      } else if (e.error === "audio-capture") {
        quiereOir = false; apagarLlamada(); avisar("No encuentro un micrófono. Escribe tus preguntas abajo.");
      } else if (e.error === "network") {
        avisar("El dictado del navegador necesita internet. Mientras tanto, escribe tus preguntas.");
      }
    };
    reco.onend = function () {
      reco = null;
      if (!quiereOir || !llamadaOn || pausado) return;     // pausado: lo reinicia reanudarOido()
      var t = Date.now(); reinicios = reinicios.filter(function (x) { return t - x < 30000; }); reinicios.push(t);
      if (reinicios.length > 15) { apagarLlamada(); avisar("El micrófono se cortó varias veces. Toca «Modo llamada» para seguir, o escribe."); return; }
      setTimeout(function () { if (quiereOir && llamadaOn) iniciarReco(); }, 250);
    };
    try { reco.start(); } catch (e) { reco = null; }
  }
  function encenderLlamada() {
    if (!Reco) { sinVoz(); return; }
    avisar(""); llamadaOn = true; quiereOir = true; pintarLlamada(hablando ? "rosa" : "oyendo");
    if (hablando && !duplex) { pausado = true; return; }   // Rosa saluda: el micrófono se abre cuando calla
    if (!PRUEBA || RECO_FALSO) iniciarReco();
  }
  function apagarLlamada() {
    llamadaOn = false; quiereOir = false; pausado = false; clearTimeout(silT); clearTimeout(volverT);
    if (reco) { try { reco.abort(); } catch (e) { /* ya */ } reco = null; }
    el.parcial.hidden = true; pintarLlamada();
  }
  function sinVoz(msg) {
    el.llamada.disabled = true; el.txtLlamada.textContent = "Voz no disponible";
    avisar(msg || "Tu navegador no reconoce voz: escribe tus preguntas. (En Chrome o Edge puedes hablarle a Rosa.)");
  }
  // mientras Rosa habla, tocar el botón la interrumpe (y se vuelve a escuchar); si no, cuelga o llama
  el.llamada.addEventListener("click", function () { if (llamadaOn && hablando) { callar(); return; } if (llamadaOn) apagarLlamada(); else encenderLlamada(); });
  el.muda.addEventListener("click", function () {
    muda = !muda; guardar("entrevista-muda", muda ? "1" : "0");
    el.muda.setAttribute("aria-pressed", String(muda)); el.muda.setAttribute("aria-label", muda ? "Activar la voz de Rosa" : "Silenciar a Rosa");
    if (muda) callar();
  });
  muda = leer("entrevista-muda") === "1"; el.muda.setAttribute("aria-pressed", String(muda));
  // mientras Rosa habla, el botón lo dice
  setInterval(function () { if (llamadaOn) pintarLlamada(hablando ? "rosa" : "oyendo"); }, 400);

  // ------------------------------------------------------------------ inicio, resumen y reinicio
  var SALUDO = "¿Aló? Hola, soy Rosa. Me dijeron que querías hacerme unas preguntas. Dime nomás.";
  function empezar(conVoz) {
    el.inicio.hidden = true;
    burbuja("rosa", SALUDO, { rotulo: "Rosa · tranquila" }); gesto("tranquila");
    hablar(SALUDO);
    if (conVoz) encenderLlamada(); else el.campo.focus();
  }
  el.empezarVoz.addEventListener("click", function () { empezar(true); });
  el.empezarTexto.addEventListener("click", function () { empezar(false); });
  if (!Reco) { el.empezarVoz.hidden = true; el.notaVoz.textContent = "Escribe tus preguntas. (En Chrome o Edge también puedes hablarle.)"; el.empezarTexto.className = "prim"; el.empezarTexto.textContent = "Empezar la entrevista"; }

  function mmss(ms) { var s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function cifra(v, t) { var d = document.createElement("div"); d.className = "cifra"; var b = document.createElement("b"); b.textContent = v; var s = document.createElement("span"); s.textContent = t; d.appendChild(b); d.appendChild(s); return d; }
  function abrirResumen() {
    callar(); apagarLlamada();
    var r = dm.resumen();
    el.cifras.textContent = "";
    el.cifras.appendChild(cifra(String(r.preguntas), "preguntas"));
    el.cifras.appendChild(cifra(r.porcAbiertas + " %", "abiertas"));
    el.cifras.appendChild(cifra(String(r.repreguntas), "repreguntas"));
    el.cifras.appendChild(cifra(r.insight === "descubierto" ? mmss(r.msHastaInsight || 0) : r.insight === "asomo" ? "Asomó" : "Oculto",
      r.insight === "descubierto" ? "hasta el insight (pregunta " + r.turnoInsight + ")" : "insight"));
    el.tipos.textContent = "";
    var orden = ["historia", "porque", "sentimiento", "despues", "eco", "tema", "datos", "cerrada", "solucion", "consejo", "saludo", "despedida", "es_ia", "fuera"];
    orden.forEach(function (k) {
      var n = r.porTipo[k]; if (!n) return;
      var li = document.createElement("li"); var s = document.createElement("span"); s.textContent = NOMBRE_TIPO[k] || k; var b = document.createElement("b"); b.textContent = n;
      li.appendChild(s); li.appendChild(b); el.tipos.appendChild(li);
    });
    if (!el.tipos.children.length) { var li = document.createElement("li"); li.textContent = "Aún no hiciste preguntas."; el.tipos.appendChild(li); }
    var cer = (r.porTipo.cerrada || 0) + (r.porTipo.solucion || 0);
    el.resConsejo.textContent = r.insight === "descubierto" ? "Rosa no faltaba por olvido. Lleva su secreto y sus emociones al mapa de empatía."
      : cer > r.abiertas ? "Hiciste más preguntas cerradas o de soluciones que abiertas: Rosa solo te dio la razón. Pide historias y pregunta «¿por qué?»."
      : "Te faltó repreguntar: después de una historia, pregunta «¿por qué?», «¿cómo te sentiste?» y «¿qué hiciste después?».";
    el.resumen.hidden = false; el.copiar.focus();
  }
  el.terminar.addEventListener("click", abrirResumen);
  el.volver.addEventListener("click", function () { el.resumen.hidden = true; });
  el.copiar.addEventListener("click", function () {
    var txt = dm.texto();
    function listo() { el.copiar.textContent = "¡Copiada!"; setTimeout(function () { el.copiar.textContent = "Copiar la entrevista"; }, 1800); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(listo, copiarViejo); else copiarViejo();
    function copiarViejo() {
      var ta = document.createElement("textarea"); ta.value = txt; ta.setAttribute("readonly", ""); ta.className = "sr"; document.body.appendChild(ta);
      ta.select(); try { document.execCommand("copy"); listo(); } catch (e) { /* nada */ } ta.remove();
    }
  });
  el.reiniciar.addEventListener("click", function () {
    callar(); dm.reiniciar(); latencias = []; cola = [];
    vacio(); gesto("neutra"); pintarChips(); el.retrato.classList.remove("descubierto"); el.celebra.hidden = true;
    if (r3d) try { r3d.reiniciar(); } catch (e) { /* 3D */ }
    consejo("Empieza con una historia: «Cuéntame la última vez que…».");
    el.resumen.hidden = true;
    burbuja("rosa", SALUDO, { rotulo: "Rosa · tranquila" }); gesto("tranquila"); hablar(SALUDO);
  });

  // ------------------------------------------------------------------ arranque
  vacio(); gesto("neutra");
  el.inicio.hidden = false;
  window.Clasificador.cargar("modelo.bin").then(function (m) {
    modelo = m; dm = window.RosaDM.crear({ umbral: m.umbral }); pintarChips();
    document.documentElement.setAttribute("data-listo", "1");
  }, function () {
    avisar("No pude cargar el cerebro de Rosa. Recarga la página.");
  });
  // Rosa 3D: el motor (~190 KB comprimido) y el modelo (3,4 MB) se piden después de pintar la página
  setTimeout(montar3D, 250);

  if (PRUEBA) {
    window.__prueba = {
      oir: function (frase) { ultimoTxt = frase; return preguntar(frase, "voz"); },
      escribir: function (frase) { el.campo.value = frase; el.form.requestSubmit(); },
      estado: function () { return { E: dm.estado, resumen: dm.resumen(), latencias: latencias.slice(), r3d: !!r3d, llamada: llamadaOn }; },
      listo: function () { return !!dm; }
    };
  }
})();
