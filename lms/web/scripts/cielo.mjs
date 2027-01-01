// Dibuja el cielo de dentro de la app como dos imágenes (Noche y Claro). Antes iba escrito en cada página: 1.455 elementos y casi todo
// el peso del HTML. El de la entrada sigue en la página, porque se anima.
// Uso, solo si cambia lib/atlas.ts o sus colores en global.css:  node --experimental-strip-types scripts/cielo.mjs
import { writeFileSync } from "node:fs";
import { dentro } from "../src/lib/cielo.ts";

const TONOS = {
  noche: { estrella: "#f3f0ff", linea: "#b9adff", oro: "#f2c14e", teal: "#7fe0d2" },
  claro: { estrella: "#4a3bb0", linea: "#6b5bd6", oro: "#9a6a00", teal: "#0f766e" },
};
for (const [nombre, c] of Object.entries(TONOS)) {
  const css = `.linea{stroke:${c.linea};stroke-width:.9;stroke-linecap:round;opacity:.55}.asterismo .linea{opacity:.3}.cuerda{stroke:${c.linea};stroke-width:.6;opacity:.26}.nucleo,.mota{fill:${c.estrella}}.velo{fill:url(#velo-atlas);color:${c.linea}}.halo{fill:url(#halo-atlas);color:${c.estrella}}.destello{stroke:${c.estrella};stroke-width:.55;opacity:.5}.oro{fill:${c.oro};color:${c.oro};stroke:${c.oro}}.teal{fill:${c.teal};color:${c.teal};stroke:${c.teal}}.halo.oro,.halo.teal{fill:url(#halo-atlas);stroke:none}.destello.oro,.destello.teal{fill:none}.asterismo .nucleo{opacity:.8}.jmd-fondo{opacity:.7}`;
  const svg = dentro().replace(/ data-o="[^"]*"| pathLength="1"| style="--i:[^"]*"| aria-hidden="true"/g, "").replace("</defs>", `</defs><style>${css}</style>`);
  writeFileSync(new URL(`../src/media/cielo-${nombre}.svg`, import.meta.url), svg);
  console.log(nombre, svg.length);
}
