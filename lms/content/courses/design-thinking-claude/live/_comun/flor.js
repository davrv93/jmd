/* Lámina «El carrito, de semilla a flor». Recorre las 13 estaciones ya resueltas y hace crecer la flor con cada una.
   Sin este archivo la lámina muestra la flor abierta y todas las estaciones. Sin formularios: funciona en el marco LIVE. */
(function () {
  "use strict";
  var flor = document.getElementById("flor"); if (!flor) return;
  var items = [].slice.call(flor.querySelectorAll(".flor-mov li")), N = items.length; if (!N) return;
  var etapa = document.getElementById("flor-etapa"), cuenta = document.getElementById("flor-cuenta"), lado = flor.querySelector(".flor-lado");
  var paso = 1, todo = false, reloj = 0;
  function el(tag, attrs, texto) { var n = document.createElement(tag); for (var k in attrs) n.setAttribute(k, attrs[k]); if (texto) n.textContent = texto; return n; }

  // ruta de 13 puntos, agrupada por movimiento
  var ruta = el("div", { class: "flor-ruta", role: "group", "aria-label": "Estaciones" }), puntos = [];
  [].forEach.call(flor.querySelectorAll(".flor-mov"), function (mov) {
    var tramo = el("span", { class: "tramo" });
    [].forEach.call(mov.querySelectorAll("li"), function (li) {
      var n = items.indexOf(li) + 1, b = el("button", { type: "button", class: li.className, "aria-label": "Estación " + li.querySelector("b").textContent.trim() });
      b.addEventListener("click", function () { parar(); todo = false; ir(n); });
      puntos.push(b); tramo.appendChild(b);
    });
    ruta.appendChild(tramo);
  });
  var bAnt = el("button", { type: "button", class: "boton sec" }, "Anterior");
  var bSig = el("button", { type: "button", class: "boton" }, "Siguiente");
  var bCrece = el("button", { type: "button", class: "boton sec" }, "Ver crecer");
  var bTodo = el("button", { type: "button", class: "boton texto", "aria-pressed": "false" }, "Ver todas");
  var mando = el("div", { class: "flor-mando" }); [bAnt, bSig, bCrece, bTodo].forEach(function (b) { mando.appendChild(b); });
  lado.insertBefore(ruta, lado.firstChild); lado.appendChild(mando);

  function nombreEtapa(n) { var p = n / N; return n >= N ? "Flor abierta" : p < 0.25 ? "Semilla" : p < 0.5 ? "Brote" : p < 0.85 ? "Toma forma" : "Concreta"; }
  function pinta() {
    var s = flor.style, n = paso;
    s.setProperty("--tallo", Math.min(1, n / 9).toFixed(3));
    s.setProperty("--h1", n >= 2 ? 1 : 0); s.setProperty("--h2", n >= 4 ? 1 : 0); s.setProperty("--h3", n >= 6 ? 1 : 0); s.setProperty("--h4", n >= 8 ? 1 : 0);
    s.setProperty("--capullo", n >= 9 && n < 12 ? 1 : 0);
    s.setProperty("--petalo", n < 10 ? 0 : n === 10 ? 0.3 : n === 11 ? 0.55 : n === 12 ? 0.8 : 1);
    s.setProperty("--centro", n >= 12 ? 1 : 0);
    flor.setAttribute("data-paso", String(n));
    flor.classList.toggle("paso-a-paso", !todo);
    items.forEach(function (li, i) { li.classList.toggle("actual", i === n - 1); });
    [].forEach.call(flor.querySelectorAll(".flor-mov"), function (m) { m.classList.toggle("actual", !!m.querySelector("li.actual")); });
    puntos.forEach(function (b, i) { b.classList.toggle("hecha", i < n - 1); b.classList.toggle("actual", i === n - 1); if (i === n - 1) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
    if (etapa) etapa.textContent = nombreEtapa(n);
    if (cuenta) cuenta.textContent = "Estación " + n + " de " + N;
    bAnt.disabled = n <= 1; bSig.disabled = n >= N && !todo ? false : n >= N;
    bSig.textContent = n >= N ? "Ver todas" : "Siguiente";
    bSig.hidden = todo; bAnt.hidden = todo;
    bTodo.textContent = todo ? "Paso a paso" : "Ver todas"; bTodo.setAttribute("aria-pressed", String(todo)); bTodo.hidden = n >= N && !todo;
    bCrece.textContent = reloj ? "Pausar" : "Ver crecer";
  }
  function ir(n) { paso = Math.max(1, Math.min(N, n)); pinta(); }
  function parar() { if (reloj) { clearInterval(reloj); reloj = 0; } }
  bAnt.addEventListener("click", function () { parar(); ir(paso - 1); });
  bSig.addEventListener("click", function () { parar(); if (paso >= N) { todo = true; pinta(); } else ir(paso + 1); });
  bTodo.addEventListener("click", function () { parar(); todo = !todo; if (todo) paso = N; pinta(); });
  bCrece.addEventListener("click", function () {
    if (reloj) { parar(); pinta(); return; }
    todo = false; if (paso >= N) paso = 0;
    ir(paso + 1);
    reloj = setInterval(function () { if (paso >= N) { parar(); pinta(); return; } ir(paso + 1); }, 2600);
    pinta();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.target.closest && ev.target.closest("input, textarea, select")) return;
    if (ev.key === "ArrowRight") { parar(); if (!todo) ir(paso + 1); } else if (ev.key === "ArrowLeft") { parar(); if (!todo) ir(paso - 1); }
  });
  pinta();
})();
