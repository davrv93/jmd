/* Tema antes de pintar: lo elegido por la persona (localStorage) o el del sistema. Valores «light» | «dark»
 * (los mismos que lee el motor de Rosa 3D en html[data-tema]). */
(function () {
  var t = null;
  try { t = localStorage.getItem("entrevista-tema"); } catch (e) { /* sin almacenamiento */ }
  if (t !== "light" && t !== "dark") t = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.setAttribute("data-tema", t);
})();
