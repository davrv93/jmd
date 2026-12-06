// Login seguro de referencia (Node.js 22+, sin dependencias).
// Sirve para comparar con lo que entregue Claude en claude.ai.
// Correr: node server.js   ·   Abrir: http://localhost:3000/registro
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = 3000;
const ORIGIN = `http://localhost:${PORT}`;
const SESSION_TTL_MS = 30 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 5;
const ERROR_LOGIN = 'Correo o contraseña incorrectos';

const db = new DatabaseSync('usuarios.db');
db.exec(`CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL,
  salt BLOB NOT NULL, hash BLOB NOT NULL)`);
const insertUser = db.prepare('INSERT INTO users (email, salt, hash) VALUES (?, ?, ?)');
const findUser = db.prepare('SELECT id, email, salt, hash FROM users WHERE email = ?');

const sessions = new Map();   // sid -> { userId, email, csrf, seen }
const fails = new Map();      // ip -> [timestamps]
const preCsrf = new Map();    // token -> expira (formularios sin sesión)

// Hash de relleno: si el correo no existe se hace el mismo trabajo, así el tiempo no lo delata.
const DUMMY_SALT = crypto.randomBytes(16);
const DUMMY_HASH = crypto.scryptSync('x'.repeat(12), DUMMY_SALT, 64);

function hashPassword(pw, salt) { return crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }); }

function headers(res, extra = {}) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(extra)) res.setHeader(k, v);
}

function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

function page(res, status, title, body) {
  headers(res, { 'Content-Type': 'text/html; charset=utf-8' });
  res.writeHead(status);
  res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><title>${esc(title)}</title>
<link rel="stylesheet" href="/estilo.css"><main><h1>${esc(title)}</h1>${body}</main></html>`);
}

const CSS = 'body{font-family:system-ui,sans-serif;background:#f4f4f2;display:grid;place-items:center;min-height:100vh;margin:0}main{background:#fff;padding:2rem;border-radius:12px;width:320px;box-shadow:0 2px 12px #0001}input,button{width:100%;padding:.6rem;margin:.3rem 0;box-sizing:border-box}.err{color:#b00020}';

function form(action, csrf, msg = '') {
  return `${msg ? `<p class="err">${esc(msg)}</p>` : ''}<form method="post" action="${action}">
<input type="hidden" name="csrf" value="${csrf}">
<label>Correo<input name="email" type="email" required autocomplete="username"></label>
<label>Contraseña<input name="password" type="password" required minlength="12" autocomplete="${action === '/registro' ? 'new-password' : 'current-password'}"></label>
<button>${action === '/registro' ? 'Crear cuenta' : 'Entrar'}</button></form>`;
}

function newPreCsrf() {
  const t = crypto.randomBytes(32).toString('hex');
  preCsrf.set(t, Date.now() + WINDOW_MS);
  return t;
}
function usePreCsrf(t) {
  const exp = preCsrf.get(t);
  preCsrf.delete(t);
  return exp !== undefined && exp > Date.now();
}

function getSession(req) {
  const m = /(?:^|;\s*)__Host-sid=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m) return null;
  const s = sessions.get(m[1]);
  if (!s) return null;
  if (Date.now() - s.seen > SESSION_TTL_MS) { sessions.delete(m[1]); return null; }
  s.seen = Date.now();
  return { sid: m[1], ...s, ref: s };
}

function setSessionCookie(res, sid, maxAge) {
  res.setHeader('Set-Cookie', `__Host-sid=${sid}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 10_000) { reject(new Error('grande')); req.destroy(); } });
    req.on('end', () => resolve(new URLSearchParams(data)));
  });
}

function tooMany(ip) {
  const now = Date.now();
  const list = (fails.get(ip) || []).filter(t => now - t < WINDOW_MS);
  fails.set(ip, list);
  if (list.length < MAX_FAILS) return 0;
  return Math.ceil((list[0] + WINDOW_MS - now) / 1000);
}

function redirect(res, to) { headers(res, { Location: to }); res.writeHead(303); res.end(); }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, ORIGIN);
  const ip = req.socket.remoteAddress;

  if (req.method === 'POST' && req.headers.origin !== ORIGIN) {
    return page(res, 403, 'Prohibido', '<p>Origen no permitido.</p>');
  }

  try {
    if (url.pathname === '/estilo.css') {
      headers(res, { 'Content-Type': 'text/css' }); res.writeHead(200); return res.end(CSS);
    }

    if (url.pathname === '/registro' && req.method === 'GET') {
      return page(res, 200, 'Crear cuenta', form('/registro', newPreCsrf()) + '<p><a href="/login">Ya tengo cuenta</a></p>');
    }
    if (url.pathname === '/registro' && req.method === 'POST') {
      const b = await readBody(req);
      if (!usePreCsrf(b.get('csrf'))) return page(res, 403, 'Prohibido', '<p>Formulario vencido. Vuelve a intentarlo.</p>');
      const email = (b.get('email') || '').trim().toLowerCase();
      const pw = b.get('password') || '';
      if (pw.length < 12) return page(res, 400, 'Crear cuenta', form('/registro', newPreCsrf(), 'La contraseña debe tener al menos 12 caracteres'));
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return page(res, 400, 'Crear cuenta', form('/registro', newPreCsrf(), 'Correo no válido'));
      const salt = crypto.randomBytes(16);
      try { insertUser.run(email, salt, hashPassword(pw, salt)); }
      catch { /* correo repetido: misma respuesta para no revelar quién está registrado */ }
      return redirect(res, '/login');
    }

    if (url.pathname === '/login' && req.method === 'GET') {
      return page(res, 200, 'Iniciar sesión', form('/login', newPreCsrf()) + '<p><a href="/registro">Crear cuenta</a></p>');
    }
    if (url.pathname === '/login' && req.method === 'POST') {
      const wait = tooMany(ip);
      if (wait) {
        headers(res, { 'Retry-After': String(wait), 'Content-Type': 'text/plain; charset=utf-8' });
        res.writeHead(429); return res.end('Demasiados intentos. Espera e inténtalo de nuevo.');
      }
      const b = await readBody(req);
      if (!usePreCsrf(b.get('csrf'))) return page(res, 403, 'Prohibido', '<p>Formulario vencido. Vuelve a intentarlo.</p>');
      const email = (b.get('email') || '').trim().toLowerCase();
      const pw = b.get('password') || '';
      const user = findUser.get(email);
      const calc = hashPassword(pw, user ? user.salt : DUMMY_SALT);
      const ok = crypto.timingSafeEqual(calc, user ? Buffer.from(user.hash) : DUMMY_HASH) && !!user;
      if (!ok) {
        fails.get(ip).push(Date.now());
        return page(res, 401, 'Iniciar sesión', form('/login', newPreCsrf(), ERROR_LOGIN));
      }
      fails.delete(ip);
      const old = getSession(req);
      if (old) sessions.delete(old.sid);               // id nuevo en cada inicio de sesión
      const sid = crypto.randomBytes(32).toString('hex');
      sessions.set(sid, { userId: user.id, email: user.email, csrf: crypto.randomBytes(32).toString('hex'), seen: Date.now() });
      setSessionCookie(res, sid, SESSION_TTL_MS / 1000);
      return redirect(res, '/panel');
    }

    if (url.pathname === '/panel' && req.method === 'GET') {
      const s = getSession(req);
      if (!s) return redirect(res, '/login');
      return page(res, 200, 'Panel', `<p>Hola, ${esc(s.email)}.</p>
<form method="post" action="/logout"><input type="hidden" name="csrf" value="${s.csrf}"><button>Cerrar sesión</button></form>`);
    }

    if (url.pathname === '/logout' && req.method === 'POST') {
      const s = getSession(req);
      const b = await readBody(req);
      if (s && b.get('csrf') === s.csrf) sessions.delete(s.sid);
      else if (s) return page(res, 403, 'Prohibido', '<p>Token no válido.</p>');
      setSessionCookie(res, '', 0);
      return redirect(res, '/login');
    }

    if (url.pathname === '/') return redirect(res, '/login');
    page(res, 404, 'No encontrado', '<p>Esta página no existe.</p>');
  } catch (e) {
    console.error('error', e.message);   // nunca registrar contraseñas ni cuerpos
    if (!res.headersSent) page(res, 500, 'Error', '<p>Algo falló. Inténtalo de nuevo.</p>');
  }
});

setInterval(() => {   // limpieza de sesiones y tokens vencidos
  const now = Date.now();
  for (const [k, s] of sessions) if (now - s.seen > SESSION_TTL_MS) sessions.delete(k);
  for (const [k, exp] of preCsrf) if (exp < now) preCsrf.delete(k);
}, 60_000).unref();

server.listen(PORT, '127.0.0.1', () => console.log(`Escuchando en ${ORIGIN}`));
