/* Vista del profe: todos los retos, en orden de llegada. Se abre con /mi-reto/todos?k=<CLAVE_PROFE>. */
(function () {
  "use strict";
  var BASE = location.pathname.replace(/[^/]*$/, "");
  var app = document.getElementById("app");
  var k = new URLSearchParams(location.search).get("k") || "";
  function h(tag, at, hijos) {
    var e = document.createElement(tag);
    for (var x in at || {}) { if (at[x] == null) continue; if (x === "text") e.textContent = at[x]; else e.setAttribute(x, at[x]); }
    (hijos || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function pintar(lista) {
    app.textContent = "";
    app.appendChild(h("h1", { text: lista.length + (lista.length === 1 ? " reto" : " retos") }));
    var boton = h("button", { type: "button", class: "boton sec", text: "Copiar todo como texto" });
    boton.addEventListener("click", function () {
      var t = lista.map(function (r) { return "• " + r.nombre + ": " + r.problema + " (A quién le pasa: " + r.quien + ")"; }).join("\n");
      navigator.clipboard.writeText(t).then(function () { var a = document.getElementById("aviso"); a.textContent = "Copiado"; a.classList.add("ver"); setTimeout(function () { a.classList.remove("ver"); }, 2000); });
    });
    app.appendChild(h("div", { class: "fila" }, [boton]));
    var cont = h("div", { class: "lista" });
    lista.slice().reverse().forEach(function (r) {
      var hora = new Date(r.creado * 1000).toLocaleString("es-PE", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      cont.appendChild(h("article", null, [
        h("h2", null, [h("a", { href: BASE + r.slug, target: "_blank", rel: "noopener", text: r.nombre })]),
        h("p", { text: r.problema }),
        h("p", { class: "nota", text: "A quién le pasa: " + r.quien + (r.entrevistar ? " · Entrevistará a: " + r.entrevistar : "") }),
        h("p", { class: "pie", text: hora })]));
    });
    app.appendChild(cont);
  }
  function cargar() {
    fetch(BASE + "api/todos?k=" + encodeURIComponent(k), { cache: "no-store" }).then(function (r) { return r.json().then(function (b) { return { ok: r.ok, b: b }; }); })
      .then(function (x) { if (!x.ok) { app.textContent = ""; app.appendChild(h("h1", { text: "Clave incorrecta" })); return; } pintar(x.b); },
        function () { app.textContent = ""; app.appendChild(h("p", { class: "error", text: "Sin conexión." })); });
  }
  cargar(); setInterval(function () { if (!document.hidden) cargar(); }, 15000);
})();
