// Recorre las escenas de una o más clases con la CSP del LMS: node probar.mjs [--fotos <carpeta>] [--hoja] [--so=win|linux] <id> …
// Falla si hay error de JS, desborde a lo ancho, una pieza fuera de la pantalla o un juego que no se puede terminar.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "../_pw.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url)), CURSOS = process.env.CURSOS || path.join(AQUI, "../../content/courses");
const arg = process.argv.slice(2), iF = arg.indexOf("--fotos"), FOTOS = iF >= 0 ? arg.splice(iF, 2)[1] : "", ids = arg.filter((x) => !x.startsWith("--")), SO = { win: "Win32", linux: "Linux x86_64" }[(arg.find((x) => x.startsWith("--so=")) || "").slice(5)]; // --so: el sistema que muestra el simulador
const CSP = fs.readFileSync(path.join(AQUI, "../../api/internal/httpapi/live_escenas.go"), "utf8").match(/const cspEscena = ((?:"[^"]*"\s*\+?\s*)+)/)[1].match(/"[^"]*"/g).map((x) => x.slice(1, -1)).join(""); // la misma que sirve el LMS
const donde = {}; for (const c of fs.readdirSync(CURSOS)) { const l = path.join(CURSOS, c, "live"); if (fs.existsSync(l)) for (const d of fs.readdirSync(l)) if (d !== "_comun") donde[d] = l; }
const votos = {}, muros = {};
const srv = http.createServer((q, r) => {
  const u = new URL(q.url, "http://x"), m = u.pathname.match(/^\/api\/v1\/live\/([^/]+)\/(.+)$/); if (!m) return r.writeHead(404).end();
  const [, l, x] = m, J = (o) => r.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(o)); let f = null;
  if (x === "votos" || x === "muro" || x === "voto") { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { const i = b ? JSON.parse(b) : {}, k = l + (i.escena || u.searchParams.get("escena")); if (x === "muro") { if (i.texto) (muros[k] ||= [{ nombre: "Rosa", texto: "Yo empezaría por lo que más me preguntan." }]).push({ nombre: "Yo", texto: i.texto, mia: true }); return J({ entradas: muros[k] || [] }); } const v = (votos[k] ||= { total: 6, opciones: { a: 3, b: 2, c: 1 } }); if (i.opcion) { v.total++; v.opciones[i.opcion] = (v.opciones[i.opcion] || 0) + 1; v.mia = i.opcion; } J(v); }); return; }
  const e = x.match(/^escenas\/([^/]+)\/html$/), c = x.match(/^comun\/([\w.-]+)$/); if (e) f = path.join(donde[l], l, e[1], "escena.html"); if (c) f = path.join(donde[l], "_comun", c[1]);
  if (!f || !fs.existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { "Content-Type": { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css" }[path.extname(f)], "Content-Security-Policy": CSP + "; sandbox allow-scripts allow-same-origin allow-downloads" }); fs.createReadStream(f).pipe(r);
}).listen(0, "127.0.0.1");
await new Promise((ok) => srv.once("listening", ok)); const B = `http://127.0.0.1:${srv.address().port}/api/v1/live`;
const buscaShell = (d, n = 0) => { if (n > 4 || !fs.existsSync(d)) return ""; for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isFile() && x.name === "chrome-headless-shell") return p; if (x.isDirectory()) { const s = buscaShell(p, n + 1); if (s) return s; } } return ""; };
const nav = await chromium.launch({ executablePath: process.env.CHROME || buscaShell(path.join(process.env.HOME, ".cache/hyperframes/chrome")), headless: true });
let malas = 0; const espera = (p, ms) => p.waitForTimeout(ms);

// Lo que se sale de la pantalla o de su caja, en la página abierta.
const revisa = () => { const R = [], W = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > W + 1) R.push(`la página mide ${document.documentElement.scrollWidth} de ${W}`); document.querySelectorAll(".cuerpo *").forEach((n) => { if (n.closest("svg,.desliza,pre") || n.matches(".ficha,.cursor,input")) return; const b = n.getBoundingClientRect(), s = getComputedStyle(n); if (!b.width || s.opacity === "0") return; if (b.right > W + 2 || b.left < -2) R.push(`«${(n.textContent || n.className).trim().slice(0, 30)}» fuera (${b.left | 0} a ${b.right | 0})`); if (n.children.length === 0 && n.scrollWidth > n.clientWidth + 3 && s.display !== "inline" && n.clientWidth) R.push(`«${n.textContent.trim().slice(0, 30)}» no cabe`); }); const N = [...document.querySelectorAll(".nodo.on")].map((n) => ({ t: n.textContent, b: n.getBoundingClientRect() })); N.forEach((a, i) => N.slice(i + 1).forEach((c) => { const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (x > 6 && y > 6) R.push(`«${a.t}» y «${c.t}» encimados`); })); return [...new Set(R)].slice(0, 5); };

async function clase(id) {
  const err = [], carp = fs.readdirSync(path.join(donde[id], id)).sort();
  for (const [modo, w, hh, tema] of [["pc", 1180, 720, "dark"], ["movil", 390, 800, "light"]]) {
    const ctx = await nav.newContext({ viewport: { width: w, height: hh }, deviceScaleFactor: 1, reducedMotion: modo === "movil" ? "reduce" : "no-preference" }), p = await ctx.newPage(); if (SO) await p.addInitScript((v) => Object.defineProperty(navigator, "platform", { get: () => v }), SO); let nom = ""; const pon = (m) => err.push(`${nom} (${modo}): ${m}`);
    p.on("pageerror", (e) => pon("JS " + e.message)); p.on("console", (m) => { if (m.type() === "error" && !/404/.test(m.text())) pon(m.text().slice(0, 160)); });
    const foto = async (s) => FOTOS && p.screenshot({ path: path.join(FOTOS, `${id}-${modo}-${s}.png`), fullPage: modo === "movil" }); const mira = async (s) => (await p.evaluate(revisa)).forEach((m) => pon((s ? s + " " : "") + m));
    for (nom of carp) {
      await p.goto(`${B}/${id}/escenas/${nom}/html?tema=${tema}`); await p.waitForSelector(".ruta"); await espera(p, 120); const v = await p.evaluate(() => JSON.parse(document.getElementById("datos").textContent).vista);
      if (v === "visor") { const n = await p.evaluate(() => window.CLASE.total); let ant = -1; for (let k = 0; k < n; k++) { const P = await p.evaluate((k) => { window.CLASE.ir(k, true); const x = window.CLASE.pasos[k]; return { i: x.pausa ? -1 : x.i, ult: !window.CLASE.pasos[k + 1] || window.CLASE.pasos[k + 1].i !== x.i }; }, k); await espera(p, modo === "pc" ? 60 : 25); if (P.i < 0) { const ok = await p.evaluate(() => { const b = [...document.querySelectorAll(".lienzo .op")]; b.forEach((x) => x.disabled || x.click()); return !!document.querySelector(".lienzo .op.bien"); }); if (!ok) pon("pausa sin salida"); } if (P.ult) { await espera(p, FOTOS && modo === "pc" ? 1500 : 90); await mira(`lámina ${P.i}`); await foto(`${nom}-${String(k).padStart(2, "0")}`); } ant = P.i; } void ant; }
      else if (v === "simula") { const n = await p.evaluate(() => window.SIM.total); for (let k = 0; k < n; k++) { await mira(`paso ${k}`); if (k < 2 || k === n - 1) await foto(`${nom}-${String(k).padStart(2, "0")}a`); await p.evaluate(() => window.SIM.hazlo()); await espera(p, 30); await mira(`paso ${k} hecho`); await foto(`${nom}-${String(k).padStart(2, "0")}b`); await p.evaluate(() => window.SIM.sigue()); await espera(p, 20); } await mira("final"); }
      else {
        if (FOTOS && v !== "cierre") { await espera(p, 600); await foto(nom + "-0"); }
        await p.evaluate(async () => { const s = (n) => new Promise((o) => setTimeout(o, n)), D = JSON.parse(document.getElementById("datos").textContent), q = (x) => [...document.querySelectorAll(x)];
          const voto = document.querySelector(".ops .op"); if (voto && D.vista !== "reto") voto.click(); const i = document.querySelector(".muro input"); if (i) { i.value = "Mi respuesta de prueba para el muro"; i.nextElementSibling.click(); }
          if (D.vista === "ideas") { q(".idea").forEach((b) => b.click()); const L = D.ideas.filter((x) => x.caso), lim = (t) => { const d = document.createElement("i"); d.innerHTML = t; return d.textContent.replace(/[*`]/g, ""); }; for (const x of L) { const [a, b] = document.querySelectorAll(".une > div"); [...a.children].find((n) => n.textContent === lim(x.t)).click(); [...b.children].find((n) => n.textContent === lim(x.caso)).click(); } }
          if (D.vista === "juego") for (const [k, j] of D.juegos.entries()) { const c = q(".juegos > section")[k], t = (x) => x.replace(/[*`]/g, ""); if (j.tipo === "ordena") for (const x of j.items) [...c.querySelectorAll(".sueltas .pza")].find((n) => n.textContent === t(x))?.click(); if (j.tipo === "clasifica") for (const _ of j.items) { const a = t(c.querySelector(".carta").textContent), y = j.items.find((z) => t(z.t) === a); c.querySelectorAll(".grupos .btn")[y.g].click(); await s(5); } if (j.tipo === "caza") j.lineas.forEach((x, n) => x.mal && c.querySelectorAll(".pza")[n].click()); if (j.tipo === "calcula") { c.querySelector("input").value = String(j.respuesta); c.querySelector(".linea button").click(); } }
          if (D.vista === "reto") for (const x of D.preguntas) { q(".op")[x.correcta].click(); await s(5); document.querySelector(".fin .pri").click(); await s(5); } if (D.vista === "practica") q(".haz input").forEach((b) => b.click()); });
        await espera(p, FOTOS ? 700 : 90); await mira(""); await foto(nom + "-1");
      }
      if (!(await p.evaluate((n) => !!JSON.parse(localStorage.getItem(`clase-${n}-hechas`) || "{}")[JSON.parse(document.getElementById("datos").textContent).id], id))) pon("no enciende su estrella");
    }
    await ctx.close();
  }
  if (err.length) { malas++; console.log(`✗ ${id}`); [...new Set(err)].forEach((e) => console.log("   ", e)); } else console.log(`✓ ${id}`);
}
if (FOTOS) fs.mkdirSync(FOTOS, { recursive: true });
const cola = ids.slice(); await Promise.all([1, 2, 3, 4].map(async () => { while (cola.length) { const id = cola.shift(); try { await clase(id); } catch (e) { malas++; console.log(`✗ ${id}: ${e.message.split("\n")[0]}`); } } }));
await nav.close(); srv.close(); process.exit(malas ? 1 : 0);
