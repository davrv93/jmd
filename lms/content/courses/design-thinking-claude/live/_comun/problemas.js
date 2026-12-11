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
  function escena(x) {
    var sm = function (t) { return el("small", { text: t }); }, tx = function (t) { return document.createTextNode(t); };
    switch (x.t) {
      case "P": return el("div", { class: "mvp-esc mvp-P" }, [el("div", { class: "hoja" }, [el("b", { text: x.s }), el("i"), el("i"), el("i")]), el("span", { class: "nota", text: "Papel y plumón · 20 min" })]);
      case "C":
        var ok = el("span", { class: "cel-ok", hidden: "", text: "Así se siente usarlo. Ahora dáselo a otra persona." });
        var b = el("button", { type: "button", class: "cel-b", text: "Tocar para probar" });
        b.addEventListener("click", function () { ok.removeAttribute("hidden"); b.textContent = "Probado"; b.classList.add("hecho"); });
        return el("div", { class: "mvp-esc mvp-C" }, [el("div", { class: "cel" }, [el("span", { class: "cel-t", text: D[x.c].t }), el("b", { text: x.s }), el("i"), el("i"), b, ok])]);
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
    var partes = partir(x.m), marco = el("div", { class: "mvp-marco" }, [escena(x)]);
    var otra = el("button", { type: "button", class: "enlace", text: "Ver de nuevo" });
    otra.addEventListener("click", function () { marco.textContent = ""; marco.appendChild(escena(x)); });
    function paso(t, d) { return el("li", null, [el("b", { text: t }), el("span", { text: d })]); }
    return el("div", { class: "mvp" }, [
      el("div", { class: "mvp-cab" }, [el("b", { text: "MVP para probarla" }), el("span", { class: "mvp-tipo", text: TIPO[x.t] }), otra]),
      marco,
      el("ol", { class: "mvp-plan", "aria-label": "Plan del MVP" }, [paso("Hoy, 20 minutos", HOY[x.t]), paso("Esta semana", partes[0] + "."), paso("Qué mirar", partes[1] + (/[.?]$/.test(partes[1]) ? "" : "."))])]);
  }
  function tarjeta(x) {
    var sol = el("div", { class: "p100-sol", hidden: "" }, [el("dl", null, [el("dt", { text: "Solución" }), el("dd", { text: x.s })]), mvp(x)]);
    var bVer = el("button", { type: "button", class: "enlace", "aria-expanded": "false", text: "Ver la solución y su MVP" });
    bVer.addEventListener("click", function () { var abre = sol.hasAttribute("hidden"); if (abre) sol.removeAttribute("hidden"); else sol.setAttribute("hidden", ""); bVer.setAttribute("aria-expanded", String(abre)); bVer.textContent = abre ? "Ocultar la solución" : "Ver la solución y su MVP"; });
    var bUsar = el("button", { type: "button", class: "boton sec", text: "Usar como mi reto" });
    bUsar.addEventListener("click", function () { usar(x, bUsar); });
    return el("li", null, [el("details", { id: "p100-" + x.n }, [
      el("summary", null, [el("span", { class: "num", text: String(x.n) }), el("span", { text: x.p })]),
      el("div", { class: "p100-dentro" }, [
        el("dl", null, [el("dt", { text: "Para quién" }), el("dd", { text: x.u }), el("dt", { text: "La pregunta" }), el("dd", { text: "¿Cómo podríamos " + x.h + "?" })]),
        el("div", { class: "fila" }, [bVer, bUsar]), sol])])]);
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
