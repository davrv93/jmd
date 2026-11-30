// Parte de turnos que irían al respaldo DeepSeek (clasificador + reglas del gestor), sobre el conjunto realista.
const fs = require("fs"), path = require("path");
const C = require("../web/clasificador.js"), DM = require("../web/rosa.js");
const datos = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
C.cargar(fs.readFileSync(path.join(__dirname, "../web/modelo.bin"))).then(m => {
  let ia = 0, malActo = 0, n = 0; const ACTO = { porque: "rep", sentimiento: "rep", despues: "rep", trabajo: "tema", citas: "tema", salud: "tema", familia: "tema", datos: "tema", saludo: "sd", despedida: "sd" };
  const g = (x) => ACTO[x] || x;
  for (const [et, q] of datos) {
    const e = DM.crear({ umbral: m.umbral }); const a = e.analizar(q, m.predecir(q)); n++;
    if (!a.seguro) { ia++; console.log("  IA  :", et, "←", q); } else if (g(a.etiqueta) !== g(et)) { malActo++; console.log("  MAL :", et, "→", a.etiqueta, "←", q); }
  }
  console.log(`umbral ${m.umbral}: ${ia}/${n} al respaldo (${(100 * ia / n).toFixed(1)} %), ${malActo} aceptadas con el acto equivocado (precisión ${(100 * (1 - malActo / (n - ia))).toFixed(1)} %)`);
});
