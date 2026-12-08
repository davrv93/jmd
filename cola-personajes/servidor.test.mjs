import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cola-'));
process.env.COLA_DATOS = dir;
process.env.COLA_CLAVE_TRABAJADOR = 'trab-123';
process.env.COLA_CLAVE = 'adm-456';
const { servidor } = await import('./servidor.mjs');
let base;
before(() => new Promise((ok) => servidor.listen(0, () => { base = `http://127.0.0.1:${servidor.address().port}/`; ok(); })));
after(() => { servidor.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pedido = (x = {}) => ({ clase: 'tpe-02', nombre: 'Ana', cliente: 'cliente-abc-123', tipo: 'estilo', estilo: 'anime',
  cambio: 'medio', detalle: 'con bufanda', imagen: 'data:image/png;base64,' + PNG.toString('base64'), ...x });
const post = (ruta, cuerpo, h = {}) => fetch(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h },
  body: Buffer.isBuffer(cuerpo) ? cuerpo : JSON.stringify(cuerpo) });

test('flujo completo: crear, tomar, devolver, listar', async () => {
  let r = await post('api/encargos', pedido());
  assert.equal(r.status, 201);
  const e = await r.json();
  assert.equal(e.posicion, 1);
  r = await post('api/trabajador/tomar', {});
  assert.equal(r.status, 401);
  r = await post('api/trabajador/tomar', {}, { Authorization: 'Bearer trab-123' });
  const t = (await r.json()).encargo;
  assert.equal(t.id, e.id);
  assert.equal(t.cliente, undefined);
  r = await fetch(base + t.entrada);
  assert.equal(r.status, 200);
  r = await post(`api/trabajador/${t.id}/listo?seg=4.2&semilla=9`, PNG, { Authorization: 'Bearer trab-123', 'Content-Type': 'image/png' });
  assert.equal(r.status, 200);
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  assert.equal(l.encargos[0].estado, 'listo');
  assert.equal(l.encargos[0].segundos, 4.2);
  assert.equal((await fetch(base + l.encargos[0].salida)).status, 200);
  assert.equal(l.trabajador.activo, true);
});

test('la laptop cuenta como conectada mientras genera', async () => {
  const r = await post('api/encargos', pedido({ cliente: 'latido-cliente-1' }));
  assert.equal(r.status, 201);
  await post('api/trabajador/tomar', {}, { Authorization: 'Bearer trab-123' });
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  assert.equal(l.trabajador.trabajando, true);
  assert.equal(l.trabajador.activo, true);
});

test('rechaza pedidos inválidos y vetados', async () => {
  assert.equal((await post('api/encargos', pedido({ nombre: '' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ estilo: 'x' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ detalle: 'con una pistola' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ imagen: 'data:image/png;base64,' + Buffer.from('hola').toString('base64') }))).status, 400);
});

test('moodboard exige describir al personaje', async () => {
  assert.equal((await post('api/encargos', pedido({ tipo: 'moodboard', detalle: '', cliente: 'mood-cliente-1' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ tipo: 'moodboard', detalle: 'una lechuza mensajera', cliente: 'mood-cliente-1' }))).status, 201);
});

test('tope de pedidos abiertos por alumno', async () => {
  const c = { cliente: 'otro-cliente-999' };
  for (let i = 0; i < 3; i++) assert.equal((await post('api/encargos', pedido(c))).status, 201);
  assert.equal((await post('api/encargos', pedido(c))).status, 429);
});

test('instructor: pausa y ocultar con clave', async () => {
  assert.equal((await post('api/admin/pausa', { pausado: true }, { Authorization: 'Bearer mala' })).status, 401);
  assert.equal((await post('api/admin/pausa', { pausado: true }, { Authorization: 'Bearer adm-456' })).status, 200);
  assert.equal((await post('api/encargos', pedido({ cliente: 'tercero-cliente-1' }))).status, 503);
  await post('api/admin/pausa', { pausado: false }, { Authorization: 'Bearer adm-456' });
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const id = l.encargos.at(-1).id;
  assert.equal((await post(`api/admin/ocultar/${id}`, {}, { Authorization: 'Bearer adm-456' })).status, 200);
  const l2 = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  assert.ok(!l2.encargos.some((e) => e.id === id));
});

test('no sirve archivos fuera de su carpeta', async () => {
  assert.equal((await fetch(base + 'archivos/entradas/..%2F..%2Fencargos.json')).status, 404);
  assert.equal((await fetch(base + 'web/..%2Fservidor.mjs')).status, 404);
});
