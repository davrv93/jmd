// Constelaciones con oficio de atlas estelar: cada estrella tiene magnitud (tamaño y halo), las
// líneas son finas y se detienen antes de tocar la estrella, y las figuras de fondo son asterismos
// reales (Cruz del Sur, Orión, Osa Mayor, Casiopea) además de las tres de la marca: las letras JMD,
// el arpa y la estrella del logo. Todo es SVG en texto y determinista: sin JS en el navegador.
//
// Magnitud como en astronomía: 0 es la más brillante (núcleo grande, halo y destello en cruz),
// 4 la más tenue (un punto). Los colores salen de clases: oro, teal o, por defecto, blanco lila.

type Estrella = [x: number, y: number, mag: number, tono?: "oro" | "teal"];
type Figura = { estrellas: Estrella[]; lineas: [number, number][]; cuerdas?: [number, number, number, number][] };

const RADIO = [3.6, 2.8, 2.1, 1.5, 1.05];
const r1 = (n: number) => +n.toFixed(1);

/** Generador determinista (LCG) para que cada carga dibuje las mismas estrellas. */
function rng(semilla: number) {
  let s = semilla >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

// Densifica una figura: cada línea larga se parte con estrellas intermedias (tenues, apenas fuera
// de la recta) para que el trazo vaya de luz en luz, y alrededor se siembra un campo de estrellas
// débiles que le da cuerpo, como una zona rica del cielo.
function densa(f: Figura, semilla: number, paso: number, campo: number): Figura & { campo: Estrella[] } {
  const r = rng(semilla);
  const estrellas = [...f.estrellas];
  const lineas: [number, number][] = [];
  for (const [a, b] of f.lineas) {
    const [x1, y1] = estrellas[a], [x2, y2] = estrellas[b];
    const L = Math.hypot(x2 - x1, y2 - y1);
    const n = Math.floor(L / paso);
    let prev = a;
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1) + (r() - 0.5) * 0.12 / (n + 1);
      const nx = -(y2 - y1) / L, ny = (x2 - x1) / L, d = (r() - 0.5) * 5;
      estrellas.push([+(x1 + (x2 - x1) * t + nx * d).toFixed(1), +(y1 + (y2 - y1) * t + ny * d).toFixed(1), r() < 0.3 ? 3 : 4]);
      lineas.push([prev, estrellas.length - 1]);
      prev = estrellas.length - 1;
    }
    lineas.push([prev, b]);
  }
  const xs = f.estrellas.map((p) => p[0]), ys = f.estrellas.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs) - 30, Math.max(...xs) + 30], [y0, y1] = [Math.min(...ys) - 30, Math.max(...ys) + 30];
  const extra: Estrella[] = Array.from({ length: campo }, () => [+(x0 + r() * (x1 - x0)).toFixed(1), +(y0 + r() * (y1 - y0)).toFixed(1), 4]);
  return { estrellas, lineas, cuerdas: f.cuerdas, campo: extra };
}

function figura(f0: Figura, o: { x: number; y: number; escala?: number; rot?: number; clase?: string; dibujar?: boolean; etiqueta?: string; paso?: number; campo?: number; semilla?: number }): string {
  const e = o.escala ?? 1;
  const f = densa(f0, o.semilla ?? Math.round(o.x * 7 + o.y * 13), (o.paso ?? 34) / e, o.campo ?? 0);
  const out: string[] = [];
  for (const [x, y] of f.campo) out.push(`<circle class="mota" cx="${x}" cy="${y}" r="${r1(0.55 / e)}" style="opacity:.45"/>`);
  // Orden de aparición a lo largo del trazo (data-o): GSAP enciende estrellas y líneas en ese orden.
  const orden = new Map<number, number>();
  for (const [a, b] of f.lineas) for (const v of [a, b]) if (!orden.has(v)) orden.set(v, orden.size);
  const oDe = (v: number) => orden.get(v) ?? orden.size + v;
  // Líneas: se recortan en cada punta según el tamaño de la estrella, como en una carta celeste.
  f.lineas.forEach(([a, b], i) => {
    const [x1, y1, m1] = f.estrellas[a];
    const [x2, y2, m2] = f.estrellas[b];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    const g1 = (RADIO[m1] + 3.2) / e, g2 = (RADIO[m2] + 3.2) / e;
    if (L <= g1 + g2) return;
    const ux = dx / L, uy = dy / L;
    out.push(`<line class="linea${o.dibujar ? " dibuja" : ""}" style="--i:${i}" data-o="${Math.max(oDe(a), oDe(b))}" pathLength="1" x1="${r1(x1 + ux * g1)}" y1="${r1(y1 + uy * g1)}" x2="${r1(x2 - ux * g2)}" y2="${r1(y2 - uy * g2)}"/>`);
  });
  for (const [x1, y1, x2, y2] of f.cuerdas ?? []) out.push(`<line class="cuerda" x1="${r1(x1)}" y1="${r1(y1)}" x2="${r1(x2)}" y2="${r1(y2)}"/>`);
  f.estrellas.forEach(([x, y, m, tono], i) => {
    const r = RADIO[m] / e;
    const c = tono ? ` ${tono}` : "";
    const d = ` data-o="${oDe(i)}"`;
    if (m <= 1) out.push(`<circle class="halo${c}"${d} cx="${x}" cy="${y}" r="${r1(r * 4.2)}"/>`);
    if (m === 0) {
      const l = r * 4.5;
      out.push(`<path class="destello${c}"${d} d="M${r1(x - l)} ${y}H${r1(x + l)}M${x} ${r1(y - l)}V${r1(y + l)}"/>`);
    }
    out.push(`<circle class="nucleo${c}"${d} cx="${x}" cy="${y}" r="${r1(r)}"/>`);
  });
  if (o.etiqueta) out.push(`<text class="rotulo" x="0" y="${r1(-14 / e)}" font-size="${r1(9 / e)}">${o.etiqueta}</text>`);
  const t = `translate(${o.x} ${o.y})${o.rot ? ` rotate(${o.rot})` : ""}${e !== 1 ? ` scale(${e})` : ""}`;
  return `<g class="atlas${o.clase ? ` ${o.clase}` : ""}" transform="${t}">${out.join("")}</g>`;
}

// Letras JMD en una caja de 560 × 260: el gancho de la J, la M con sus dos picos y el arco de la D
// llevan varias estrellas de magnitud distinta, no solo vértices.
const JMD: Figura = {
  estrellas: [
    // J (0–7)
    [44, 44, 3], [104, 38, 0, "oro"], [164, 46, 3], [108, 104, 4], [106, 158, 2], [92, 204, 2, "teal"], [62, 222, 4], [36, 198, 3],
    // M (8–14)
    [198, 222, 1], [200, 132, 4], [206, 42, 1, "oro"], [258, 140, 2], [310, 44, 1], [316, 134, 4], [320, 222, 2, "teal"],
    // D (15–21)
    [382, 42, 1], [384, 132, 4], [386, 222, 2], [448, 50, 3], [498, 86, 3], [518, 136, 1, "oro"], [496, 186, 4],
    [450, 214, 3],
  ],
  lineas: [
    [0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [5, 6], [6, 7],
    [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14],
    [15, 16], [16, 17], [15, 18], [18, 19], [19, 20], [20, 21], [21, 22], [22, 17],
  ],
};

// Arpa: columna apenas arqueada, cuello en S y caja de resonancia en diagonal, con cuerdas tenues
// del cuello a la caja. Caja de 150 × 240, pie de la columna en (0, 220).
const ARPA: Figura = (() => {
  const estrellas: Estrella[] = [
    [0, 220, 2], [-7, 150, 4], [-5, 76, 3], [4, 0, 0, "oro"], // columna (0–3)
    [38, -16, 3], [74, -8, 2], [104, 14, 4], [134, 42, 1, "teal"], // cuello (4–7)
    [90, 104, 3], [44, 164, 4], // caja de resonancia (8–9)
  ];
  const cuello = [estrellas[3], estrellas[4], estrellas[5], estrellas[6], estrellas[7]];
  const yCuello = (x: number) => {
    for (let i = 1; i < cuello.length; i++) if (x <= cuello[i][0]) {
      const [a, b] = cuello[i - 1], [c, d] = cuello[i];
      return b + ((d - b) * (x - a)) / (c - a);
    }
    return cuello[cuello.length - 1][1];
  };
  const yCaja = (x: number) => 220 + ((42 - 220) * x) / 134;
  const cuerdas = [20, 34, 48, 62, 76, 90, 104, 118].map((x): [number, number, number, number] => [x, yCuello(x) + 5, x, yCaja(x) - 5]);
  return { estrellas, lineas: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0]], cuerdas };
})();

// La estrella de cuatro puntas del logo: puntas brillantes, vértices interiores tenues y una estrella
// central apenas visible. Radio 100.
const LOGO: Figura = (() => {
  const R = 100, k = 21;
  const v: Estrella[] = [[0, -R, 0, "oro"], [k, -k, 4], [R, 0, 1], [k, k, 4], [0, R, 1], [-k, k, 4], [-R, 0, 1], [-k, -k, 4], [0, 0, 3, "oro"]];
  return { estrellas: v, lineas: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0]] };
})();

// Asterismos reales (proyección simple, norte arriba; la Cruz del Sur se ve desde Lima).
const CRUZ_DEL_SUR: Figura = { estrellas: [[0, 0, 1, "oro"], [6, 92, 0], [-40, 46, 1], [38, 38, 2], [18, 58, 4]], lineas: [[0, 1], [2, 3]] };
const ORION: Figura = {
  estrellas: [[0, 0, 0, "oro"], [86, 10, 1], [44, -34, 3], [34, 76, 1], [46, 81, 1], [58, 86, 1], [22, 150, 2], [100, 144, 0], [48, 112, 4]],
  lineas: [[0, 2], [2, 1], [0, 3], [1, 5], [3, 4], [4, 5], [3, 6], [5, 7]],
};
const OSA_MAYOR: Figura = {
  estrellas: [[0, 0, 1, "oro"], [6, 44, 1], [56, 58, 2], [66, 24, 3], [104, 30, 1], [138, 42, 1], [178, 72, 1]],
  lineas: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]],
};
const CASIOPEA: Figura = { estrellas: [[0, 0, 2], [34, -26, 2], [64, 4, 1, "teal"], [100, -12, 2], [128, 16, 3]], lineas: [[0, 1], [1, 2], [2, 3], [3, 4]] };

export const atlas = {
  jmd: (x: number, y: number, escala = 1, o: { clase?: string; dibujar?: boolean } = {}) => figura(JMD, { x, y, escala, campo: 70, ...o }),
  arpa: (x: number, y: number, escala = 1, rot = 0, o: { clase?: string; dibujar?: boolean } = {}) => figura(ARPA, { x, y, escala, rot, campo: 45, ...o }),
  logo: (x: number, y: number, escala = 1, o: { clase?: string; dibujar?: boolean } = {}) => figura(LOGO, { x, y, escala, campo: 30, paso: 28, ...o }),
  cruz: (x: number, y: number, escala = 1, rot = 0) => figura(CRUZ_DEL_SUR, { x, y, escala, rot, clase: "asterismo", campo: 14, paso: 30 }),
  orion: (x: number, y: number, escala = 1, rot = 0) => figura(ORION, { x, y, escala, rot, clase: "asterismo", campo: 22, paso: 30 }),
  osa: (x: number, y: number, escala = 1, rot = 0) => figura(OSA_MAYOR, { x, y, escala, rot, clase: "asterismo", campo: 18, paso: 30 }),
  casiopea: (x: number, y: number, escala = 1, rot = 0) => figura(CASIOPEA, { x, y, escala, rot, clase: "asterismo", campo: 14, paso: 30 }),
};

/** Halo de las estrellas brillantes: un único degradado por SVG. */
export const DEFS_ATLAS = `<defs><radialGradient id="halo-atlas"><stop offset="0" stop-color="currentColor" stop-opacity=".55"/><stop offset=".35" stop-color="currentColor" stop-opacity=".16"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></radialGradient><linearGradient id="velo-atlas" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity="0"/><stop offset=".5" stop-color="currentColor" stop-opacity=".07"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>`;

/** Vía láctea: una banda diagonal de estrellas finísimas, más densa al centro (gaussiana), sobre un
 *  velo de luz muy tenue. Da textura al cielo sin competir con las figuras. */
export function viaLactea(semilla: number, n: number, ancho: number, alto: number): string {
  const r = rng(semilla);
  const gauss = () => (r() + r() + r() + r() - 2) / 2; // aprox. normal, desvío ~0,58
  const [ax, ay, bx, by] = [0, alto * 0.95, ancho, alto * 0.05];
  const L = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / L, ny = (bx - ax) / L;
  const ang = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
  const out: string[] = [`<rect class="velo" x="${-L}" y="-260" width="${2 * L}" height="520" transform="translate(${ancho / 2} ${alto / 2}) rotate(${ang.toFixed(1)})"/>`];
  for (let i = 0; i < n; i++) {
    const t = r(), d = gauss() * 170;
    const x = ax + (bx - ax) * t + nx * d, y = ay + (by - ay) * t + ny * d;
    out.push(`<circle class="mota" cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(0.35 + r() * 0.45).toFixed(2)}" style="opacity:${(0.2 + r() * 0.5).toFixed(2)}"/>`);
  }
  return out.join("");
}

/** Polvo de estrellas con distribución de magnitudes: casi todo tenue, unas pocas más vivas. */
export function polvo(semilla: number, n: number, ancho: number, alto: number): string {
  let s = semilla >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const u = r();
    const rad = u < 0.75 ? 0.5 + r() * 0.35 : u < 0.95 ? 0.9 + r() * 0.4 : 1.4 + r() * 0.5;
    const tono = r() < 0.12 ? " oro" : r() < 0.08 ? " teal" : "";
    out.push(`<circle class="mota${tono}" cx="${(r() * ancho).toFixed(0)}" cy="${(r() * alto).toFixed(0)}" r="${rad.toFixed(2)}" style="opacity:${(0.25 + u * 0.6).toFixed(2)}"/>`);
  }
  return out.join("");
}
