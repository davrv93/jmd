// Animación del cielo con GSAP (lo carga lib/movimiento.ts cuando el navegador queda libre).
//
// - Entrada (solo el login, una vez): cada figura se enciende estrella por estrella en el orden de su
//   trazo (data-o, ver lib/atlas.ts) y la línea la sigue; los halos florecen al final.
// - Ambiente: las estrellas brillantes respiran despacio y de vez en cuando cruza una estrella fugaz.
//   Dentro de la app es más escaso (menos estrellas y fugaces muy de tarde en tarde).
// Sin GSAP, o con movimiento reducido, el cielo queda completo y quieto.

type Gsap = typeof import("gsap").gsap;
const SVG = "http://www.w3.org/2000/svg";
const orden = (el: Element) => Number((el as HTMLElement).dataset.o ?? 0);

/** ¿Sigue oculto el cielo esperando la entrada? Lo marca el script de arranque de root.tsx. */
export const esperaEntrada = () => document.documentElement.classList.contains("cielo-intro");

function entrada(gsap: Gsap, raices: Element[]) {
  const html = document.documentElement;
  const tl = gsap.timeline();
  // El JMD del login (extras) va primero; las figuras ocultas en esta pantalla no ocupan turno.
  const figuras = [...raices.slice(1), raices[0]]
    .flatMap((r) => Array.from(r.querySelectorAll(".atlas:not(.asterismo):not(.jmd-fondo)")))
    .filter((g) => g.getBoundingClientRect().width > 0);
  const asterismos = raices.flatMap((r) => Array.from(r.querySelectorAll(".atlas.asterismo")));
  // Quitar la clase y fijar el «desde» en el mismo cuadro: from() lee el valor de la hoja de estilos.
  html.classList.remove("cielo-intro");
  figuras.forEach((g, fi) => {
    const nuc = g.querySelectorAll(".nucleo"), hal = g.querySelectorAll(".halo, .destello"), lin = g.querySelectorAll(".linea");
    const n = Math.max(1, ...Array.from(nuc, orden));
    const paso = Math.min(0.03, 1.5 / n);
    const t0 = fi * 0.28;
    gsap.set(lin, { animation: "none" });
    tl.from(nuc, { opacity: 0, scale: 0, transformOrigin: "50% 50%", duration: 0.5, ease: "back.out(3)", stagger: (_i: number, el: Element) => orden(el) * paso }, t0);
    tl.fromTo(lin, { strokeDasharray: 1, strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.45, ease: "power2.out", stagger: (_i: number, el: Element) => orden(el) * paso }, t0 + 0.06);
    tl.from(hal, { opacity: 0, scale: 0.2, transformOrigin: "50% 50%", duration: 1.1, ease: "expo.out", stagger: (_i: number, el: Element) => orden(el) * paso }, t0 + 0.25);
  });
  if (asterismos.length) tl.from(asterismos, { opacity: 0, duration: 1.4, ease: "power1.out", stagger: 0.15 }, 0.2);
  return () => tl.kill();
}

function respirar(gsap: Gsap, raices: Element[], max: number) {
  const halos = raices.flatMap((r) => Array.from(r.querySelectorAll(".atlas .halo"))).slice(0, max);
  const tweens = halos.map((h, i) =>
    gsap.to(h, { opacity: 0.3, scale: 0.8, transformOrigin: "50% 50%", duration: 1.8 + (i % 5) * 0.45, ease: "sine.inOut", yoyo: true, repeat: -1, delay: (i % 7) * 0.35 }),
  );
  const destellos = raices.flatMap((r) => Array.from(r.querySelectorAll(".atlas .destello")));
  if (destellos.length) tweens.push(gsap.to(destellos, { rotation: 45, transformOrigin: "50% 50%", duration: 7, ease: "sine.inOut", yoyo: true, repeat: -1 }));
  return () => tweens.forEach((t) => t.kill());
}

function fugaces(gsap: Gsap, svg: SVGSVGElement | null, cada: [number, number]) {
  if (!svg) return () => {};
  const vb = svg.viewBox.baseVal;
  const linea = document.createElementNS(SVG, "line");
  linea.setAttribute("class", "fugaz");
  linea.setAttribute("pathLength", "1");
  svg.appendChild(linea);
  let llamada: ReturnType<Gsap["delayedCall"]> | null = null;
  let tl: ReturnType<Gsap["timeline"]> | null = null;
  const lanzar = () => {
    const x = vb.width * (0.2 + Math.random() * 0.7), y = vb.height * Math.random() * 0.45;
    const largo = 140 + Math.random() * 160, ang = (200 + Math.random() * 25) * (Math.PI / 180);
    linea.setAttribute("x1", String(x));
    linea.setAttribute("y1", String(y));
    linea.setAttribute("x2", String(x + Math.cos(ang) * largo));
    linea.setAttribute("y2", String(y - Math.sin(ang) * largo));
    tl = gsap.timeline()
      .set(linea, { strokeDasharray: "0.28 1.4", strokeDashoffset: 0.28, opacity: 0 })
      .to(linea, { opacity: 1, duration: 0.15, ease: "power1.out" })
      .to(linea, { strokeDashoffset: -1, duration: 0.85, ease: "power2.in" }, 0)
      .to(linea, { opacity: 0, duration: 0.3, ease: "power1.in" }, 0.6);
    llamada = gsap.delayedCall(cada[0] + Math.random() * (cada[1] - cada[0]), lanzar);
  };
  llamada = gsap.delayedCall(cada[0] * 0.5, lanzar);
  return () => {
    llamada?.kill();
    tl?.kill();
    linea.remove();
  };
}

/** Anima el cielo. `login` decide la intensidad; la entrada solo corre si el cielo la está esperando. */
export function animarCielo(gsap: Gsap, cielo: Element, extras: Element[], login: boolean): () => void {
  const raices = [cielo, ...extras];
  const paradas = [
    esperaEntrada() ? entrada(gsap, raices) : () => {},
    respirar(gsap, login ? raices : [cielo], login ? 40 : 10),
    fugaces(gsap, cielo.querySelector("svg"), login ? [4, 9] : [16, 30]),
  ];
  return () => paradas.forEach((p) => p());
}
