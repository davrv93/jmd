// Modo llamada con un SpeechRecognition SIMULADO (headless, mudo): envío tras ~800 ms de silencio, resultados
// parciales en vivo, interrupción (barge-in) mientras Rosa «habla» y que el eco de su propia voz no la corte.
//   node pruebas/voz.mjs [BASE]
import pw from "/Users/david.roncal/Documents/qa-taller-kit/pruebas/node_modules/playwright/index.js";
const { chromium } = pw;
const BASE = process.argv[2] || "http://127.0.0.1:18740/";
const CHROME = "/Users/david.roncal/.cache/hyperframes/chrome/chrome-headless-shell/mac_arm-158.0.8127.88/chrome-headless-shell-mac-arm64/chrome-headless-shell";
const fallas = [];
const ok = (c, m) => { if (!c) { fallas.push(m); console.log("FALLA:", m); } else console.log("ok:", m); };
const nav = await chromium.launch({ executablePath: CHROME, headless: true, args: ["--use-angle=metal", "--use-gl=angle", "--enable-gpu", "--ignore-gpu-blocklist"] });
const ctx = await nav.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.addInitScript(() => {
  // voz simulada: «habla» 1,5 s por locución y dispara onend, sin sonido
  window.__hablando = 0;
  const realSpeak = () => {};
  speechSynthesis.speak = (u) => { window.__hablando++; setTimeout(() => { window.__hablando--; u.onend && u.onend(); }, 1500); realSpeak(); };
  speechSynthesis.cancel = () => { window.__cancelados = (window.__cancelados || 0) + 1; };
  // reconocimiento simulado: la prueba empuja resultados con __reco.decir(texto, final)
  class Reco { constructor() { window.__reco.inst = this; this.lista = []; }
    start() { window.__reco.inicios++; } stop() { this.onend && this.onend(); } abort() { this.onend && this.onend(); } }
  window.__reco = { inicios: 0, inst: null,
    decir(texto, final) {
      const r = this.inst; if (!r) return false;
      const res = [{ transcript: texto }]; res.isFinal = !!final;
      if (r.ultimoAbierto) r.lista[r.lista.length - 1] = res; else r.lista.push(res);
      r.ultimoAbierto = !final;
      const results = r.lista.slice(); results.item = (i) => results[i];
      r.onresult && r.onresult({ resultIndex: r.lista.length - 1, results });
      return true;
    } };
  window.SpeechRecognition = Reco; window.webkitSpeechRecognition = Reco;
});
const p = await ctx.newPage();
const errores = [];
p.on("console", (m) => { if (m.type() === "error") errores.push(m.text()); });
p.on("pageerror", (e) => errores.push(e.message));
await p.goto(BASE + "?prueba=1&reco=1");
await p.waitForFunction(() => document.documentElement.getAttribute("data-listo") === "1");
await p.click("#btnEmpezarVoz");
await p.waitForTimeout(600);
ok(await p.evaluate(() => window.__reco.inicios === 0), "mientras Rosa saluda, el micrófono espera");
await p.waitForTimeout(2000); // termina el «¿Aló?» y pasa el margen del parlante
ok(await p.evaluate(() => window.__reco.inicios >= 1), "el modo llamada arranca el reconocimiento al callar Rosa");
await p.evaluate(() => window.__reco.decir("nomás", true));   // cola del saludo que el parlante soltó tarde
await p.waitForTimeout(1100);
ok((await p.evaluate(() => window.__prueba.estado().E.turnos.length)) === 0, "la cola del saludo («nomás») no se toma como pregunta");
await p.waitForTimeout(1500);
const n = () => p.evaluate(() => window.__prueba.estado().E.turnos.length);
// 1) frase con parciales; no se envía antes de 800 ms de silencio
await p.evaluate(() => window.__reco.decir("cuéntame la", false));
await p.waitForTimeout(300);
await p.evaluate(() => window.__reco.decir("cuéntame la última vez que fuiste a tu cita", false));
const parcial = await p.evaluate(() => document.querySelector("#parcial").textContent);
ok(parcial.includes("última vez"), "se ve el texto parcial en vivo: «" + parcial + "»");
await p.waitForTimeout(500);
ok((await n()) === 0, "a los 500 ms de silencio todavía no se envía");
await p.evaluate(() => window.__reco.decir("cuéntame la última vez que fuiste a tu cita", true));
const t0 = Date.now();
await p.waitForFunction(() => window.__prueba.estado().E.turnos.length === 1, null, { timeout: 3000 });
const espera = Date.now() - t0;
ok(espera >= 700 && espera < 1300, `se envía tras el silencio (${espera} ms desde la última palabra)`);
const lat = await p.evaluate(() => window.__prueba.estado().latencias[0]);
console.log(`  silencio → respuesta elegida: ${lat.toFixed(2)} ms (más los ${espera} ms de espera de silencio)`);
// 2) medio dúplex (por defecto, parlantes): mientras Rosa habla el micrófono se pausa → nada la corta
await p.waitForTimeout(100);
ok(await p.evaluate(() => window.__hablando > 0), "Rosa habla (voz simulada)");
const cancel0 = await p.evaluate(() => window.__cancelados || 0);
const ini0 = await p.evaluate(() => window.__reco.inicios);
await p.evaluate(() => window.__reco.decir("la verdad es que esperé casi dos horas", false));   // su propio eco
await p.evaluate(() => window.__reco.decir("y eso por qué", true));                          // o ruido / voz ajena
await p.waitForTimeout(1200);
ok((await p.evaluate(() => window.__cancelados || 0)) === cancel0, "con parlantes, nada de lo que oye el micrófono corta a Rosa");
ok((await n()) === 1, "lo que se oyó mientras Rosa hablaba no se envía como pregunta");
await p.waitForFunction(() => window.__hablando === 0, null, { timeout: 4000 });
await p.waitForTimeout(1200);
ok((await p.evaluate(() => window.__reco.inicios)) > ini0, "al callar Rosa, el micrófono vuelve con una sesión nueva");
// 2b) interrumpir tocando el botón
await p.evaluate(() => window.__reco.decir("y eso por qué", true));
await p.waitForFunction(() => window.__prueba.estado().E.turnos.length === 2, null, { timeout: 3000 });
await p.waitForTimeout(150);
const cancel1 = await p.evaluate(() => window.__cancelados || 0);
await p.click("#btnLlamada");
ok((await p.evaluate(() => window.__cancelados || 0)) > cancel1, "tocar el botón mientras Rosa habla la interrumpe");
ok(await p.evaluate(() => document.querySelector("#btnLlamada").getAttribute("aria-pressed") === "true"), "…y la llamada sigue abierta");
await p.waitForTimeout(2700);
// 3) «Uso audífonos»: se puede interrumpir hablando; el eco no corta
await p.check("#chkDuplex");
await p.evaluate(() => window.__reco.decir("cómo te sentiste cuando pasó eso", true));
await p.waitForFunction(() => window.__prueba.estado().E.turnos.length === 3, null, { timeout: 3000 });
await p.waitForTimeout(150);
ok(await p.evaluate(() => window.__hablando > 0), "Rosa responde (audífonos)");
const rosaDice = await p.evaluate(() => window.__prueba.estado().E.turnos[2].r);
const cancelEco = await p.evaluate(() => window.__cancelados || 0);
await p.evaluate((t) => window.__reco.decir(t.split(" ").slice(0, 8).join(" "), false), rosaDice);
await p.waitForTimeout(150);
ok((await p.evaluate(() => window.__cancelados || 0)) === cancelEco, "con audífonos, el eco de su voz no la corta");
await p.evaluate(() => window.__reco.decir("y qué hiciste después", false));
await p.waitForTimeout(100);
ok((await p.evaluate(() => window.__cancelados || 0)) > cancelEco, "con audífonos, si hablas encima Rosa se calla");
await p.evaluate(() => window.__reco.decir("y qué hiciste después", true));
await p.waitForFunction(() => window.__prueba.estado().E.turnos.length === 4, null, { timeout: 3000 });
ok((await p.evaluate(() => window.__prueba.estado().E.turnos[3].p.trim())) === "y qué hiciste después", "la interrupción se envía como pregunta");
await p.waitForFunction(() => window.__hablando === 0, null, { timeout: 6000 });
// 4) colgar
await p.click("#btnLlamada");
ok(await p.evaluate(() => document.querySelector("#btnLlamada").getAttribute("aria-pressed") === "false"), "tocar «Modo llamada» cuelga");
ok(errores.length === 0, "sin errores de consola " + JSON.stringify(errores.slice(0, 3)));
await nav.close();
console.log(fallas.length ? `\n${fallas.length} FALLAS` : "\nVOZ OK");
process.exit(fallas.length ? 1 : 0);
