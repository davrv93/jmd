/* cli.js — utilidades de las escenas de práctica del curso «Claude CLI» (bienvenida, demo, laboratorio, cierre).
   Script clásico, sin módulos ni dependencias. Va al final del body:  <script src="../../comun/cli.js"></script>

   Qué hace al cargar:
   - ?tema=dark|light fija el tema (igual que teoria.js) y marca <html class="cli-js">.
   - Pone un botón «Copiar» en cada <pre class="cmd">. Copia el texto sin los prompts (<span class="p">)
     ni los comentarios marcados con <span class="c" data-nocopiar>. Si el pre trae data-copiar, copia eso.
   - Convierte cada [data-pasos] en un recorrido: un botón por cada .paso (usa su data-titulo), «Anterior»,
     «Siguiente» y «Ver todo». Recuerda el paso abierto.
   - Guarda en localStorage todo control con data-guardar="clave" (casillas, textos y áreas de texto).
   - Lleva la cuenta de cada lista .check[data-progreso="#id"].
   - Arranca los relojes [data-reloj="segundos"] con sus botones [data-reloj-accion].
   - Corrige los cuestionarios .quiz (cada fieldset con data-ok="valor correcto").
   Nada de diálogos nativos ni <form>: los avisos van en un elemento role="status".

   Expone window.CLI = { copiar, descargar, zip, aviso, guardado, leer } para el código propio de cada escena. */
(function () {
  "use strict";
  var raiz = document.documentElement;
  try {
    var tema = new URLSearchParams(location.search).get("tema");
    if (tema === "dark" || tema === "light") raiz.setAttribute("data-tema", tema);
  } catch (e) { /* sin parámetros */ }
  raiz.classList.add("cli-js");

  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var PREFIJO = "cli:" + location.pathname.replace(/\/html\/?$/, "") + ":";

  /* ---------- almacenamiento (puede fallar en modo privado o con el iframe sin same-origin) ---------- */
  function leer(clave, porDefecto) {
    try { var v = localStorage.getItem(PREFIJO + clave); return v == null ? porDefecto : JSON.parse(v); }
    catch (e) { return porDefecto; }
  }
  function guardado(clave, valor) {
    try { localStorage.setItem(PREFIJO + clave, JSON.stringify(valor)); } catch (e) { /* sin almacenamiento */ }
  }

  /* ---------- portapapeles: el iframe del LIVE va con sandbox, por eso hay tres intentos ---------- */
  async function copiar(texto) {
    texto = String(texto == null ? "" : texto);
    try { await navigator.clipboard.writeText(texto); return true; } catch (e) { /* siguiente */ }
    try { await window.parent.navigator.clipboard.writeText(texto); return true; } catch (e) { /* siguiente */ }
    try {
      var a = document.createElement("textarea");
      a.value = texto;
      a.setAttribute("readonly", "");
      a.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.appendChild(a);
      a.select();
      var ok = document.execCommand("copy");
      a.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  function textoDe(pre) {
    if (pre.hasAttribute("data-copiar")) return pre.getAttribute("data-copiar");
    var clon = pre.cloneNode(true);
    $$(".p, .cp-btn, [data-nocopiar]", clon).forEach(function (n) { n.remove(); });
    var lineas = clon.textContent.replace(/\r/g, "").split("\n").map(function (l) { return l.replace(/\s+$/, ""); });
    while (lineas.length && !lineas[0].trim()) lineas.shift();
    while (lineas.length && !lineas[lineas.length - 1].trim()) lineas.pop();
    return lineas.join("\n");
  }

  function botonCopiar(btn, obtener, etiqueta) {
    var t = 0, original = btn.textContent;
    btn.addEventListener("click", async function () {
      var ok = await copiar(obtener());
      clearTimeout(t);
      btn.classList.remove("ok", "mal");
      btn.classList.add(ok ? "ok" : "mal");
      btn.textContent = ok ? "Copiado" : "No se pudo copiar";
      t = setTimeout(function () { btn.classList.remove("ok", "mal"); btn.textContent = original; }, 2400);
    });
    if (etiqueta) btn.setAttribute("aria-label", etiqueta);
  }

  function montarCopiar() {
    $$("pre.cmd").forEach(function (pre) {
      if (pre.getAttribute("data-cp") === "1") return;
      pre.setAttribute("data-cp", "1");
      var env = document.createElement("div");
      env.className = "cp-env";
      pre.parentNode.insertBefore(env, pre);
      env.appendChild(pre);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cp-btn";
      btn.textContent = "Copiar";
      botonCopiar(btn, function () { return textoDe(pre); }, "Copiar " + (pre.getAttribute("data-nombre") || "el bloque"));
      env.appendChild(btn);
    });
  }

  /* ---------- descargas con Blob (el sandbox del LIVE lleva allow-downloads) ---------- */
  function descargar(nombre, contenido, tipo) {
    var blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo || "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  /* ---------- ZIP sin compresión (método 0, «store») con CRC-32: lo abre cualquier sistema ---------- */
  var TABLA_CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /* archivos: [{ ruta: "carpeta/a.txt", texto: "…" }]. Devuelve un Blob application/zip. */
  function zip(archivos) {
    var enc = new TextEncoder();
    var partes = [], central = [], desp = 0;
    var ahora = new Date();
    var hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
    var dia = ((ahora.getFullYear() - 1980) << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
    archivos.forEach(function (f) {
      var nombre = enc.encode(f.ruta);
      var datos = f.bytes || enc.encode(f.texto || "");
      var crc = crc32(datos);
      var loc = new DataView(new ArrayBuffer(30));
      loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); /* UTF-8 */
      loc.setUint16(8, 0, true); loc.setUint16(10, hora, true); loc.setUint16(12, dia, true);
      loc.setUint32(14, crc, true); loc.setUint32(18, datos.length, true); loc.setUint32(22, datos.length, true);
      loc.setUint16(26, nombre.length, true); loc.setUint16(28, 0, true);
      partes.push(new Uint8Array(loc.buffer), nombre, datos);
      var cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
      cen.setUint16(10, 0, true); cen.setUint16(12, hora, true); cen.setUint16(14, dia, true);
      cen.setUint32(16, crc, true); cen.setUint32(20, datos.length, true); cen.setUint32(24, datos.length, true);
      cen.setUint16(28, nombre.length, true); cen.setUint16(30, 0, true); cen.setUint16(32, 0, true);
      cen.setUint16(34, 0, true); cen.setUint16(36, 0, true); cen.setUint32(38, 0, true); cen.setUint32(42, desp, true);
      central.push(new Uint8Array(cen.buffer), nombre);
      desp += 30 + nombre.length + datos.length;
    });
    var tamCentral = central.reduce(function (s, p) { return s + p.length; }, 0);
    var fin = new DataView(new ArrayBuffer(22));
    fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, archivos.length, true); fin.setUint16(10, archivos.length, true);
    fin.setUint32(12, tamCentral, true); fin.setUint32(16, desp, true); fin.setUint16(20, 0, true);
    return new Blob(partes.concat(central, [new Uint8Array(fin.buffer)]), { type: "application/zip" });
  }

  /* ---------- avisos sin diálogos nativos ---------- */
  function aviso(el, texto) {
    if (typeof el === "string") el = document.querySelector(el);
    if (!el) return;
    el.textContent = texto;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.textContent = ""; }, 4000);
  }

  /* ---------- recorrido por pasos ---------- */
  function montarPasos() {
    $$("[data-pasos]").forEach(function (cont) {
      var pasos = $$(":scope > .paso", cont);
      if (!pasos.length) return;
      var clave = "paso:" + (cont.id || "pasos");
      var nav = document.createElement("div");
      nav.className = "pasos-nav";
      nav.setAttribute("role", "tablist");
      nav.setAttribute("aria-label", cont.getAttribute("data-pasos") || "Pasos");
      var botones = pasos.map(function (p, i) {
        var b = document.createElement("button");
        b.type = "button";
        b.innerHTML = '<span class="n">' + (i + 1) + "</span>";
        b.appendChild(document.createTextNode(p.getAttribute("data-titulo") || "Paso " + (i + 1)));
        b.addEventListener("click", function () { ir(i, true); });
        nav.appendChild(b);
        return b;
      });
      var todo = document.createElement("button");
      todo.type = "button";
      todo.textContent = "Ver todo";
      todo.addEventListener("click", function () {
        var on = !cont.classList.contains("todo");
        cont.classList.toggle("todo", on);
        todo.setAttribute("aria-pressed", on ? "true" : "false");
        guardado(clave + ":todo", on);
      });
      nav.appendChild(todo);
      cont.parentNode.insertBefore(nav, cont);

      var pie = document.createElement("div");
      pie.className = "fila pasos-pie";
      var ant = document.createElement("button");
      ant.type = "button"; ant.className = "boton"; ant.textContent = "Anterior";
      var sig = document.createElement("button");
      sig.type = "button"; sig.className = "boton pri"; sig.textContent = "Siguiente";
      var cuenta = document.createElement("span");
      cuenta.className = "estado";
      pie.appendChild(ant); pie.appendChild(sig); pie.appendChild(cuenta);
      cont.appendChild(pie);

      var actual = 0;
      function ir(i, enfocar) {
        actual = Math.max(0, Math.min(pasos.length - 1, i));
        pasos.forEach(function (p, j) { p.classList.toggle("ahora", j === actual); });
        botones.forEach(function (b, j) {
          if (j === actual) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
        });
        ant.disabled = actual === 0;
        sig.disabled = actual === pasos.length - 1;
        cuenta.textContent = "Paso " + (actual + 1) + " de " + pasos.length;
        guardado(clave, actual);
        if (enfocar && !cont.classList.contains("todo")) {
          var y = nav.getBoundingClientRect().top + window.scrollY - 12;
          if (window.scrollY > y) window.scrollTo(0, y);
        }
      }
      ant.addEventListener("click", function () { ir(actual - 1, true); });
      sig.addEventListener("click", function () { ir(actual + 1, true); });
      if (leer(clave + ":todo", false)) { cont.classList.add("todo"); todo.setAttribute("aria-pressed", "true"); }
      ir(leer(clave, 0), false);
    });
  }

  /* ---------- campos que se recuerdan ---------- */
  function montarGuardar() {
    $$("[data-guardar]").forEach(function (el) {
      var clave = "campo:" + el.getAttribute("data-guardar");
      var esCasilla = el.type === "checkbox";
      var v = leer(clave, null);
      if (v != null) { if (esCasilla) el.checked = !!v; else el.value = v; }
      el.addEventListener(esCasilla ? "change" : "input", function () {
        guardado(clave, esCasilla ? el.checked : el.value);
        el.dispatchEvent(new CustomEvent("cli:guardado", { bubbles: true }));
      });
    });
  }

  /* ---------- listas de verificación ---------- */
  function montarChecks() {
    $$(".check").forEach(function (ul) {
      var salida = ul.getAttribute("data-progreso") ? document.querySelector(ul.getAttribute("data-progreso")) : null;
      function contar() {
        var cajas = $$("input[type=checkbox]", ul), hechas = 0;
        cajas.forEach(function (c) { var li = c.closest("li"); if (li) li.classList.toggle("hecho", c.checked); if (c.checked) hechas++; });
        if (salida) salida.textContent = hechas + " de " + cajas.length;
        ul.dispatchEvent(new CustomEvent("cli:progreso", { bubbles: true, detail: { hechas: hechas, total: cajas.length } }));
      }
      ul.addEventListener("change", contar);
      contar();
    });
  }

  /* ---------- relojes de cuenta regresiva ---------- */
  function montarRelojes() {
    $$("[data-reloj]").forEach(function (el) {
      var total = parseInt(el.getAttribute("data-reloj"), 10) || 300;
      var queda = total, fin = 0, tic = 0;
      function pinta() {
        var s = Math.max(0, Math.ceil(queda));
        el.textContent = String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
        el.classList.toggle("fin", s === 0);
      }
      function paso() {
        queda = (fin - Date.now()) / 1000;
        if (queda <= 0) { queda = 0; clearInterval(tic); tic = 0; }
        pinta();
      }
      function accion(a) {
        if (a === "iniciar" && !tic && queda > 0) { fin = Date.now() + queda * 1000; tic = setInterval(paso, 250); }
        if (a === "pausar" && tic) { clearInterval(tic); tic = 0; paso(); }
        if (a === "reiniciar") { clearInterval(tic); tic = 0; queda = total; pinta(); }
      }
      var grupo = el.getAttribute("data-reloj-grupo") || "";
      $$('[data-reloj-accion]' + (grupo ? '[data-reloj-grupo="' + grupo + '"]' : "")).forEach(function (b) {
        b.addEventListener("click", function () { accion(b.getAttribute("data-reloj-accion")); });
      });
      pinta();
    });
  }

  /* ---------- cuestionarios ---------- */
  function montarQuiz() {
    $$(".quiz").forEach(function (q) {
      var btn = q.querySelector("[data-revisar]");
      var salida = q.querySelector("[data-puntaje]");
      if (!btn) return;
      btn.addEventListener("click", function () {
        var sets = $$("fieldset[data-ok]", q), bien = 0;
        sets.forEach(function (fs) {
          var marcada = fs.querySelector("input:checked");
          var ok = !!marcada && marcada.value === fs.getAttribute("data-ok");
          fs.classList.remove("ok", "mal");
          fs.classList.add(ok ? "ok" : "mal");
          if (ok) bien++;
        });
        if (salida) salida.textContent = bien + " de " + sets.length + " correctas. Lee el porqué de cada una.";
        guardado("quiz:" + (q.id || "q"), bien);
      });
    });
  }

  function iniciar() {
    montarCopiar();
    montarPasos();
    montarGuardar();
    montarChecks();
    montarRelojes();
    montarQuiz();
    $$("[data-copiar-de]").forEach(function (b) {
      botonCopiar(b, function () {
        var el = document.querySelector(b.getAttribute("data-copiar-de"));
        return el ? (el.value != null && el.tagName !== "PRE" ? el.value : textoDe(el)) : "";
      });
    });
  }

  window.CLI = { copiar: copiar, descargar: descargar, zip: zip, aviso: aviso, guardado: guardado, leer: leer, textoDe: textoDe, montarCopiar: montarCopiar };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
