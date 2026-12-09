import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cola-claude-'));
process.env.COLA_DATOS = dir;
process.env.COLA_CLAVE_TRABAJADOR = 'trab-123';
const { servidor, rutaSegura } = await import('./servidor.mjs');
let base;
before(() => new Promise((ok) => servidor.listen(0, () => { base = `http://127.0.0.1:${servidor.address().port}/`; ok(); })));
after(() => { servidor.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const T = { Authorization: 'Bearer trab-123' };
const post = (ruta, cuerpo = {}, h = {}) => fetch(base + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(cuerpo) });
const pedido = (x = {}) => ({ nombre: 'Ana', cliente: 'cliente-abc-12345', prompt: 'Crea una landing para mi cafetería', modelo: 'haiku', ...x });
const mios = async (c = 'cliente-abc-12345') => (await (await fetch(base + 'api/mios?cliente=' + c)).json());

test('validaciones al crear', async () => {
  assert.equal((await post('api/encargos', pedido({ nombre: '' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ cliente: 'corto' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ prompt: 'hola' }))).status, 400);
  assert.equal((await post('api/encargos', pedido({ sigue: 'no-existe' }))).status, 400);
});

test('flujo completo: encolar, mirar, tomar, pasos, revisión, publicar y servir archivos', async () => {
  let r = await post('api/encargos', pedido({ modelo: 'gpt' }));
  assert.equal(r.status, 201);
  const e = await r.json();
  assert.equal(e.posicion, 1);
  assert.equal(e.modelo, 'sonnet');                        // modelo desconocido → sonnet

  assert.equal((await post('api/trabajador/siguiente')).status, 401);
  r = await post('api/trabajador/siguiente', {}, T);
  const s = await r.json();
  assert.equal(s.encargo.id, e.id);
  assert.equal(s.encargo.cliente, undefined);              // el trabajador no ve el identificador del alumno
  assert.equal((await mios()).encargos[0].estado, 'en_cola'); // mirar no lo toma

  assert.equal((await post(`api/trabajador/${e.id}/tomar`, {}, T)).status, 200);
  assert.equal((await post(`api/trabajador/${e.id}/tomar`, {}, T)).status, 409);
  await post(`api/trabajador/${e.id}/paso`, { h: 'Write', d: 'index.html' }, T);
  let m = await mios();
  assert.equal(m.encargos[0].estado, 'procesando');
  assert.deepEqual(m.encargos[0].pasos, [{ h: 'Write', d: 'index.html' }]);
  assert.equal(m.encargos[0].resultado, undefined);
  assert.equal(m.trabajador.activo, true);

  await post(`api/trabajador/${e.id}/revision`, {}, T);
  assert.equal((await mios()).encargos[0].estado, 'revision');
  assert.equal((await fetch(base + `archivos/${e.id}/index.html`)).status, 404);   // nada se ve antes de publicar

  const html = Buffer.from('<h1>Café</h1><link rel="stylesheet" href="css/estilo.css">');
  r = await post(`api/trabajador/${e.id}/publicar`, {
    texto: 'Listo: creé index.html', acciones: ['Agrega un menú de precios', 'Hazla responsive', '', 'x'], segundos: 12.5, turnos: 3, costo: 0.02, modelo: 'haiku', nota: 'Bien pensado',
    promptEjecutado: 'Crea una landing para mi cafetería\n\nUsa colores cálidos.',
    pasos: [{ tipo: 'herramienta', h: 'Write', d: 'index.html', t: '<h1>Café</h1>' }, { tipo: 'texto', t: 'Listo' }],
    archivos: [{ ruta: 'index.html', b64: html.toString('base64') }, { ruta: 'css/estilo.css', b64: Buffer.from('h1{}').toString('base64') },
      { ruta: '../fuera.txt', b64: 'eA==' }, { ruta: '.env', b64: 'eA==' }],
  }, T);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).archivos, 2);
  m = await mios();
  const pub = m.encargos[0];
  assert.equal(pub.estado, 'publicado');
  assert.equal(pub.nota, 'Bien pensado');
  assert.equal(pub.resultado.archivos.length, 2);
  assert.deepEqual(pub.resultado.acciones, ['Agrega un menú de precios', 'Hazla responsive']);
  assert.equal(pub.resultado.pasos[0].t, '<h1>Café</h1>');
  assert.match(pub.resultado.promptEjecutado, /colores cálidos/);
  assert.equal(fs.existsSync(path.join(dir, 'fuera.txt')), false);

  r = await fetch(base + `archivos/${e.id}/index.html`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /^sandbox allow-scripts/);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal((await fetch(base + `archivos/${e.id}/css/estilo.css`)).status, 200);
  r = await fetch(base + `archivos/${e.id}/index.html?bajar`);
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.equal((await fetch(base + `archivos/${e.id}/..%2Fencargos.json`)).status, 404);

  // otro alumno no ve el encargo
  assert.equal((await mios('otro-cliente-99999')).encargos.length, 0);

  // continuar el encargo publicado
  r = await post('api/encargos', pedido({ sigue: e.id, prompt: 'Ahora agrega un menú de precios' }));
  assert.equal(r.status, 201);
  assert.equal((await r.json()).sigue, e.id);
  assert.equal((await post('api/encargos', pedido({ cliente: 'otro-cliente-99999', sigue: e.id }))).status, 400);
});

test('rechazar, soltar, tope de abiertos y pausa', async () => {
  const c = 'cliente-tope-0001';
  const a = await (await post('api/encargos', pedido({ cliente: c }))).json();
  const b = await (await post('api/encargos', pedido({ cliente: c }))).json();
  assert.equal((await post('api/encargos', pedido({ cliente: c }))).status, 429);
  await post(`api/trabajador/${a.id}/rechazar`, { nota: 'Falta decir para quién es la landing.' }, T);
  let m = await mios(c);
  assert.equal(m.encargos.find((x) => x.id === a.id).estado, 'rechazado');
  assert.match(m.encargos.find((x) => x.id === a.id).nota, /para quién/);
  await post(`api/trabajador/${b.id}/tomar`, {}, T);
  await post(`api/trabajador/${b.id}/soltar`, {}, T);
  m = await mios(c);
  assert.equal(m.encargos.find((x) => x.id === b.id).estado, 'en_cola');

  assert.equal((await (await post('api/trabajador/pausa', { pausado: true }, T)).json()).pausado, true);
  assert.equal((await post('api/encargos', pedido({ cliente: 'cliente-nuevo-777' }))).status, 503);
  await post('api/trabajador/pausa', { pausado: false }, T);
  const est = await (await fetch(base + 'api/estado')).json();
  assert.equal(est.pausado, false);
});

test('rutaSegura', () => {
  assert.equal(rutaSegura('index.html'), 'index.html');
  assert.equal(rutaSegura('src/app.js'), 'src/app.js');
  for (const malo of ['', '/etc/passwd', '../x', 'a/../b', '.git/config', 'a//b', 'a\\..\\b', 'x<y>.html'])
    assert.equal(rutaSegura(malo), '', malo);
});
