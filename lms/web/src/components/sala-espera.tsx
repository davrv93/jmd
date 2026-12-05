import { component$, Slot, useSignal, useVisibleTask$ } from "@builder.io/qwik";
import { atlas, DEFS_ATLAS, polvo, viaLactea } from "~/lib/atlas";
import { conGsap, dibujarConstelacion, titilar } from "~/lib/movimiento";

// Cielo propio de la sala de espera del LIVE: el momento en que el alumno espera a que empiece la
// clase. Es SVG en línea y se ve completo sin JS; con movimiento permitido, GSAP dibuja las
// constelaciones y hace titilar despacio las estrellas mayores.
const CIELO_ESPERA = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${DEFS_ATLAS}${viaLactea(3, 200, 720, 420)}${polvo(7, 120, 720, 420)}${atlas.orion(70, 120, 0.9, -4)}${atlas.cruz(610, 250, 0.9, 12)}${atlas.logo(560, 90, 0.42)}${atlas.arpa(250, 250, 0.55, -8)}</svg>`;

export const SalaEspera = component$(() => {
  const raiz = useSignal<HTMLElement>();

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    let parar: (() => void) | void;
    void conGsap((gsap) => {
      const svg = raiz.value?.querySelector("svg");
      if (!svg) return;
      const a = dibujarConstelacion(gsap, svg, 0.15);
      const b = titilar(gsap, Array.from(svg.querySelectorAll(".atlas .halo")));
      return () => (a(), b());
    }).then((f) => (parar = f));
    cleanup(() => parar?.());
  });

  return (
    <div class="sala-espera" ref={raiz}>
      <div class="sala-espera-cielo" aria-hidden="true" dangerouslySetInnerHTML={CIELO_ESPERA} />
      <div class="sala-espera-texto">
        <Slot />
      </div>
    </div>
  );
});
