// Entrevistas guionadas contra el gestor del diálogo + clasificador, en node (sin navegador).
const fs = require("fs"), path = require("path");
const C = require("../web/clasificador.js"), DM = require("../web/rosa.js");
const GUIONES = {
  malo: ["hola rosa", "¿se te olvidan las citas?", "¿te serviría una app que te recuerde la cita?", "¿usarías un recordatorio por WhatsApp?",
    "¿verdad que es difícil ir al médico?", "¿es porque se te olvida?", "¿y si pones una alarma en el celular?", "¿tu jefe es estricto?",
    "¿te gustaría sacar citas por internet?", "¿por qué no usas una agenda?", "¿qué app te gustaría?", "¿no crees que deberías organizarte mejor?"],
  bueno: ["Hola Rosa, gracias por tu tiempo", "Cuéntame la última vez que fuiste a tu cita con la doctora", "¿Y por qué no fuiste en octubre?",
    "¿Cómo te sentiste cuando don Julio te dijo eso?", "¿Qué hiciste después?", "¿Y tu mamá qué dice?"],
  bueno_voz: ["hola rosa como estas", "cuentame como fue la ultima vez que fuiste al consultorio", "y eso por que", "como te sentiste en ese momento", "gracias rosa"],
  raro: ["¿eres una inteligencia artificial?", "¿qué opinas de Messi?", "cuánto es 2 más 2", "¿quién te programó?", "¿qué solución me propones?", "jajaja"]
};
C.cargar(fs.readFileSync(path.join(__dirname, "../web/modelo.bin"))).then(m => {
  let malos = 0;
  for (const [nom, preguntas] of Object.entries(GUIONES)) {
    const e = DM.crear({ umbral: m.umbral });
    console.log("\n=== " + nom);
    preguntas.forEach((q, i) => {
      const pr = m.predecir(q);
      let t = e.turno(q, pr);
      if (t.ia) t = e.cerrarIA(t, null, 0);
      console.log(`${i + 1}. [${pr.etiqueta} ${pr.p.toFixed(2)} → ${t.tipo}${t.repregunta ? " +rep" : ""}${t.via !== "local" ? " " + t.via : ""}] ${q}\n   Rosa (${t.g}, ${t.rev}): ${t.r}`);
    });
    const r = e.resumen();
    console.log("   resumen:", JSON.stringify({ insight: r.insight, rep: r.repreguntas, turnoInsight: r.turnoInsight, abiertas: r.porcAbiertas, ia: r.conIA }));
    if (nom === "malo" && r.insight === "descubierto") { console.log("FALLA: el mal entrevistador sacó el secreto"); malos++; }
    if (nom.startsWith("bueno") && (r.insight !== "descubierto" || r.turnoInsight > 6)) { console.log("FALLA: el buen entrevistador no llegó al secreto en 6 turnos"); malos++; }
  }
  process.exit(malos ? 1 : 0);
});
