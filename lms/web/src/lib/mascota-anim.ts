// Movimiento de la mascota (components/mascota-arpa.tsx) con GSAP, que carga lib/movimiento.ts.
//
// Una animación por estado. La expresión fija de cada estado (ojos, cejas, boca, inclinación) ya la
// pone el CSS del componente; aquí solo va lo que se mueve: respirar, parpadear, cuerdas que vibran y
// notas que suben. Las notas son paths propios (corchea, corcheas y semicorcheas unidas, clave de sol
// y destellos de estrella), nunca emojis ni fuentes; suben con vaivén, giran un poco, se desvanecen y
// se borran solas. Pocas a la vez y solo transformaciones y opacidad, para que no pese.
//
// animarMascota devuelve la función que lo para todo y deja la mascota como la dibujó el SVG.

type Gsap = typeof import("gsap").gsap;
type Anim = { kill(): unknown };
type Estado = "reposo" | "escuchando" | "pensando" | "hablando" | "celebrando" | "animando";
type Forma = keyof typeof FORMAS;

const NS = "http://www.w3.org/2000/svg";
const PIE = "70 111"; // punto de apoyo: ahí se mece, respira y aterriza
const CARA = "82.5 83";
const OJO_I = "72 80";
const OJO_D = "93 80";

// Formas dibujadas en un cuadro de ~18 de alto, con la cabeza de la nota en el origen.
// Cabeza ovalada e inclinada, en coordenadas relativas para poder moverla.
const cabeza = (dx = 0, dy = 0) => `M${+(dx - 4.3).toFixed(1)} ${+(dy + 1.3).toFixed(1)}c-.3-2.8 3-5 6-4.7c2.2.2 3.2 1.9 2.4 3.9c-.8 2.2-4 3.4-6.4 3c-1.2-.3-1.8-1.1-2-2.2z`;
const CABEZA = cabeza();
export const FORMAS = {
  corchea: `${CABEZA}M3.2-.2V-15.4H4.9V-.6ZM4.9-15.4C5.3-11.8 10.8-10.8 9.8-4.8C9.4-3 8.6-2.2 8.6-2.2C9.2-5.8 7.8-8.7 4.9-9.6Z`,
  corcheas: `${CABEZA}${cabeza(11, -3)}M3.2-.2V-15.4H4.9V-.6ZM14.2-3.2V-18.4H15.9V-3.6ZM3.2-15.4L15.9-18.9V-15.9L3.2-12.4Z`,
  semicorcheas: `${CABEZA}${cabeza(11, -3)}M3.2-.2V-15.4H4.9V-.6ZM14.2-3.2V-18.4H15.9V-3.6ZM3.2-15.4L15.9-18.9V-16.4L3.2-12.9ZM3.2-11L15.9-14.5V-12L3.2-8.5Z`,
  // De trazo: espiral, tallo y gancho con su punto.
  clave: "M1.7 3.9C1.6 6.1-2.3 6.2-2.6 3.4C-2.9.3.7-1.9 3.3-.5C6.5 1.3 5.6 7.1 1 7.4C-4.4 7.8-6.7 2.6-4 -1.7C-1.6-5.5 2.7-8.4 3.4-13.1C3.8-16.1 2.4-18.7.7-17.6C-1.3-16.3-.8-11 .2-5L1.9 9.7C2.2 12.4-.4 13.7-2.1 12.5",
  destello: "M0-6.5C.6-1.7 1.7-.6 6.5 0C1.7.6.6 1.7 0 6.5C-.6 1.7-1.7.6-6.5 0C-1.7-.6-.6-1.7 0-6.5Z",
};
const ORO = "var(--atlas-oro, #f2c14e)";
const TEAL = "var(--atlas-teal, #7fe0d2)";
const ESTRELLA = "var(--atlas-estrella, #f3f0ff)";
const TONOS = [ORO, TEAL, ESTRELLA];

const azar = (a: number, b: number) => a + Math.random() * (b - a);
const uno = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];

type Nota = { x: number; y: number; forma?: Forma; color?: string; escala?: number; dur?: number; subida?: number; deriva?: number; amp?: number; giro?: number };

export function animarMascota(gsap: Gsap, raiz: Element, estado: Estado): () => void {
  const $ = <T extends Element = SVGGElement>(s: string) => raiz.querySelector<T>(s);
  const capa = $(".ma-notas");
  if (!capa) return () => {};
  const salto = $(".ma-salto"), mecer = $(".ma-mecer"), cara = $(".ma-cara"), cejas = $(".ma-cejas");
  const sombra = $(".ma-sombra"), joya = $(".ma-joya"), mejillas = $(".ma-mejillas");
  const ojoI = $(".ma-ojo.ma-i"), ojoD = $(".ma-ojo.ma-d"), canta = $(".ma-b-canta");
  const cuerdas = Array.from(raiz.querySelectorAll<SVGPathElement>(".ma-cuerda"));
  const animados = [salto, mecer, cara, cejas, sombra, joya, mejillas, ojoI, ojoD, canta].filter(Boolean) as Element[];

  // Lo que corre: lo efímero sale solo de la lista al terminar; lo que se repite queda hasta parar.
  const vivas = new Set<Anim>();
  const guarda = <T extends Anim & { then(f: () => void): unknown }>(a: T): T => {
    vivas.add(a);
    a.then(() => vivas.delete(a));
    return a;
  };
  const siempre = (a: Anim) => (vivas.add(a), a);
  /** Repite `fn` cada [min, max] segundos (al azar), hasta que se pare todo. */
  const cada = (min: number, max: number, fn: () => void, primera = azar(min, max)) => {
    let t: Anim = gsap.delayedCall(primera, function paso() {
      fn();
      t = gsap.delayedCall(azar(min, max), paso);
    });
    siempre({ kill: () => t.kill() });
  };

  // ---- Piezas ----
  let notas = 0;
  const nota = (o: Nota, max: number) => {
    if (notas >= max) return;
    const forma = o.forma ?? "corchea";
    const g = document.createElementNS(NS, "g");
    const p = document.createElementNS(NS, "path");
    g.setAttribute("class", "ma-nota");
    p.setAttribute("d", FORMAS[forma]);
    const color = o.color ?? uno(TONOS);
    if (forma === "clave") Object.assign(p.style, { fill: "none", stroke: color, strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round" });
    else p.style.fill = color;
    g.appendChild(p);
    capa.appendChild(g);
    notas++;
    const dur = o.dur ?? 2.2, escala = o.escala ?? 0.8, amp = o.amp ?? 3, giro = o.giro ?? 12;
    gsap.set(g, { x: o.x, y: o.y, scale: 0.2, opacity: 0, transformOrigin: "50% 50%" });
    const tl = gsap.timeline({ onComplete: () => (g.remove(), notas--) });
    tl.to(g, { scale: escala, opacity: 1, duration: 0.4, ease: "back.out(2.2)" }, 0)
      .to(g, { y: o.y - (o.subida ?? 60), x: o.x + (o.deriva ?? 0), duration: dur, ease: "sine.out" }, 0)
      .to(g, { opacity: 0, duration: dur * 0.4, ease: "power1.in" }, dur * 0.6)
      // vaivén: tres medias ondas de seno, con un giro que acompaña
      .fromTo(p, { x: -amp, rotation: -giro }, { x: amp, rotation: giro, transformOrigin: "50% 50%", duration: dur / 3, ease: "sine.inOut", yoyo: true, repeat: 2 }, 0);
    guarda(tl);
  };
  // Destello de estrella: aparece girando y se apaga casi en su sitio.
  const destello = (x: number, y: number, escala = 0.7, color = ORO) =>
    nota({ x, y, forma: "destello", color, escala, dur: 0.9, subida: 8, amp: 0, giro: 0 }, 14);

  const pulsar = (i: number, fuerza = 1) => {
    const c = cuerdas[i];
    if (!c) return;
    const [x, a, b] = (c.dataset.c ?? "").split(" ").map(Number);
    const m = ((a + b) / 2).toFixed(1);
    const d = (v: number) => `M${x} ${a}Q${+(x + v * fuerza).toFixed(2)} ${m} ${x} ${b}`;
    const tl = gsap.timeline();
    for (const v of [2.6, -2.1, 1.6, -1.15, 0.7, -0.35, 0]) tl.to(c, { attr: { d: d(v) }, duration: 0.045, ease: "sine.inOut" });
    tl.fromTo(c, { strokeWidth: 1.15 + 0.7 * fuerza, opacity: 1 }, { strokeWidth: 1.15, opacity: 0.9, duration: 0.32, ease: "power1.out", clearProps: "strokeWidth,opacity" }, 0);
    guarda(tl);
  };
  const glisando = (paso = 0.035) => cuerdas.forEach((_c, i) => guarda(gsap.delayedCall(i * paso, () => pulsar(i, 0.9))));

  const parpadeo = (lento = false) => {
    const ojos = [ojoI, ojoD].filter(Boolean);
    const tl = gsap.timeline();
    const cerrar = (t: number) => {
      ojos.forEach((o, i) => tl.to(o, { scaleY: 0.08, svgOrigin: i ? OJO_D : OJO_I, duration: lento ? 0.11 : 0.07, ease: "power2.in" }, t));
      ojos.forEach((o, i) => tl.to(o, { scaleY: 1, svgOrigin: i ? OJO_D : OJO_I, duration: lento ? 0.2 : 0.13, ease: "power2.out" }, t + (lento ? 0.13 : 0.08)));
    };
    cerrar(0);
    if (!lento && Math.random() < 0.25) cerrar(0.28); // a veces, doble
    guarda(tl);
  };
  const parpadear = (min = 2.4, max = 5.2, lento = false) => cada(min, max, () => parpadeo(lento));

  const respirar = (dur = 2.4, cuanto = 0.028) =>
    siempre(gsap.to(mecer, { scaleY: 1 + cuanto, scaleX: 1 - cuanto * 0.4, svgOrigin: PIE, duration: dur, ease: "sine.inOut", yoyo: true, repeat: -1 }));
  const mecerse = (grados: number, dur: number, el: Element | null = mecer, origen = PIE) => {
    if (!el) return;
    gsap.set(el, { rotation: -grados, svgOrigin: origen });
    siempre(gsap.to(el, { rotation: grados, svgOrigin: origen, duration: dur, ease: "sine.inOut", yoyo: true, repeat: -1 }));
  };
  const brillo = () => guarda(gsap.timeline()
    .to(joya, { scale: 1.45, rotation: 45, svgOrigin: "27 11.4", duration: 0.32, ease: "back.out(3)" })
    .to(joya, { scale: 1, rotation: 90, svgOrigin: "27 11.4", duration: 0.5, ease: "sine.inOut" }));

  // Las notas nacen entre las cuerdas.
  const desdeCuerdas = () => ({ x: azar(42, 70), y: azar(42, 66) });

  // ---- Un estado, una animación ----
  const estados: Record<Estado, () => void> = {
    reposo() {
      respirar();
      mecerse(1.6, 3.8, cara, CARA);
      parpadear();
      cada(4, 8, brillo, 2);
    },

    escuchando() {
      guarda(gsap.timeline()
        .from(ojoI, { scale: 0.8, svgOrigin: OJO_I, duration: 0.55, ease: "back.out(3)" }, 0)
        .from(ojoD, { scale: 0.8, svgOrigin: OJO_D, duration: 0.55, ease: "back.out(3)" }, 0)
        .from(cejas, { y: 2, duration: 0.45, ease: "back.out(3)" }, 0.05)
        .from(mecer, { rotation: 3, svgOrigin: PIE, duration: 0.7, ease: "back.out(2)" }, 0));
      respirar(2.2, 0.022);
      // «Ajá»: dos asentimientos cortos de vez en cuando.
      cada(2.4, 4.2, () => guarda(gsap.timeline()
        .to(cara, { y: 1.4, duration: 0.14, ease: "sine.inOut", yoyo: true, repeat: 3 })), 1.2);
      // Las cuerdas resuenan apenas con lo que oye.
      cada(1.6, 3, () => pulsar(Math.floor(azar(0, cuerdas.length)), 0.35));
      parpadear(2.8, 5.6);
    },

    pensando() {
      respirar(3, 0.02);
      mecerse(1.4, 3.2);
      siempre(gsap.to(cara, { x: 1.3, duration: 2.6, ease: "sine.inOut", yoyo: true, repeat: -1 }));
      cada(1.5, 2.3, () => nota({
        x: azar(44, 62), y: azar(30, 40), forma: Math.random() < 0.7 ? "corchea" : "corcheas",
        color: uno([ESTRELLA, TEAL]), escala: azar(0.5, 0.7), dur: 3.6, subida: azar(44, 58), deriva: azar(6, 14), amp: 2.2,
      }, 3), 0.4);
      cada(3, 6, brillo, 1.5);
      parpadear(3, 6);
    },

    hablando() {
      // Pulso de 0,5 s: en cada tiempo se pulsa una cuerda; cada dos, sale una nota.
      siempre(gsap.to(mecer, { y: -1.2, duration: 0.25, ease: "sine.inOut", yoyo: true, repeat: -1 }));
      mecerse(1.8, 2);
      let tiempo = 0;
      const pulso = gsap.delayedCall(0.5, function golpe() {
        pulsar(Math.floor(azar(0, cuerdas.length)), azar(0.6, 1));
        if (tiempo++ % 2 === 0) {
          const f = Math.random();
          nota({
            ...desdeCuerdas(), forma: f < 0.55 ? "corchea" : f < 0.85 ? "corcheas" : "semicorcheas",
            escala: azar(0.6, 0.95), dur: azar(2, 2.6), subida: azar(56, 76), deriva: azar(-16, 10), amp: azar(2.5, 4),
          }, 4);
        }
        pulso.restart(true);
      });
      siempre(pulso);
      // Sílabas: la boca abre y cierra a ritmo irregular, con pausas como entre frases.
      let silaba: Anim | null = null;
      const hablar = () => {
        const pausa = Math.random() < 0.12;
        silaba = gsap.to(canta, {
          scaleY: pausa ? 0.3 : azar(0.45, 1), scaleX: azar(0.92, 1.06), svgOrigin: "82.5 88.4",
          duration: pausa ? 0.28 : azar(0.09, 0.17), ease: "sine.inOut", onComplete: hablar,
        });
      };
      hablar();
      siempre({ kill: () => silaba?.kill() });
      parpadear(2.6, 4.8);
    },

    celebrando() {
      const saltar = (n: number) => {
        const grande = n === 0;
        const alto = grande ? 20 : 13;
        const tl = gsap.timeline();
        tl.to(mecer, { scaleY: 0.9, scaleX: 1.07, svgOrigin: PIE, duration: 0.14, ease: "power2.out" })
          .addLabel("arriba")
          .to(salto, { y: -alto, duration: 0.3, ease: "power2.out" }, "arriba")
          .to(mecer, { scaleY: 1.06, scaleX: 0.96, svgOrigin: PIE, duration: 0.18, ease: "power2.out" }, "arriba")
          .to(sombra, { scale: 0.62, opacity: 0.08, svgOrigin: "72 113.6", duration: 0.3, ease: "power2.out" }, "arriba")
          .to(mecer, { scaleY: 1, scaleX: 1, svgOrigin: PIE, duration: 0.2, ease: "sine.out" }, "arriba+=0.18")
          // En lo alto: guiño apretado, la joya brilla y las cuerdas hacen un glisando.
          .to(ojoD, { scale: 1.25, svgOrigin: OJO_D, duration: 0.12, ease: "power2.out", yoyo: true, repeat: 1 }, "arriba+=0.2")
          .call(() => {
            glisando();
            brillo();
            const cuantas = grande ? 6 : 3;
            for (let i = 0; i < cuantas; i++) {
              const f = Math.random();
              nota({
                x: azar(30, 96), y: azar(26, 60), forma: f < 0.4 ? "corchea" : f < 0.7 ? "corcheas" : f < 0.9 ? "semicorcheas" : "clave",
                escala: azar(0.6, 1), dur: azar(1.7, 2.4), subida: azar(60, 90), deriva: azar(-24, 24), amp: azar(3, 5),
              }, 9);
            }
            for (let i = 0; i < (grande ? 5 : 3); i++) destello(azar(8, 116), azar(-14, 50), azar(0.5, 0.95), i % 2 ? ESTRELLA : ORO);
          }, [], "arriba+=0.22")
          .to(salto, { y: 0, duration: 0.26, ease: "power2.in" }, "arriba+=0.3")
          .to(sombra, { scale: 1, opacity: 0.22, svgOrigin: "72 113.6", duration: 0.26, ease: "power2.in" }, "arriba+=0.3")
          .to(mecer, { scaleY: 0.92, scaleX: 1.06, svgOrigin: PIE, duration: 0.08, ease: "power2.out" }, "arriba+=0.56")
          .to(mecer, { scaleY: 1, scaleX: 1, svgOrigin: PIE, duration: 0.6, ease: "elastic.out(1, 0.4)" });
        guarda(tl);
        // Tres saltos (uno grande y dos de eco); después se queda contenta, meciéndose.
        if (n < 2) guarda(gsap.delayedCall(1.35, () => saltar(n + 1)));
        else guarda(gsap.delayedCall(1.6, () => {
          mecerse(3, 0.9);
          cada(1.2, 2, () => nota({ ...desdeCuerdas(), escala: azar(0.6, 0.85), subida: azar(50, 70), deriva: azar(-12, 12) }, 3), 0.3);
          cada(1.4, 2.6, () => destello(azar(10, 112), azar(-6, 40), azar(0.45, 0.7)), 0.6);
        }));
      };
      saltar(0);
      siempre(gsap.to(mejillas, { opacity: 0.85, duration: 0.8, ease: "sine.inOut", yoyo: true, repeat: -1 }));
    },

    animando() {
      // Se mece despacio, como quien acompaña; una sola nota suave, y otra mucho después.
      respirar(3.2, 0.024);
      mecerse(2, 2.6);
      siempre(gsap.to(mejillas, { opacity: 0.95, duration: 1.6, ease: "sine.inOut", yoyo: true, repeat: -1 }));
      const suave = () => {
        pulsar(1, 0.5);
        nota({ x: 50, y: 52, forma: "corchea", color: TEAL, escala: 1, dur: 4, subida: 74, deriva: 8, amp: 3.2, giro: 8 }, 1);
      };
      cada(7, 9, suave, 0.9);
      parpadear(3.4, 6, true);
    },
  };

  (estados[estado] ?? estados.reposo)();

  return () => {
    for (const a of vivas) a.kill();
    vivas.clear();
    gsap.killTweensOf(cuerdas);
    capa.replaceChildren();
    notas = 0;
    gsap.set(animados, { clearProps: "all" });
    for (const el of animados) el.removeAttribute("style");
    for (const c of cuerdas) {
      const [x, a, b] = (c.dataset.c ?? "").split(" ").map(Number);
      c.setAttribute("d", `M${x} ${a}Q${x} ${((a + b) / 2).toFixed(1)} ${x} ${b}`);
      c.removeAttribute("style");
    }
  };
}
