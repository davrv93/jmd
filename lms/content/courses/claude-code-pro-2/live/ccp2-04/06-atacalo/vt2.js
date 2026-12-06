/* vt2.js — motor del Visor de Teoría 2 (skill vt2). Una lámina = un paso de la guía, con un solo momento de
   animación (el cursor que hace clic, el comando que se escribe o la ficha que recorre el flujo) repartido en
   2 a 4 pasos cortos que el profesor avanza con «Siguiente», las flechas, la barra espaciadora o los puntos.
   - Sin GSAP: todo queda visible y quieto (el HTML ya trae el estado final) y no se ven los controles.
   - Con «reducir movimiento»: cada paso salta a su estado final, sin tweens.
   - Lo que funciona siempre, con o sin GSAP: ?tema=, copiar al portapapeles y las notas del instructor (N).
   Uso: VT2.escena([function (tl) {…paso 1…}, function (tl) {…paso 2…}],
                   { preparar: fn(), alCambiar: fn(paso), textoFin: "Listo" }) */
(function () {
  "use strict";
  var raiz = document.documentElement, q;
  try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; } }; }
  var tema = q.get("tema");
  if (tema === "dark" || tema === "light") raiz.setAttribute("data-tema", tema);
  var quieto = false;
  try { quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* navegador viejo */ }
  raiz.classList.add("vt-js");

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var VT2 = window.VT2 = { quieto: quieto, $: $, $$: $$ };
  function lista(sel) {
    return [].concat(sel).reduce(function (acc, x) { return acc.concat(typeof x === "string" ? $$(x) : [x]); }, []);
  }
  function uno(x) { return typeof x === "string" ? $(x) : x; }
  function esCampo(t) { return t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); }

  // ---------- Copiar (botón con data-copiar="texto", o vacío para copiar el <code> de al lado) ----------
  function copiarTexto(txt) {
    if (navigator.clipboard && window.isSecureContext !== false) {
      return navigator.clipboard.writeText(txt).catch(function () { return copiarViejo(txt); });
    }
    return copiarViejo(txt);
  }
  function copiarViejo(txt) {
    return new Promise(function (ok, mal) {
      var ta = document.createElement("textarea");
      ta.value = txt; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var bien = false;
      try { bien = document.execCommand("copy"); } catch (e) { bien = false; }
      document.body.removeChild(ta);
      if (bien) ok(); else mal(new Error("sin portapapeles"));
    });
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-copiar]") : null;
    if (!b) return;
    var cod = b.parentNode.querySelector("code");
    var txt = b.getAttribute("data-copiar") || (cod ? cod.textContent.trim() : "");
    if (!txt) return;
    var antes = b.getAttribute("data-texto") || b.textContent;
    b.setAttribute("data-texto", antes);
    copiarTexto(txt).then(function () {
      b.textContent = "Copiado"; b.classList.add("hecho");
    }, function () {
      // Sin permiso de portapapeles: se selecciona el texto para que lo copien con Ctrl/⌘ + C.
      if (cod) { var r = document.createRange(); r.selectNodeContents(cod); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      b.textContent = "Selecciónalo y copia";
    }).then(function () {
      clearTimeout(b._vt); b._vt = setTimeout(function () { b.textContent = antes; b.classList.remove("hecho"); }, 1800);
    });
  });

  // ---------- Notas del instructor: ocultas; se abren con N o con ?notas=1 ----------
  function notas() { return $(".vt-notas"); }
  VT2.notas = function (ver) { var n = notas(); if (n) n.hidden = ver === undefined ? !n.hidden : !ver; };
  document.addEventListener("DOMContentLoaded", function () { if (q.get("notas") === "1") VT2.notas(true); });
  document.addEventListener("keydown", function (e) {
    if (esCampo(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "n" || e.key === "N") VT2.notas();
    else if (e.key === "Escape") VT2.notas(false);
  });

  // ---------- Checklist: casillas guardadas en este navegador (data-guardar="clave") ----------
  document.addEventListener("DOMContentLoaded", function () {
    $$("[data-guardar]").forEach(function (caja) {
      var clave = "vt2:" + caja.getAttribute("data-guardar"), st = {};
      try { st = JSON.parse(localStorage.getItem(clave) || "{}"); } catch (e) { st = {}; }
      var cajas = $$("input[type=checkbox][name]", caja), cuenta = $("[data-cuenta]", caja);
      function contar() {
        if (cuenta) cuenta.textContent = cajas.filter(function (c) { return c.checked; }).length + " de " + cajas.length;
      }
      cajas.forEach(function (c) {
        c.checked = !!st[c.name];
        c.addEventListener("change", function () {
          st[c.name] = c.checked;
          try { localStorage.setItem(clave, JSON.stringify(st)); } catch (e) { /* modo privado */ }
          contar();
        });
      });
      var borrar = $("[data-borrar]", caja);
      // Borrar pide un segundo toque (nada de confirm() nativo): el botón cambia de texto 3 s.
      if (borrar) borrar.addEventListener("click", function () {
        var antes = borrar.getAttribute("data-texto") || borrar.textContent;
        borrar.setAttribute("data-texto", antes);
        if (!borrar.classList.contains("seguro")) {
          borrar.classList.add("seguro"); borrar.textContent = "¿Seguro? Toca otra vez";
          clearTimeout(borrar._vt); borrar._vt = setTimeout(function () { borrar.classList.remove("seguro"); borrar.textContent = antes; }, 3000);
          return;
        }
        clearTimeout(borrar._vt); borrar.classList.remove("seguro"); borrar.textContent = antes;
        st = {}; cajas.forEach(function (c) { c.checked = false; });
        try { localStorage.removeItem(clave); } catch (e) { /* nada */ }
        contar();
      });
      contar();
    });
  });

  // ---------- Geometría: posición de un elemento dentro de su caja, en %, por layout (ignora transforms) ----------
  function offset(el, caja) {
    var x = 0, y = 0, e = el;
    while (e && e !== caja) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
    if (e !== caja) { // la caja no es offsetParent del elemento: se cae a getBoundingClientRect
      var r = el.getBoundingClientRect(), R = caja.getBoundingClientRect();
      return { x: r.left - R.left, y: r.top - R.top, w: r.width, h: r.height };
    }
    return { x: x, y: y, w: el.offsetWidth, h: el.offsetHeight };
  }
  // ancla: [0..1, 0..1] dentro del elemento (por defecto el centro)
  VT2.pos = function (el, caja, ancla) {
    el = uno(el); caja = caja || el.closest(".vt-pantalla");
    var o = offset(el, caja), a = ancla || [.5, .5];
    return { x: (o.x + o.w * a[0]) / caja.clientWidth * 100, y: (o.y + o.h * a[1]) / caja.clientHeight * 100,
      l: o.x / caja.clientWidth * 100, t: o.y / caja.clientHeight * 100, w: o.w / caja.clientWidth * 100, h: o.h / caja.clientHeight * 100 };
  };

  // ---------- Ayudantes de animación (solo se llaman con GSAP) ----------
  // Aparecer: entra con un leve ascenso. fromTo: lo de pasos futuros queda oculto al armar el timeline.
  VT2.aparecer = function (tl, sel, pos, extra) {
    return tl.fromTo(lista(sel), { autoAlpha: 0, y: 8 }, Object.assign({ autoAlpha: 1, y: 0, duration: .45, stagger: .08, ease: "power2.out" }, extra || {}), pos);
  };
  VT2.ocultar = function (tl, sel, pos) { return tl.to(lista(sel), { autoAlpha: 0, duration: .25 }, pos); };
  // Cambia una pieza por otra en el mismo sitio (.vt-capas: el HTML trae visible la «después»).
  VT2.cambiar = function (tl, antes, despues, pos) {
    tl.to(uno(antes), { autoAlpha: 0, duration: .18 }, pos);
    return tl.fromTo(uno(despues), { autoAlpha: 0, scale: .85 }, { autoAlpha: 1, scale: 1, duration: .3, ease: "back.out(2)" }, "<.1");
  };

  // El cursor va al objetivo y hace clic (con una onda). Necesita .vt-cursor y .vt-onda dentro de .vt-pantalla.
  VT2.clic = function (tl, objetivo, o) {
    o = o || {};
    var el = uno(objetivo), caja = el.closest(".vt-pantalla"), cur = $(".vt-cursor", caja), onda = $(".vt-onda", caja);
    var p = VT2.pos(el, caja, o.ancla);
    tl.to(cur, { autoAlpha: 1, duration: .2 }, o.pos);
    tl.to(cur, { left: p.x + "%", top: p.y + "%", duration: o.dur || .75, ease: "power2.inOut" }, "<");
    if (o.clic === false) return tl;
    tl.to(cur, { scale: .8, duration: .09, yoyo: true, repeat: 1, ease: "power1.inOut" });
    if (onda) tl.fromTo(onda, { left: p.x + "%", top: p.y + "%", scale: .2, autoAlpha: .8 },
      { scale: 1.6, autoAlpha: 0, duration: .5, ease: "power2.out", immediateRender: false }, "<");
    return tl;
  };
  VT2.soltarCursor = function (tl, pos) { return tl.to(".vt-cursor", { autoAlpha: 0, duration: .25 }, pos); };

  // Marco de foco que viaja de una pieza a otra (.vt-foco dentro de .vt-pantalla).
  VT2.foco = function (tl, objetivo, pos, margen) {
    var el = uno(objetivo), caja = el.closest(".vt-pantalla"), f = $(".vt-foco", caja), p = VT2.pos(el, caja), m = margen === undefined ? .8 : margen;
    var mx = m, my = m * caja.clientWidth / caja.clientHeight;
    return tl.to(f, { autoAlpha: 1, left: (p.l - mx) + "%", top: (p.t - my) + "%", width: (p.w + 2 * mx) + "%", height: (p.h + 2 * my) + "%", duration: .55, ease: "power3.inOut" }, pos);
  };

  // Escribe un texto carácter por carácter (comandos de la terminal, un precio en el editor).
  VT2.escribir = function (tl, sel, o) {
    o = o || {};
    lista(sel).forEach(function (el, i) {
      var txt = el.getAttribute("data-texto");
      if (txt === null) { txt = el.textContent; el.setAttribute("data-texto", txt); }
      var obj = { n: 0 };
      el.textContent = "";
      tl.to(obj, {
        n: txt.length, duration: o.dur || Math.min(2.4, .2 + txt.length / (o.cps || 30)), ease: "none",
        onUpdate: function () { el.textContent = txt.slice(0, Math.round(obj.n)); },
        onReverseComplete: function () { el.textContent = ""; }
      }, i ? ">+=.1" : o.pos);
    });
    return tl;
  };

  // Flujo: dibuja trazos SVG, les pone punta y mueve una ficha por un camino.
  VT2.trazar = function (tl, sel, vars, pos) {
    lista(sel).forEach(function (el, i) {
      var L = Math.ceil(el.getTotalLength()) + 2;
      var v = Object.assign({ strokeDashoffset: 0, duration: .8, ease: "power2.inOut" }, vars || {});
      tl.fromTo(el, { strokeDasharray: L + " " + L, strokeDashoffset: L }, v, i === 0 ? pos : "<.15");
      if (el._punta) tl.fromTo(el._punta, { autoAlpha: 0 }, { autoAlpha: 1, duration: .15 }, ">-.05");
    });
    return tl;
  };
  VT2.punta = function (path) {
    var L = path.getTotalLength(), a = path.getPointAtLength(L), b = path.getPointAtLength(Math.max(0, L - 6));
    var ang = Math.atan2(a.y - b.y, a.x - b.x) * 180 / Math.PI;
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", "M-9 -6.5 L0 0 L-9 6.5");
    p.setAttribute("class", "vt-punta" + (path.classList.contains("guion") ? " guion" : ""));
    p.setAttribute("transform", "translate(" + a.x + " " + a.y + ") rotate(" + ang + ")");
    path.parentNode.insertBefore(p, path.nextSibling);
    path._punta = p;
    return p;
  };
  // Pone punta a todos los trazos que la pidan (data-punta) aunque no haya GSAP: así la vista quieta se lee.
  document.addEventListener("DOMContentLoaded", function () { $$("path[data-punta]").forEach(VT2.punta); });
  VT2.viajar = function (tl, ficha, path, dur, pos) {
    path = uno(path); ficha = uno(ficha);
    var L = path.getTotalLength(), o = { t: 0 };
    return tl.to(o, {
      t: 1, duration: dur || .9, ease: "power1.inOut",
      onUpdate: function () { var p = path.getPointAtLength(o.t * L); ficha.setAttribute("cx", p.x); ficha.setAttribute("cy", p.y); }
    }, pos);
  };

  VT2.color = function (variable, porDefecto) { return getComputedStyle(raiz).getPropertyValue(variable).trim() || porDefecto; };

  // ---------- La escena ----------
  VT2.escena = function (pasos, opciones) {
    opciones = opciones || {};
    var arrancar = function () {
      if (!window.gsap) return; // sin GSAP: todo visible, sin controles
      raiz.classList.add("vt-anim");
      gsap.defaults({ ease: "power3.out", duration: .6 });
      // Las piezas centradas con translate(-50%, -50%) pasan a xPercent/yPercent: si no, GSAP lee la matriz en
      // píxeles y, al animar «y», pierde el centrado.
      $$(".vt-nodo, .vt-rotulo, .vt-centro").forEach(function (el) { gsap.set(el, { xPercent: -50, yPercent: -50, x: 0, y: 0 }); });
      if (opciones.preparar) opciones.preparar();

      var n = pasos.length, tl = gsap.timeline({ paused: true });
      // Pausa real (tween vacío) antes de cada rótulo: un rótulo con "+=" no alarga el timeline y el paso
      // siguiente asomaría al detenerse (lección aprendida en teoria-animada).
      var pausa = function () { tl.to({}, { duration: .05 }); };
      pasos.forEach(function (armar, i) { if (i) pausa(); tl.addLabel("p" + i); armar(tl); });
      pausa(); tl.addLabel("p" + n);
      VT2.tl = tl; VT2.n = n;

      var items = $$(".vt-pasos li"), puntos = $(".vt-puntos");
      var sig = $("#sig"), ant = $("#ant"), rep = $("#rep"), todo = $("#todo");
      var actual = -1, viaje = null;
      if (items.length !== n && window.console) console.error("VT2: hay " + items.length + " pasos en la lista y " + n + " en VT2.escena");

      items.forEach(function (li, k) {
        li.addEventListener("click", function () { if (li.classList.contains("ya")) ir(k); });
        if (!puntos) return;
        var b = document.createElement("button");
        b.type = "button"; b.className = "vt-punto";
        b.setAttribute("aria-label", "Paso " + (k + 1) + ": " + ((li.querySelector("b") || li).textContent || ""));
        b.addEventListener("click", function () { ir(k); });
        puntos.appendChild(b);
      });

      function marcar() {
        items.forEach(function (li, k) {
          li.classList.toggle("ya", k < actual); li.classList.toggle("ahora", k === actual);
          if (k === actual) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
        });
        $$(".vt-punto").forEach(function (b, k) {
          b.classList.toggle("ya", k < actual);
          if (k === actual) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        });
        if (ant) ant.disabled = actual <= 0;
        if (sig) { sig.disabled = actual >= n - 1; sig.textContent = actual >= n - 1 ? (opciones.textoFin || "Listo") : "Siguiente →"; }
        if (todo) todo.disabled = actual >= n - 1;
        if (opciones.alCambiar) opciones.alCambiar(actual);
      }
      function ir(i, repetir) {
        if (i < 0 || i >= n) return;
        var desde = actual, destino = tl.labels["p" + (i + 1)];
        actual = i;
        if (viaje) viaje.kill();
        if (quieto) tl.seek(destino, false); // false: que corran los onUpdate (texto escrito, ficha del flujo)
        else if (repetir) { tl.seek(tl.labels["p" + i], false); viaje = tl.tweenTo(destino); }
        else if (i === desde + 1) {
          var inicio = tl.labels["p" + i];
          viaje = tl.time() < inicio - .05
            ? gsap.timeline().add(tl.tweenTo(inicio, { duration: Math.min(.5, (inicio - tl.time()) / 4) })).add(tl.tweenFromTo(inicio, destino))
            : tl.tweenTo(destino);
        }
        else viaje = tl.tweenTo(destino, { duration: Math.min(1.2, .3 + Math.abs(destino - tl.time()) / 7), ease: "power2.inOut" });
        marcar();
      }
      VT2.ir = ir;
      VT2.paso = function () { return actual; };

      if (sig) sig.addEventListener("click", function () { ir(actual + 1); });
      if (ant) ant.addEventListener("click", function () { ir(actual - 1); });
      if (rep) rep.addEventListener("click", function () { ir(Math.max(actual, 0), true); });
      if (todo) todo.addEventListener("click", function () { ir(n - 1); });
      document.addEventListener("keydown", function (e) {
        if (esCampo(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.target && e.target.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return; // que el botón haga lo suyo
        if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); ir(actual + 1); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); ir(actual - 1); }
        else if (e.key === "Home") { e.preventDefault(); ir(0, true); }
        else if (e.key === "End") { e.preventDefault(); ir(n - 1); }
      });
      setTimeout(function () { ir(0); }, 300);
    };
    // Las medidas del cursor y del foco se toman del layout: hay que esperar a que la página esté pintada.
    if (document.readyState === "complete") arrancar(); else window.addEventListener("load", arrancar);
  };
})();
