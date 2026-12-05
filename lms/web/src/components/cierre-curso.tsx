import { component$, useSignal, useVisibleTask$ } from "@builder.io/qwik";
import { Link } from "@builder.io/qwik-city";
import { Icon } from "~/components/icon";
import { conGsap, dibujarConstelacion } from "~/lib/movimiento";
import type { Certificate } from "~/lib/api";

// Cierre de un curso cuyas clases ya pasaron. Sustituye al anillo de avance, que en un curso
// terminado se leía como deuda («0 % · Sin empezar»). Cada sesión es una estrella: encendida si el
// alumno completó sus pasos, tenue si no. El trazo une todas, porque el curso sí ocurrió. Se ve
// completo sin JS; con movimiento permitido, GSAP vuelve a «escribir» la constelación una vez.

const ANCHO = 280;
const ALTO = 72;

/** Estrellas repartidas en un arco suave, con un vaivén fijo por índice para que no sea una regla. */
function puntos(n: number): { x: number; y: number }[] {
  const m = Math.max(n, 1);
  return Array.from({ length: m }, (_, i) => {
    const t = m === 1 ? 0.5 : i / (m - 1);
    const arco = Math.sin(t * Math.PI) * 26;
    const vaiven = ((i * 37) % 11) - 5;
    return { x: 14 + t * (ANCHO - 28), y: ALTO - 16 - arco + vaiven };
  });
}

/** Polvo fijo de fondo: con una o dos sesiones, el cielo no se queda en un punto suelto. */
const POLVO = Array.from({ length: 14 }, (_, i) => ({
  // Secuencia R2: reparte los puntos sin amontonarlos ni formar columnas.
  x: +(5 + (((i + 1) * 0.7548777) % 1) * (ANCHO - 10)).toFixed(1),
  y: +(5 + (((i + 1) * 0.5698403) % 1) * (ALTO - 10)).toFixed(1),
  r: i % 4 === 0 ? 1.1 : 0.7,
}));

const fechaLarga = (ms: number) =>
  new Date(ms).toLocaleDateString("es-PE", { day: "numeric", month: "long", timeZone: "America/Lima" });

export const CierreCurso = component$(
  (props: { hechas: boolean[]; fin: number; cert: Certificate | null; repasar: string | null }) => {
    const raiz = useSignal<SVGSVGElement>();

    // eslint-disable-next-line qwik/no-use-visible-task
    useVisibleTask$(({ cleanup }) => {
      let parar: (() => void) | void;
      void conGsap((gsap) => (raiz.value ? dibujarConstelacion(gsap, raiz.value, 0.1) : undefined)).then((f) => (parar = f));
      cleanup(() => parar?.());
    });

    const ps = puntos(props.hechas.length);
    const vistas = props.hechas.filter(Boolean).length;
    const total = props.hechas.length;
    const todas = total > 0 && vistas === total;
    const cert = props.cert;

    return (
      <section class="cierre" aria-labelledby="cierre-t" data-testid="cierre-curso">
        <svg ref={raiz} class="cierre-cielo" viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-label={`${vistas} de ${total} sesiones completadas`}>
          {POLVO.map((p, i) => <circle key={`p${i}`} class="cierre-polvo" cx={p.x} cy={p.y} r={p.r} />)}
          {ps.length > 1 && <polyline class="traza" points={ps.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} />}
          {ps.map((p, i) => (
            <circle key={i} class={props.hechas[i] ? "astro" : "estrella apagada"} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r={props.hechas[i] ? 4.2 : 3.4} />
          ))}
        </svg>
        <div class="cierre-texto">
          <h2 id="cierre-t">{todas ? "Completaste el curso" : "El curso terminó"}</h2>
          <p>
            Última clase: {fechaLarga(props.fin)}. {vistas > 0 && <>Completaste {vistas} de {total} {total === 1 ? "sesión" : "sesiones"}.</>}
            {!todas && " Las sesiones siguen abiertas para repasar."}
          </p>
          {!cert && <p class="cierre-nota">Tu certificado aparecerá en <Link href="/grades/">Logros</Link> cuando el instructor lo emita.</p>}
        </div>
        <div class="cierre-acciones">
          {cert?.url_pdf && (
            <a class="btn" href={cert.url_pdf} target="_blank" rel="noopener">
              <Icon name="award" size={15} /> Ver certificado
            </a>
          )}
          {props.repasar && (
            <Link class={`btn${cert?.url_pdf ? " ghost" : ""}`} href={`/lessons/${props.repasar}/`}>
              <Icon name="play" size={15} /> Repasar
            </Link>
          )}
        </div>
      </section>
    );
  },
);
