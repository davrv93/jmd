// Paridad JS ↔ Python: corre web/clasificador.js sobre TODO el held-out y el conjunto realista y compara con las
// predicciones de fastText en Python (rosa-paridad.json, lo escribe entrenar.py).
//   node paridad.mjs <ruta de rosa-paridad.json>
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const aqui = path.dirname(fileURLToPath(import.meta.url));
const C = createRequire(import.meta.url)(path.join(aqui, "../web/clasificador.js"));
const datos = JSON.parse(readFileSync(process.argv[2], "utf8"));
const buf = readFileSync(path.join(aqui, "../web/modelo.bin"));
const m = await C.cargar(new Uint8Array(buf));
let iguales = 0, maxDp = 0, ms = 0, n = 0, malas = [], normDist = 0;
const porConj = {};
for (const c of datos.casos) {
  if (C.normalizar(c.texto) !== c.norm) normDist++;
  const t0 = performance.now();
  const r = m.predecir(c.texto);
  ms += performance.now() - t0; n++;
  const [lpy, ppy] = c.py[0];
  if (r.etiqueta === lpy) iguales++; else malas.push(`${c.texto} → js ${r.etiqueta} ${r.p.toFixed(3)} / py ${lpy} ${ppy.toFixed(3)}`);
  const pjs = r.top.find(x => x[0] === lpy)[1];
  maxDp = Math.max(maxDp, Math.abs(pjs - ppy));
  const k = porConj[c.conj] ||= { n: 0, ok: 0, bajo: 0 };
  k.n++; if (r.etiqueta === c.esperado) k.ok++; if (r.p < m.umbral) k.bajo++;
}
// tiempo en caliente (sin la primera pasada que llena la caché de subpalabras)
const t1 = performance.now();
for (const c of datos.casos) m.predecir(c.texto);
const caliente = (performance.now() - t1) / datos.casos.length;
console.log(`paridad top-1: ${iguales}/${n} (${(100 * iguales / n).toFixed(2)} %)  max |Δp| etiqueta de Python: ${maxDp.toFixed(5)}  normalización distinta: ${normDist}`);
console.log(`JS: ${(ms / n).toFixed(3)} ms/pregunta en frío, ${caliente.toFixed(3)} ms en caliente; umbral ${m.umbral}`);
for (const [k, v] of Object.entries(porConj)) console.log(`  ${k}: accuracy JS ${(v.ok / v.n).toFixed(3)}, al respaldo ${(100 * v.bajo / v.n).toFixed(1)} % (n=${v.n})`);
if (malas.length) { console.log("distintas:"); malas.slice(0, 20).forEach(x => console.log("  " + x)); process.exitCode = 1; }
