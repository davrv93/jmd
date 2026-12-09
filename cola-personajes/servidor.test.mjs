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

test('animar: sólo versiones propias y listas, devuelve MP4 y lo sirve por trozos', async () => {
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const origen = l.encargos.find((e) => e.estado === 'listo').id;
  const anim = (x = {}) => ({ clase: 'tpe-02', nombre: 'Ana', cliente: 'cliente-abc-123', tipo: 'animar', origen,
    movimiento: 'hablar', punto: { x: 0.5, y: 0.3 }, frase: '¡Hola! Soy Ana.', voz: 'serena', ...x });
  assert.equal((await post('api/encargos', anim({ clase: 'otra-clase', cliente: 'ajeno-cliente-77' }))).status, 400);   // otra clase
  assert.equal((await post('api/encargos', anim({ origen: 'no-existe' }))).status, 400);
  assert.equal((await post('api/encargos', anim({ movimiento: 'volar' }))).status, 400);
  assert.equal((await post('api/encargos', anim({ punto: { x: 2, y: 0 } }))).status, 400);
  assert.equal((await post('api/encargos', anim({ frase: '' }))).status, 400);
  assert.equal((await post('api/encargos', anim({ frase: 'tengo un arma' }))).status, 400);
  assert.equal((await post('api/encargos', anim({ voz: 'robot' }))).status, 400);
  let r = await post('api/encargos', anim());
  assert.equal(r.status, 201);
  const e = await r.json();
  assert.equal(e.movimiento, 'hablar');
  r = await post('api/trabajador/tomar', {}, { Authorization: 'Bearer trab-123' });
  const t = (await r.json()).encargo;
  assert.equal(t.id, e.id);
  assert.equal(t.frase, '¡Hola! Soy Ana.');
  assert.equal((await fetch(base + t.entrada)).status, 200);                                       // la imagen de origen
  const auth = { Authorization: 'Bearer trab-123' };
  assert.equal((await post(`api/trabajador/${t.id}/listo?seg=3`, PNG, auth)).status, 400);         // espera MP4
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(200, 1)]);
  assert.equal((await post(`api/trabajador/${t.id}/listo?seg=3`, mp4, auth)).status, 200);
  const l2 = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const hecho = l2.encargos.find((x) => x.id === e.id);
  assert.match(hecho.salida, /\.mp4\?v=\d+$/);
  r = await fetch(base + hecho.salida, { headers: { Range: 'bytes=0-9' } });
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-type'), 'video/mp4');
  assert.equal((await r.arrayBuffer()).byteLength, 10);
  assert.equal((await post('api/encargos', anim({ origen: e.id }))).status, 400);                  // no se anima una animación
});

test('hoja de poses y ciclos: PNG, hoja de sprites y tope de 4 con IA', async () => {
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const origen = l.encargos.find((e) => e.estado === 'listo' && e.tipo !== 'animar').id;
  const pedir = () => post('api/encargos', { clase: 'tpe-02', nombre: 'Ana', cliente: 'cliente-abc-123', tipo: 'animar', origen,
    movimiento: 'poses', punto: { x: 0.5, y: 0.5 } });
  let r = await pedir();
  assert.equal(r.status, 201);
  const auth = { Authorization: 'Bearer trab-123' };
  const t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo;
  assert.equal(t.movimiento, 'poses');
  assert.equal(t.detalleOrigen, 'con bufanda');
  assert.equal((await post(`api/trabajador/${t.id}/listo?seg=60`, PNG, auth)).status, 200);
  for (let i = 0; i < 2; i++) {
    const e = await (await pedir()).json();
    const x = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo;
    assert.equal(x.id, e.id);
    await post(`api/trabajador/${x.id}/listo?seg=60`, PNG, auth);
  }
  const c = await (await post('api/encargos', { clase: 'tpe-02', nombre: 'Ana', cliente: 'cliente-abc-123', tipo: 'animar', origen,
    movimiento: 'caminar', punto: { x: 0.5, y: 0.5 } })).json();
  const tc = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo;
  assert.equal(tc.id, c.id);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(100, 1)]);
  assert.equal((await post(`api/trabajador/${tc.id}/hoja`, PNG, auth)).status, 200);
  assert.equal((await post(`api/trabajador/${tc.id}/listo?seg=70`, mp4, auth)).status, 200);
  const cl = (await (await fetch(base + 'api/encargos?clase=tpe-02')).json()).encargos.find((e) => e.id === c.id);
  assert.match(cl.salida, /\.mp4\?v=\d+$/);
  assert.equal((await fetch(base + cl.hoja)).status, 200);
  r = await pedir();
  assert.equal(r.status, 429);
  const hecho = (await (await fetch(base + 'api/encargos?clase=tpe-02')).json()).encargos.find((e) => e.id === t.id);
  assert.match(hecho.salida, /\.png\?v=\d+$/);
});

test('asistente paso 1: moodboard desde un texto, sin imagen', async () => {
  const pedir = (x = {}) => post('api/encargos', { clase: 'tpe-02', nombre: 'Leo', cliente: 'tablero-cliente-1', tipo: 'tablero',
    detalle: 'mercado nocturno de Lima, faroles, papel kraft, verde bosque', ...x });
  assert.equal((await pedir({ detalle: '' })).status, 400);
  assert.equal((await pedir({ detalle: 'un mundo de terror' })).status, 400);
  const e = await (await pedir()).json();
  assert.equal(e.entrada, '');
  const auth = { Authorization: 'Bearer trab-123' };
  const t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo;
  assert.equal(t.id, e.id);
  assert.equal(t.tipo, 'tablero');
  assert.equal((await post(`api/trabajador/${t.id}/listo?seg=30`, PNG, auth)).status, 200);
  const r = await post('api/encargos', { clase: 'tpe-02', nombre: 'Leo', cliente: 'tablero-cliente-1', tipo: 'animar', origen: e.id,
    movimiento: 'hablar', punto: { x: 0.5, y: 0.5 }, frase: 'hola a todos' });
  assert.equal(r.status, 400);                                                                   // un moodboard no se anima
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

test('traza: la laptop cuenta cómo lo hizo y cualquiera la lee sin datos del alumno', async () => {
  const e = await (await post('api/encargos', pedido({ cliente: 'traza-cliente-1' }))).json();
  const auth = { Authorization: 'Bearer trab-123' };
  let t;
  do { t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo; } while (t && t.id !== e.id);
  assert.equal(t.id, e.id);
  assert.equal((await post(`api/trabajador/${t.id}/traza`, { pasos: 'nada' })).status, 401);    // sin clave, no
  const pasos = [{ paso: 'Traducción', seg: 1.234, det: { modelo: 'qwen2.5:3b', salida: '<b>with a scarf</b>' } },
    ...Array.from({ length: 30 }, (_, i) => ({ paso: 'p' + i, seg: -1, det: {} })), { seg: 2 }];
  const r = await (await post(`api/trabajador/${t.id}/traza`, { pasos }, auth)).json();
  assert.equal(r.pasos, 16);                                                                     // tope de pasos
  await post(`api/trabajador/${t.id}/listo?seg=30&semilla=7`, PNG, auth);
  const d = await (await fetch(base + `api/encargos/${e.id}/traza`)).json();
  assert.equal(d.pasos[0].seg, 1.23);
  assert.equal(d.pasos[0].det.salida, 'b with a scarf /b');                                      // sin etiquetas
  assert.equal(d.pasos[1].seg, 0);
  assert.equal(d.semilla, 7);
  assert.ok(d.tomado >= d.creado && d.listo >= d.tomado);
  assert.equal(d.cliente, undefined);
  assert.equal((await fetch(base + 'api/encargos/nooo-existe/traza')).status, 404);
});

test('corregir una pieza del moodboard: análisis con prioridad, prompt guardado en el servidor', async () => {
  const cli = 'corrector-cliente-1';
  const auth = { Authorization: 'Bearer trab-123' };
  const tab = await (await post('api/encargos', { clase: 'tpe-02', nombre: 'Rosa', cliente: cli, tipo: 'tablero', detalle: 'un bosque mágico' })).json();
  let t;
  do { t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo; } while (t && t.id !== tab.id);
  await post(`api/trabajador/${tab.id}/listo?seg=25&semilla=99`, PNG, auth);
  const analizar = (x = {}) => post('api/analisis', { cliente: cli, base: tab.id, texto: 'que el habitante sea un zorro, no una persona', ...x });
  assert.equal((await analizar({ cliente: 'otro-cliente-9' })).status, 400);                     // sólo tu moodboard
  assert.equal((await analizar({ pieza: 'cielo' })).status, 400);
  assert.equal((await analizar({ texto: 'un mundo de terror' })).status, 400);
  const sinAnalisis = await post('api/encargos', { clase: 'tpe-02', nombre: 'Rosa', cliente: cli, tipo: 'tablero', analisis: 'inventado1' });
  assert.equal(sinAnalisis.status, 400);
  const a = await (await analizar()).json();
  assert.equal((await analizar()).status, 429);                                                  // uno a la vez
  // hay un encargo en cola, pero el análisis pasa primero
  await post('api/encargos', pedido({ cliente: 'relleno-cliente-1' }));
  const tm = await (await post('api/trabajador/tomar', {}, auth)).json();
  assert.equal(tm.encargo, null);
  assert.equal(tm.analisis.id, a.id);
  assert.equal(tm.analisis.texto, 'que el habitante sea un zorro, no una persona');
  await post(`api/trabajador/analisis/${a.id}`, { pieza: 'personaje', original: 'cute mascot', prompt: 'a cute fox, cute mascot',
    negativo: 'photo, person', agregar: 'a cute fox', quitar: [], semilla: 100, explicacion: 'Cambio el habitante por un zorro.' }, auth);
  const leido = await (await fetch(base + `api/analisis/${a.id}?cliente=${cli}`)).json();
  assert.equal(leido.estado, 'listo');
  assert.equal(leido.resultado.pieza, 'personaje');
  assert.equal((await fetch(base + `api/analisis/${a.id}?cliente=otro-cliente-9`)).status, 404);
  const c = await (await post('api/encargos', { clase: 'tpe-02', nombre: 'Rosa', cliente: cli, tipo: 'tablero', analisis: a.id, prompt: 'otro prompt' })).json();
  assert.equal(c.base, tab.id);
  assert.equal(c.pieza, 'personaje');
  assert.equal(c.prompt, undefined);                                                             // el prompt no es público
  do { t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo; } while (t && t.id !== c.id);
  assert.equal(t.prompt, 'a cute fox, cute mascot');                                             // el del análisis, no el del navegador
  assert.equal(t.negativo, 'photo, person');
  assert.equal(t.intensidad, 'medio');                                                            // por omisión: img2img medio
  assert.equal(t.agregar, 'a cute fox');
});

test('retoque de un personaje listo y progreso de la laptop', async () => {
  const auth = { Authorization: 'Bearer trab-123' };
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const mio = l.encargos.find((e) => e.estado === 'listo' && e.tipo !== 'animar' && e.tipo !== 'tablero' && /\.png\?v=/.test(e.salida));
  const ret = (x = {}) => ({ clase: 'tpe-02', nombre: 'Ana', cliente: 'cliente-abc-123', tipo: 'retoque', base: mio.id,
    texto: 'quítale el sombrero', ...x });
  assert.equal((await post('api/encargos', ret({ cliente: 'ajeno-cliente-77' }))).status, 400);   // no es suyo
  assert.equal((await post('api/encargos', ret({ texto: 'x' }))).status, 400);
  assert.equal((await post('api/encargos', ret({ texto: 'ponle un arma' }))).status, 400);
  let r = await post('api/encargos', ret());
  assert.equal(r.status, 201);
  const e = await r.json();
  assert.equal(e.retoque, 'quítale el sombrero');
  assert.equal(e.base, mio.id);
  assert.equal(e.tipo, mio.tipo);                                                               // sale como personaje
  let t;
  do { t = (await (await post('api/trabajador/tomar', {}, auth)).json()).encargo; } while (t && t.id !== e.id);
  assert.equal(t.retoque, 'quítale el sombrero');
  assert.equal((await fetch(base + t.entrada)).status, 200);                                      // copia de la imagen base
  assert.equal((await post(`api/trabajador/${t.id}/progreso`, { fase: 'FLUX.2 klein', hecho: 2, total: 4 }, auth)).status, 200);
  let x = (await (await fetch(base + 'api/encargos?clase=tpe-02')).json()).encargos.find((y) => y.id === e.id);
  assert.deepEqual(x.progreso, { fase: 'FLUX.2 klein', hecho: 2, total: 4 });
  assert.equal((await post(`api/trabajador/${t.id}/listo?seg=9`, PNG, auth)).status, 200);
  x = (await (await fetch(base + 'api/encargos?clase=tpe-02')).json()).encargos.find((y) => y.id === e.id);
  assert.equal(x.estado, 'listo');
  assert.equal(x.progreso, undefined);
  assert.equal((await post(`api/trabajador/${t.id}/progreso`, { fase: 'tarde' }, auth)).status, 409);
});

test('galería: otro alumno anima un personaje listo de la clase, pero no uno oculto', async () => {
  const l = await (await fetch(base + 'api/encargos?clase=tpe-02')).json();
  const ajenos = l.encargos.filter((e) => e.estado === 'listo' && e.tipo !== 'animar' && e.tipo !== 'tablero');
  const pide = (origen) => post('api/encargos', { clase: 'tpe-02', nombre: 'Beto', cliente: 'galeria-cliente-9', tipo: 'animar',
    origen, movimiento: 'caminar', punto: { x: 0.5, y: 0.5 } });
  const r = await pide(ajenos[0].id);
  assert.equal(r.status, 201);
  assert.equal((await r.json()).origen, ajenos[0].id);
  assert.equal((await post(`api/admin/ocultar/${ajenos[0].id}`, {}, { Authorization: 'Bearer adm-456' })).status, 200);
  assert.equal((await pide(ajenos[0].id)).status, 400);
});
