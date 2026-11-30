// Captura cada <section> de pantallas.html a 1600×900 en ../../capturas/dtl-<id>.png
import { chromium, CHROME } from "../../../lms/scripts/_pw.mjs";
import path from "node:path"; import { fileURLToPath } from "node:url";
const aqui = path.dirname(fileURLToPath(import.meta.url));
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await p.goto("file://" + path.join(aqui, "pantallas.html"));
for (const id of ["carrera", "medicion", "entrenamiento"]) {
  await p.locator("#" + id).screenshot({ path: path.join(aqui, "..", "..", "capturas", `dtl-${id}.png`) });
  console.log("ok", id);
}
await b.close();
