// Una entrevista larga y variada, para revisar a ojo que Rosa sea coherente y no repita.
const fs = require("fs"), path = require("path");
const C = require("../web/clasificador.js"), DM = require("../web/rosa.js");
const Q = process.argv.slice(2).length ? process.argv.slice(2) : ["buenas tardes señora rosa", "como se llama usted y a que se dedica", "cuantos años tiene", "con quien vive",
  "como es un dia normal para usted", "y como le va con su salud", "cada cuanto tiene que ir al medico", "como saca sus citas", "que paso la ultima vez que fue",
  "por que cree que paso eso", "y su jefe que le dijo", "como se sintio", "y que hizo despues", "entonces me dice que le da verguenza pedir permiso",
  "le serviria una app para reprogramar", "que le diria a su mama", "hay algo mas que quiera contarme", "muchas gracias rosa"];
C.cargar(fs.readFileSync(path.join(__dirname, "../web/modelo.bin"))).then(m => {
  const e = DM.crear({ umbral: m.umbral }); const ids = new Set(); let rep = 0;
  Q.forEach((q, i) => { const pr = m.predecir(q); let t = e.turno(q, pr); if (t.ia) t = e.cerrarIA(t, null, 0);
    if (t.id !== "ne" && t.id !== "ia" && ids.has(t.id)) rep++; ids.add(t.id);
    console.log(`${i + 1}. [${pr.etiqueta} ${pr.p.toFixed(2)} → ${t.tipo}${t.repregunta ? " +rep" : ""} ${t.via}] ${q}\n   (${t.g}, ${t.rev}) ${t.r}\n   tip: ${t.coach}`); });
  console.log("repetidas:", rep, JSON.stringify(e.resumen()));
});
