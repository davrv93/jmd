/* Verificación con IA en el LIVE (dr-03): el encargo al agente, la comprobación criterio por criterio, el costo
   y el expediente del módulo. Va sobre ES (es.js) y SH (sh.js).
   Vive en localStorage con la clave vc-<lección>-v1. Trae el pitch y los criterios de la sesión 2 (sh-dr-02-v1) y el
   mapa de la sesión 1 (es-dr-01-v1): mismo origen en todas las lecciones del curso. */
(function () {
  "use strict";
  var CLAVE = "vc-" + ES.LECCION + "-v1";

  function vacio() {
    return { negocio: "", tramo: "", apetito: "", pitch: "", criterios: [], origen: "", carpeta: "",
      revisiones: {}, huecos: [], bitacora: [], guia: "", inicio: "", fin: "", primeraMarca: "", ultimaMarca: "",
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
    s.pitch = pitchDe(m); s.criterios = m.criterios.slice(0, 12); s.origen = "sesion2"; s.revisiones = {}; s.huecos = [];
    anotar(s, null, "Trajo " + s.criterios.length + " criterios del pitch de la sesión 2");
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
    if (crit.length) anotar(s, null, "Pegó el texto de la sesión 2: " + crit.length + " criterios");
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
    anotar(s, null, "Usó el ejemplo de la botica: " + s.criterios.length + " criterios");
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

  function reglas(s) {
    var n = s.criterios.length;
    return [
      "Construye solo lo que dice la solución del pitch. Respeta los no-gos: no los implementes ni en parte.",
      "Hazlo como una página web estática en /trabajo/" + s.carpeta + "/ (index.html, app.js y estilos.css), sin backend, sin dependencias ni CDN. Guarda los datos en localStorage y carga datos de ejemplo realistas de " + (s.negocio || "mi negocio") + ".",
      "Agrega un «Panel de pruebas» plegable que me deje poner el módulo en cada situación «Dado…» de los criterios (por ejemplo, simular que un sistema externo no responde o rechaza) sin tocar el código, y un botón para volver a los datos de ejemplo.",
      "No cambies, quites ni reinterpretes los criterios. Si uno es ambiguo o no cabe en el pitch, dímelo antes de programar.",
      "Al terminar, no me digas que cumple: eso lo compruebo yo. Respóndeme con una tabla de " + n + " filas: criterio | pasos para probarlo en pantalla | qué debería ver.",
      "Responde en español y no imprimas claves."
    ];
  }
  function introEncargo(s) {
    return "Vas a construir UN módulo, no un sistema completo. Todo lo que necesitas está en el pitch y en los " + s.criterios.length + " criterios de aceptación de abajo.";
  }
  function apetitoEncargo(s) { return "Apetito: " + (s.apetito || "pequeño") + ". Si algo no cabe en el apetito, déjalo fuera y dime qué dejaste."; }

  function encargo(s) {
    return [introEncargo(s), "", "Reglas:"].concat(reglas(s).map(function (r, i) { return (i + 1) + ". " + r; }), [
      "", apetitoEncargo(s), "", s.pitch || "(sin pitch)", "",
      "## Criterios de aceptación",
      s.criterios.map(function (c, k) { return (k + 1) + ". " + c; }).join("\n")
    ]).join("\n");
  }

  // El mismo encargo, para leerlo en pantalla: secciones, listas y las palabras clave resaltadas.
  function encargoVista(s) {
    var h = ES.h, box = h("div", { class: "encargo" });
    var conRuta = function (t) {
      var f = document.createDocumentFragment(), r = "/trabajo/" + s.carpeta + "/", i = t.indexOf(r);
      if (i < 0) { f.appendChild(document.createTextNode(t)); return f; }
      f.appendChild(document.createTextNode(t.slice(0, i))); f.appendChild(h("code", { class: "ruta", text: r })); f.appendChild(document.createTextNode(t.slice(i + r.length)));
      return f;
    };
    box.appendChild(h("p", { text: introEncargo(s) }));
    box.appendChild(h("h3", { text: "Reglas para el agente" }));
    box.appendChild(h("ol", null, reglas(s).map(function (r) { var li = h("li"); li.appendChild(conRuta(r)); return li; })));
    box.appendChild(h("p", { text: apetitoEncargo(s) }));
    box.appendChild(h("h3", { text: "Pitch" + (s.tramo ? ": " + s.tramo : "") }));
    var secciones = String(s.pitch || "").split(/\n(?=##\s)/).filter(function (x) { return /^##\s/.test(x); });
    if (!secciones.length) box.appendChild(h("p", { text: s.pitch || "(sin pitch)" }));
    secciones.forEach(function (sec) {
      var lineas = sec.split("\n"), titulo = lineas.shift().replace(/^##\s*\d*\.?\s*/, ""), cuerpo = lineas.join("\n").trim();
      if (/^criterios/i.test(titulo)) return;
      box.appendChild(h("div", { class: "seccion-pitch" }, [h("b", { text: titulo }), h("p", { text: cuerpo.replace(/\n+-\s*/g, " · ").replace(/\n+/g, " ") || "—" })]));
    });
    box.appendChild(h("h3", { text: "Criterios de aceptación" }));
    box.appendChild(h("ol", null, s.criterios.map(function (c) {
      var li = h("li");
      String(c).split(/(\b(?:dado|dada|dados|dadas|cuando|entonces)\b)/i).forEach(function (p) {
        if (/^(dado|dada|dados|dadas|cuando|entonces)$/i.test(p)) li.appendChild(h("span", { class: "crit-k", text: p })); else if (p) li.appendChild(document.createTextNode(p));
      });
      return li;
    })));
    return box;
  }

  // Sin criterios en este navegador (por ejemplo, el instructor que proyecta): ejemplo o pegar, aquí mismo.
  function vacioUI(alListo) {
    var h = ES.h, ta = h("textarea", { rows: "5", "aria-label": "Texto copiado en la sesión 2", placeholder: "# Pitch: …\n## Criterios de aceptación\n1. Dado que…, cuando…, entonces…" });
    var est = h("p", { class: "estado", role: "status", "aria-live": "polite" });
    return h("div", { class: "vacio" }, [
      h("h3", { text: "Todavía no hay criterios en este navegador" }),
      h("p", { text: "Las escenas leen el pitch y los criterios que hiciste en la sesión 2 en este mismo navegador. Si no están, usa el ejemplo de la botica o pega lo que copiaste." }),
      h("div", { class: "es-fila" }, [h("button", { type: "button", class: "btn pri", text: "Usar el ejemplo de la botica", onclick: function () { var s = cargar(); usarEjemplo(s); guardar(s); alListo(); } })]),
      h("details", null, [h("summary", { text: "Pegar lo que copié en la sesión 2" }), ta,
        h("div", { class: "es-fila", style: "margin-top:.5em" }, [h("button", { type: "button", class: "btn", text: "Traer mis criterios", onclick: function () {
          var s = cargar(), n = importarTexto(s, ta.value);
          if (!n) { est.className = "estado mal"; est.textContent = "No encontré criterios «Dado…, cuando…, entonces…» en el texto."; return; }
          guardar(s); alListo();
        } })])]),
      est
    ]);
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

  // ---- Trazabilidad ----
  // Cada paso queda anotado con su hora: en el criterio (k) o en la bitácora de la sesión (k = null).
  function anotar(s, k, ev, d) {
    var e = { t: new Date().toISOString(), ev: String(ev) };
    if (d) e.d = String(d).slice(0, 300);
    if (k == null) {
      if (!Array.isArray(s.bitacora)) s.bitacora = [];
      s.bitacora.push(e); if (s.bitacora.length > 80) s.bitacora.shift();
      return;
    }
    var r = s.revisiones[k] = s.revisiones[k] || { estado: "", visto: "", vueltas: 0 };
    if (!Array.isArray(r.historial)) r.historial = [];
    r.historial.push(e); if (r.historial.length > 40) r.historial.shift();
  }
  function hora(iso) {
    if (!iso) return "";
    try { return new Date(iso).toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit", timeZone: "America/Lima" }); }
    catch (e) { return String(iso).slice(11, 16); }
  }

  // Un apartado «## n. Título» del pitch (formato de SH.texto).
  function seccion(txt, n) {
    var L = String(txt || "").split("\n"), out = [], dentro = false, re = new RegExp("^##\\s*" + n + "\\.");
    for (var i = 0; i < L.length; i++) {
      if (/^##\s/.test(L[i])) { if (dentro) break; dentro = re.test(L[i]); continue; }
      if (dentro) out.push(L[i]);
    }
    var t = out.join("\n").trim();
    return t === "—" ? "" : t;
  }

  // Un apartado en una línea: las listas «- x» quedan separadas por comas.
  function plano(t) { return String(t || "").replace(/:\s*\n+\s*-\s*/g, ": ").replace(/\n+\s*-\s*/g, ", ").replace(/\s*\n+\s*/g, " ").trim(); }

  // Lo que viene de la sesión 1: el pedido, el tramo y sus eventos.
  function mapa1(s) {
    var m = null, r = { pedido: "", proceso: "", frase: "", desde: "", hasta: "", eventos: [] };
    try { m = JSON.parse(localStorage.getItem("es-dr-01-v1") || "null"); } catch (e) { m = null; }
    if (m && m.notas && m.notas.length) {
      r.pedido = m.pedido || ""; r.proceso = m.proceso || ""; r.frase = (m.tramo && m.tramo.frase) || "";
      var ids = m.notas.map(function (n) { return n.id; });
      var a = ids.indexOf(m.tramo && m.tramo.desde), b = ids.indexOf(m.tramo && m.tramo.hasta), notas = m.notas;
      if (a >= 0) { if (b < 0) b = a; notas = m.notas.slice(Math.min(a, b), Math.max(a, b) + 1); r.desde = notas[0].texto; r.hasta = notas[notas.length - 1].texto; }
      r.eventos = notas.filter(function (n) { return n.tipo === "evento"; }).map(function (n) { return n.texto; });
    }
    if (!r.eventos.length) {
      var sh = null;
      try { sh = JSON.parse(localStorage.getItem("sh-dr-02-v1") || "null"); } catch (e) { sh = null; }
      if (sh && Array.isArray(sh.eventos) && s.origen !== "ejemplo") r.eventos = sh.eventos.slice(0, 12);
      else if (s.origen === "ejemplo") r.eventos = SH.EJEMPLO.eventos.slice();
    }
    return r;
  }

  // La tabla que devolvió el agente: «criterio | pasos | qué debería ver», en markdown o con barras sueltas.
  function guiaFilas(s) {
    var filas = {}, orden = 0;
    String(s.guia || "").split("\n").forEach(function (l) {
      if (l.indexOf("|") < 0) return;
      var c = l.split("|").map(function (x) { return x.trim(); });
      if (c[0] === "") c.shift();
      if (c.length && c[c.length - 1] === "") c.pop();
      if (c.length < 2 || /^:?-{2,}/.test(c[0])) return;
      if (!/\d/.test(c[0]) && /^(#|n\.?|n°|criterio)$/i.test(c[0])) return; // cabecera
      var m = c[0].length <= 14 ? c[0].match(/\d+/) : null;
      var k = m ? parseInt(m[0], 10) - 1 : orden;
      orden++;
      if (k < 0 || k >= s.criterios.length || filas[k]) return;
      filas[k] = c.length >= 3 ? { pasos: c[c.length - 2], debe: c[c.length - 1] } : { pasos: c[1], debe: "" };
    });
    return filas;
  }

  // Qué eventos del mapa toca un criterio: los que comparten más raíces de palabras (5 letras) con él.
  var VACIAS = ["cuando", "entonces", "dado", "que", "para", "desde", "hasta", "sobre", "entre", "queda", "estado"];
  function raices(t) {
    return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/[^a-z0-9]+/)
      .filter(function (w) { return w.length >= 5 && VACIAS.indexOf(w) < 0; }).map(function (w) { return w.slice(0, 5); });
  }
  function tocaEventos(criterio, eventos) {
    var rc = raices(criterio), mejor = 0, res = [];
    eventos.forEach(function (ev) {
      var n = 0; raices(ev).forEach(function (r) { if (rc.indexOf(r) >= 0) n++; });
      if (n > mejor) { mejor = n; res = [ev]; } else if (n && n === mejor) res.push(ev);
    });
    return mejor >= 2 ? res.slice(0, 2) : [];
  }

  var NOMBRE = { cumple: "Cumple", falla: "No cumple", nopude: "No se pudo probar" };
  // Una fila por criterio: de dónde viene, cómo se prueba, qué se vio, qué se corrigió y qué dijo la IA.
  function trazas(s) {
    var guia = guiaFilas(s), m1 = mapa1(s);
    return s.criterios.map(function (c, k) {
      var r = s.revisiones[k] || {};
      return { n: k + 1, criterio: c, partes: partes(c), toca: tocaEventos(c, m1.eventos), prueba: guia[k] || null,
        visto: r.visto || "", estado: r.estado || "", resultado: NOMBRE[r.estado] || "Sin comprobar", vueltas: r.vueltas || 0,
        huecos: (s.huecos || []).filter(function (h) { return Number(h.criterio) === k + 1; }), historial: r.historial || [] };
    });
  }

  // La cadena completa, del pedido al costo.
  function cadena(s) {
    var m1 = mapa1(s), c = cuenta(s), k = costo(s), b = s.bitacora || [];
    var hito = function (re) { var x = b.filter(function (e) { return re.test(e.ev); }); return x.length ? x[x.length - 1] : null; };
    var enc = hito(/^Copió el encargo/), vis = hito(/^El módulo abre/);
    var tramo = m1.desde ? m1.desde + " → " + m1.hasta : (s.tramo || "");
    var huecos = (s.huecos || []).length, probados = (s.huecos || []).filter(function (h) { return h.hecha; }).length;
    return [
      { s: "Sesión 1", t: "Pedido", v: m1.pedido ? "«" + m1.pedido + "»" : "", falta: "No hay mapa de la sesión 1 en este navegador." },
      { s: "Sesión 1", t: "Tramo del mapa", v: tramo + (m1.frase ? ". «" + m1.frase + "»" : ""), falta: "Sin tramo." },
      { s: "Sesión 2", t: "Problema", v: seccion(s.pitch, 1), falta: "Sin problema en el pitch." },
      { s: "Sesión 2", t: "Solución y no-gos", v: [seccion(s.pitch, 3).split("\n")[0], seccion(s.pitch, 5) ? "No-gos: " + plano(seccion(s.pitch, 5)) : ""].filter(Boolean).join(" "), falta: "Sin solución en el pitch." },
      { s: "Sesión 2", t: "Criterios", v: s.criterios.length ? s.criterios.length + " criterios Dado / cuando / entonces" + (s.apetito ? ", apetito " + s.apetito : "") : "", falta: "Sin criterios." },
      { s: "Sesión 3", t: "Encargo", v: enc ? "Entregado a las " + hora(enc.t) + (vis ? "; el módulo abrió a las " + hora(vis.t) + " en /trabajo/" + s.carpeta + "/" : "") : "", falta: "Todavía no copias el encargo." },
      { s: "Sesión 3", t: "Comprobación", v: c.sin === s.criterios.length ? "" : c.cumple + " de " + s.criterios.length + " cumplen, " + c.vueltas + (c.vueltas === 1 ? " corrección" : " correcciones") + (huecos ? ", " + huecos + " huecos de la IA (" + probados + " probados)" : ""), falta: "Todavía no marcas ningún criterio." },
      { s: "Sesión 3", t: "Costo", v: k.metodo ? dinero(k.pen, "PEN") + " (" + dinero(k.usd) + ")" : "", falta: "Sin medir." }
    ];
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

  function celda(t) { return String(t || "").replace(/\|/g, "/").replace(/\s*\n\s*/g, " ").trim() || "—"; }
  function expediente(s) {
    var c = cuenta(s), k = costo(s);
    var out = ["# Expediente del módulo: " + (s.tramo || "mi módulo") + (s.negocio ? " · " + s.negocio : ""), "",
      "Carpeta: /trabajo/" + s.carpeta + "/", ""];
    out.push("## Cadena de trazabilidad", "");
    cadena(s).forEach(function (x, i) { out.push((i + 1) + ". **" + x.t + "** (" + x.s + "): " + (x.v || x.falta)); });
    out.push("", "## Matriz de trazabilidad", "",
      "| # | Evento del mapa | Criterio | Cómo probarlo (según el agente) | Lo que hice y vi | Resultado | Correcciones | Huecos de la IA |",
      "|---|---|---|---|---|---|---|---|");
    trazas(s).forEach(function (t) {
      var pr = t.prueba ? t.prueba.pasos + (t.prueba.debe ? " → " + t.prueba.debe : "") : "";
      var hu = t.huecos.map(function (h) { return h.hueco + " (" + h.gravedad + (h.hecha ? ", probado" : "") + ")"; }).join("; ");
      out.push("| " + [t.n, t.toca.join(", "), t.criterio, pr, t.visto, t.resultado, t.vueltas, hu].map(celda).join(" | ") + " |");
    });
    out.push("", "Cumplen " + c.cumple + " de " + s.criterios.length + " criterios, con " + c.vueltas + (c.vueltas === 1 ? " corrección." : " correcciones."));
    var conHist = trazas(s).filter(function (t) { return t.historial.length; });
    if (conHist.length) {
      out.push("", "## Historial por criterio (hora de Lima)");
      conHist.forEach(function (t) {
        out.push("", "### Criterio " + t.n);
        t.historial.forEach(function (e) { out.push("- " + hora(e.t) + " · " + e.ev + (e.d ? ": " + e.d.replace(/\n/g, " ") : "")); });
      });
    }
    if ((s.bitacora || []).length) {
      out.push("", "## Bitácora de la sesión (hora de Lima)");
      s.bitacora.forEach(function (e) { out.push("- " + hora(e.t) + " · " + e.ev + (e.d ? ": " + e.d.replace(/\n/g, " ") : "")); });
    }
    var mapa = null;
    try { mapa = JSON.parse(localStorage.getItem("es-dr-01-v1") || "null"); } catch (e) { mapa = null; }
    if (mapa && mapa.notas && mapa.notas.length) {
      try { out.push("", ES.aTexto(mapa).replace(/^# /, "## Sesión 1 · ")); } catch (e) { /* mapa con otro formato */ }
    }
    out.push("", (s.pitch || "# Pitch\n—").replace(/^# /, "## Sesión 2 · "));
    if (String(s.guia || "").trim()) out.push("", "## Sesión 3 · La tabla del agente, tal como la entregó", "", String(s.guia).trim());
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
    PRECIOS: PRECIOS, esPico: esPico, num: num, costo: costo, dinero: dinero, expediente: expediente,
    anotar: anotar, hora: hora, encargoVista: encargoVista, vacioUI: vacioUI, guiaFilas: guiaFilas, trazas: trazas, cadena: cadena, mapa1: mapa1 };
})();
