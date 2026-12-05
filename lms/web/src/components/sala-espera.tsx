import { component$, Slot, useSignal, useVisibleTask$ } from "@builder.io/qwik";
import { cielo } from "~/lib/constelacion";
import { conGsap, dibujarConstelacion, titilar } from "~/lib/movimiento";

// Cielo propio de la sala de espera del LIVE: el momento en que el alumno espera a que empiece la
// clase. Es SVG en línea y se ve completo sin JS; con movimiento permitido, GSAP dibuja las
// constelaciones y hace titilar despacio las estrellas mayores.
const CIELO_ESPERA = cielo({ ancho: 720, alto: 420, semilla: 7, estrellas: 70, constelaciones: 3 });

export const SalaEspera = component$(() => {
  const raiz = useSignal<HTMLElement>();

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    let parar: (() => void) | void;
    void conGsap((gsap) => {
      const svg = raiz.value?.querySelector("svg");
      if (!svg) return;
      const a = dibujarConstelacion(gsap, svg, 0.15);
      const b = titilar(gsap, Array.from(svg.querySelectorAll(".polvo.mayor")));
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
