import { component$ } from "@builder.io/qwik";
import { QwikCityProvider, RouterOutlet } from "@builder.io/qwik-city";
import { RouterHead } from "./components/router-head/router-head";

import "./tokens.css";
import "./global.css";

// Noche es el tema por defecto; «light» lo fuerza claro y «auto» deja decidir al sistema.
const TEMA_INICIAL = `try{var t=localStorage.getItem("lms.tema");if(t!=="auto")document.documentElement.setAttribute("data-theme",t==="light"?"light":"dark")}catch(e){document.documentElement.setAttribute("data-theme","dark")}try{if(location.pathname==="/"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var h=document.documentElement;h.classList.add("cielo-intro");setTimeout(function(){h.classList.remove("cielo-intro")},2500)}}catch(e){}`;

export default component$(() => {
  return (
    <QwikCityProvider>
      <head>
        <meta charset="utf-8" />
        {/* Tema guardado (claro/oscuro) antes del primer pintado; «auto» no pone nada y manda el sistema. */}
        <script dangerouslySetInnerHTML={TEMA_INICIAL} />
        <RouterHead />
      </head>
      <body lang="es">
        <RouterOutlet />
      </body>
    </QwikCityProvider>
  );
});
