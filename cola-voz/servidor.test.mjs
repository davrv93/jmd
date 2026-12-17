import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.COLA_DATOS = fs.mkdtempSync(path.join(os.tmpdir(), 'cola-voz-'));
process.env.COLA_CLAVE_TRABAJADOR = 'clave-de-prueba-trabajador';
process.env.COLA_CLAVE = 'clave-de-instructor';
const { servidor, audioDe } = await import('./servidor.mjs');
await new Promise((ok) => servidor.listen(0, '127.0.0.1', ok));
const B = `http://127.0.0.1:${servidor.address().port}`;
after(() => servidor.close());
const post = (r, b, h = {}) => fetch(B + r, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) });
const T = { Authorization: 'Bearer clave-de-prueba-trabajador' };
const audio = 'data:audio/webm;codecs=opus;base64,' + Buffer.alloc(6000, 7).toString('base64');
const base = { cliente: 'abcdef123456', nombre: 'Ana Pérez', permiso: true, texto: 'Hola, soy Ana.', audio };

test('audioDe acepta webm con codecs y rechaza imágenes', () => {
  assert.equal(audioDe(audio).ext, 'webm');
  assert.equal(audioDe('data:audio/mp4;base64,AAAA').ext, 'm4a');
  assert.equal(audioDe('data:image/png;base64,AAAA'), null);
});

test('flujo completo: encolar, tomar, entregar, listar solo lo propio', async () => {
  assert.equal((await post('/api/encargos', { ...base, permiso: false })).status, 400);
  const r = await post('/api/encargos', base);
  assert.equal(r.status, 201);
  const e = await r.json();
  assert.equal(e.puesto, 1);
  assert.equal((await post('/api/trabajador/tomar', {})).status, 401);
  const t = await (await post('/api/trabajador/tomar', {}, T)).json();
  assert.equal(t.encargo.id, e.id);
  assert.equal(t.encargo.cliente, undefined);
  const ent = await fetch(`${B}/api/trabajador/${e.id}/entrada`, { headers: T });
  assert.equal(ent.status, 200);
  assert.equal((await ent.arrayBuffer()).byteLength, 6000);
  const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(2000)]);
  assert.equal((await post(`/api/trabajador/${e.id}/listo`, { wav: wav.toString('base64'), dur: 3.2 }, T)).status, 200);
  const mia = await (await fetch(`${B}/api/encargos?cliente=abcdef123456`)).json();
  assert.equal(mia.encargos[0].estado, 'listo');
  assert.equal((await fetch(`${B}/${mia.encargos[0].audio}`)).status, 200);
  const ajena = await (await fetch(`${B}/api/encargos?cliente=otro-cliente-999`)).json();
  assert.equal(ajena.encargos.length, 0);
  assert.equal((await post(`/api/encargos/${e.id}/borrar`, { cliente: 'otro-cliente-999' })).status, 404);
  assert.equal((await post(`/api/encargos/${e.id}/borrar`, { cliente: 'abcdef123456' })).status, 200);
});

test('tope de pedidos abiertos por alumno', async () => {
  const c = { ...base, cliente: 'tope12345678' };
  assert.equal((await post('/api/encargos', c)).status, 201);
  assert.equal((await post('/api/encargos', c)).status, 201);
  assert.equal((await post('/api/encargos', c)).status, 429);
});

test('texto a voz sin muestra: voces listas y voz descrita', async () => {
  const c = { cliente: 'tts123456789', nombre: 'Luis', texto: 'Buenas noches a todos.' };
  assert.equal((await post('/api/encargos', { ...c, modo: 'voces', voz: 'nadie' })).status, 400);
  assert.equal((await post('/api/encargos', { ...c, modo: 'describir', descripcion: 'voz' })).status, 400);
  assert.equal((await post('/api/encargos', { ...c, modo: 'describir', descripcion: 'Una voz de terror, grave y lenta' })).status, 400);
  assert.equal((await post('/api/encargos', { ...c, modo: 'voces', voz: 'serena' })).status, 400);   // en español, solo voces nativas
  const v = await (await post('/api/encargos', { ...c, modo: 'voces', idioma: 'en', voz: 'serena', estilo: 'Alegre y cercano' })).json();
  const d = await (await post('/api/encargos', { cliente: 'tts-otro-9999', nombre: 'Eva', texto: 'Hola.', modo: 'describir',
    descripcion: 'Mujer adulta, voz cálida y pausada.' })).json();
  assert.equal(v.modo, 'voces'); assert.equal(v.voz, 'Serena'); assert.equal(d.modo, 'describir');
  const vistos = {};
  for (let i = 0; i < 6; i++) {
    const t = (await (await post('/api/trabajador/tomar', {}, T)).json()).encargo;
    if (!t) break;
    vistos[t.id] = t;
  }
  assert.equal(vistos[v.id].voz, 'serena'); assert.equal(vistos[v.id].estilo, 'Alegre y cercano');
  assert.equal(vistos[d.id].descripcion, 'Mujer adulta, voz cálida y pausada.');
  assert.equal((await fetch(`${B}/api/trabajador/${v.id}/entrada`, { headers: T })).status, 404);
});

test('voces nativas en español y la cola de la clase sin textos ajenos', async () => {
  const c = { cliente: 'nativo123456', nombre: 'Rosa María Quispe', texto: 'Texto privado de Rosa.' };
  const r = await (await post('/api/encargos', { ...c, modo: 'voces', voz: 'narradora', estilo: 'se ignora' })).json();
  assert.equal(r.voz, 'Narradora'); assert.equal(r.estilo, '');
  const yo = await (await fetch(`${B}/api/encargos?cliente=nativo123456`)).json();
  const otro = await (await fetch(`${B}/api/encargos?cliente=alguien-mas-1`)).json();
  const mia = yo.clase.activos.find((e) => e.mio);
  assert.equal(mia.nombre, 'Rosa M.'); assert.equal(mia.voz, 'Narradora');
  assert.ok(otro.clase.activos.some((e) => e.nombre === 'Rosa M.' && !e.mio));
  assert.ok(!JSON.stringify(otro.clase).includes('Texto privado'));
});

test('audio en la cola de la clase solo si su dueño lo comparte', async () => {
  const mk = async (cliente, compartir) => (await (await post('/api/encargos', { cliente, nombre: 'Leo', texto: 'Hola clase.', modo: 'voces', voz: 'joven', compartir })).json()).id;
  const si = await mk('comparte12345', true), no = await mk('privado123456', false);
  for (let i = 0; i < 8; i++) {
    const t = (await (await post('/api/trabajador/tomar', {}, T)).json()).encargo;
    if (!t) break;
    await post(`/api/trabajador/${t.id}/listo`, { wav: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(2000)]).toString('base64'), dur: 1 }, T);
  }
  const ver = async () => (await (await fetch(`${B}/api/encargos?cliente=un-tercero-77`)).json()).clase.hechos;
  let h = await ver();
  assert.ok(h.some((e) => e.audio.endsWith(`${si}.wav`)));
  assert.ok(!JSON.stringify(h).includes(no));
  assert.equal((await post(`/api/encargos/${si}/compartir`, { cliente: 'otro-que-no-es', compartir: false })).status, 404);
  assert.equal((await post(`/api/encargos/${si}/compartir`, { cliente: 'comparte12345', compartir: false })).status, 200);
  h = await ver();
  assert.ok(!JSON.stringify(h).includes(si));
});

test('vista del instructor: todo con la clave, nada sin ella', async () => {
  assert.equal((await post('/api/admin/encargos', {})).status, 401);
  assert.equal((await post('/api/admin/encargos', {}, { Authorization: 'Bearer clave-de-instructor' })).status, 200);
  const d = await (await post('/api/admin/encargos', {}, { Authorization: 'Bearer clave-de-instructor' })).json();
  const rosa = d.encargos.find((e) => e.nombre === 'Rosa María Quispe');
  assert.equal(rosa.texto, 'Texto privado de Rosa.');
  assert.equal((await post(`/api/admin/borrar/${rosa.id}`, {})).status, 401);
  const b = await post(`/api/admin/borrar/${rosa.id}`, {}, { Authorization: 'Bearer clave-de-instructor' });
  assert.ok(b.status === 200 || b.status === 409);
});

test('lectura larga: voz de mujer sin muestra, avance y entrega en m4a', async () => {
  const c = { cliente: 'lector1234567', nombre: 'Lía', modo: 'lectura', texto: 'Esta mañana desperté a las siete y quince. '.repeat(60) };
  assert.equal((await post('/api/encargos', { ...c, fuente: 'otra' })).status, 400);
  assert.equal((await post('/api/encargos', { ...c, fuente: 'mia', permiso: true })).status, 400);     // su voz exige muestra
  const r = await (await post('/api/encargos', { ...c, fuente: 'mujer' })).json();
  assert.equal(r.voz, 'Narradora'); assert.ok(r.texto.length > 2000);
  assert.equal((await post('/api/encargos', { ...c, fuente: 'hombre' })).status, 429);                 // una lectura a la vez
  let t;
  for (let i = 0; i < 10 && (!t || t.id !== r.id); i++) {
    t = (await (await post('/api/trabajador/tomar', {}, T)).json()).encargo;
    if (t && t.id !== r.id) await post(`/api/trabajador/${t.id}/error`, { error: 'x' }, T);
  }
  assert.equal(t.modo, 'lectura'); assert.equal(t.fuente, 'mujer'); assert.equal(t.voz, 'narradora');
  await post(`/api/trabajador/${r.id}/latido`, { avance: 0.4 }, T);
  let mia = (await (await fetch(`${B}/api/encargos?cliente=lector1234567`)).json()).encargos.find((e) => e.id === r.id);
  assert.equal(mia.avance, 0.4);
  const m4a = Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from('ftypM4A '), Buffer.alloc(3000)]);
  assert.equal((await post(`/api/trabajador/${r.id}/listo`, { m4a: m4a.toString('base64'), dur: 263 }, T)).status, 200);
  mia = (await (await fetch(`${B}/api/encargos?cliente=lector1234567`)).json()).encargos.find((e) => e.id === r.id);
  assert.ok(mia.audio.endsWith('.m4a'));
  const a = await fetch(`${B}/${mia.audio}`); assert.equal(a.status, 200); assert.match(a.headers.get('content-type'), /audio\/mp4/);
});

// ---------- Entrena tu voz ----------
const subirM = (tok, buf, q = 'nombre=nota.m4a&dur=70', tipo = 'audio/mp4') => fetch(`${B}/api/entrenos/${tok}/muestras?${q}`,
  { method: 'POST', headers: { 'Content-Type': tipo }, body: buf });
const subirConv = (tok, buf, q = 'nombre=audio.m4a&dur=30', tipo = 'audio/mp4') => fetch(`${B}/api/entrenos/${tok}/conversiones?${q}`,
  { method: 'POST', headers: { 'Content-Type': tipo }, body: buf });
const A = { Authorization: 'Bearer clave-de-instructor' };

test('entrenos: crear, subir, enviar, entrenar, resultado por enlace', async () => {
  assert.equal((await post('/api/entrenos', { nombre: 'Luis', permiso: false })).status, 400);
  const c = await post('/api/entrenos', { nombre: 'Luis Rojas', permiso: true });
  assert.equal(c.status, 201);
  const { token, estado } = await c.json();
  assert.match(token, /^[A-Za-z0-9_-]{24}$/);
  assert.equal(estado, 'borrador');
  assert.equal((await fetch(`${B}/api/entrenos/${'x'.repeat(24)}`)).status, 404);
  assert.equal((await post(`/api/entrenos/${token}/enviar`, {})).status, 400);            // sin muestras
  assert.equal((await subirM(token, Buffer.alloc(100))).status, 400);                    // vacía
  assert.equal((await subirM(token, Buffer.alloc(9000), 'nombre=foto.png', 'image/png')).status, 400);
  const corta = await subirM(token, Buffer.alloc(9000, 1), 'nombre=corta.webm&dur=20', 'audio/webm');
  assert.equal(corta.status, 201);
  assert.equal((await post(`/api/entrenos/${token}/enviar`, {})).status, 400);            // 20 s no alcanzan
  const m = await (await subirM(token, Buffer.alloc(9000, 2))).json();
  assert.equal(m.muestras.length, 2);
  assert.equal(m.dur_total, 90);
  const q = await (await post(`/api/entrenos/${token}/muestras/1/borrar`, {})).json();
  assert.equal(q.muestras.length, 1);
  const env = await (await post(`/api/entrenos/${token}/enviar`, {})).json();
  assert.equal(env.estado, 'en_cola');
  assert.equal(env.puesto, 1);
  assert.ok(env.espera_min > 0);
  assert.equal((await subirM(token, Buffer.alloc(9000, 3))).status, 409);               // ya en cola

  assert.equal((await post('/api/entrenador/tomar', {})).status, 401);
  const t = (await (await post('/api/entrenador/tomar', {}, T)).json()).entreno;
  assert.equal(t.nombre, 'Luis Rojas');
  assert.equal(t.token, undefined);
  assert.deepEqual(t.muestras.map((x) => x.n), [2]);
  const mu = await fetch(`${B}/api/entrenador/${t.id}/muestra/2`, { headers: T });
  assert.equal((await mu.arrayBuffer()).byteLength, 9000);
  assert.equal((await post(`/api/entrenador/${t.id}/latido`, { fase: 'entrenando', avance: 0.5 }, T)).status, 200);
  const p = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(p.fase, 'entrenando');
  assert.equal((await post(`/api/entrenos/${token}/borrar`, {})).status, 409);           // no se borra en pleno entrenamiento
  const m4a = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(3000)]);
  for (const n of ['tuya', 'fuente', 'antes', 'despues'])
    assert.equal((await fetch(`${B}/api/entrenador/${t.id}/archivo/${n}`, { method: 'POST', headers: { ...T, 'Content-Type': 'audio/mp4' }, body: m4a })).status, 200);
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/archivo/otro`, { method: 'POST', headers: T, body: m4a })).status, 404);
  assert.equal((await post(`/api/entrenador/${t.id}/listo`, { similitud: { antes: 0.44, despues: 0.64, fuente: 0.2 }, voz_s: 88, clips: 7, pasos: 300, fuente_voz: 'Profesor' }, T)).status, 200);
  const r = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(r.estado, 'listo');
  assert.equal(r.resultado.similitud.despues, 0.64);
  assert.equal(r.muestras.length, 0);                                                    // las muestras se borran
  const audio = await fetch(`${B}/${r.resultado.audios.despues}`);
  assert.equal(audio.status, 200);
  assert.equal((await audio.arrayBuffer()).byteLength, m4a.length);
  assert.equal((await fetch(`${B}/archivos/entrenos/${'y'.repeat(24)}/despues.m4a`)).status, 404);
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/muestra/2`, { headers: T })).status, 404);

  const adm = await (await post('/api/admin/entrenos/lista', {}, A)).json();
  assert.ok(adm.entrenos.some((x) => x.enlace === `entrena#t=${token}`));
  assert.equal((await post('/api/admin/entrenos/lista', {})).status, 401);
  assert.equal((await post(`/api/entrenos/${token}/borrar`, {})).status, 200);
  assert.equal((await fetch(`${B}/api/entrenos/${token}`)).status, 404);
});

test('conversiones: con el modelo guardado, el alumno convierte otros audios a su voz', async () => {
  const { token } = await (await post('/api/entrenos', { nombre: 'Mara Díaz', permiso: true })).json();
  await subirM(token, Buffer.alloc(9000, 6));
  await post(`/api/entrenos/${token}/enviar`, {});
  assert.equal((await subirConv(token, Buffer.alloc(9000, 1))).status, 409);              // aún sin modelo
  const t = (await (await post('/api/entrenador/tomar', {}, T)).json()).entreno;
  const m4a = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(3000)]);
  await fetch(`${B}/api/entrenador/${t.id}/archivo/despues`, { method: 'POST', headers: { ...T, 'Content-Type': 'audio/mp4' }, body: m4a });
  await post(`/api/entrenador/${t.id}/listo`, { similitud: { antes: 0.4, despues: 0.6 }, modelo: true }, T);
  const e = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(e.modelo, true);
  assert.deepEqual(e.conversiones, []);
  assert.equal((await subirConv(token, Buffer.alloc(9000, 1), 'nombre=foto.png', 'image/png')).status, 400);
  const c1 = await (await subirConv(token, Buffer.alloc(9000, 2), 'nombre=cancion.mp3&dur=95', 'audio/mpeg')).json();
  assert.equal(c1.conversiones.length, 1);
  assert.equal(c1.conversiones[0].estado, 'en_cola');
  assert.equal(c1.conversiones[0].puesto, 1);
  assert.equal(c1.conversiones[0].recortado, true);                                       // de 95 s se convierte 1 minuto
  assert.equal(c1.conversiones[0].dur, 60);
  await subirConv(token, Buffer.alloc(9000, 3));
  await subirConv(token, Buffer.alloc(9000, 4));
  assert.equal((await subirConv(token, Buffer.alloc(9000, 5))).status, 429);              // tres esperando a la vez

  assert.equal((await post('/api/entrenador/tomar-conversion', {})).status, 401);
  const cv = (await (await post('/api/entrenador/tomar-conversion', {}, T)).json()).conversion;
  assert.equal(cv.id, t.id);
  assert.equal(cv.n, 1);
  assert.equal(cv.ext, 'mp3');
  assert.equal(cv.token, undefined);
  const f = await fetch(`${B}/api/entrenador/${t.id}/conv/1/fuente`, { headers: T });
  assert.equal((await f.arrayBuffer()).byteLength, 9000);
  assert.equal((await post(`/api/entrenador/${t.id}/conv/1/latido`, { avance: 0.5 }, T)).status, 200);
  const enCurso = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(enCurso.conversiones[0].estado, 'procesando');
  assert.equal(enCurso.conversiones[1].puesto, 1);
  assert.equal((await post(`/api/entrenos/${token}/conversiones/1/borrar`, {})).status, 409);
  assert.equal((await post(`/api/entrenador/${t.id}/conv/1/listo`, {}, T)).status, 409);  // sin audio no hay listo
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/conv/1/archivo`, { method: 'POST', headers: { ...T, 'Content-Type': 'audio/mp4' }, body: Buffer.alloc(3000) })).status, 400);
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/conv/1/archivo`, { method: 'POST', headers: { ...T, 'Content-Type': 'audio/mp4' }, body: m4a })).status, 200);
  assert.equal((await post(`/api/entrenador/${t.id}/conv/1/listo`, { dur: 60, recortado: true }, T)).status, 200);
  const listo = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(listo.conversiones[0].estado, 'listo');
  const a = await fetch(`${B}/${listo.conversiones[0].audio}`);
  assert.equal(a.status, 200);
  assert.equal((await a.arrayBuffer()).byteLength, m4a.length);
  assert.equal((await fetch(`${B}/archivos/entrenos/${token}/c2.m4a`)).status, 404);       // la 2 aún no está
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/conv/1/fuente`, { headers: T })).status, 404);   // fuente borrada

  const c2 = (await (await post('/api/entrenador/tomar-conversion', {}, T)).json()).conversion;
  await post(`/api/entrenador/${t.id}/conv/${c2.n}/error`, { error: 'Ese audio está en silencio.' }, T);
  const conErr = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(conErr.conversiones[1].error, 'Ese audio está en silencio.');
  assert.equal((await post(`/api/entrenos/${token}/conversiones/2/borrar`, {})).status, 200);

  assert.deepEqual((await (await fetch(`${B}/api/entrenador/modelos`, { headers: T })).json()).ids, [t.id]);
  assert.equal((await post(`/api/entrenador/${t.id}/sin-modelo`, {}, T)).status, 200);  // la laptop lo borró por espacio
  const sin = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(sin.modelo, false);
  assert.equal(sin.conversiones.find((c) => c.n === 3).estado, 'error');
  assert.equal((await subirConv(token, Buffer.alloc(9000, 6))).status, 409);
  assert.equal((await (await post('/api/entrenador/tomar-conversion', {}, T)).json()).conversion, null);
  assert.equal((await post(`/api/entrenos/${token}/borrar`, {})).status, 200);
});

test('entrenos: un error deja agregar muestras y volver a enviar', async () => {
  const { token } = await (await post('/api/entrenos', { nombre: 'Rosa', permiso: true })).json();
  await subirM(token, Buffer.alloc(9000, 4));
  await post(`/api/entrenos/${token}/enviar`, {});
  const t = (await (await post('/api/entrenador/tomar', {}, T)).json()).entreno;
  await post(`/api/entrenador/${t.id}/error`, { error: 'Encontré 30 s de voz.' }, T);
  const e = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(e.estado, 'error');
  assert.equal(e.error, 'Encontré 30 s de voz.');
  const s = await (await subirM(token, Buffer.alloc(9000, 5))).json();
  assert.equal(s.estado, 'borrador');
  assert.equal(s.muestras.length, 2);
  assert.equal((await (await post(`/api/entrenos/${token}/enviar`, {})).json()).estado, 'en_cola');
  assert.equal((await (await fetch(`${B}/api/entrenos-estado`)).json()).cola, 1);
});

test('entrena: la página se sirve con micrófono permitido', async () => {
  const r = await fetch(`${B}/entrena`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('permissions-policy'), /microphone/);
  assert.match(await r.text(), /Entrena tu voz/);
});

test('frases con la voz: el dueño y una voz publicada en /habla', async () => {
  const { token } = await (await post('/api/entrenos', { nombre: 'Profe David', permiso: true })).json();
  await subirM(token, Buffer.alloc(9000, 8));
  await post(`/api/entrenos/${token}/enviar`, {});
  let t;
  for (let i = 0; i < 10; i++) {   // otras pruebas pueden dejar voces en cola
    t = (await (await post('/api/entrenador/tomar', {}, T)).json()).entreno;
    if (!t || t.nombre === 'Profe David') break;
    await post(`/api/entrenador/${t.id}/error`, { error: 'x' }, T);
  }
  assert.equal((await post(`/api/entrenos/${token}/textos`, { texto: 'Hola' })).status, 409);   // sin modelo aún
  await post(`/api/entrenador/${t.id}/listo`, { similitud: { antes: 0.4, despues: 0.8 }, modelo: true }, T);

  // El dueño
  assert.equal((await post(`/api/entrenos/${token}/textos`, { texto: ' ' })).status, 400);
  assert.equal((await post(`/api/entrenos/${token}/textos`, { texto: 'una pistola' })).status, 400);
  const d1 = await (await post(`/api/entrenos/${token}/textos`, { texto: '¡Hola, chicos!', estilo: 'entusiasmo' })).json();
  assert.equal(d1.textos.length, 1);
  assert.equal(d1.textos[0].estilo, 'entusiasmo');
  assert.equal(d1.textos[0].puesto, 1);
  assert.ok(d1.estilos.narrador);
  const d2 = await (await post(`/api/entrenos/${token}/textos`, { texto: 'Bienvenidos', estilo: 'inventado', describe: 'como locutor de radio' })).json();
  assert.equal(d2.textos[0].estilo, 'natural');
  assert.equal(d2.textos[0].describe, 'como locutor de radio');
  assert.equal((await post(`/api/entrenos/${token}/textos`, { texto: 'Otra' })).status, 429);   // dos esperando

  // Publicar (solo el instructor)
  assert.equal((await post(`/api/admin/entrenos/publicar/${t.id}`, { publica: true })).status, 401);
  const pub = await (await post(`/api/admin/entrenos/publicar/${t.id}`, { publica: true, nombre: 'Profe David' }, A)).json();
  assert.equal(pub.publica.slug, 'profe-david');
  const voces = await (await fetch(`${B}/api/voces-publicas`)).json();
  assert.deepEqual(voces.voces, [{ slug: 'profe-david', nombre: 'Profe David' }]);
  assert.equal((await fetch(`${B}/api/voces-publicas/nadie`)).status, 404);
  const C1 = 'navegador-uno-1234', C2 = 'navegador-dos-5678';
  assert.equal((await post('/api/voces-publicas/profe-david/textos', { texto: 'Hola' })).status, 400);   // sin navegador
  const v1 = await (await post(`/api/voces-publicas/profe-david/textos?c=${C1}`, { texto: 'Hoy aprendemos Python', estilo: 'motivador' })).json();
  assert.equal(v1.textos.length, 1);
  assert.equal(v1.textos[0].puesto, 3);
  assert.equal(v1.voz.nombre, 'Profe David');
  const v2 = await (await fetch(`${B}/api/voces-publicas/profe-david?c=${C2}`)).json();
  assert.deepEqual(v2.textos, []);                                          // cada navegador ve solo lo suyo
  const dueño = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(dueño.textos.length, 2);                                     // el dueño no ve las frases ajenas

  // La laptop: primero la más antigua
  assert.equal((await post('/api/entrenador/tomar-texto', {})).status, 401);
  const x = (await (await post('/api/entrenador/tomar-texto', {}, T)).json()).texto;
  assert.equal(x.id, t.id);
  assert.equal(x.texto, '¡Hola, chicos!');
  assert.equal(x.estilo, 'entusiasmo');
  assert.equal((await post(`/api/entrenador/${t.id}/texto/${x.n}/latido`, { avance: 0.5 }, T)).status, 200);
  assert.equal((await post(`/api/entrenos/${token}/textos/${x.n}/borrar`, {})).status, 409);
  assert.equal((await post(`/api/entrenador/${t.id}/texto/${x.n}/listo`, {}, T)).status, 409);   // falta el audio
  const m4a = Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(3000)]);
  assert.equal((await fetch(`${B}/api/entrenador/${t.id}/texto/${x.n}/archivo`, { method: 'POST', headers: { ...T, 'Content-Type': 'audio/mp4' }, body: m4a })).status, 200);
  assert.equal((await post(`/api/entrenador/${t.id}/texto/${x.n}/listo`, { dur: 2.4 }, T)).status, 200);
  const hecho = (await (await fetch(`${B}/api/entrenos/${token}`)).json()).textos.find((y) => y.n === x.n);
  assert.equal(hecho.estado, 'listo');
  assert.equal(hecho.dur, 2.4);
  assert.match(hecho.audio, /^archivos\/textos\/[A-Za-z0-9_-]{16}\.m4a$/);
  const au = await fetch(`${B}/${hecho.audio}`);
  assert.equal(au.status, 200);
  assert.equal((await au.arrayBuffer()).byteLength, m4a.length);
  assert.equal((await fetch(`${B}/archivos/textos/${'z'.repeat(16)}.m4a`)).status, 404);

  // Error y borrar desde el navegador público
  const y = (await (await post('/api/entrenador/tomar-texto', {}, T)).json()).texto;
  await post(`/api/entrenador/${t.id}/texto/${y.n}/error`, { error: 'No se pudo.' }, T);
  const z = (await (await post('/api/entrenador/tomar-texto', {}, T)).json()).texto;
  assert.equal(z.texto, 'Hoy aprendemos Python');
  await post(`/api/entrenador/${t.id}/texto/${z.n}/soltar`, {}, T);
  assert.equal((await post(`/api/voces-publicas/profe-david/textos/${z.n}/borrar?c=${C2}`, {})).status, 404);   // no es suya
  const b1 = await (await post(`/api/voces-publicas/profe-david/textos/${z.n}/borrar?c=${C1}`, {})).json();
  assert.deepEqual(b1.textos, []);
  assert.equal((await post('/api/entrenador/tomar-texto', {}, T)).status, 200);

  // Quitar de /habla
  await post(`/api/admin/entrenos/publicar/${t.id}`, { publica: false }, A);
  assert.deepEqual((await (await fetch(`${B}/api/voces-publicas`)).json()).voces, []);
  assert.equal((await fetch(`${B}/api/voces-publicas/profe-david?c=${C1}`)).status, 404);
  assert.equal((await fetch(`${B}/habla`)).status, 200);
  assert.equal((await fetch(`${B}/teoria`)).status, 200);
});

test('descargar mi voz: la laptop sube el zip por partes y el alumno lo baja con su enlace', async () => {
  const { token } = await (await post('/api/entrenos', { nombre: 'Rosa Ñañez', permiso: true })).json();
  await subirM(token, Buffer.alloc(9000, 9));
  await post(`/api/entrenos/${token}/enviar`, {});
  assert.equal((await post(`/api/entrenos/${token}/paquete`, {})).status, 409);           // aún sin modelo
  let t;
  for (let i = 0; i < 10; i++) {
    t = (await (await post('/api/entrenador/tomar', {}, T)).json()).entreno;
    if (!t || t.nombre === 'Rosa Ñañez') break;
    await post(`/api/entrenador/${t.id}/error`, { error: 'x' }, T);
  }
  await post(`/api/entrenador/${t.id}/listo`, { similitud: { antes: 0.4, despues: 0.8 }, modelo: true }, T);
  const p1 = await (await post(`/api/entrenos/${token}/paquete`, {})).json();
  assert.equal(p1.paquete.estado, 'en_cola');
  assert.equal((await post('/api/entrenador/tomar-paquete', {})).status, 401);
  const q = (await (await post('/api/entrenador/tomar-paquete', {}, T)).json()).paquete;
  assert.equal(q.id, t.id);
  assert.equal((await (await post('/api/entrenador/tomar-paquete', {}, T)).json()).paquete, null);   // uno a la vez
  const zip = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.alloc(5000, 3)]);
  const parte = (i, b) => fetch(`${B}/api/entrenador/${t.id}/paquete/parte?i=${i}`, { method: 'POST', headers: { ...T, 'Content-Type': 'application/octet-stream' }, body: b });
  assert.equal((await parte(1, zip.subarray(0, 3000))).status, 409);                       // fuera de orden
  assert.equal((await parte(0, Buffer.alloc(3000, 1))).status, 400);                       // no es zip
  assert.equal((await parte(0, zip.subarray(0, 3000))).status, 200);
  assert.equal((await parte(1, Buffer.alloc(2004, 9))).status, 200);
  assert.equal((await parte(1, zip.subarray(3000))).status, 200);                           // reintento de la última
  assert.equal((await post(`/api/entrenador/${t.id}/paquete/listo`, { bytes: 1 }, T)).status, 409);
  const sha = (await import('node:crypto')).createHash('sha256').update(zip).digest('hex');
  assert.equal((await post(`/api/entrenador/${t.id}/paquete/listo`, { bytes: zip.length, sha256: sha }, T)).status, 200);
  const e = await (await fetch(`${B}/api/entrenos/${token}`)).json();
  assert.equal(e.paquete.estado, 'listo');
  assert.equal(e.paquete.bytes, zip.length);
  const r = await fetch(`${B}/${e.paquete.url}`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/zip');
  assert.match(r.headers.get('content-disposition'), /attachment; filename="mi-voz-Rosa-Nanez\.zip"/);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(zip));
  assert.equal((await fetch(`${B}/archivos/entrenos/${'q'.repeat(24)}/mi-voz.zip`)).status, 404);
  const p2 = await (await post(`/api/entrenos/${token}/paquete`, {})).json();               // ya listo: no se rehace
  assert.equal(p2.paquete.estado, 'listo');
  await post(`/api/entrenos/${token}/borrar`, {});
  assert.equal((await fetch(`${B}/${e.paquete.url}`)).status, 404);
});
