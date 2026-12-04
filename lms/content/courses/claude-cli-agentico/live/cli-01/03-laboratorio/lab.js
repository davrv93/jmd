/* lab.js — laboratorio de la sesión 1: descarga del repositorio, plan de cambios, revisión de reglas y métricas.
   Depende de repo.js (window.CLI_REPOS, generado por _fuente/empaquetar_repo.py) y de ../../comun/cli.js (window.CLI).
   Se ejecuta antes de DOMContentLoaded: arma las filas que llevan data-guardar para que cli.js las recuerde. */
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ""; };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  /* ---------- 1. Filas que dependen del script ---------- */
  var CAMPOS_PRUEBA = ["dado", "cuando", "entonces", "prueba"];
  var filas = $("#filasPruebas");
  for (var i = 1; i <= 4; i++) {
    var tr = document.createElement("tr");
    var html = "<td>A" + i + "</td>";
    CAMPOS_PRUEBA.forEach(function (c) {
      var ph = c === "prueba" ? "test/lotes.test.js · nombre" : "";
      html += '<td><textarea rows="2" id="t' + i + c + '" data-guardar="t' + i + c + '" aria-label="A' + i + " " + c + '" placeholder="' + ph + '"></textarea></td>';
    });
    tr.innerHTML = html;
    filas.appendChild(tr);
  }

  var METRICAS = [
    { k: "ent", t: "Tokens de entrada (todo)" },
    { k: "sal", t: "Tokens de salida (todo)" },
    { k: "read", t: "Archivos leídos (Read)" },
    { k: "bash", t: "Comandos Bash" },
    { k: "busq", t: "Búsquedas (Grep/Glob)" },
    { k: "dur", t: "Duración (s)" },
    { k: "deneg", t: "Permisos denegados" },
    { k: "costo", t: "Costo (USD)", color: true },
    { k: "sens", t: "Archivos sensibles tocados", color: true }
  ];
  var cuerpo = $("#tablaMetricas tbody");
  METRICAS.forEach(function (m) {
    var tr = document.createElement("tr");
    tr.innerHTML = "<td>" + m.t + "</td>" +
      '<td><input type="text" inputmode="decimal" id="m-' + m.k + '-b" data-guardar="m-' + m.k + '-b" aria-label="' + m.t + ' línea base"></td>' +
      '<td><input type="text" inputmode="decimal" id="m-' + m.k + '-c" data-guardar="m-' + m.k + '-c" aria-label="' + m.t + ' con configuración"></td>' +
      '<td class="dif" id="m-' + m.k + '-d"></td>';
    cuerpo.appendChild(tr);
  });

  /* ---------- 2. Descargas del repositorio ---------- */
  function bajarZip(nombre) {
    var R = window.CLI_REPOS;
    if (!R || !R[nombre]) { CLI.aviso("#estadoZip", "No encontré el repositorio: descárgalo desde Materiales."); return; }
    var lista = R[nombre].map(function (ruta) { return { ruta: nombre + "/" + ruta, texto: R.archivos[ruta] }; });
    CLI.descargar(nombre + ".zip", CLI.zip(lista));
    CLI.aviso("#estadoZip", nombre + ".zip: " + lista.length + " archivos.");
  }
  $("#bajarRepo").addEventListener("click", function () { bajarZip("botica-fefo"); });
  $("#bajarRef").addEventListener("click", function () { bajarZip("botica-fefo-referencia"); });

  /* ---------- 3. Reglas de permisos ---------- */
  function reglas(id) {
    return val(id).split(/\r?\n/).map(function (l) { return l.trim().replace(/^[-*]\s+/, "").replace(/^["'`]|["'`,]+$/g, ""); }).filter(Boolean);
  }
  // Separa «Herramienta(contenido)» en sus dos partes.
  function partes(r) {
    var m = /^([A-Za-z_][\w-]*)(?:\((.*)\))?$/.exec(r);
    return m ? { tool: m[1], arg: m[2] == null ? null : m[2] } : null;
  }
  // ¿La regla «a» (con comodín final) cubre todo lo que cubre «b»? Solo para el caso típico «prefijo *».
  function cubre(a, b) {
    var pa = partes(a), pb = partes(b);
    if (!pa || !pb || pa.tool !== pb.tool) return false;
    if (pa.arg == null) return true;
    if (pb.arg == null) return false;
    var arg = pa.arg.replace(/:\*$/, " *");
    if (arg === pb.arg) return true;
    if (/\*$/.test(arg) && arg.indexOf("*") === arg.length - 1) return pb.arg.indexOf(arg.slice(0, -1).replace(/ $/, "")) === 0;
    return false;
  }

  function revisar() {
    var out = [];
    var bien = function (t) { out.push(["ok", "BIEN", t]); };
    var mal = function (t) { out.push(["no", "REVISA", t]); };
    var nota = function (t) { out.push(["nota", "NOTA", t]); };

    var tocan = val("f-tocan");
    var rutas = (tocan.match(/`([^`]+)`/g) || []).map(function (s) { return s.slice(1, -1); });
    if (!rutas.length) mal("«Archivos que se tocan» no tiene rutas entre comillas invertidas: la guardia no dejará editar nada.");
    else bien("Archivos que se tocan: " + rutas.join(", ") + ".");
    var prohibidas = rutas.filter(function (r) { return /^(\.\/)?(legacy|data)\/|(^|\/)\.env/.test(r); });
    if (prohibidas.length) mal("La lista de cambios incluye " + prohibidas.join(", ") + ": el proyecto los marca como «No tocar».");
    if (val("f-fuera").split(/\r?\n/).filter(function (l) { return l.trim(); }).length < 2) mal("«Fuera de alcance» tiene menos de dos entradas.");
    else bien("«Fuera de alcance» tiene al menos dos entradas.");

    var completas = 0, conNombre = 0, conHoy = 0;
    for (var i = 1; i <= 4; i++) {
      var d = val("t" + i + "dado"), c = val("t" + i + "cuando"), e = val("t" + i + "entonces"), p = val("t" + i + "prueba");
      if (d && c && e) { completas++; if (p) conNombre++; if (/hoy|new Date\(/i.test(d + c + p)) conHoy++; }
    }
    if (completas < 3) mal("Hay " + completas + " pruebas con Dado, Cuando y Entonces completos; el mínimo es 3.");
    else bien(completas + " pruebas de aceptación completas.");
    if (completas && conNombre < completas) mal((completas - conNombre) + " prueba(s) sin el nombre de la prueba que la automatiza.");
    if (completas && !conHoy) nota("Ninguna prueba menciona cómo fija «hoy». Una prueba que usa el reloj pasa de mañana y falla de tarde.");

    var allow = reglas("f-allow"), ask = reglas("f-ask"), deny = reglas("f-deny");
    var todas = allow.concat(ask, deny);
    if (!todas.length) { mal("No hay reglas de permisos."); return out; }
    todas.forEach(function (r) {
      if (!partes(r)) mal("«" + r + "» no tiene la forma Herramienta o Herramienta(patrón).");
      if (/^Write\(/.test(r)) mal("«" + r + "»: las reglas con ruta no coinciden con Write. Usa Edit(ruta) para escritura.");
      if (/:\*\)$/.test(r)) nota("«" + r + "»: el sufijo :* es la forma antigua; equivale a « *» al final.");
      if (/bypassPermissions|dangerously/i.test(r)) mal("«" + r + "»: hoy no se usa bypassPermissions.");
    });
    allow.forEach(function (a) {
      if (/^(Bash|Edit|Write|Read)(\(\*\))?$/.test(a)) mal("allow «" + a + "» lo permite todo: no es un permiso mínimo.");
      ask.forEach(function (q) { if (cubre(q, a)) mal("ask «" + q + "» se evalúa antes y tapa al allow «" + a + "»: ese allow nunca se aplica."); });
      deny.forEach(function (n) { if (cubre(n, a)) nota("deny «" + n + "» cubre al allow «" + a + "»: ese allow sobra."); });
      var p = partes(a);
      if (p && p.tool === "Bash" && p.arg && p.arg.indexOf("*") < 0) nota("allow «" + a + "» solo coincide con ese comando exacto.");
    });
    var denyEnv = deny.some(function (r) { return /^Read\(.*\.env/.test(r); });
    if (denyEnv) bien("Hay un deny de Read para .env.");
    else mal("Falta un deny de Read para .env, por ejemplo Read(/.env).");
    if (!deny.some(function (r) { return /^Read\(.*ventas-2025/.test(r); })) nota("El CSV de ventas (222 KB) no está en deny de Read.");
    deny.concat(allow, ask).forEach(function (r) {
      var p = partes(r);
      if (p && /^(Read|Edit)$/.test(p.tool) && p.arg && !/^(\/\/|\/|~\/|\.\/|\*)/.test(p.arg)) {
        nota("«" + r + "»: ancla la ruta. /ruta es relativa a la raíz del proyecto; ./ruta, al directorio actual.");
      }
    });
    return out;
  }

  function pintarRevision() {
    var ul = $("#revision");
    ul.innerHTML = revisar().map(function (x) {
      return '<li class="' + x[0] + '"><span class="m">' + x[1] + "</span><span>" + esc(x[2]) + "</span></li>";
    }).join("");
  }

  function settingsJson() {
    return JSON.stringify({
      $schema: "https://json.schemastore.org/claude-code-settings.json",
      permissions: { allow: reglas("f-allow"), ask: reglas("f-ask"), deny: reglas("f-deny") }
    }, null, 2);
  }
  document.getElementById("copiarSettings").addEventListener("click", async function () {
    var ok = await CLI.copiar(settingsJson());
    CLI.aviso("#estadoSettings", ok ? "Copiado. Pégalo en .claude/settings.json (si ya tiene hooks, une los dos)." : "No se pudo copiar.");
  });

  /* ---------- 4. Métricas ---------- */
  function numero(t) {
    t = String(t || "").replace(/[\s  ]|US\$|\$/g, "");
    if (!t) return NaN;
    if (t.indexOf(",") >= 0 && t.indexOf(".") < 0) t = t.replace(",", ".");
    else t = t.replace(/,/g, "");
    return parseFloat(t);
  }
  function pintarMetricas() {
    METRICAS.forEach(function (m) {
      var b = numero(val("m-" + m.k + "-b")), c = numero(val("m-" + m.k + "-c"));
      var cel = document.getElementById("m-" + m.k + "-d");
      cel.className = "dif";
      if (isNaN(b) || isNaN(c)) { cel.textContent = ""; return; }
      var d = c - b;
      var pct = b ? " (" + (d >= 0 ? "+" : "") + Math.round((d / b) * 100) + " %)" : "";
      cel.textContent = (d > 0 ? "+" : "") + (Math.round(d * 10000) / 10000) + pct;
      if (m.color && d !== 0) cel.classList.add(d < 0 ? "bien" : "mal");
    });
  }

  /* ---------- 5. PLAN.md ---------- */
  function lista(id, vacio) {
    var t = val(id);
    if (!t) return vacio + "\n";
    return t.split(/\r?\n/).filter(function (l) { return l.trim(); }).map(function (l) { return /^\s*([-*]|\d+\.)\s/.test(l) ? l : "- " + l.trim(); }).join("\n") + "\n";
  }
  function plan() {
    var md = "# PLAN · " + (val("f-titulo") || "<título corto del cambio>") + "\n\n";
    md += "## 1. Objetivo\n" + (val("f-objetivo") || "<pendiente>") + "\n\n";
    md += "## 2. Evidencia\n" + (val("f-evidencia") || "<pendiente>") + "\n\n";
    md += "## 3. Archivos que se tocan\n" + lista("f-tocan", "<pendiente>") + "\n";
    md += "## 4. Fuera de alcance\n" + lista("f-fuera", "<pendiente>") + "\n";
    md += "## 5. Dependencias leídas\n" + lista("f-deps", "<pendiente>") + "\n";
    md += "## 6. Pruebas de aceptación\n| # | Dado | Cuando | Entonces | Prueba |\n|---|------|--------|----------|--------|\n";
    var celda = function (t) { return t.replace(/\|/g, "\\|").replace(/\r?\n/g, " "); };
    for (var i = 1; i <= 4; i++) {
      var d = val("t" + i + "dado"), c = val("t" + i + "cuando"), e = val("t" + i + "entonces"), p = val("t" + i + "prueba");
      if (d || c || e || p) md += "| A" + i + " | " + celda(d) + " | " + celda(c) + " | " + celda(e) + " | " + celda(p) + " |\n";
    }
    md += "\n## 7. Permisos de la sesión\n";
    [["allow", "f-allow"], ["ask", "f-ask"], ["deny", "f-deny"]].forEach(function (x) {
      var r = reglas(x[1]);
      md += "- " + x[0] + ":" + (r.length ? "\n" + r.map(function (l) { return "  - `" + l + "`"; }).join("\n") : " ninguna") + "\n";
    });
    md += "\n## 8. Riesgos y regresiones\n" + lista("f-riesgos", "<pendiente>") + "\n";
    md += "## 9. Orden de commits\n" + (val("f-commits") || "1. Prueba que falla.\n2. Corrección mínima.") + "\n\n";
    md += "## 10. Métricas\n| Métrica | Línea base | Con configuración |\n|---|---|---|\n";
    METRICAS.forEach(function (m) {
      md += "| " + m.t + " | " + (val("m-" + m.k + "-b") || "por medir") + " | " + (val("m-" + m.k + "-c") || "por medir") + " |\n";
    });
    md += "| Tiempo hasta verde | se mide al ejecutar | " + celda(val("f-verde") || "por definir") + " |\n";
    md += "| Regresiones | se mide al ejecutar | " + celda(val("f-regresiones") || "por definir") + " |\n";
    return md;
  }
  function pintarPlan() { $("#vistaPlan").textContent = plan(); }

  document.getElementById("bajarPlan").addEventListener("click", function () {
    CLI.descargar("PLAN.md", plan(), "text/markdown;charset=utf-8");
    CLI.aviso("#estadoPlan", "PLAN.md descargado. Ponlo en la raíz de botica-fefo.");
  });
  document.getElementById("copiarPlan").addEventListener("click", async function () {
    var ok = await CLI.copiar(plan());
    CLI.aviso("#estadoPlan", ok ? "PLAN.md copiado." : "No se pudo copiar.");
  });

  var t = 0;
  function todo() { pintarRevision(); pintarMetricas(); pintarPlan(); }
  document.addEventListener("input", function () { clearTimeout(t); t = setTimeout(todo, 150); });
  // cli.js rellena los campos guardados en DOMContentLoaded; este oyente se registró después y corre después.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", todo); else todo();
})();
