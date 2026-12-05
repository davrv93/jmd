// Deja junto a cada .js/.css/.json/.svg de dist/build y dist/assets su copia .br y .gz.
// El API Go las sirve según Accept-Encoding (servirComprimido en server.go).
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

const EXT = new Set([".js", ".mjs", ".css", ".json", ".svg"]);
let crudo = 0, br = 0, n = 0;
function recorrer(dir) {
  let items;
  try { items = readdirSync(dir); } catch { return; }
  for (const it of items) {
    const p = join(dir, it);
    if (statSync(p).isDirectory()) { recorrer(p); continue; }
    if (!EXT.has(extname(p))) continue;
    const b = readFileSync(p);
    if (b.length < 1024) continue;
    const cbr = brotliCompressSync(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } });
    writeFileSync(p + ".br", cbr);
    writeFileSync(p + ".gz", gzipSync(b, { level: 9 }));
    crudo += b.length; br += cbr.length; n++;
  }
}
for (const d of ["dist/build", "dist/assets"]) recorrer(d);
console.log(`comprimir: ${n} archivos, ${(crudo / 1024).toFixed(0)} KB → ${(br / 1024).toFixed(0)} KB en brotli`);
