'use strict';
// p5 escucha el acelerómetro al arrancar. Dentro del iframe del LIVE ese permiso no existe y el navegador llena la
// consola de avisos. Aquí no se usan sensores: se ignoran esos dos eventos antes de cargar p5.
(() => {
  const original = window.addEventListener;
  window.addEventListener = function (tipo, ...resto) {
    if (tipo === 'devicemotion' || tipo === 'deviceorientation') return;
    return original.call(this, tipo, ...resto);
  };
})();
