import { component$, useSignal, useVisibleTask$ } from "@builder.io/qwik";
import { entrada } from "~/lib/cielo";
import { conGsap } from "~/lib/movimiento";

const CIELO = entrada();

/** El cielo animado de la entrada (lib/cielo-anim.ts). Dentro de la app es una imagen quieta: ver .cielo.tenue en global.css. */
export const CieloEntrada = component$(() => {
  const ref = useSignal<HTMLElement>();
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    let parar: (() => void) | void;
    let vivo = true;
    void conGsap((gsap) => {
      if (!vivo || !ref.value) return;
      void import("~/lib/cielo-anim").then((m) => {
        if (vivo && ref.value) parar = m.animarCielo(gsap, ref.value, Array.from(document.querySelectorAll(".jmd-svg")), true);
      });
    });
    cleanup(() => {
      vivo = false;
      parar?.();
    });
  });
  return <div ref={ref} class="cielo" dangerouslySetInnerHTML={CIELO} />;
});
