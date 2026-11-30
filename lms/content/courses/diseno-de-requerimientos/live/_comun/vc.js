/* Verificación con IA en el LIVE (dr-03): el encargo al agente, la comprobación criterio por criterio, el costo
   y el expediente del módulo. Va sobre ES (es.js) y SH (sh.js).
   Vive en localStorage con la clave vc-<lección>-v1. Trae el pitch y los criterios de la sesión 2 (sh-dr-02-v1) y el
   mapa de la sesión 1 (es-dr-01-v1): mismo origen en todas las lecciones del curso. */
(function () {
  "use strict";
  var CLAVE = "vc-" + ES.LECCION + "-v1";

  function vacio() {
    return { negocio: "", tramo: "", apetito: "", pitch: "", criterios: [], origen: "", carpeta: "",
      revisiones: {}, huecos: [], guia: "", inicio: "", fin: "", primeraMarca: "", ultimaMarca: "",
      costo: { modelo: "flash", tarifa: "", hit: "", miss: "", out: "", antes: "", despues: "", tc: "3,45", minConstruir: "", minComprobar: "" } };
  }
  function cargar() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(CLAVE) || "null"); } catch (e) { s = null; }
    if (!s || typeof s !== "object") s = vacio();
    var v = vacio();
    for (var k in v) if (!(k in s)) s[k] = v[k];
    for (var c in v.costo) if (!(c in s.costo)) s.costo[c] = v.costo[c];
    if (!s.criterios.length) importarSesion2(s);
    if (!s.carpeta) s.carpeta = carpeta(s.negocio);
    return s;
  }
  function guardar(s) { try { localStorage.setItem(CLAVE, JSON.stringify(s)); } catch (e) { /* sin almacenamiento */ } }

  function slug(t) {
    return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28);
  }
  function carpeta(negocio) { return "modulo-" + (slug(negocio) || "mio"); }

  // Pitch sin criterios (los criterios van aparte, numerados) con el formato de SH.texto.
  function pitchDe(sh) {
    var copia = JSON.parse(JSON.stringify(sh)); copia.criterios = [];
    return SH.texto(copia);
  }
  function importarSesion2(s) {
    var m = null;
    try { m = JSON.parse(localStorage.getItem("sh-dr-02-v1") || "null"); } catch (e) { m = null; }
    if (!m || typeof m !== "object") return false;
    var base = { negocio: "", tramo: "", eventos: [], apetito: { cantidad: "", unidad: "semanas", talla: "" }, piezas: [],
      pitch: { problema: "", solucion: "", agujeros: "", nogos: "" }, criticas: [], criterios: [] };
    for (var k in base) if (!(k in m)) m[k] = base[k];
    if (!m.criterios.length && !m.pitch.solucion) return false;
    s.negocio = m.negocio || ""; s.tramo = m.tramo || "";
    s.apetito = m.apetito.cantidad ? m.apetito.cantidad + " " + m.apetito.unidad : "";
    s.pitch = pitchDe(m); s.criterios = m.criterios.slice(0, 12); s.origen = "sesion2"; s.revisiones = {};
    return true;
  }

  // Lo que copiaron en la sesión 2 («Copiar pitch y criterios»): el pitch y, tras «## Criterios», la lista numerada.
  function importarTexto(s, txt) {
    txt = String(txt || "").replace(/\r/g, "");
    var i = txt.search(/^##\s*Criterios/im);
    var pitch = i >= 0 ? txt.slice(0, i).trim() : txt.trim();
    var resto = i >= 0 ? txt.slice(i) : txt;
    var crit = [];
    resto.split("\n").forEach(function (l) {
      var m = l.match(/^\s*(?:\d+[.)]|[-*•])\s*(.+)$/) || (i < 0 ? l.match(/^\s*((?:dado|dada|dados|dadas)\b.+)$/i) : null);
      if (m) { var c = m[1].replace(/\s*\(por revisar\)\s*$/i, "").trim(); if (/\bentonces\b/i.test(c)) crit.push(c); }
    });
    if (i < 0) pitch = pitch.split("\n").filter(function (l) { return !/^\s*(?:\d+[.)]\s*)?(dado|dada|dados|dadas)\b/i.test(l); }).join("\n").trim();
    var t = pitch.match(/^#\s*Pitch:\s*(.+?)(?:\s·\s(.+))?$/m);
    if (t) { s.tramo = t[1].trim(); if (t[2]) s.negocio = t[2].trim(); }
    var a = pitch.match(/##\s*2\.\s*Apetito\s*\n+([^\n]+)/i);
    if (a && a[1].trim() !== "—") s.apetito = a[1].trim();
    s.pitch = pitch; s.criterios = crit.slice(0, 12); s.origen = "pegado"; s.revisiones = {}; s.huecos = [];
    s.carpeta = carpeta(s.negocio);
    return crit.length;
  }

  var EJEMPLO_CRITERIOS = [
    "Dado que SUNAT no responde, cuando la cajera emite una boleta, entonces la venta se registra y la boleta queda en estado pendiente.",
    "Dado una boleta pendiente, cuando SUNAT vuelve a responder, entonces la boleta se envía sola y pasa a aceptada sin que nadie la toque.",
    "Dado que hay boletas pendientes al cierre, cuando la cajera cuadra la caja, entonces ve la lista de pendientes con su cantidad y su total.",
    "Dado una boleta rechazada por SUNAT, cuando la cajera abre la lista de pendientes, entonces la ve marcada como rechazada con el motivo que devolvió SUNAT.",
    "Dado una boleta que SUNAT rechazó dos veces, cuando llega el tercer intento, entonces el módulo deja de reenviarla y la marca para revisión del contador.",
    "Dado que no hay boletas pendientes, cuando la cajera cuadra la caja, entonces el aviso de pendientes no aparece en pantalla."
  ];
  function usarEjemplo(s) {
    var E = SH.EJEMPLO;
    var sh = { negocio: E.negocio, tramo: E.tramo, eventos: E.eventos.slice(), apetito: { cantidad: "2", unidad: "semanas", talla: "proyecto pequeño" },
      piezas: [], pitch: JSON.parse(JSON.stringify(E.pitch)), criticas: [], criterios: [] };
    s.negocio = E.negocio; s.tramo = E.tramo; s.apetito = "2 semanas"; s.pitch = pitchDe(sh);
    s.criterios = EJEMPLO_CRITERIOS.slice(); s.origen = "ejemplo"; s.revisiones = {}; s.huecos = []; s.carpeta = carpeta(E.negocio);
  }

  // Parte un criterio en Dado / cuando / entonces (para mostrarlo y para decir «lo que debías ver»).
  function partes(c) {
    var t = String(c || "");
    var w = t.search(/\bcuando\b/i), e = t.search(/\bentonces\b/i);
    if (w < 0 || e < 0 || e < w) return { dado: t, cuando: "", entonces: "" };
    return { dado: t.slice(0, w).replace(/[,\s]+$/, ""), cuando: t.slice(w, e).replace(/[,\s]+$/, ""), entonces: t.slice(e + 8).trim().replace(/\.$/, "") };
  }
  function resaltar(c) {
    var frag = document.createDocumentFragment();
    String(c).split(/(\b(?:dado|dada|dados|dadas|cuando|entonces)\b)/i).forEach(function (p) {
      if (/^(dado|dada|dados|dadas|cuando|entonces)$/i.test(p)) frag.appendChild(ES.h("b", { text: p })); else if (p) frag.appendChild(document.createTextNode(p));
    });
    return frag;
  }

  function encargo(s) {
    var n = s.criterios.length;
    return [
      "Vas a construir UN módulo, no un sistema completo. Todo lo que necesitas está en el pitch y en los " + n + " criterios de aceptación de abajo.",
      "",
      "Reglas:",
      "1. Construye solo lo que dice la solución del pitch. Respeta los no-gos: no los implementes ni en parte.",
      "2. Hazlo como una página web estática en /trabajo/" + s.carpeta + "/ (index.html, app.js y estilos.css), sin backend, sin dependencias ni CDN. Guarda los datos en localStorage y carga datos de ejemplo realistas de " + (s.negocio || "mi negocio") + ".",
      "3. Agrega un «Panel de pruebas» plegable que me deje poner el módulo en cada situación «Dado…» de los criterios (por ejemplo, simular que un sistema externo no responde o rechaza) sin tocar el código, y un botón para volver a los datos de ejemplo.",
      "4. No cambies, quites ni reinterpretes los criterios. Si uno es ambiguo o no cabe en el pitch, dímelo antes de programar.",
      "5. Al terminar, no me digas que cumple: eso lo compruebo yo. Respóndeme con una tabla de " + n + " filas: criterio | pasos para probarlo en pantalla | qué debería ver.",
      "6. Responde en español y no imprimas claves.",
      "",
      "Apetito: " + (s.apetito || "pequeño") + ". Si algo no cabe en el apetito, déjalo fuera y dime qué dejaste.",
      "",
      s.pitch || "(sin pitch)",
      "",
      "## Criterios de aceptación",
      s.criterios.map(function (c, k) { return (k + 1) + ". " + c; }).join("\n")
    ].join("\n");
  }

  function correccion(s, k) {
    var r = s.revisiones[k] || {}, c = s.criterios[k] || "", p = partes(c);
    return [
      "Corrección del criterio " + (k + 1) + " (no toques nada más):",
      "Criterio: «" + c + "»",
      "Lo que hice y lo que vi: " + (r.visto || "(escríbelo)"),
      "Lo que debía ver: " + (p.entonces || "lo que dice el «entonces» del criterio") + ".",
      "Corrige solo esto en /trabajo/" + s.carpeta + "/. No cambies el criterio ni otras pantallas. Al terminar, dime qué archivo cambiaste y los pasos exactos para volver a probar el criterio " + (k + 1) + "."
    ].join("\n");
  }

  function cuenta(s) {
    var c = { cumple: 0, falla: 0, nopude: 0, sin: 0, vueltas: 0 };
    s.criterios.forEach(function (_, k) {
      var r = s.revisiones[k] || {};
      c[r.estado || "sin"] = (c[r.estado || "sin"] || 0) + 1; c.vueltas += r.vueltas || 0;
    });
    return c;
  }

  // Precios de la API de DeepSeek por millón de tokens, en USD (página oficial «Models & Pricing», leída el
  // 30-11-2026). Valle = mitad de pico. Pico: 01:00–04:00 y 06:00–10:00 UTC, de lunes a viernes.
  var PRECIOS = {
    flash: { nombre: "deepseek-flash (V4.1 Flash)", hit: 0.006, miss: 0.30, out: 1.20 },
    pro:   { nombre: "deepseek-v4-pro", hit: 0.044, miss: 1.32, out: 3.96 }
  };
  function esPico(fecha) {
    var d = fecha || new Date(), dia = d.getUTCDay(), h = d.getUTCHours();
    return dia >= 1 && dia <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
  }
  function num(x) { var n = parseFloat(String(x == null ? "" : x).replace(/\s/g, "").replace(",", ".")); return isFinite(n) ? n : 0; }
  function costo(s) {
    var c = s.costo, p = PRECIOS[c.modelo] || PRECIOS.flash, f = (c.tarifa || (esPico() ? "pico" : "valle")) === "pico" ? 1 : 0.5;
    var porTokens = (num(c.hit) * p.hit + num(c.miss) * p.miss + num(c.out) * p.out) * f / 1e6;
    var porSaldo = num(c.antes) && num(c.despues) ? Math.max(0, num(c.antes) - num(c.despues)) : 0;
    var usd = porSaldo || porTokens;
    return { usd: usd, pen: usd * (num(c.tc) || 3.45), metodo: porSaldo ? "saldo" : (porTokens ? "tokens" : ""), tokens: num(c.hit) + num(c.miss) + num(c.out) };
  }
  function dinero(x, mon) {
    var d = x < 0.1 ? 3 : 2;
    return (mon === "PEN" ? "S/ " : "US$ ") + x.toFixed(d).replace(".", ",");
  }

  function expediente(s) {
    var c = cuenta(s), k = costo(s);
    var out = ["# Expediente del módulo: " + (s.tramo || "mi módulo") + (s.negocio ? " · " + s.negocio : ""), "",
      "Carpeta: /trabajo/" + s.carpeta + "/", ""];
    var mapa = null;
    try { mapa = JSON.parse(localStorage.getItem("es-dr-01-v1") || "null"); } catch (e) { mapa = null; }
    if (mapa && mapa.notas && mapa.notas.length) {
      try { out.push(ES.aTexto(mapa).replace(/^# /, "## Sesión 1 · "), ""); } catch (e) { /* mapa con otro formato */ }
    }
    out.push((s.pitch || "# Pitch\n—").replace(/^# /, "## Sesión 2 · "), "");
    out.push("## Sesión 3 · Comprobación criterio por criterio", "");
    out.push("| # | Criterio | Resultado | Vueltas | Lo que hice y vi |", "|---|---|---|---|---|");
    var nombre = { cumple: "Cumple", falla: "No cumple", nopude: "No se pudo probar" };
    s.criterios.forEach(function (cr, i) {
      var r = s.revisiones[i] || {};
      out.push("| " + (i + 1) + " | " + cr.replace(/\|/g, "/") + " | " + (nombre[r.estado] || "Sin comprobar") + " | " + (r.vueltas || 0) + " | " + (r.visto || "").replace(/\|/g, "/").replace(/\n/g, " ") + " |");
    });
    out.push("", "Cumplen " + c.cumple + " de " + s.criterios.length + " criterios, con " + c.vueltas + (c.vueltas === 1 ? " corrección." : " correcciones."));
    if (s.huecos.length) {
      out.push("", "### Segunda opinión de DeepSeek (huecos en la comprobación)");
      s.huecos.forEach(function (h) { out.push("- Criterio " + h.criterio + " (" + h.gravedad + "): " + h.hueco + " → " + h.prueba + (h.hecha ? " (probado)" : "")); });
    }
    out.push("", "## Costo");
    if (k.metodo) {
      out.push("- " + dinero(k.usd) + " (≈ " + dinero(k.pen, "PEN") + ", T.C. " + s.costo.tc + "), calculado por " + (k.metodo === "saldo" ? "diferencia de saldo" : "tokens con el precio de " + (PRECIOS[s.costo.modelo] || PRECIOS.flash).nombre));
    } else out.push("- Sin medir.");
    if (s.costo.minConstruir) out.push("- Minutos del agente construyendo: " + s.costo.minConstruir);
    if (s.costo.minComprobar) out.push("- Minutos míos comprobando: " + s.costo.minComprobar);
    if (s.apetito) out.push("- Apetito del pitch: " + s.apetito);
    return out.join("\n");
  }

  window.VC = { cargar: cargar, guardar: guardar, importarTexto: importarTexto, importarSesion2: importarSesion2, usarEjemplo: usarEjemplo,
    partes: partes, resaltar: resaltar, encargo: encargo, correccion: correccion, cuenta: cuenta,
    PRECIOS: PRECIOS, esPico: esPico, num: num, costo: costo, dinero: dinero, expediente: expediente };
})();
