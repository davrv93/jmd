/* Mi reto · Design Thinking con Claude.
   Sin slug: el reto paso a paso, una pregunta por pantalla, con scroll que encaja (scroll-snap), puntos a la derecha,
   barra de progreso y entradas con GSAP. Con slug: la página pública del reto; quien la creó (clave en localStorage
   o en el enlace de edición #k=…) la puede editar. Sin GSAP o con «reducir movimiento», todo se ve quieto. */
(function () {
  "use strict";
  var BASE = location.pathname.replace(/[^/]*$/, "");          // «/mi-reto/»
  var SLUG = location.pathname.slice(BASE.length);              // «david-k7p2» o «»
  var app = document.getElementById("app");
  var QUIETO = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var G = window.gsap && !QUIETO ? window.gsap : null;
  var EASE = "expo.out";
  var CAMPOS = [
    { id: "nombre", label: "¿Cómo te llamas?", corto: "Tu nombre", max: 60, input: true, ph: "Como quieres que te llamemos" },
    { id: "problema", label: "¿Qué problema quieres resolver?", corto: "El problema", max: 400, ph: "Mis clientes piden fiado y después no pagan.",
      ayuda: "Algo que pase en tu trabajo, tu negocio o tu día a día. Una o dos frases bastan.",
      ejemplos: ["Los pacientes faltan a sus citas", "Las reuniones de mi equipo no terminan en nada", "Mis clientes no vuelven después de la primera compra"] },
    { id: "quien", label: "¿A quién le pasa?", corto: "A quién le pasa", max: 200, ph: "A los dueños de bodega de mi barrio.",
      ayuda: "La persona que lo vive: un cliente, un paciente, tu equipo o tú mismo." },
    { id: "vi", label: "Cuéntanos una vez que pasó", corto: "Una vez que pasó", opc: true, max: 600, ph: "El sábado pasado una señora…",
      ayuda: "Como una historia corta: cuándo, dónde y qué pasó." },
    { id: "entrevistar", label: "¿A quién podrías entrevistar para la sesión 2?", corto: "A quién voy a entrevistar", opc: true, max: 160, input: true,
      ph: "Mi vecina Carmen, que tiene una bodega",
      ayuda: "Alguien que viva el problema y con quien puedas hablar antes de la sesión 2, en persona o por WhatsApp." }
  ];
  var ROTULO = { problema: "El problema", quien: "A quién le pasa", vi: "Una vez que pasó", entrevistar: "A quién voy a entrevistar" };
  var ICO_FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
  var ICO_OK = '<svg class="ok-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>';

  function h(tag, at, hijos) {
    var e = document.createElement(tag);
    if (at) for (var k in at) {
      var v = at[k]; if (v == null || v === false) continue;
      if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? "" : v);
    }
    (hijos || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function palabras(texto, clase) {   // título partido en palabras, para que entren una tras otra
    var el = h("span", { class: clase || null, "aria-label": texto });
    texto.split(" ").forEach(function (p, i) { if (i) el.appendChild(document.createTextNode(" ")); el.appendChild(h("span", { class: "pal", "aria-hidden": "true" }, [h("span", { text: p })])); });
    return el;
  }
  var avisoT = 0;
  function avisar(t) { var a = document.getElementById("aviso"); a.textContent = t; a.classList.add("ver"); clearTimeout(avisoT); avisoT = setTimeout(function () { a.classList.remove("ver"); }, 2600); }
  function guardarLocal(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function leerLocal(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function borrarLocal(k) { try { localStorage.removeItem(k); } catch (e) { /* nada */ } }
  function api(metodo, ruta, cuerpo, clave) {
    var op = { method: metodo, headers: {} };
    if (cuerpo) { op.headers["Content-Type"] = "application/json"; op.body = JSON.stringify(cuerpo); }
    if (clave) op.headers["X-Clave"] = clave;
    return fetch(BASE + "api/" + ruta, op).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, estado: r.status, b: b }; }); },
      function () { return { ok: false, estado: 0, b: { error: "Sin conexión. Revisa tu internet y vuelve a intentar." } }; });
  }
  function copiar(texto, msg) {
    var listo = function () { avisar(msg || "Copiado"); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(listo, respaldo); else respaldo();
    function respaldo() { var t = h("textarea", { "aria-hidden": "true" }); t.value = texto; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); listo(); } catch (e) { avisar("Mantén presionado el enlace para copiarlo"); } t.remove(); }
  }
  function sacudir(el) { if (G) G.fromTo(el, { x: 0 }, { keyframes: [{ x: -9 }, { x: 8 }, { x: -6 }, { x: 4 }, { x: 0 }], duration: 0.42, ease: "power1.inOut" }); }
  var urlPublica = function (slug) { return location.origin + BASE + slug; };
  function campoEl(c, valor, grande) {
    var idc = "c-" + c.id;
    var el = h(c.input ? "input" : "textarea", { id: idc, maxlength: c.max, placeholder: c.ph, required: !c.opc, autocomplete: c.id === "nombre" ? "given-name" : "off",
      enterkeyhint: "next", "aria-describedby": c.ayuda ? idc + "-a" : null });
    if (!c.input) el.rows = grande ? 2 : 3;
    el.value = valor || "";
    var cuenta = h("span", { class: "cuenta", "aria-hidden": "true" });
    var pintar = function () { cuenta.textContent = el.value.length > c.max * 0.75 ? el.value.length + " / " + c.max : ""; if (!c.input) { el.style.height = "auto"; el.style.height = el.scrollHeight + 2 + "px"; } };
    el.addEventListener("input", pintar); setTimeout(pintar, 0);
    return { el: el, cuenta: cuenta, idc: idc };
  }

  // ================================================================ portada: el reto paso a paso
  function portada() {
    document.documentElement.classList.add("snap"); document.body.classList.add("modo-pasos");
    var borrador = {}; try { borrador = JSON.parse(leerLocal("mi-reto:borrador") || "{}") || {}; } catch (e) { borrador = {}; }
    var ultimo = leerLocal("mi-reto:ultimo");
    var N = CAMPOS.length, secciones = [], entro = [], els = {}, activo = 0;
    var barra = h("div", { class: "progreso", "aria-hidden": "true" }); document.body.appendChild(barra);
    var dots = h("nav", { class: "dots", "aria-label": "Pasos" }); document.body.appendChild(dots);
    var resumen = h("dl", { class: "resumen" });
    var errFin = h("p", { class: "error", role: "alert", hidden: true });

    function guardarBorrador() { var d = {}; CAMPOS.forEach(function (c) { d[c.id] = els[c.id].value; }); guardarLocal("mi-reto:borrador", JSON.stringify(d)); }
    function ir(n, enfocar) {
      var s = secciones[n]; if (!s) return;
      s.scrollIntoView({ behavior: QUIETO ? "auto" : "smooth", block: "start" });
      if (enfocar) { var f = s.querySelector("input, textarea"); if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, QUIETO ? 0 : 650); }
    }
    function avanzar(i) {   // i = índice del campo
      var c = CAMPOS[i], f = els[c.id], err = secciones[i + 1].querySelector(".error");
      if (!c.opc && !f.value.trim()) { err.textContent = "Escribe algo para seguir. No tiene que estar perfecto."; err.hidden = false; sacudir(f); f.focus(); return; }
      err.hidden = true; ir(i + 2, true);
    }

    // ---- 0 · bienvenida
    var intro = h("section", { class: "paso intro", id: "paso-0", "aria-labelledby": "t-0" }, [
      h("div", { class: "paso-in" }, [
        h("h1", { id: "t-0" }, [palabras("Empecemos por un problema que te importe")]),
        h("p", { class: "lead", "data-a": true, text: "Antes de la sesión 1, escribe lo que tengas. No tiene que estar claro ni bien redactado: en clase lo vamos a mirar con calma." }),
        h("p", { class: "lead", "data-a": true, text: "Son cinco preguntas cortas. Al final recibes tu propio enlace para guardarlo y compartirlo." }),
        ultimo ? h("p", { class: "listo-chico", "data-a": true }, [h("span", { text: "Ya creaste tu reto en este equipo. " }), h("a", { href: BASE + ultimo, text: "Abrir mi reto" })]) : null,
        h("div", { class: "fila", "data-a": true }, [h("button", { type: "button", class: "boton", html: "Empezar " + ICO_FLECHA, onclick: function () { ir(1, true); } })])])]);
    secciones.push(intro);

    // ---- 1..N · una pregunta por pantalla
    CAMPOS.forEach(function (c, i) {
      var x = campoEl(c, borrador[c.id], true); els[c.id] = x.el;
      x.el.addEventListener("input", guardarBorrador);
      x.el.addEventListener("keydown", function (ev) { if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); avanzar(i); } });
      var ultimoCampo = i === N - 1;
      secciones.push(h("section", { class: "paso", id: "paso-" + (i + 1), "aria-labelledby": "t-" + (i + 1) }, [
        h("span", { class: "num", "aria-hidden": "true", text: String(i + 1) }),
        h("div", { class: "paso-in" }, [
          h("p", { class: "cuenta-paso", "data-a": true, text: "Paso " + (i + 1) + " de " + N + (c.opc ? " · si quieres" : "") }),
          h("label", { class: "pregunta", for: x.idc, id: "t-" + (i + 1), "data-a": true, text: c.label }),
          c.ayuda ? h("small", { class: "ayuda", id: x.idc + "-a", "data-a": true, text: c.ayuda }) : null,
          h("div", { class: "campo", "data-a": true }, [x.el, x.cuenta]),
          c.ejemplos ? h("ul", { class: "ejemplos", "aria-label": "Ejemplos", "data-a": true }, c.ejemplos.map(function (e) { return h("li", { text: e }); })) : null,
          h("p", { class: "error", role: "alert", hidden: true }),
          h("div", { class: "fila", "data-a": true }, [
            h("button", { type: "button", class: "boton", html: (ultimoCampo ? "Revisar" : "Siguiente") + " " + ICO_FLECHA, onclick: function () { avanzar(i); } }),
            h("span", { class: "tecla", text: "o presiona Enter ↵" })])])]));
    });

    // ---- N+1 · revisar y crear
    var bCrear = h("button", { type: "button", class: "boton", text: "Crear mi enlace" });
    secciones.push(h("section", { class: "paso", id: "paso-" + (N + 1), "aria-labelledby": "t-fin" }, [
      h("div", { class: "paso-in" }, [
        h("h2", { class: "pregunta", id: "t-fin", "data-a": true, text: "¿Todo bien?" }),
        h("p", { class: "ayuda", "data-a": true, text: "Revisa tus respuestas. Puedes cambiar cualquiera." }),
        h("div", { class: "tarjeta", "data-a": true }, [resumen]),
        h("p", { class: "nota", "data-a": true, text: "Tu página será pública para quien tenga el enlace. No pongas datos privados: teléfonos, DNI ni nombres de pacientes o clientes." }),
        errFin, h("div", { class: "fila", "data-a": true }, [bCrear])])]));

    function pintarResumen() {
      resumen.textContent = "";
      CAMPOS.forEach(function (c, i) {
        var v = els[c.id].value.trim();
        resumen.appendChild(h("div", null, [
          h("dt", null, [h("span", { text: c.corto }), h("button", { type: "button", class: "cambiar", text: "Cambiar", "aria-label": "Cambiar: " + c.corto, onclick: function () { ir(i + 1, true); } })]),
          h("dd", { class: v ? null : "vacio", text: v || (c.opc ? "Sin responder (es opcional)" : "Falta") })]));
      });
    }
    bCrear.addEventListener("click", function () {
      errFin.hidden = true;
      var datos = {}, falta = -1;
      CAMPOS.forEach(function (c, i) { datos[c.id] = els[c.id].value.trim(); if (!c.opc && !datos[c.id] && falta < 0) falta = i; });
      if (falta >= 0) { var err = secciones[falta + 1].querySelector(".error"); err.textContent = "Falta esta respuesta."; err.hidden = false; ir(falta + 1, true); return; }
      bCrear.disabled = true; bCrear.textContent = "Creando…";
      api("POST", "retos", datos).then(function (x) {
        if (!x.ok) { bCrear.disabled = false; bCrear.textContent = "Crear mi enlace"; errFin.textContent = x.b.error || "No se pudo crear. Intenta otra vez."; errFin.hidden = false; sacudir(bCrear); return; }
        guardarLocal("mi-reto:" + x.b.slug, x.b.clave); guardarLocal("mi-reto:ultimo", x.b.slug); borrarLocal("mi-reto:borrador");
        try { sessionStorage.setItem("mi-reto:nuevo", x.b.slug + " " + x.b.clave); } catch (e) { /* sin almacenamiento: igual se ve el enlace */ }
        var destino = BASE + x.b.slug + (leerLocal("mi-reto:" + x.b.slug) ? "" : "#k=" + x.b.clave);
        if (G) G.to(".paso-in", { opacity: 0, y: -30, duration: 0.45, ease: "power2.in", onComplete: function () { location.assign(destino); } }); else location.assign(destino);
      });
    });

    secciones.forEach(function (s) { app.appendChild(s); });
    app.classList.add("pasos");

    // ---- puntos: uno por pantalla; el activo se alarga, los respondidos se ven llenos
    var botones = secciones.map(function (s, i) {
      var t = i === 0 ? "Inicio" : i === N + 1 ? "Revisar y crear" : "Paso " + i + ": " + CAMPOS[i - 1].corto;
      var b = h("button", { type: "button", "aria-label": t, title: t, onclick: function () { ir(i, i > 0 && i <= N); } }, [h("span")]);
      dots.appendChild(b); return b;
    });
    function pintarDots() {
      botones.forEach(function (b, i) {
        if (i === activo) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        b.classList.toggle("hecho", i > 0 && i <= N && !!els[CAMPOS[i - 1].id].value.trim());
      });
      var p = activo / (secciones.length - 1);
      if (G) G.to(barra, { scaleX: p, duration: 0.6, ease: EASE }); else barra.style.transform = "scaleX(" + p + ")";
    }
    CAMPOS.forEach(function (c) { els[c.id].addEventListener("input", pintarDots); });

    // ---- entradas: cada pantalla anima la primera vez que se ve
    if (G) {
      secciones.forEach(function (s) { G.set(s.querySelectorAll("[data-a]"), { opacity: 0, y: 28 }); G.set(s.querySelectorAll(".num"), { opacity: 0, x: 80 }); });
      G.set(intro.querySelectorAll(".pal > span"), { yPercent: 115 });
      G.set(dots.children, { opacity: 0, x: 12 });
    }
    function entrar(i) {
      if (entro[i] || !G) return; entro[i] = true;
      var s = secciones[i], tl = G.timeline({ defaults: { ease: EASE } });
      if (i === 0) tl.to(s.querySelectorAll(".pal > span"), { yPercent: 0, duration: 1.1, stagger: 0.07 }).to(dots.children, { opacity: 1, x: 0, duration: 0.6, stagger: 0.04 }, 0.5);
      tl.to(s.querySelectorAll(".num"), { opacity: 1, x: 0, duration: 1.4 }, 0)
        .to(s.querySelectorAll("[data-a]"), { opacity: 1, y: 0, duration: 0.9, stagger: 0.07 }, i === 0 ? 0.45 : 0.05);
    }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var i = secciones.indexOf(e.target); activo = i;
        if (i === N + 1) pintarResumen();
        entrar(i); pintarDots();
      });
    }, { threshold: 0.55 });
    secciones.forEach(function (s) { io.observe(s); });
    pintarDots();
    // teclado: con la página quieta (sin foco en un campo), flechas y Re Pág/Av Pág cambian de pantalla
    document.addEventListener("keydown", function (ev) {
      if (/^(INPUT|TEXTAREA|BUTTON|A)$/.test((document.activeElement || {}).tagName || "")) return;
      if (ev.key === "ArrowDown" || ev.key === "PageDown") { ev.preventDefault(); ir(Math.min(activo + 1, secciones.length - 1), false); }
      if (ev.key === "ArrowUp" || ev.key === "PageUp") { ev.preventDefault(); ir(Math.max(activo - 1, 0), false); }
    });
    entrar(0);
  }

  // ================================================================ página del reto
  function paginaReto() {
    var m = location.hash.match(/^#k=([0-9a-f]{32})$/);
    if (m) { guardarLocal("mi-reto:" + SLUG, m[1]); history.replaceState(null, "", location.pathname); }
    var clave = leerLocal("mi-reto:" + SLUG) || (m && m[1]);
    var nuevo = null;
    try { var n = sessionStorage.getItem("mi-reto:nuevo"); if (n && n.split(" ")[0] === SLUG) { nuevo = n.split(" ")[1]; sessionStorage.removeItem("mi-reto:nuevo"); } } catch (e) { /* nada */ }
    api("GET", "retos/" + SLUG).then(function (x) {
      app.textContent = "";
      if (!x.ok) {
        app.appendChild(h("div", null, [h("h1", { text: x.estado === 404 ? "Este reto no existe" : "No se pudo abrir" }),
          h("p", { class: "lead", text: x.estado === 404 ? "Revisa que el enlace esté completo." : (x.b.error || "Intenta de nuevo en un momento.") })]));
        app.appendChild(h("p", null, [h("a", { class: "boton", href: BASE, text: "Escribir mi reto" })]));
        return;
      }
      pintar(x.b, clave, nuevo, true);
    });
  }

  function pintar(r, clave, nuevo, animar) {
    app.textContent = "";
    document.title = "El reto de " + r.nombre + " · Design Thinking con Claude";
    var url = urlPublica(r.slug);
    app.appendChild(h("h1", null, [palabras("El reto de " + r.nombre)]));
    if (nuevo) {
      var edicion = url + "#k=" + nuevo;
      app.appendChild(h("section", { class: "listo", "aria-label": "Tu enlace está listo" }, [
        h("h2", { html: ICO_OK + "<span>Listo. Este es tu enlace</span>" }),
        h("p", { text: "Guárdalo: con él vuelves a tu reto y lo compartes con tu grupo. Desde este equipo puedes editarlo cuando quieras." }),
        h("div", { class: "fila" }, [h("button", { type: "button", class: "boton sec", text: "Copiar el enlace para editar desde otro equipo", onclick: function () { copiar(edicion, "Copiado. Ese enlace es solo para ti: no lo compartas."); } })])]));
    }
    var dl = h("dl");
    ["problema", "quien", "vi", "entrevistar"].forEach(function (k) {
      if (!r[k]) return;
      dl.appendChild(h("div", null, [h("dt", { text: ROTULO[k] }), h("dd", { class: k === "problema" ? "grande" : null, text: r[k] })]));
    });
    var tarjeta = h("section", { class: "tarjeta reto", "aria-label": "El reto" }, [dl]);
    if (clave) tarjeta.appendChild(h("div", { class: "fila" }, [h("button", { type: "button", class: "boton sec", text: "Editar", onclick: function () { editar(r, clave); } })]));
    app.appendChild(tarjeta);

    var texto = "Mi reto para el taller de Design Thinking: " + r.problema + " " + url;
    var acciones = [h("button", { type: "button", class: "boton", text: "Copiar", onclick: function () { copiar(url, "Enlace copiado"); } }),
      h("a", { class: "boton sec", href: "https://wa.me/?text=" + encodeURIComponent(texto), target: "_blank", rel: "noopener", text: "Compartir por WhatsApp" })];
    if (navigator.share) acciones.push(h("button", { type: "button", class: "boton sec", text: "Más opciones", onclick: function () { navigator.share({ title: document.title, text: "Mi reto para el taller de Design Thinking", url: url }).catch(function () { }); } }));
    app.appendChild(h("section", { class: "tarjeta", "aria-label": "Compartir" }, [
      h("h2", { text: "Tu enlace" }),
      h("div", { class: "enlace" }, [h("output", { text: url.replace(/^https?:\/\//, "") })]),
      h("div", { class: "fila" }, acciones)]));

    app.appendChild(h("section", { class: "tarjeta pensar", "aria-label": "Para ir pensando" }, [
      h("h2", { text: "Para ir pensando antes de la clase" }),
      h("ol", null, [h("li", { text: "¿Qué siente esa persona cuando le pasa?" }),
        h("li", { text: "¿Qué hace hoy para arreglarlo, aunque sea a medias?" }),
        h("li", { text: "¿Por qué crees que pasa? Anota tu sospecha: en clase la vamos a poner a prueba." })]),
      h("p", { class: "nota", text: "No hace falta que escribas las respuestas. Llévalas en la cabeza a la sesión 1." })]));
    if (!clave) app.appendChild(h("p", { class: "pie" }, ["¿Tú también estás en el taller? ", h("a", { href: BASE, text: "Escribe tu reto" })]));

    if (G && animar) {
      var tl = G.timeline({ defaults: { ease: EASE } });
      tl.from(app.querySelectorAll("h1 .pal > span"), { yPercent: 115, duration: 1.1, stagger: 0.07 })
        .from(Array.prototype.slice.call(app.children, 1), { opacity: 0, y: 32, duration: 0.9, stagger: 0.1 }, 0.35);
      var ok = app.querySelector(".ok-ico");
      if (ok) {
        var trazos = ok.querySelectorAll("circle, path");
        trazos.forEach(function (t) { var L = t.getTotalLength(); G.set(t, { strokeDasharray: L, strokeDashoffset: L }); });
        tl.to(trazos, { strokeDashoffset: 0, duration: 0.8, stagger: 0.25, ease: "power2.out" }, 0.6);
      }
    }
  }

  function editar(r, clave) {
    app.textContent = "";
    app.appendChild(h("h1", { text: "Editar mi reto" }));
    var err = h("p", { class: "error", role: "alert", hidden: true }), els = {};
    var hijos = CAMPOS.map(function (c) {
      var x = campoEl(c, r[c.id], false); els[c.id] = x.el;
      return h("div", { class: "campo" }, [h("label", { for: x.idc }, [c.corto, c.opc ? h("span", { class: "opc", text: " · si quieres" }) : null]),
        c.ayuda ? h("small", { id: x.idc + "-a", text: c.ayuda }) : null, x.el, x.cuenta]);
    });
    var bGuardar = h("button", { type: "button", class: "boton", text: "Guardar cambios" });
    bGuardar.addEventListener("click", function () {
      err.hidden = true;
      var datos = {}, falta = null;
      CAMPOS.forEach(function (c) { datos[c.id] = els[c.id].value.trim(); if (!c.opc && !datos[c.id] && !falta) falta = c; });
      if (falta) { err.textContent = "Falta «" + falta.corto + "»."; err.hidden = false; els[falta.id].focus(); sacudir(els[falta.id]); return; }
      bGuardar.disabled = true;
      api("PUT", "retos/" + r.slug, datos, clave).then(function (x) {
        bGuardar.disabled = false;
        if (!x.ok) { err.textContent = x.b.error || "No se pudo guardar."; err.hidden = false; return; }
        avisar("Guardado"); pintar(x.b, clave, null, false); window.scrollTo(0, 0);
      });
    });
    app.appendChild(h("section", { class: "tarjeta", "aria-label": "Editar tu reto" }, hijos.concat([
      h("p", { class: "nota", text: "Tu página es pública para quien tenga el enlace. No pongas datos privados." }), err,
      h("div", { class: "fila" }, [bGuardar, h("button", { type: "button", class: "boton sec", text: "Cancelar", onclick: function () { pintar(r, clave, null, false); } })])])));
    if (G) G.from(app.children, { opacity: 0, y: 20, duration: 0.6, stagger: 0.06, ease: EASE });
    els.problema.focus();
  }

  if (SLUG) paginaReto(); else portada();
})();
