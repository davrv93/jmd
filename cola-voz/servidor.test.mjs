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
