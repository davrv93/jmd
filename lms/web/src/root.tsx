import { component$ } from "@builder.io/qwik";
import { QwikCityProvider, RouterOutlet } from "@builder.io/qwik-city";
import { RouterHead } from "./components/router-head/router-head";

import "./tokens.css";
import "./global.css";

// Noche es el tema por defecto; «light» lo fuerza claro y «auto» deja decidir al sistema.
const TEMA_INICIAL = `try{var t=localStorage.getItem("lms.tema");if(t!=="auto")document.documentElement.setAttribute("data-theme",t==="light"?"light":"dark")}catch(e){document.documentElement.setAttribute("data-theme","dark")}try{if(location.pathname==="/"&&!matchMedia("(prefers-reduced-motion: reduce)").matches){var h=document.documentElement;h.classList.add("cielo-intro");setTimeout(function(){h.classList.remove("cielo-intro")},2500)}}catch(e){}`;

// Pide la sesión y los datos de la página apenas llega el HTML, sin esperar a que baje la aplicación: lib/api.ts usa esas
// respuestas. Los datos, solo si en este navegador ya se entró (lms.dentro); si falla, la página los pide como siempre. Quien
// ya entró y abre la portada va directo a su inicio (si la sesión venció, de ahí vuelve a la entrada).
const ADELANTO = `try{(function(){var i=localStorage.getItem("lms.dentro");if(location.pathname==="/"&&!location.search&&/^\\/[a-z]/.test(i||"")){location.replace(i);return}var a=window.__antes={},p=location.pathname,v="/api/v1/",m;function f(u){a[v+u]=fetch(v+u,{credentials:"same-origin"}).catch(function(){return null})}f("me");var d=localStorage.getItem("lms.dentro");if(!d)return;if(p==="/courses/"||p==="/inicio/"||p==="/grades/"){f("courses?detalle=1");f("certificados")}if(p==="/courses/"||p==="/inicio/"||p==="/perfil/"||p==="/horario/")f("horario");if(p==="/inicio/"||p==="/catalogo/")f("catalogo");if(p==="/perfil/")f("certificados");if(p==="/grades/")f("grades");if((m=/^\\/lessons\\/([\\w.-]+)\\/$/.exec(p))){f("lessons/"+m[1]);f("lessons/"+m[1]+"/questions");f("certificados")}if((m=/^\\/courses\\/([\\w.-]+)\\/$/.exec(p))){f("courses/"+m[1]);f("courses/"+m[1]+"/exercises");f("horario");f("certificados")}})()}catch(e){}`;

// Recién publicada una versión, algún archivo puede faltar unos segundos y el navegador se quedaría con ese «no existe» guardado.
// Si falla al abrir la página, lo vuelve a pedir sin caché y recarga (una vez por minuto). Más tarde no recarga: podría borrar
// lo que la persona está escribiendo.
const REPARA = `addEventListener("error",function(e){var t=e.target,u=t&&(t.href||t.src);if(!u||!/\\/build\\/q-/.test(u)||performance.now()>15000||window.__repara)return;window.__repara=1;try{var a=+sessionStorage.getItem("lms.repara");if(Date.now()-a<60000)return;sessionStorage.setItem("lms.repara",Date.now())}catch(x){return}setTimeout(function(){var l=[].map.call(document.querySelectorAll('link[href^="/build/"],script[src^="/build/"]'),function(n){return n.href||n.src});l.push(u);Promise.all(l.map(function(v){return fetch(v,{cache:"reload"})})).then(function(){location.reload()},function(){})},1500)},true)`;

export default component$(() => {
  return (
    <QwikCityProvider>
      <head>
        <meta charset="utf-8" />
        {/* Tema guardado (claro/oscuro) antes del primer pintado; «auto» no pone nada y manda el sistema. */}
        <script dangerouslySetInnerHTML={TEMA_INICIAL} />
        <script dangerouslySetInnerHTML={REPARA} />
        <script dangerouslySetInnerHTML={ADELANTO} />
        <RouterHead />
      </head>
      <body lang="es">
        <RouterOutlet />
      </body>
    </QwikCityProvider>
  );
});
