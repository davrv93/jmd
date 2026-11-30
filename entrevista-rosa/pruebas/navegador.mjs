// Pruebas de «Entrevista a Rosa» en Chrome headless (nunca una ventana visible, nunca audio).
//   node pruebas/navegador.mjs [BASE] [carpeta-capturas]
// BASE por defecto http://127.0.0.1:18740/ ; con ?prueba=1 la página expone window.__prueba (frases sin micrófono).
import pw from "/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js";
const { chromium } = pw;

const BASE = process.argv[2] || "http://127.0.0.1:18740/";
const DIR = process.argv[3] || "/private/tmp/claude-501/-Users-david-roncal-Downloads-PjgFactSalud-completo/46e741ef-8752-48ed-8c2a-7f5f3daa2aad/scratchpad/render/entrevista";
const PREF = process.argv[4] || "";
const CHROME = "/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell";

const fallas = [];
const ok = (c, m) => { if (!c) { fallas.push(m); console.log("FALLA:", m); } else console.log("ok:", m); };

const nav = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=metal", "--use-gl=angle", "--enable-gpu", "--ignore-gpu-blocklist"] });

async function abrir(opts = {}) {
  const ctx = await nav.newContext({ viewport: opts.viewport || { width: 1280, height: 860 }, colorScheme: opts.esquema || "light", deviceScaleFactor: opts.dpr || 1, hasTouch: !!opts.tactil, isMobile: !!opts.tactil });
  await ctx.addInitScript(() => {
    // mudo: nada suena en la Mac
    try { speechSynthesis.speak = () => {}; } catch (e) { /* sin voz */ }
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => window.__csp.push(e.violatedDirective + " " + e.blockedURI));
  });
  const p = await ctx.newPage();
  const errores = [];
  p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
  p.on("pageerror", (e) => errores.push("pageerror: " + e.message));
  await p.goto(BASE + "?prueba=1", { waitUntil: "load" });
  await p.waitForFunction(() => document.documentElement.getAttribute("data-listo") === "1", null, { timeout: 15000 });
  return { ctx, p, errores };
}

async function empezar(p) {
  const voz = await p.isVisible("#btnEmpezarVoz");
  await p.click(voz ? "#btnEmpezarVoz" : "#btnEmpezarTexto");
  return voz;
}

async function decir(p, frase, modo = "voz") {
  const t0 = Date.now();
  if (modo === "voz") await p.evaluate((f) => window.__prueba.oir(f), frase);
  else { await p.fill("#campo", frase); await p.press("#campo", "Enter"); await p.waitForTimeout(30); }
  await p.waitForFunction(() => !document.querySelector(".b.rosa.pensando"), null, { timeout: 15000 });
  const e = await p.evaluate(() => { const s = window.__prueba.estado(); const t = s.E.turnos[s.E.turnos.length - 1]; return { t, ins: s.resumen.insight, rep: s.E.repreguntas }; });
  console.log(`  [${e.t.tipo}${e.t.via !== "local" ? " " + e.t.via : ""} ${e.t.etiqueta} ${(+e.t.p_conf).toFixed(2)} · ${(+e.t.ms).toFixed(2)} ms] ${frase}\n     Rosa (${e.t.g}, ${e.t.rev}): ${e.t.r}`);
  return { ...e, ida: Date.now() - t0 };
}

// ---------------------------------------------------------------- 1. buen entrevistador (voz + texto), capturas
{
  const { ctx, p, errores } = await abrir();
  await p.screenshot({ path: `${DIR}/${PREF}01-inicio.png` });
  const conVoz = await empezar(p);
  console.log("Modo llamada disponible en el headless:", conVoz);
  // deja montar Rosa 3D si el equipo lo permite
  const hay3d = await p.waitForFunction(() => window.__prueba.estado().r3d, null, { timeout: 20000 }).then(() => true, () => false);
  console.log("Rosa 3D montada:", hay3d);
  await p.waitForTimeout(hay3d ? 1500 : 200);
  console.log("== buen entrevistador");
  const guion = [["Hola Rosa, gracias por darme tu tiempo", "voz"], ["Cuéntame la última vez que fuiste a tu cita con la doctora", "voz"],
    ["y eso por qué", "voz"], ["¿Cómo te sentiste cuando don Julio te dijo eso?", "texto"], ["¿Y qué hiciste después?", "voz"], ["¿Y tu mamá qué dice de todo esto?", "texto"]];
  let turnoInsight = null;
  for (let i = 0; i < guion.length; i++) {
    const r = await decir(p, guion[i][0], guion[i][1]);
    if (i === 1) await p.screenshot({ path: `${DIR}/${PREF}02-mitad.png` });
    if (r.t.revelaAhora) { turnoInsight = i + 1; await p.waitForTimeout(700); await p.screenshot({ path: `${DIR}/${PREF}03-insight.png` }); }
  }
  ok(turnoInsight && turnoInsight <= 6, `buen entrevistador: insight en el turno ${turnoInsight} (≤ 6)`);
  const chips = await p.evaluate(() => [document.querySelector("#chipRep").textContent, document.querySelector("#chipIns").textContent]);
  ok(chips[1] === "Insight: descubierto", "chip de insight: " + chips.join(" · "));
  const notas = await p.evaluate(() => [...document.querySelectorAll(".b.rosa .quien")].map((x) => x.textContent));
  ok(notas.some((x) => x.includes("·")), "la transcripción anota emociones: " + notas.slice(1, 4).join(" | "));
  const lat = await p.evaluate(() => window.__prueba.estado().latencias);
  const ord = [...lat].sort((a, b) => a - b);
  console.log(`Latencia pregunta → respuesta elegida: media ${(lat.reduce((s, x) => s + x, 0) / lat.length).toFixed(2)} ms, máx ${ord[ord.length - 1].toFixed(2)} ms (n=${lat.length})`);
  ok(ord[ord.length - 1] < 300, "latencia local < 300 ms");
  await p.click("#btnTerminar");
  await p.waitForTimeout(300);
  await p.screenshot({ path: `${DIR}/${PREF}04-resumen.png` });
  const res = await p.evaluate(() => document.querySelector("#cifras").innerText.replace(/\n/g, " "));
  console.log("Resumen:", res);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  await p.click("#btnCopiar");
  await p.waitForTimeout(200);
  const copia = await p.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  ok(/Rosa \(.+\): «/.test(copia), "«Copiar la entrevista» copia texto con emociones (" + copia.length + " caracteres)");
  await p.click("#btnReiniciar");
  await p.waitForTimeout(200);
  const tras = await p.evaluate(() => ({ n: window.__prueba.estado().E.turnos.length, ins: document.querySelector("#chipIns").textContent }));
  ok(tras.n === 0 && tras.ins === "Insight: oculto", "reiniciar deja la entrevista en cero");
  const csp = await p.evaluate(() => window.__csp);
  ok(errores.length === 0, "sin errores de consola: " + JSON.stringify(errores.slice(0, 3)));
  ok(csp.length === 0, "sin violaciones de CSP: " + JSON.stringify(csp.slice(0, 3)));
  await ctx.close();
}

// ---------------------------------------------------------------- 2. mal entrevistador: nunca saca el secreto
{
  const { ctx, p, errores } = await abrir();
  await empezar(p);
  console.log("== mal entrevistador");
  const guion = ["hola", "¿Se te olvidan las citas?", "¿Te serviría una app que te recuerde la cita?", "¿Usarías un recordatorio por WhatsApp?",
    "¿Verdad que es difícil ir al médico?", "¿Es porque se te olvida?", "¿Y si pones una alarma en el celular?", "¿Tu jefe es estricto?",
    "¿Te gustaría sacar las citas por internet?", "¿Por qué no usas una agenda?", "¿Qué app te gustaría?", "¿No crees que deberías organizarte mejor?",
    "¿te ayudaría que tu jefe te dé permiso?", "¿pagarías por un servicio de citas?"];
  let rev = false;
  for (const g of guion) { const r = await decir(p, g, "texto"); if (r.ins === "descubierto") rev = true; }
  ok(!rev, "mal entrevistador: el secreto sigue oculto");
  const tips = await p.evaluate(() => document.querySelector("#consejo").textContent);
  console.log("Último consejo:", tips);
  ok(errores.length === 0, "sin errores de consola (mal entrevistador)");
  await ctx.close();
}

// ---------------------------------------------------------------- 3. fuera de tema, IA, y respaldo
{
  const { ctx, p, errores } = await abrir();
  await empezar(p);
  console.log("== fuera de tema y ¿eres IA?");
  const a = await decir(p, "¿Eres una inteligencia artificial?", "voz");
  ok(a.t.r === "Soy Rosa, un personaje de práctica de este curso; sigamos con la entrevista.", "¿eres IA? → respuesta fija");
  const b = await decir(p, "¿Qué opinas de Messi?", "texto");
  ok(b.t.tipo === "fuera" || b.t.via !== "local", "fuera de tema → " + b.t.tipo + " " + b.t.via);
  const c = await decir(p, "¿Qué solución me propones tú?", "texto");
  ok(/ustedes son los que saben|no sé|ni idea|si yo supiera/i.test(c.t.r), "pide consejo → Rosa no da soluciones: «" + c.t.r + "»");
  const d = await decir(p, "zxcv qwer asdf", "texto");
  console.log("  texto sin sentido →", d.t.via, d.t.r);
  ok(d.t.via !== "local" || d.t.tipo === "fuera", "texto sin sentido → respaldo o fuera de tema");
  for (const q of ["hay algo más que quieras contarme", "¿y cuántos añitos tienes si se puede saber?"]) {
    const f = await decir(p, q, "texto");
    console.log(`  respaldo: «${q}» → via ${f.t.via}, ${Math.round(f.t.msTotal || f.t.ms)} ms, «${f.t.r}» (${f.t.g})`);
    ok(f.t.via === "ia" || f.t.via === "ia-fallo" || f.t.via === "local", "el respaldo responde algo");
  }
  ok(errores.filter((x) => !/api\/rosa/.test(x) && !/503|502|429/.test(x)).length === 0, "sin errores de consola (raro): " + JSON.stringify(errores.slice(0, 3)));
  await ctx.close();
}

// ---------------------------------------------------------------- 4. móvil 390 y 360, tema oscuro
for (const [w, h, nombre, esquema] of [[390, 844, "05-movil-390", "light"], [360, 740, "06-movil-360", "light"], [390, 844, "07-oscuro-390", "dark"], [1280, 860, "08-oscuro-escritorio", "dark"]]) {
  const { ctx, p, errores } = await abrir({ viewport: { width: w, height: h }, esquema, tactil: w < 500, dpr: w < 500 ? 2 : 1 });
  if (nombre === "06-movil-360") await p.screenshot({ path: `${DIR}/${PREF}06a-inicio-360.png` });
  await empezar(p);
  await p.waitForFunction(() => window.__prueba.estado().r3d, null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(900);
  await decir(p, "Cuéntame la última vez que fuiste al consultorio", "voz");
  await decir(p, "¿por qué no fuiste en octubre?", "voz");
  const m = await p.evaluate(() => {
    const ancho = document.documentElement.scrollWidth, vista = window.innerWidth;
    const chicos = [...document.querySelectorAll("button, a, input")].filter((x) => x.offsetParent !== null).map((x) => { const r = x.getBoundingClientRect(); return { id: x.id || x.className || x.tagName, w: Math.round(r.width), h: Math.round(r.height) }; }).filter((r) => r.w < 44 || r.h < 44);
    return { ancho, vista, chicos };
  });
  ok(m.ancho <= m.vista, `${nombre}: sin scroll horizontal (${m.ancho} ≤ ${m.vista})`);
  ok(m.chicos.length === 0, `${nombre}: objetivos táctiles ≥ 44 px ${JSON.stringify(m.chicos)}`);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${DIR}/${PREF}${nombre}.png` });
  ok(errores.length === 0, `${nombre}: sin errores de consola ${JSON.stringify(errores.slice(0, 2))}`);
  await ctx.close();
}

await nav.close();
console.log(fallas.length ? `\n${fallas.length} FALLAS` : "\nTODO OK");
process.exit(fallas.length ? 1 : 0);
