// Movimiento con GSAP, cargado solo cuando hace falta.
//
// GSAP (~28 KB comprimido) no va en el arranque de ninguna página: `conGsap` lo importa después
// de pintar, cuando el navegador queda libre, y solo si la persona no pidió reducir el movimiento.
// Todo lo animado parte de un estado ya visible: si GSAP no llega, la página está completa igual.

type Gsap = typeof import("gsap").gsap;

let cargando: Promise<Gsap | null> | null = null;

export const sinMovimiento = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function libre(): Promise<void> {
  return new Promise((ok) => {
    const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    if (ric) ric(() => ok(), { timeout: 600 });
    else setTimeout(ok, 120);
  });
}

// Mismos valores que tokens.css (--ease-sale y --dur-*), en el idioma de GSAP.
export const EASE_SALE = "expo.out";
export const DUR = { rapida: 0.12, media: 0.22, lenta: 0.48, astro: 2.4 } as const;

export function cargarGsap(): Promise<Gsap | null> {
  if (sinMovimiento()) return Promise.resolve(null);
  cargando ??= libre()
    .then(() => import("gsap"))
    .then((m) => m.gsap ?? m.default)
    .catch(() => null);
  return cargando;
}

// Ejecuta `fn` con GSAP si hay movimiento permitido; si no, no hace nada.
export async function conGsap(fn: (gsap: Gsap) => void | (() => void)): Promise<(() => void) | void> {
  const gsap = await cargarGsap();
  if (!gsap) return;
  return fn(gsap) ?? undefined;
}

// Dibuja los trazos de una constelación (path o polyline con clase .traza) uno tras otro y hace
// aparecer sus estrellas. Los trazos ya se ven sin GSAP; aquí solo se «escriben» de nuevo.
export function dibujarConstelacion(gsap: Gsap, raiz: Element, retraso = 0): () => void {
  const trazos = Array.from(raiz.querySelectorAll<SVGGeometryElement>(".traza"));
  const lineas = Array.from(raiz.querySelectorAll<SVGLineElement>(".atlas .linea"));
  const estrellas = raiz.querySelectorAll(".estrella, .astro, .atlas .nucleo");
  const tl = gsap.timeline({ delay: retraso });
  // Líneas del atlas: llevan pathLength="1", así que se «escriben» de 1 a 0 sin medir nada.
  if (lineas.length) {
    gsap.set(lineas, { strokeDasharray: 1, strokeDashoffset: 1 });
    tl.to(lineas, { strokeDashoffset: 0, duration: 0.9, ease: "power2.out", stagger: 0.07 }, 0);
  }
  for (const t of trazos) {
    const largo = typeof t.getTotalLength === "function" ? t.getTotalLength() : 300;
    gsap.set(t, { strokeDasharray: largo, strokeDashoffset: largo });
    tl.to(t, { strokeDashoffset: 0, duration: Math.min(1.1, 0.25 + largo / 500), ease: "power2.out" }, "<0.18");
  }
  if (estrellas.length) tl.from(estrellas, { opacity: 0, scale: 0.4, transformOrigin: "50% 50%", duration: DUR.lenta, ease: EASE_SALE, stagger: 0.04 }, 0.1);
  return () => tl.kill();
}

// Titileo lento de estrellas sueltas, para fondos donde se espera (sala de espera del LIVE).
export function titilar(gsap: Gsap, estrellas: Element[]): () => void {
  const tweens = estrellas.map((e, i) =>
    gsap.to(e, { opacity: 0.25, duration: 2 + (i % 5) * 0.6, ease: "sine.inOut", yoyo: true, repeat: -1, delay: (i % 7) * 0.4 }),
  );
  return () => tweens.forEach((t) => t.kill());
}
