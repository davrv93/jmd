/* Simulador DTPC® · Design Thinking con Claude (sesión 3, escena 06-simulador-dtpc).

   Dos modos sobre el banco de dtpc-banco.js (preguntas de práctica, no oficiales):
   - Práctica: 10 preguntas en 15 minutos (el ritmo del examen), para la clase.
   - Examen: 40 preguntas en 60 minutos, se aprueba con 32 (80 %), como el DTPC® de CertiProf.
   Cada intento sortea preguntas por módulo (DTPC_REPARTO) y baraja las opciones. Una pregunta por pantalla, con
   marcar para revisar, mapa de preguntas y teclado (1-4 o A-D para responder, flechas para moverse).
   El intento en curso vive en localStorage («dtpc-sim-v1»): recargar no lo pierde y el reloj sigue corriendo.
   Al entregar: puntaje, aprobado o no, aciertos por módulo, repaso con el porqué y la galería del grupo.
   El resultado entra en la ficha del laboratorio (S.quiz) y como evidencia de la escena.
   Sin <form>: el iframe del LIVE no tiene allow-forms. Sin diálogos nativos: la confirmación es parte de la página. */
(function () {
  "use strict";
  var raiz = document.getElementById("sim");
  var BANCO = window.DTPC_BANCO || [], MOD = window.DTPC_MODULOS || {}, REPARTO = window.DTPC_REPARTO || {};
  if (!raiz || !BANCO.length) return;
  var DT = window.DT || { S: {}, avisar: function () { }, guardar: function () { }, evidencia: function () { } };
  var CLAVE = "dtpc-sim-v1", APRUEBA = 0.8;
  var MODOS = {
    practica: { nombre: "Práctica", n: 10, seg: 15 * 60, sub: "10 preguntas · 15 minutos" },
    examen: { nombre: "Examen completo", n: 40, seg: 60 * 60, sub: "40 preguntas · 60 minutos · se aprueba con 32" }
  };
  var LETRAS = "ABCD";

  function h(tag, a, hijos) {
    var el = document.createElement(tag);
    if (a) for (var k in a) {
      if (a[k] == null || a[k] === false) continue;
      if (k === "text") el.textContent = a[k];
      else if (k === "class") el.className = a[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), a[k]);
      else el.setAttribute(k, a[k] === true ? "" : a[k]);
    }
    (hijos || []).forEach(function (x) { if (x != null) el.appendChild(typeof x === "string" ? document.createTextNode(x) : x); });
    return el;
  }
  var TRAZO = { sig: "M5 12h13M13 6l6 6-6 6", ant: "M19 12H6M11 6l-6 6 6 6", marca: "M7 4h10v16l-5-3.6L7 20z" };
  function ico(k) {
    var ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"), t = document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); t.setAttribute("d", TRAZO[k]); s.appendChild(t); return s;
  }
  function barajar(arr) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function leer() { try { return JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (e) { return null; } }
  function escribir(x) { try { if (x) localStorage.setItem(CLAVE, JSON.stringify(x)); else localStorage.removeItem(CLAVE); } catch (e) { /* sin guardar */ } }
  function mmss(s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60), r = s % 60; return m + ":" + (r < 10 ? "0" : "") + r; }
  function pct(b, t) { return Math.round(100 * b / Math.max(1, t)); }

  // ---------------------------------------------------------------- sorteo
  function sortear(modo) {
    var rep = REPARTO[modo] || {}, porMod = {}, elegidas = [];
    BANCO.forEach(function (p, i) { (porMod[p.m] = porMod[p.m] || []).push(i); });
    Object.keys(rep).forEach(function (m) { elegidas = elegidas.concat(barajar(porMod[m] || []).slice(0, rep[m])); });
    var faltan = MODOS[modo].n - elegidas.length; // por si el reparto no cuadra con el banco
    if (faltan > 0) elegidas = elegidas.concat(barajar(BANCO.map(function (_, i) { return i; }).filter(function (i) { return elegidas.indexOf(i) < 0; })).slice(0, faltan));
    return barajar(elegidas.slice(0, MODOS[modo].n)).map(function (i) { return { i: i, orden: barajar([0, 1, 2, 3]), r: null, marca: false }; });
  }

  // ---------------------------------------------------------------- estado
  var A = leer(); // intento en curso o entregado: { modo, inicio, fin, preguntas[], actual, entregado, bien }
  if (A && (!A.preguntas || !MODOS[A.modo] || A.preguntas.some(function (p) { return !BANCO[p.i]; }))) A = null;
  var tic = 0;

  function empezar(modo) {
    var ahora = Date.now();
    A = { modo: modo, inicio: ahora, fin: ahora + MODOS[modo].seg * 1000, preguntas: sortear(modo), actual: 0, entregado: false };
    escribir(A); pintar();
  }
  function restantes() { return (A.fin - Date.now()) / 1000; }

  function entregar(porTiempo) {
    if (!A || A.entregado) return;
    clearInterval(tic); tic = 0;
    var bien = 0;
    A.preguntas.forEach(function (p) { if (p.r != null && p.orden[p.r] === BANCO[p.i].ok) bien++; });
    A.entregado = true; A.bien = bien; A.usado = Math.min(MODOS[A.modo].seg, Math.round((Date.now() - A.inicio) / 1000)); A.porTiempo = !!porTiempo;
    escribir(A);
    var total = A.preguntas.length, p100 = pct(bien, total);
    var S = DT.S, linea = MODOS[A.modo].nombre + " DTPC®: " + bien + " de " + total + " (" + p100 + " %)";
    S.quiz = bien + " de " + total + " (" + p100 + " %)";
    S.dtpc_intentos = (Array.isArray(S.dtpc_intentos) ? S.dtpc_intentos : []).concat([{ modo: A.modo, bien: bien, total: total, t: Date.now() }]).slice(-10);
    S.dtpc_puntaje = linea + (p100 >= APRUEBA * 100 ? " · aprobaría" : "");
    if (DT.guardar) DT.guardar();
    if (DT.evidencia) DT.evidencia("Simulador " + linea);
    if (porTiempo && DT.avisar) DT.avisar("Se acabó el tiempo: se entregó lo que respondiste.");
    pintar();
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- pantallas
  function pintar() {
    clearInterval(tic); tic = 0;
    raiz.textContent = "";
    var muro = document.getElementById("sim-grupo");
    if (muro) muro.hidden = !(A && A.entregado);
    document.body.setAttribute("data-sim", !A ? "portada" : A.entregado ? "resultado" : "curso");
    if (!A) return portada();
    if (A.entregado) return resultado();
    if (restantes() <= 0) return entregar(true);
    examen();
  }

  function portada() {
    var hist = Array.isArray(DT.S.dtpc_intentos) ? DT.S.dtpc_intentos.slice(-3).reverse() : [];
    raiz.appendChild(h("div", { class: "sim-modos" }, Object.keys(MODOS).map(function (k) {
      var m = MODOS[k];
      return h("button", { type: "button", class: "sim-modo" + (k === "practica" ? " fuerte" : ""), onclick: function () { empezar(k); } }, [
        h("b", { text: m.nombre }), h("span", { text: m.sub }),
        h("span", { class: "sim-ir" }, [k === "practica" ? "Empezar la práctica" : "Empezar el examen", ico("sig")])
      ]);
    })));
    raiz.appendChild(h("ul", { class: "sim-reglas" }, [
      h("li", { text: "Una pregunta por pantalla. Puedes volver atrás y cambiar tu respuesta hasta entregar." }),
      h("li", { text: "Marca para revisar las que te dejen dudas y vuelve a ellas desde el mapa de preguntas." }),
      h("li", { text: "El reloj sigue aunque recargues la página. Al llegar a cero se entrega solo." }),
      h("li", { text: "Teclado: 1 a 4 (o A a D) para responder; flechas izquierda y derecha para cambiar de pregunta." })
    ]));
    if (hist.length) raiz.appendChild(h("p", { class: "quieto" }, ["Tus últimos intentos: " + hist.map(function (x) {
      return (x.modo === "examen" ? "examen " : "práctica ") + x.bien + "/" + x.total;
    }).join(" · ") + "."]));
  }

  function examen() {
    var N = A.preguntas.length, p = A.preguntas[A.actual], q = BANCO[p.i];
    var resp = A.preguntas.filter(function (x) { return x.r != null; }).length;
    var reloj = h("span", { class: "sim-reloj", role: "timer", "aria-label": "Tiempo restante" });
    raiz.appendChild(h("div", { class: "sim-cab" }, [
      h("div", { class: "sim-top" }, [
        h("span", { class: "sim-cuenta" }, [h("b", { text: "Pregunta " + (A.actual + 1) }), " de " + N]),
        h("span", { class: "sim-tema", text: MOD[q.m] || "" }), reloj
      ]),
      h("div", { class: "sim-barra", role: "progressbar", "aria-label": "Preguntas respondidas", "aria-valuemin": "0", "aria-valuemax": String(N), "aria-valuenow": String(resp) }, [h("i", { style: "width:" + pct(resp, N) + "%" })])
    ]));
    function tiempo() {
      var r = restantes(); reloj.textContent = mmss(r);
      reloj.classList.toggle("poco", r <= 60 || r <= MODOS[A.modo].seg * 0.1);
      if (r <= 0) entregar(true);
    }
    tiempo(); tic = setInterval(tiempo, 1000);

    var opciones = h("div", { class: "sim-ops", role: "radiogroup", "aria-labelledby": "sim-enun" });
    p.orden.forEach(function (oi, pos) {
      var el = h("button", { type: "button", role: "radio", class: "sim-op", "aria-checked": String(p.r === pos), onclick: function () { responder(pos); } }, [
        h("span", { class: "sim-letra", text: LETRAS[pos] }), h("span", { text: q.o[oi] })
      ]);
      opciones.appendChild(el);
    });
    raiz.appendChild(h("section", { class: "sim-preg" }, [
      h("h2", { id: "sim-enun", class: "sim-enun", tabindex: "-1", text: q.q }),
      opciones
    ]));

    raiz.appendChild(h("div", { class: "fila sim-nav" }, [
      h("button", { type: "button", class: "boton sec", disabled: A.actual === 0 || null, onclick: function () { ir(A.actual - 1); } }, [ico("ant"), "Anterior"]),
      h("button", { type: "button", class: "boton texto sim-marcar" + (p.marca ? " activo" : ""), "aria-pressed": String(p.marca), onclick: function () { p.marca = !p.marca; escribir(A); pintar(); var m = raiz.querySelector(".sim-marcar"); if (m) m.focus(); } }, [ico("marca"), p.marca ? "Marcada para revisar" : "Marcar para revisar"]),
      A.actual < N - 1
        ? h("button", { type: "button", class: "boton", onclick: function () { ir(A.actual + 1); } }, ["Siguiente", ico("sig")])
        : h("button", { type: "button", class: "boton", onclick: pedirEntrega }, ["Entregar"])
    ]));

    var mapa = h("div", { class: "sim-mapa", role: "list", "aria-label": "Mapa de preguntas" });
    A.preguntas.forEach(function (x, n) {
      mapa.appendChild(h("button", {
        type: "button", role: "listitem", class: "sim-n" + (x.r != null ? " hecha" : "") + (x.marca ? " marca" : "") + (n === A.actual ? " aqui" : ""),
        "aria-label": "Pregunta " + (n + 1) + (x.r != null ? ", respondida" : ", sin responder") + (x.marca ? ", marcada" : ""),
        "aria-current": n === A.actual ? "step" : null, onclick: function () { ir(n); }
      }, [String(n + 1)]));
    });
    raiz.appendChild(h("details", { class: "sim-detalle", open: N <= 10 || null }, [
      h("summary", {}, ["Mapa de preguntas", h("span", { class: "sim-hechas", text: resp + " de " + N + (resp === 1 ? " respondida" : " respondidas") })]), mapa,
      h("p", { class: "quieto" }, [h("span", { class: "sim-n hecha muestra", "aria-hidden": "true" }, [" "]), " respondida  ", h("span", { class: "sim-n marca muestra", "aria-hidden": "true" }, [" "]), " marcada"])
    ]));
    var confirma = h("div", { class: "sim-confirma", id: "sim-confirma", hidden: true });
    raiz.appendChild(confirma);
    raiz.appendChild(h("div", { class: "fila sim-salidas" }, [
      A.actual < N - 1 ? h("button", { type: "button", class: "boton texto", onclick: pedirEntrega }, ["Entregar ahora"]) : null,
      h("button", { type: "button", class: "boton texto", onclick: pedirAbandono }, ["Salir sin entregar"])]));
  }

  function responder(pos) { A.preguntas[A.actual].r = pos; escribir(A); pintar(); var b = raiz.querySelectorAll(".sim-op")[pos]; if (b) b.focus(); }
  function ir(n) {
    if (n < 0 || n >= A.preguntas.length) return;
    A.actual = n; escribir(A); pintar();
    var t = document.getElementById("sim-enun"); if (t) t.focus({ preventScroll: true });
  }
  function confirmar(texto, si, siTxt) {
    var c = document.getElementById("sim-confirma"); if (!c) return;
    c.textContent = ""; c.hidden = false;
    c.appendChild(h("p", { text: texto }));
    c.appendChild(h("div", { class: "fila" }, [
      h("button", { type: "button", class: "boton", onclick: si }, [siTxt]),
      h("button", { type: "button", class: "boton sec", onclick: function () { c.hidden = true; } }, ["Seguir respondiendo"])
    ]));
    c.scrollIntoView({ block: "nearest" }); c.querySelector(".boton").focus();
  }
  function pedirEntrega() {
    var sin = A.preguntas.filter(function (x) { return x.r == null; }).length, marc = A.preguntas.filter(function (x) { return x.marca; }).length;
    var t = sin ? "Te faltan " + sin + (sin === 1 ? " pregunta" : " preguntas") + " sin responder: cuentan como incorrectas." : "Respondiste todas.";
    if (marc) t += " Tienes " + marc + (marc === 1 ? " marcada" : " marcadas") + " para revisar.";
    confirmar(t + " ¿Entregas?", function () { entregar(false); }, "Entregar");
  }
  function pedirAbandono() { confirmar("Se pierde este intento y no cuenta en tu ficha.", function () { A = null; escribir(null); pintar(); }, "Salir sin entregar"); }

  function resultado() {
    var N = A.preguntas.length, b = A.bien, p100 = pct(b, N), ok = p100 >= APRUEBA * 100, meta = Math.ceil(N * APRUEBA);
    raiz.appendChild(h("section", { class: "sim-res" + (ok ? " ok" : "") }, [
      h("div", { class: "sim-puntaje" }, [h("b", { text: String(b) }), h("span", { text: "de " + N })]),
      h("div", {}, [
        h("h2", { class: "h3", text: ok ? "Aprobarías: " + p100 + " %." : p100 + " %: el examen pide 80 %." }),
        h("p", { class: "quieto", text: (ok ? "Pasaste la meta de " + meta + " de " + N + ". " : "Te faltaron " + (meta - b) + " para llegar a " + meta + " de " + N + ". ") +
          "Usaste " + mmss(A.usado || 0) + " de " + mmss(MODOS[A.modo].seg) + (A.porTiempo ? " (se entregó al acabar el tiempo)." : ".") })
      ])
    ]));

    var porMod = {};
    A.preguntas.forEach(function (p) {
      var m = BANCO[p.i].m, x = porMod[m] = porMod[m] || { b: 0, t: 0 };
      x.t++; if (p.r != null && p.orden[p.r] === BANCO[p.i].ok) x.b++;
    });
    var tabla = h("div", { class: "sim-mods" });
    Object.keys(MOD).forEach(function (m) {
      var x = porMod[m]; if (!x) return;
      var v = pct(x.b, x.t);
      tabla.appendChild(h("div", { class: "sim-modfila" + (v < 80 ? " flojo" : "") }, [
        h("span", { text: MOD[m] }), h("span", { class: "sim-mini", "aria-hidden": "true" }, [h("i", { style: "width:" + v + "%" })]), h("b", { text: x.b + "/" + x.t })
      ]));
    });
    raiz.appendChild(h("section", { class: "tarjeta" }, [h("h2", { class: "h3", text: "Por módulo del temario" }), tabla,
      h("p", { class: "quieto", text: "Repasa primero los módulos por debajo de 80 %." })]));

    var lista = h("ol", { class: "sim-repaso" }), soloMal = true;
    function pintarLista() {
      lista.textContent = "";
      A.preguntas.forEach(function (p, n) {
        var q = BANCO[p.i], bien = p.r != null && p.orden[p.r] === q.ok;
        if (soloMal && bien) return;
        var ops = h("ul", { class: "sim-rev-ops" });
        p.orden.forEach(function (oi, pos) {
          var cls = oi === q.ok ? "bien" : (p.r === pos ? "mal" : "");
          ops.appendChild(h("li", { class: cls }, [h("span", { class: "sim-letra", text: LETRAS[pos] }), h("span", { text: q.o[oi] }),
            oi === q.ok ? h("em", { text: "correcta" }) : (p.r === pos ? h("em", { text: "tu respuesta" }) : null)]));
        });
        lista.appendChild(h("li", { class: bien ? "bien" : "mal", value: String(n + 1) }, [
          h("b", { text: q.q }), ops, h("p", { class: "porque", text: q.p }),
          h("p", { class: "sim-de", text: (p.r == null ? "Sin responder · " : "") + "Módulo: " + MOD[q.m] })
        ]));
      });
      if (!lista.children.length) lista.appendChild(h("li", { class: "bien" }, [h("b", { text: "Ninguna incorrecta." })]));
    }
    pintarLista();
    var alternar = h("button", { type: "button", class: "boton texto", onclick: function () { soloMal = !soloMal; alternar.textContent = soloMal ? "Ver todas" : "Ver solo las incorrectas"; pintarLista(); } }, ["Ver todas"]);
    raiz.appendChild(h("section", { class: "sim-rev" }, [
      h("div", { class: "fila sim-rev-cab" }, [h("h2", { class: "h3", text: N - b ? "Las que fallaste, con el porqué" : "Repaso" }), alternar]), lista
    ]));

    raiz.appendChild(h("div", { class: "fila" }, [
      h("button", { type: "button", class: "boton", onclick: function () { empezar(A.modo); } }, ["Otro intento con otras preguntas"]),
      h("button", { type: "button", class: "boton sec", onclick: function () { empezar(A.modo === "examen" ? "practica" : "examen"); } }, [A.modo === "examen" ? "Hacer una práctica de 10" : "Hacer el examen completo de 40"]),
      h("button", { type: "button", class: "boton texto", onclick: function () { A = null; escribir(null); pintar(); } }, ["Volver al inicio"])
    ]));
  }

  // ---------------------------------------------------------------- teclado
  document.addEventListener("keydown", function (ev) {
    if (!A || A.entregado || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var t = ev.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    var k = ev.key.toUpperCase(), pos = "1234".indexOf(k); if (pos < 0) pos = LETRAS.indexOf(k);
    if (pos >= 0 && k.length === 1) { ev.preventDefault(); responder(pos); return; }
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      var ops = Array.prototype.slice.call(raiz.querySelectorAll(".sim-op")), en = ops.indexOf(document.activeElement);
      if (ops.length) { ev.preventDefault(); ops[(en + (ev.key === "ArrowDown" ? 1 : ops.length - 1) + (en < 0 && ev.key === "ArrowUp" ? 1 : 0)) % ops.length].focus(); }
      return;
    }
    if (ev.key === "ArrowRight") { ev.preventDefault(); ir(A.actual + 1); }
    else if (ev.key === "ArrowLeft") { ev.preventDefault(); ir(A.actual - 1); }
  });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && A && !A.entregado) pintar(); });

  pintar();
})();
