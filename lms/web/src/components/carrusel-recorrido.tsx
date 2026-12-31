import { $, component$, useSignal, useStyles$, useVisibleTask$, type QRL } from "@builder.io/qwik";
import { sinMovimiento } from "~/lib/movimiento";
import type { TemaRecorrido } from "~/lib/recorrido";
import { Icon } from "./icon";
import agentes from "~/media/recorrido/agentes.webp";
import programar from "~/media/recorrido/programar.webp";
import datos from "~/media/recorrido/datos.webp";
import calidad from "~/media/recorrido/calidad.webp";
import diseno from "~/media/recorrido/diseno.webp";
import negocio from "~/media/recorrido/negocio.webp";

// Carrusel de /pase/recorrido/: una imagen por tema, con botón que filtra los cursos de ese tema.
// Se desliza con el dedo (scroll-snap), con las flechas o con los puntos. Avanza solo cada 7 s hasta
// que la persona lo toca o lo pausa; con «reducir movimiento» no avanza solo. Las imágenes son
// nocturnas, así que el texto va claro en los dos temas.

const PASO_MS = 7000;

const LAMINAS: { tema: TemaRecorrido; img: string; titulo: string; texto: string }[] = [
  { tema: "agentes", img: agentes, titulo: "Dirige a tus agentes", texto: "Del primer pedido a varios agentes que se reparten el trabajo." },
  { tema: "programar", img: programar, titulo: "Construye algo que funcione", texto: "Tu propia API, datos de la web y hasta un videojuego." },
  { tema: "datos", img: datos, titulo: "Pregúntale a tus datos", texto: "De un archivo suelto a un tablero para decidir." },
  { tema: "calidad", img: calidad, titulo: "Encuentra el fallo primero", texto: "Bots que prueban por ti y código revisado antes de publicar." },
  { tema: "diseno", img: diseno, titulo: "Haz que tu idea se vea", texto: "Prototipos, video con IA y tu propia voz." },
  { tema: "negocio", img: negocio, titulo: "Vende por internet", texto: "Tu tienda, tus comprobantes y un bot que atiende." },
];

const CSS = `
.carr { position: relative; margin: 0 0 1.1rem; border-radius: var(--r2); overflow: hidden; background: #0c0b1f; color: #fff; }
.carr-pista { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; }
.carr-pista::-webkit-scrollbar { display: none; }
.carr-lam { position: relative; flex: 0 0 100%; scroll-snap-align: start; scroll-snap-stop: always; height: clamp(17rem, 30vw, 22rem); display: flex; align-items: center; }
.carr-lam img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 80% 50%; }
.carr-lam::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(12,11,31,.86) 0%, rgba(12,11,31,.6) 34%, rgba(12,11,31,0) 64%); }
.carr-texto { position: relative; z-index: 1; padding: 0 4rem 1.4rem; max-width: 30rem; }
.carr-texto h2 { margin: 0 0 .4rem; font-size: 1.7rem; line-height: 1.15; letter-spacing: -.02em; color: #fff; text-wrap: balance; }
.carr-texto p { margin: 0 0 1rem; line-height: 1.45; color: #dcd9f2; }
.carr-flecha { position: absolute; z-index: 2; top: 50%; translate: 0 -50%; width: 2.6rem; height: 2.6rem; display: grid; place-items: center; border-radius: 50%; border: 0; background: rgba(12,11,31,.6); color: #fff; cursor: pointer; }
.carr-flecha:hover { background: rgba(12,11,31,.88); }
.carr-flecha.ant { left: .8rem; } .carr-flecha.sig { right: .8rem; }
.carr-pie { position: absolute; z-index: 2; left: 4rem; bottom: .7rem; display: flex; align-items: center; }
.carr-pie button { width: 1.6rem; height: 1.6rem; display: grid; place-items: center; padding: 0; border: 0; background: transparent; color: #fff; cursor: pointer; }
.carr-pie i { display: block; width: .5rem; height: .5rem; border-radius: 99px; background: rgba(255,255,255,.5); transition: width .2s var(--ease-sale), background .2s; }
.carr-pie [aria-current] i { width: 1.2rem; background: #e9bd52; }
.carr button:focus-visible { outline: 2px solid #c3b9ff; outline-offset: 2px; }
@media (max-width: 640px) {
  .carr-lam { height: 23rem; align-items: flex-end; }
  .carr-lam::after { background: linear-gradient(0deg, rgba(12,11,31,.95) 18%, rgba(12,11,31,.7) 46%, rgba(12,11,31,0) 72%); }
  .carr-lam img { height: 72%; }
  .carr-texto { padding: 0 1.1rem 3rem; }
  .carr-texto h2 { font-size: 1.4rem; }
  .carr-flecha { display: none; }
  .carr-pie { left: .7rem; }
}
@media (prefers-reduced-motion: reduce) { .carr-pie i { transition: none; } }
`;

export const CarruselRecorrido = component$((p: { cuantos: Record<string, number>; onTema$: QRL<(t: TemaRecorrido) => void> }) => {
  useStyles$(CSS);
  const pista = useSignal<HTMLDivElement>();
  const n = useSignal(0);
  const anda = useSignal(false);

  const ir = $((k: number) => {
    const el = pista.value;
    if (el) el.scrollTo({ left: ((k + LAMINAS.length) % LAMINAS.length) * el.clientWidth, behavior: sinMovimiento() ? "auto" : "smooth" });
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    anda.value = !sinMovimiento();
  });
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    if (!track(() => anda.value)) return;
    const t = setInterval(() => {
      if (!document.hidden && !pista.value?.parentElement?.matches(":hover")) void ir(n.value + 1);
    }, PASO_MS);
    cleanup(() => clearInterval(t));
  });

  return (
    <section class="carr" aria-roledescription="carrusel" aria-label="Temas del recorrido" data-testid="carrusel">
      <div
        ref={pista}
        class="carr-pista"
        onScroll$={(_, el) => (n.value = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))}
        onPointerDown$={() => (anda.value = false)}
      >
        {LAMINAS.map((l, i) => (
          <div key={l.tema} class="carr-lam" role="group" aria-roledescription="lámina" aria-label={`${i + 1} de ${LAMINAS.length}`} inert={i !== n.value}>
            <img src={l.img} alt="" width={1344} height={640} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
            <div class="carr-texto">
              <h2>{l.titulo}</h2>
              <p>{l.texto}</p>
              <button type="button" class="btn" onClick$={() => { anda.value = false; return p.onTema$(l.tema); }}>
                {`Ver ${p.cuantos[l.tema] ?? 0} ${p.cuantos[l.tema] === 1 ? "curso" : "cursos"}`}
              </button>
            </div>
          </div>
        ))}
      </div>
      <button type="button" class="carr-flecha ant" aria-label="Lámina anterior" onClick$={() => { anda.value = false; return ir(n.value - 1); }}><Icon name="chevronLeft" size={18} /></button>
      <button type="button" class="carr-flecha sig" aria-label="Lámina siguiente" onClick$={() => { anda.value = false; return ir(n.value + 1); }}><Icon name="chevronRight" size={18} /></button>
      <div class="carr-pie">
        {LAMINAS.map((l, i) => (
          <button key={l.tema} type="button" aria-label={l.titulo} aria-current={i === n.value ? "true" : undefined} onClick$={() => { anda.value = false; return ir(i); }}><i /></button>
        ))}
        <button type="button" aria-label={anda.value ? "Pausar el carrusel" : "Reanudar el carrusel"} onClick$={() => (anda.value = !anda.value)}>
          <Icon key={String(anda.value)} name={anda.value ? "pausa" : "play"} size={14} />
        </button>
      </div>
    </section>
  );
});
