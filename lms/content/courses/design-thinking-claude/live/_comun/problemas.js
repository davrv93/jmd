/* Lámina «100 problemas para practicar». Pinta window.DT_PROBLEMAS por tema, con búsqueda, uno al azar, solución y MVP
   detrás de un segundo clic y «Usar como mi reto», que guarda el reto en el laboratorio del alumno (window.DT).
   Sin formularios: funciona en el marco LIVE. */
(function () {
  "use strict";
  var raiz = document.getElementById("p100"), D = window.DT_PROBLEMAS; if (!raiz || !D) return;
  var TIPO = { P: "Maqueta de papel", S: "Servicio actuado: tú haces de servicio", C: "Una pantalla que Claude arma", M: "Lo hago yo a mano, como si fuera automático", V: "Video o historieta" };
  var todos = []; D.forEach(function (c, ci) { c.items.forEach(function (it) { todos.push({ n: todos.length + 1, c: ci, f: c.f, p: it[0], u: it[1], h: it[2], s: it[3], t: it[4], m: it[5] }); }); });
  function el(tag, attrs, hijos) {
    var n = document.createElement(tag); for (var k in (attrs || {})) { if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); }
    (hijos || []).forEach(function (h) { if (h) n.appendChild(h); }); return n;
  }
  function plano(s) { return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

  var tema = 0, busca = "";   // tema: -1 = todos
  var entrada = el("input", { id: "p100-busca", type: "search", placeholder: "citas, bodega, tareas, recibos…", autocomplete: "off" });
  var bAzar = el("button", { type: "button", class: "boton sec", text: "Uno al azar" });
  var temas = el("div", { class: "p100-temas", role: "group", "aria-label": "Temas" });
  var cuenta = el("p", { class: "quieto p100-cuenta", role: "status" });
  var lista = el("ol", { class: "p100-lista" });
  var botones = [el("button", { type: "button", text: "Todos" })].concat(D.map(function (c) { return el("button", { type: "button", class: "f-" + c.f }, [el("span", { class: "punto f-" + c.f }), document.createTextNode(c.t)]); }));
  botones.forEach(function (b, i) { b.addEventListener("click", function () { tema = i - 1; busca = ""; entrada.value = ""; pinta(); }); temas.appendChild(b); });
  raiz.textContent = "";
  raiz.appendChild(el("div", { class: "p100-barra" }, [el("div", { class: "campo" }, [el("label", { for: "p100-busca", text: "Buscar un problema" }), entrada]), bAzar]));
  raiz.appendChild(temas); raiz.appendChild(cuenta); raiz.appendChild(lista);

  function usar(x, boton) {
    var DT = window.DT; if (!DT || !DT.S) return;
    var S = DT.S, hmw = "¿Cómo podríamos " + x.h + "?";
    var ocupado = (S.reto && S.reto !== x.p) || (S.hmw && S.hmw !== hmw);
    if (ocupado && boton.getAttribute("data-armado") !== "1") {
      boton.setAttribute("data-armado", "1"); boton.textContent = "Ya tienes un reto escrito. Toca otra vez para cambiarlo";
      setTimeout(function () { boton.removeAttribute("data-armado"); boton.textContent = "Usar como mi reto"; }, 4500); return;
    }
    S.reto = x.p; S.usuario = x.u; S.hmw = hmw;
    if (DT.guardar) DT.guardar();
    boton.removeAttribute("data-armado"); boton.textContent = "Es tu reto"; boton.classList.add("hecho");
    if (DT.avisar) DT.avisar("Listo: guardé el reto, para quién y tu pregunta. Sigue en la estación Elegir.");
  }
  // ---------------------------------------------------------------- el MVP, para verlo y tocarlo
  // Cada tipo de MVP tiene su escena animada, armada con los textos del problema, y un plan de tres pasos.
  var HOY = { P: "Arma la maqueta con papel, cartón o lo que tengas a mano.", S: "Decide qué harás tú en lugar del sistema y a quién se lo ofreces.",
    C: "Pide a Claude una sola pantalla que se pueda tocar. Sin registro ni menús.", M: "Prepara el mensaje o la hoja que enviarás a mano.",
    V: "Dibuja o graba la historia en tres escenas: problema, idea y resultado." };
  var MIRAR = /^(cuenta|mide|anota|pregunta|revisa|mira|compara|registra|pesa|pide que|prueba (si|que)|devu[eé]lveles|cobra)/i;
  function mayus(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function partir(m) {   // «haz X y cuenta Y» → [hacer, mirar]
    var re = /; | y /g, c;
    while ((c = re.exec(m))) {
      var resto = m.slice(c.index + c[0].length);
      if (MIRAR.test(resto)) return [m.slice(0, c.index), mayus(resto)];
    }
    return [m, "Anota qué hizo sin ayuda, dónde dudó y qué preguntó."];
  }
  // Boceto de app para las soluciones que son software: aviso con respuesta, formulario o tablero. Se puede tocar.
  var RE_AVISO = /recordatorio|aviso|mensaje|confirmacion|llamada|envio del/, RE_FORM = /formulario|buzon|pedido|reserva|reclamo|guia de cinco preguntas/;
  var RE_DIGITAL = /digital|compartid|automatic|codigo qr|pdf|pagina|calculadora|mapa del distrito|catalogo|registro de gastos|lista verificada|lista publica/;
  function claseApp(x) { var t = plano(x.s); return RE_AVISO.test(t) ? "aviso" : RE_FORM.test(t) ? "form" : "tablero"; }
  function esSoftware(x) { var t = plano(x.s); return x.t === "C" || x.t === "M" || RE_AVISO.test(t) || RE_FORM.test(t) || RE_DIGITAL.test(t); }
  function salta(n) { if (GS) GS.fromTo(n, { scale: 0.9, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2)" }); }
  function app(x) {
    var k = claseApp(x), cuerpo = [], res = el("p", { class: "tel-res", role: "status", hidden: "" });
    function di(t) { res.textContent = t; res.removeAttribute("hidden"); salta(res); }
    if (k === "aviso") {
      var si = el("button", { type: "button", class: "tel-b", text: "Confirmo" }), no = el("button", { type: "button", class: "tel-b sec", text: "No puedo" });
      si.addEventListener("click", function () { di("Respuesta guardada: confirmó."); }); no.addEventListener("click", function () { di("Respuesta guardada: no puede. Se avisa a quien sigue."); });
      cuerpo = [el("div", { class: "tel-noti" }, [el("small", { text: "Ahora · " + D[x.c].t }), el("b", { text: x.s })]), el("div", { class: "tel-fila" }, [si, no])];
    } else if (k === "form") {
      var i1 = el("input", { type: "text", "aria-label": "Tu nombre", placeholder: "Tu nombre", maxlength: "40" }), i2 = el("input", { type: "text", "aria-label": "Qué necesitas", placeholder: "Qué necesitas", maxlength: "80" });
      var env = el("button", { type: "button", class: "tel-b", text: "Enviar" });
      env.addEventListener("click", function () { di((i1.value.trim() ? i1.value.trim() + ", recibido" : "Recibido") + ". Respuesta en el día."); });
      cuerpo = [el("b", { text: x.s }), i1, i2, env];
    } else {
      var hechos = 0, pie = el("small", { class: "tel-pie", text: "0 de 3 listos" });
      cuerpo = [el("b", { text: x.s })].concat(["Hoy", "Mañana", "Esta semana"].map(function (r) {
        var b = el("button", { type: "button", class: "tel-chip", "aria-pressed": "false", text: "Pendiente" });
        b.addEventListener("click", function () { var on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "Listo" : "Pendiente"; hechos += on ? 1 : -1; pie.textContent = hechos + " de 3 listos"; salta(b); });
        return el("div", { class: "tel-renglon" }, [el("span", { text: r }), b]);
      })).concat([pie]);
    }
    return el("div", { class: "tel tel-" + k }, [el("div", { class: "tel-barra" }, [el("span", { text: "9:41" }), el("span", { text: D[x.c].t })]), el("div", { class: "tel-cuerpo" }, cuerpo.concat([res]))]);
  }
  // GSAP da el movimiento; sin GSAP o con «reducir movimiento» quedan las animaciones de CSS o el estado final.
  var GS = (window.gsap && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) ? window.gsap : null;
  if (GS) raiz.classList.add("con-gsap");
  function animar(caja) {
    if (!GS) return;
    var q = function (sel) { return [].slice.call(caja.querySelectorAll(sel)); };
    GS.killTweensOf(q("*"));
    var tl = GS.timeline({ defaults: { ease: "power3.out", duration: 0.55 } });
    if (q(".hoja").length) tl.from(q(".hoja"), { y: 36, rotation: -9, opacity: 0, duration: 0.7 }).from(q(".hoja i"), { scaleX: 0, transformOrigin: "left center", stagger: 0.16, duration: 0.45 }, "-=.2").from(q(".nota"), { scale: 0, rotation: 24, ease: "back.out(2.2)" }, "-=.1");
    if (q(".burb").length) tl.from(q(".burb.yo"), { x: 48, opacity: 0 }).from(q(".burb.otro"), { x: -48, opacity: 0 }, "+=.35").from(q(".pie"), { opacity: 0, y: 6 }, "+=.2");
    if (q(".nodo").length) {
      tl.from(q(".nodo"), { scale: 0.88, opacity: 0, stagger: 0.28, ease: "back.out(1.5)" }).from(q(".via"), { scaleX: 0, transformOrigin: "left center", duration: 0.4 }, "-=.3");
      var via = q(".via")[0], ficha = q(".ficha")[0];
      if (via && ficha) GS.fromTo(ficha, { x: 0, opacity: 0 }, { keyframes: [{ opacity: 1, duration: 0.25 }, { x: function () { return Math.max(0, via.offsetWidth - 12); }, duration: 1.3, ease: "power2.inOut" }, { opacity: 0, duration: 0.25 }], repeat: -1, repeatDelay: 0.5, delay: 1 });
    }
    if (q(".vin").length) tl.from(q(".vin"), { y: 28, rotation: -4, opacity: 0, stagger: 0.42, ease: "back.out(1.7)" });
    if (q(".tel").length) tl.from(q(".tel"), { y: 44, scale: 0.93, opacity: 0, duration: 0.65, ease: "back.out(1.5)" }, q(".mvp-esc").length > 1 ? "-=.2" : 0).from(q(".tel-cuerpo > *:not([hidden])"), { y: 10, opacity: 0, stagger: 0.09, duration: 0.4 }, "-=.3");
    tl.from(q(".mvp-plan li"), { y: 14, opacity: 0, stagger: 0.16 }, "-=.2");
  }

  function escena(x) {
    var sm = function (t) { return el("small", { text: t }); }, tx = function (t) { return document.createTextNode(t); };
    switch (x.t) {
      case "P": return el("div", { class: "mvp-esc mvp-P" }, [el("div", { class: "hoja" }, [el("b", { text: x.s }), el("i"), el("i"), el("i")]), el("span", { class: "nota", text: "Papel y plumón · 20 min" })]);
      case "C": return el("div", { class: "mvp-esc mvp-C" }, [app(x)]);
      case "M": return el("div", { class: "mvp-esc mvp-M" }, [
        el("p", { class: "burb yo" }, [sm("Tú, a mano"), tx(x.s)]),
        el("p", { class: "burb otro" }, [sm(x.u), el("span", { class: "puntos" }, [el("i"), el("i"), el("i")])]),
        el("p", { class: "pie", text: "Parece automático. Detrás estás tú." })]);
      case "S": return el("div", { class: "mvp-esc mvp-S" }, [
        el("div", { class: "nodo" }, [sm("Quien lo necesita"), tx(x.u)]),
        el("div", { class: "via" }, [el("span", { class: "ficha" })]),
        el("div", { class: "nodo tu" }, [sm("Tú haces de servicio"), tx(x.s)])]);
      default: return el("div", { class: "mvp-esc mvp-V" }, [
        el("div", { class: "vin" }, [sm("1 · El problema"), tx(x.p)]),
        el("div", { class: "vin" }, [sm("2 · La idea"), tx(x.s)]),
        el("div", { class: "vin" }, [sm("3 · Lo que cambia"), tx(mayus(x.h))])]);
    }
  }
  function mvp(x) {
    var partes = partir(x.m), conApp = x.t !== "C" && esSoftware(x);
    function escenas() { return [escena(x), conApp ? el("div", { class: "mvp-esc mvp-app" }, [el("small", { text: "Si fuera una app" }), app(x)]) : null]; }
    var marco = el("div", { class: "mvp-marco" + (conApp ? " doble" : "") }, escenas());
    var otra = el("button", { type: "button", class: "enlace", text: "Ver de nuevo" });
    function paso(t, d) { return el("li", null, [el("b", { text: t }), el("span", { text: d })]); }
    var caja = el("div", { class: "mvp" }, [
      el("div", { class: "mvp-cab" }, [el("b", { text: "MVP para probarla" }), el("span", { class: "mvp-tipo", text: TIPO[x.t] }), otra]),
      marco,
      el("ol", { class: "mvp-plan", "aria-label": "Plan del MVP" }, [paso("Hoy, 20 minutos", HOY[x.t]), paso("Esta semana", partes[0] + "."), paso("Qué mirar", partes[1] + (/[.?]$/.test(partes[1]) ? "" : "."))])]);
    otra.addEventListener("click", function () { if (GS) GS.killTweensOf([].slice.call(marco.querySelectorAll("*"))); marco.textContent = ""; escenas().forEach(function (n) { if (n) marco.appendChild(n); }); animar(caja); });
    caja.animar = function () { animar(caja); };
    return caja;
  }
  // ---------------------------------------------------------------- la flor de cada problema, en una ventana
  // El mismo dibujo de la lámina «de semilla a flor» (flor.css): la idea crece en cinco etapas, del reto a la prueba.
  var PETALO = "M0 0C-15 -16 -13 -46 0 -54C13 -46 15 -16 0 0Z", HOJA = "M0 0C14 -20 40 -20 48 -7C36 7 13 9 0 0Z";
  function svgFlor() {
    var pet = "", den = ""; for (var a = 0; a < 360; a += 45) { pet += '<g transform="rotate(' + a + ')"><path class="fl-petalo" d="' + PETALO + '"/></g>'; den += '<g transform="rotate(' + (a + 22.5) + ')"><path class="fl-petalo dentro" d="' + PETALO + '"/></g>'; }
    return '<svg viewBox="0 0 240 330" role="img" aria-label="Una flor que crece con cada etapa"><path class="fl-tierra" d="M34 306Q120 288 206 306"/><ellipse class="fl-semilla" cx="120" cy="302" rx="7" ry="5"/><g class="fl-cabeza">' +
      '<path class="fl-tallo" pathLength="1" d="M120 300C116 250 128 196 120 108"/>' +
      '<g transform="translate(119 262) scale(-1 1)"><path class="fl-hoja h1" d="' + HOJA + '"/></g><g transform="translate(122 228)"><path class="fl-hoja h2" d="' + HOJA + '"/></g>' +
      '<g transform="translate(123 192) scale(-.85 .85)"><path class="fl-hoja h3" d="' + HOJA + '"/></g><g transform="translate(122 158) scale(.8)"><path class="fl-hoja h4" d="' + HOJA + '"/></g>' +
      '<g transform="translate(120 104)">' + pet + den + '<g><path class="fl-capullo" d="M0 6C-13 -2 -11 -22 0 -32C11 -22 13 -2 0 6Z"/></g><g><circle class="fl-centro" r="12"/></g></g></g></svg>';
  }
  var CRECE = [{ n: "Semilla", t: 0.22, h: 0, c: 0, p: 0, z: 0 }, { n: "Brote", t: 0.5, h: 2, c: 0, p: 0, z: 0 }, { n: "Toma forma", t: 0.85, h: 3, c: 0, p: 0, z: 0 },
    { n: "Concreta", t: 1, h: 4, c: 1, p: 0.3, z: 0 }, { n: "Flor abierta", t: 1, h: 4, c: 0, p: 1, z: 1 }];
  var modal = null;
  function florDe(x) {
    if (!modal) {
      modal = el("dialog", { class: "p100-modal", "aria-labelledby": "p100-modal-t" }); document.body.appendChild(modal);
      modal.addEventListener("click", function (ev) { if (ev.target === modal) modal.close(); });
      modal.addEventListener("close", function () { clearInterval(modal.reloj); });
    }
    clearInterval(modal.reloj); modal.textContent = "";
    var partes = partir(x.m), punto = function (t) { return t + (/[.?»]$/.test(t) ? "" : "."); };
    var etapas = [["Reto", punto(x.p) + " Para: " + punto(x.u)], ["Pregunta", "¿Cómo podríamos " + x.h + "?"], ["Idea", punto(x.s)], ["MVP", punto(partes[0])], ["Prueba", punto(partes[1])]];
    var planta = el("figure", { class: "flor-planta" }); planta.innerHTML = svgFlor();
    var nombre = el("b"), cuentaF = el("span"); planta.appendChild(el("figcaption", null, [nombre, cuentaF]));
    var lis = etapas.map(function (e2) { return el("li", null, [el("b", { text: e2[0] }), el("span", { text: e2[1] })]); });
    var bOtra = el("button", { type: "button", class: "boton sec", text: "Ver crecer de nuevo" }), bCierra = el("button", { type: "button", class: "boton", text: "Cerrar" });
    var flor = el("div", { class: "flor" }, [planta, el("div", { class: "flor-lado" }, [
      el("h2", { id: "p100-modal-t", text: x.p }), el("ol", { class: "p100-etapas" }, lis), el("div", { class: "fila" }, [bOtra, bCierra])])]);
    modal.appendChild(flor);
    function poner(n) {
      var c = CRECE[n - 1], st = flor.style;
      st.setProperty("--tallo", c.t); [1, 2, 3, 4].forEach(function (k) { st.setProperty("--h" + k, c.h >= k ? 1 : 0); });
      st.setProperty("--capullo", c.c); st.setProperty("--petalo", c.p); st.setProperty("--centro", c.z);
      flor.setAttribute("data-paso", n >= 5 ? "13" : String(n));
      lis.forEach(function (li, i) { var antes = li.classList.contains("hecha"); li.classList.toggle("hecha", i < n); if (GS && i === n - 1 && !antes) GS.from(li, { x: 22, duration: 0.5, ease: "back.out(1.6)" }); });
      nombre.textContent = c.n; cuentaF.textContent = "Etapa " + n + " de 5 · " + etapas[n - 1][0];
    }
    function crecer() { clearInterval(modal.reloj); var n = 1; lis.forEach(function (li) { li.classList.remove("hecha"); }); poner(1); modal.reloj = setInterval(function () { n += 1; poner(n); if (n >= 5) clearInterval(modal.reloj); }, 1500); }
    bOtra.addEventListener("click", crecer); bCierra.addEventListener("click", function () { modal.close(); });
    if (modal.showModal) modal.showModal(); else modal.setAttribute("open", "");
    crecer();
  }

  function tarjeta(x) {
    var sol = el("div", { class: "p100-sol", hidden: "" }, [el("dl", null, [el("dt", { text: "Solución" }), el("dd", { text: x.s })]), mvp(x)]);
    var bVer = el("button", { type: "button", class: "enlace", "aria-expanded": "false", text: "Ver la solución y su MVP" });
    bVer.addEventListener("click", function () { var abre = sol.hasAttribute("hidden"); if (abre) { sol.removeAttribute("hidden"); var cm = sol.querySelector(".mvp"); if (cm && cm.animar) cm.animar(); } else sol.setAttribute("hidden", ""); bVer.setAttribute("aria-expanded", String(abre)); bVer.textContent = abre ? "Ocultar la solución" : "Ver la solución y su MVP"; });
    var bFlor = el("button", { type: "button", class: "enlace", text: "Ver crecer la idea" });
    bFlor.addEventListener("click", function () { florDe(x); });
    var bUsar = el("button", { type: "button", class: "boton sec", text: "Usar como mi reto" });
    bUsar.addEventListener("click", function () { usar(x, bUsar); });
    return el("li", null, [el("details", { id: "p100-" + x.n }, [
      el("summary", null, [el("span", { class: "num", text: String(x.n) }), el("span", { text: x.p })]),
      el("div", { class: "p100-dentro" }, [
        el("dl", null, [el("dt", { text: "Para quién" }), el("dd", { text: x.u }), el("dt", { text: "La pregunta" }), el("dd", { text: "¿Cómo podríamos " + x.h + "?" })]),
        el("div", { class: "fila" }, [bVer, bFlor, bUsar]), sol])])]);
  }
  function pinta() {
    var q = plano(busca.trim());
    var ver = todos.filter(function (x) { return q ? plano(x.p + " " + x.u + " " + x.s + " " + x.m + " " + D[x.c].t).indexOf(q) >= 0 : (tema < 0 || x.c === tema); });
    botones.forEach(function (b, i) { b.setAttribute("aria-pressed", String(!q && i - 1 === tema)); });
    lista.textContent = ""; ver.forEach(function (x) { lista.appendChild(tarjeta(x)); });
    if (!ver.length) lista.appendChild(el("li", null, [el("p", { class: "p100-vacio", text: "Ningún problema coincide. Prueba con otra palabra o elige un tema." })]));
    cuenta.textContent = q ? ver.length + (ver.length === 1 ? " problema coincide" : " problemas coinciden") + " con «" + busca.trim() + "»" : tema < 0 ? "Los 100 problemas" : D[tema].t + ": " + ver.length + " problemas de 100";
  }
  entrada.addEventListener("input", function () { busca = entrada.value; pinta(); });
  bAzar.addEventListener("click", function () {
    var x = todos[Math.floor(Math.random() * todos.length)]; tema = x.c; busca = ""; entrada.value = ""; pinta();
    var d = document.getElementById("p100-" + x.n); if (d) { d.open = true; d.scrollIntoView({ block: "center", behavior: "smooth" }); d.querySelector("summary").focus({ preventScroll: true }); }
  });
  pinta();
})();
