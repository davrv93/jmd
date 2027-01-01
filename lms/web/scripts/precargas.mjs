// Anuncia en la cabecera de cada página el código de su ruta (y lo que ese código importa). Sin esto el navegador lo descubre en
// escalera: la página, luego el cargador, luego la ruta, luego lo que la ruta importa. Lee dist/q-manifest.json.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const { bundles } = JSON.parse(readFileSync("dist/q-manifest.json", "utf8"));
/** src/routes/lessons/[id]/index.tsx → ["lessons", "[id]"] y el archivo que la contiene. */
const rutas = [];
for (const [archivo, b] of Object.entries(bundles))
  for (const o of b.origins ?? []) {
    const m = /src\/routes\/(.*?)\/?index\.tsx/.exec(o);
    if (m && !rutas.some((r) => r.archivo === archivo && r.ruta === m[1])) rutas.push({ ruta: m[1], partes: m[1].split("/").filter(Boolean), archivo });
  }
const calza = (r, p) => r.partes.length === p.length && r.partes.every((x, i) => x.startsWith("[") || x === p[i]);
const fijas = (r) => r.partes.filter((x) => !x.startsWith("[")).length;

function importa(archivo, hay = new Set()) {
  if (hay.has(archivo) || !bundles[archivo]) return hay;
  hay.add(archivo);
  for (const i of bundles[archivo].imports ?? []) importa(i, hay);
  return hay;
}

let n = 0, sin = 0;
for (const f of readdirSync("dist", { recursive: true })) {
  if (!/(^|[\\/])index\.html$/.test(f)) continue;
  const p = relative("dist", join("dist", f, "..")).split(/[\\/]/).filter(Boolean);
  const posibles = rutas.filter((r) => calza(r, p)).sort((a, b) => fijas(b) - fijas(a));
  const suyas = posibles.filter((r) => r.ruta === posibles[0].ruta);
  const html = readFileSync(join("dist", f), "utf8");
  const pone = [...new Set(suyas.flatMap((r) => [...importa(r.archivo)]))].filter((a) => !html.includes(`rel="modulepreload" href="/build/${a}"`));
  const i = html.indexOf('<link rel="stylesheet"');
  if (!pone.length || i < 0) {
    sin++;
    continue;
  }
  writeFileSync(join("dist", f), html.slice(0, i) + pone.map((a) => `<link rel="modulepreload" href="/build/${a}">`).join("") + html.slice(i));
  n++;
}
if (!n) throw new Error("precargas: ninguna página quedó con su código anunciado; ¿cambió el formato de Qwik?");
console.log(`precargas: ${n} páginas${sin ? `, ${sin} sin ruta propia` : ""}`);
