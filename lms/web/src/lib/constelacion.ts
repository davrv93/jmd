// Constelaciones de flores arayashiki que forman las letras J M D.
// Genera SVG como texto: lo usa el front (fondo y portada) y el script de las diapositivas,
// así el LMS y la PPT llevan el mismo dibujo. Determinista: mismas estrellas en cada carga.

type P = [number, number];

// Vértices de cada letra en una caja de 600 × 260. Cada letra es una lista de trazos.
const LETRAS: Record<string, P[][]> = {
  J: [
    [[40, 40], [100, 34], [160, 40]],
    [[100, 34], [104, 120], [100, 178], [82, 212], [50, 218], [30, 192]],
  ],
  M: [[[200, 220], [196, 40], [258, 132], [320, 40], [316, 220]]],
  D: [[[380, 40], [384, 220], [458, 206], [512, 150], [514, 100], [470, 52], [380, 40]]],
};

// Vértices donde florece una arayashiki en vez de una estrella.
const FLORES = new Set(["100,34", "30,192", "258,132", "196,40", "320,40", "380,40", "512,150"]);

// Tono de cada estrella: índigo, oro o teal (la paleta del LMS), elegido de forma determinista.
const TONOS = ["indigo", "oro", "teal"];
const tono = (r: () => number) => TONOS[r() < 0.5 ? 0 : r() < 0.6 ? 1 : 2];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Pétalo en punta (de loto), con la base en (0,0) y la punta hacia arriba.
const PETALO = (l: number, w: number) => `M0 0 Q${w} ${(-l * 0.45).toFixed(1)} 0 ${-l} Q${-w} ${(-l * 0.45).toFixed(1)} 0 0Z`;

// Loto de Shaka visto desde arriba: ocho pétalos en punta, otra corona de ocho por dentro
// y el centro dorado con sus semillas. Es la flor de cada vértice de las letras.
export function flor(x: number, y: number, r: number, rot = 0, cls = "flor"): string {
  const g0 = (rot * 180) / Math.PI;
  const capa = (n: number, l: number, w: number, giro: number, c: string) =>
    Array.from({ length: n }, (_, i) => `<path class="${c}" d="${PETALO(l, w)}" transform="rotate(${(g0 + giro + (i * 360) / n).toFixed(1)})"/>`).join("");
  const semillas = Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `<circle class="semilla" cx="${(Math.cos(a) * r * 0.12).toFixed(1)}" cy="${(Math.sin(a) * r * 0.12).toFixed(1)}" r="${(r * 0.045).toFixed(2)}"/>`;
  }).join("");
  return `<g class="${cls}" transform="translate(${x} ${y})">${capa(8, r, r * 0.34, 0, "p1")}${capa(8, r * 0.72, r * 0.28, 22.5, "p2")}<circle class="nucleo" r="${(r * 0.22).toFixed(1)}"/>${semillas}</g>`;
}

// Loto de perfil, como el trono de Shaka: pétalos que se abren hacia arriba desde la base.
export function lotoTrono(x: number, y: number, r: number): string {
  const p: string[] = [];
  const capas: [number, number, number, number][] = [
    [7, r * 0.55, r * 0.26, 78], // atrás: más pétalos, más abiertos
    [5, r * 0.75, r * 0.32, 58],
    [3, r * 0.95, r * 0.36, 30], // delante: los más altos
  ];
  capas.forEach(([n, l, w, abre], k) => {
    for (let i = 0; i < n; i++) {
      const ang = n === 1 ? 0 : -abre + (2 * abre * i) / (n - 1);
      p.push(`<path class="t${k}" d="${PETALO(l, w)}" transform="rotate(${ang.toFixed(1)})"/>`);
    }
  });
  return `<g class="trono" transform="translate(${x} ${y})">${p.join("")}<ellipse class="base" cx="0" cy="${(r * 0.06).toFixed(1)}" rx="${(r * 0.9).toFixed(1)}" ry="${(r * 0.12).toFixed(1)}"/></g>`;
}

// Pétalo suelto de sala que cae (el jardín de los sala gemelos).
function petaloCae(x: number, y: number, t: number, rot: number, d: number): string {
  return `<g class="cae" style="--d:${d.toFixed(1)}s"><path d="${PETALO(t, t * 0.45)}" transform="translate(${x} ${y}) rotate(${rot.toFixed(0)})"/></g>`;
}

// Las letras J M D como constelación: trazos finos, estrellas y flores en los vértices.
// Estrella mayor de cuatro puntas: marca los vértices principales en el estilo sobrio.
function astro(x: number, y: number, r: number, d: number): string {
  const k = r * 0.2;
  return `<path class="astro brilla" style="--d:${d}s" d="M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z"/>`;
}

export function jmd(opts: { x?: number; y?: number; escala?: number; dibujar?: boolean; flores?: boolean; clase?: string } = {}): string {
  const { x = 0, y = 0, escala = 1, dibujar = false, flores = false, clase = "" } = opts;
  const lineas: string[] = [];
  const nodos = new Map<string, P>();
  let n = 0;
  for (const trazos of Object.values(LETRAS)) {
    for (const t of trazos) {
      const d = t.map(([a, b], i) => `${i ? "L" : "M"}${a} ${b}`).join(" ");
      lineas.push(`<path class="traza${dibujar ? " dibuja" : ""}" style="--i:${n++}" d="${d}"/>`);
      for (const p of t) nodos.set(p.join(","), p);
    }
  }
  const puntos = [...nodos.entries()].map(([k, [a, b]], i) =>
    FLORES.has(k)
      ? flores
        ? flor(a, b, 22, (i * 0.7) % 6.28, "flor brilla")
        : astro(a, b, 11, (i % 5) * 0.6)
      : `<circle class="estrella ${TONOS[i % 3]} brilla" style="--d:${(i % 7) * 0.4}s" cx="${a}" cy="${b}" r="3.2"/>`,
  );
  return `<g${clase ? ` class="${clase}"` : ""} transform="translate(${x} ${y}) scale(${escala})">${lineas.join("")}${puntos.join("")}</g>`;
}

// Constelación: una polilínea de 3–5 estrellas unidas por trazos finos. Es lo que da al cielo su
// aire de mapa estelar sin competir con la lectura; se pinta muy tenue (clase «traza tenue»).
function constelacion(r: () => number, ancho: number, alto: number): string {
  const n = 3 + Math.floor(r() * 3);
  let x = r() * ancho, y = r() * alto;
  const pts: P[] = [[x, y]];
  for (let i = 1; i < n; i++) {
    x = Math.max(0, Math.min(ancho, x + (r() - 0.5) * 220));
    y = Math.max(0, Math.min(alto, y + (r() - 0.5) * 180));
    pts.push([x, y]);
  }
  const d = pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(0)} ${b.toFixed(0)}`).join(" ");
  const linea = `<path class="traza tenue" d="${d}"/>`;
  const nodos = pts.map(([a, b], i) => `<circle class="estrella ${tono(r)}${i % 2 ? " brilla" : ""}" style="--d:${(r() * 5).toFixed(1)}s" cx="${a.toFixed(0)}" cy="${b.toFixed(0)}" r="${(1.8 + r() * 1.2).toFixed(1)}"/>`).join("");
  return linea + nodos;
}

// Libro abierto como constelación: lomo central y dos páginas con el borde superior curvado,
// vértices como estrellas unidas por trazos finos y un par de «renglones» punteados por página.
// Caja base de 180 × 90 centrada en el lomo; `escala` y `rot` lo colocan en el cielo.
export function libro(x: number, y: number, escala = 1, rot = 0): string {
  const A: P = [0, -4], B: P = [0, 68];
  const L1: P = [-84, -22], L2: P = [-88, 54], R1: P = [84, -22], R2: P = [88, 54];
  const curva = (p: P, c: P, q: P) => `M${p[0]} ${p[1]} Q${c[0]} ${c[1]} ${q[0]} ${q[1]}`;
  const recta = (p: P, q: P) => `M${p[0]} ${p[1]} L${q[0]} ${q[1]}`;
  const trazos = [
    recta(A, B), // lomo
    curva(L1, [-44, -34], A), curva(A, [44, -34], R1), // bordes superiores
    curva(L2, [-44, 60], B), curva(B, [44, 60], R2), // bordes inferiores
    recta(L1, L2), recta(R1, R2), // cantos exteriores
  ].map((d) => `<path class="traza libro" d="${d}"/>`);
  const renglones = [
    [-70, 6, -16, 12], [-70, 24, -16, 30], [-72, 42, -22, 47],
    [16, 12, 70, 6], [16, 30, 70, 24], [22, 47, 72, 42],
  ].map(([a, b, c, d]) => `<path class="traza renglon" d="M${a} ${b} L${c} ${d}"/>`);
  const vertices: P[] = [A, B, L1, L2, R1, R2, [-44, -30], [44, -30]];
  const puntos = vertices.map(([a, b], i) =>
    i < 2
      ? astro(a, b, 7, i * 1.3)
      : `<circle class="estrella ${TONOS[i % 3]} brilla" style="--d:${(i * 0.7).toFixed(1)}s" cx="${a}" cy="${b}" r="3"/>`,
  );
  return `<g class="libro-g" transform="translate(${x} ${y}) rotate(${rot}) scale(${escala})">${trazos.join("")}${renglones.join("")}${puntos.join("")}</g>`;
}

// Arpa como constelación: columna, cuello curvo y caja de resonancia unidos por trazos, con las
// cuerdas punteadas entre el cuello y la caja. Caja base de 150 × 230 con la columna en x = 0.
export function arpa(x: number, y: number, escala = 1, rot = 0, dibujar = false): string {
  const cuello: P[] = [[0, 0], [30, -16], [64, -12], [98, 6], [132, 34]];
  const base: P = [0, 210];
  const enCuello = (cx: number) => {
    for (let i = 1; i < cuello.length; i++) {
      const [x0, y0] = cuello[i - 1], [x1, y1] = cuello[i];
      if (cx <= x1) return y0 + ((y1 - y0) * (cx - x0)) / (x1 - x0);
    }
    return cuello[cuello.length - 1][1];
  };
  const enCaja = (cx: number) => base[1] + ((cuello[4][1] - base[1]) * cx) / cuello[4][0];
  const cls = `traza arpa${dibujar ? " dibuja" : ""}`;
  const trazos = [
    `<path class="${cls}" style="--i:0" d="M${base[0]} ${base[1]} L0 0"/>`,
    `<path class="${cls}" style="--i:1" d="${cuello.map(([a, b], i) => `${i ? "L" : "M"}${a} ${b}`).join(" ")}"/>`,
    `<path class="${cls}" style="--i:2" d="M${base[0]} ${base[1]} L${cuello[4][0]} ${cuello[4][1]}"/>`,
  ];
  const cuerdas = [18, 36, 54, 72, 90, 108].map((cx) => `<path class="traza renglon" d="M${cx} ${enCuello(cx).toFixed(1)} L${cx} ${enCaja(cx).toFixed(1)}"/>`);
  const puntos = [
    astro(0, 0, 9, 0.4),
    astro(cuello[4][0], cuello[4][1], 8, 1.6),
    ...[cuello[1], cuello[2], cuello[3], base].map(([a, b], i) => `<circle class="estrella ${TONOS[i % 3]}" cx="${a}" cy="${b}" r="3.2"/>`),
  ];
  return `<g class="figura arpa-g" transform="translate(${x} ${y}) rotate(${rot}) scale(${escala})">${trazos.join("")}${cuerdas.join("")}${puntos.join("")}</g>`;
}

// El logo de JMD Learning (la estrella de cuatro puntas de la marca) como constelación: el contorno
// en trazos, oro en las cuatro puntas y estrellas en los cuatro vértices de dentro. Radio `r`.
export function logo(x: number, y: number, r = 80, dibujar = false, clase = ""): string {
  const k = r * 0.2;
  const v: P[] = [[0, -r], [k, -k], [r, 0], [k, k], [0, r], [-k, k], [-r, 0], [-k, -k]];
  const d = v.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join(" ") + "Z";
  const puntos = v.map(([a, b], i) => (i % 2 === 0 ? astro(a, b, 8, i * 0.5) : `<circle class="estrella" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="2.6"/>`));
  return `<g class="figura logo-g${clase ? ` ${clase}` : ""}" transform="translate(${x} ${y})"><path class="traza logo${dibujar ? " dibuja" : ""}" style="--i:0" d="${d}"/>${puntos.join("")}</g>`;
}

// Cielo completo: estrellas sueltas, unas constelaciones y una o varias JMD. Flores, pétalos y
// trono de loto son opcionales (los usa la PPT); el LMS va sobrio, solo con estrellas y trazos.
export function cielo(opts: { ancho?: number; alto?: number; semilla?: number; estrellas?: number; constelaciones?: number; flores?: number; petalos?: number; trono?: { x: number; y: number; r: number }; libros?: { x: number; y: number; escala?: number; rot?: number }[]; letras?: { x: number; y: number; escala: number; dibujar?: boolean; flores?: boolean; clase?: string }[]; arpas?: { x: number; y: number; escala?: number; rot?: number; dibujar?: boolean }[]; logos?: { x: number; y: number; r?: number; dibujar?: boolean; clase?: string }[] } = {}): string {
  const { ancho = 1600, alto = 1000, semilla = 40, estrellas = 140, constelaciones = 6, flores = 0, petalos = 0, trono, libros = [], letras = [], arpas = [], logos = [] } = opts;
  const r = rng(semilla);
  const out: string[] = [];
  for (let i = 0; i < constelaciones; i++) out.push(constelacion(r, ancho, alto));
  // Polvo de estrellas: la mayoría diminutas y quietas; una de cada tres parpadea despacio y una
  // de cada ocho es algo mayor. El color sale de la paleta, no del gris.
  for (let i = 0; i < estrellas; i++) {
    const grande = r() < 0.12;
    const rad = grande ? 1.7 + r() * 0.9 : 0.6 + r() * 0.8;
    const cls = `polvo ${tono(r)}${i % 3 === 0 ? " brilla" : ""}${grande ? " mayor" : ""}`;
    out.push(`<circle class="${cls}" style="--d:${(r() * 6).toFixed(1)}s" cx="${(r() * ancho).toFixed(0)}" cy="${(r() * alto).toFixed(0)}" r="${rad.toFixed(1)}"/>`);
  }
  for (const b of libros) out.push(libro(b.x, b.y, b.escala ?? 1, b.rot ?? 0));
  if (trono) out.push(lotoTrono(trono.x, trono.y, trono.r));
  for (let i = 0; i < petalos; i++) {
    out.push(petaloCae(+(r() * ancho).toFixed(0), +(r() * alto).toFixed(0), 7 + r() * 9, r() * 360, r() * 14));
  }
  for (let i = 0; i < flores; i++) {
    out.push(flor(+(r() * ancho).toFixed(0), +(r() * alto).toFixed(0), 6 + r() * 10, r() * 6.28, "flor deriva"));
  }
  for (const a of arpas) out.push(arpa(a.x, a.y, a.escala ?? 1, a.rot ?? 0, a.dibujar));
  for (const g of logos) out.push(logo(g.x, g.y, g.r, g.dibujar, g.clase));
  for (const l of letras) out.push(jmd(l));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${out.join("")}</svg>`;
}

// Colores del tema: morado del Real Madrid campeón, lila y oro de la Orejona.
export const PALETA = {
  noche: "#16052e",
  morado: "#2e0d5e",
  violeta: "#6a35c9",
  lila: "#c7b2ff",
  azulFlor: "#8fb8ff",
  oro: "#f2c14e",
  blanco: "#f7f2ff",
};

// Estilos del SVG para usarlo fuera del front (las diapositivas).
export const ESTILO_SVG = `
.polvo{fill:${PALETA.blanco};opacity:.55}
.traza{fill:none;stroke:${PALETA.lila};stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;opacity:.75}
.estrella{fill:${PALETA.blanco}}
.estrella.oro,.polvo.oro{fill:${PALETA.oro}}
.estrella.teal,.polvo.teal{fill:#7fe0d2}
.traza.libro{opacity:.6}.traza.renglon{opacity:.3;stroke-dasharray:3 5}
.flor .p1{fill:${PALETA.azulFlor};fill-opacity:.9;stroke:${PALETA.lila};stroke-width:.5}
.flor .p2{fill:#e4d8ff;fill-opacity:.95;stroke:${PALETA.lila};stroke-width:.4}
.flor .nucleo{fill:${PALETA.oro}}
.flor .semilla{fill:#8a5a00}
.flor.deriva{opacity:.35}
.astro{fill:#fff;filter:drop-shadow(0 0 6px rgba(226,184,74,.85))}
.trono path{stroke:${PALETA.lila};stroke-width:1;stroke-opacity:.5}
.trono .t0{fill:#4b2a8f;fill-opacity:.35}.trono .t1{fill:#6a49c4;fill-opacity:.32}.trono .t2{fill:${PALETA.azulFlor};fill-opacity:.22}
.trono .base{fill:${PALETA.oro};fill-opacity:.12}
.cae path{fill:#e9c8ff;fill-opacity:.45}`;
