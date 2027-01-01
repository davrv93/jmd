import { atlas, DEFS_ATLAS, polvo, viaLactea } from "./atlas.ts";

// El cielo se calcula una vez (determinista). Estilo de atlas estelar (lib/atlas.ts): las tres figuras de la marca —la estrella
// del logo arriba a la derecha, el arpa a la izquierda y las letras JMD abajo a la derecha— y cuatro asterismos reales tenues.
function cielo(extra: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${DEFS_ATLAS}${viaLactea(9, 520, 1600, 1000)}${polvo(41, 260, 1600, 1000)}${[
    atlas.osa(330, 96, 1, 8),
    atlas.casiopea(560, 905, 1.05, -6),
    atlas.orion(1150, 430, 1.05, 4),
    atlas.cruz(1480, 540, 1, 10),
    atlas.arpa(170, 300, 1.3, -4, { dibujar: true }),
    atlas.logo(1360, 200, 0.95, { dibujar: true }),
    extra,
  ].join("")}</svg>`;
}

/** El de la entrada: va en la página y se anima. En el celular se recorta al centro y las demás figuras quedan fuera; de ahí la de más. */
export const entrada = () => cielo(atlas.logo(800, 880, 0.6, { dibujar: true, clase: "solo-movil" }));
/** El de dentro de la app: quieto y tenue. scripts/cielo.mjs lo guarda como imagen en src/media. */
export const dentro = () => cielo(atlas.jmd(800, 680, 1.2, { clase: "jmd-fondo" }));
