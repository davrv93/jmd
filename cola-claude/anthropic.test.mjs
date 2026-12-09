import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cola-anth-'));
Object.assign(process.env, { COLA_DATOS: dir, COLA_CLAVE_TRABAJADOR: 'trab-1', COLA_CLAVE_RELE: 'rele-1', COLA_ESPERA_JSON_MS: '4000' });
const { servidor } = await import('./servidor.mjs');
let base;
before(() => new Promise((ok) => servidor.listen(0, () => { base = `http://127.0.0.1:${servidor.address().port}/`; ok(); })));
after(() => { servidor.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const T = { Authorization: 'Bearer trab-1', 'Content-Type': 'application/json' };
const R = { 'x-api-key': 'rele-1', 'x-cola-sub': 'u-ana', 'x-cola-alumno': encodeURIComponent('Ana Pérez'), 'Content-Type': 'application/json' };
const tools = [{ name: 'write', input_schema: { type: 'object' } }, { name: 'bash', input_schema: { type: 'object' } }];
const msgs = (x) => fetch(base + 'anthropic/v1/messages', { method: 'POST', headers: R, body: JSON.stringify({ model: 'deepseek-chat', max_tokens: 100, tools, ...x }) });
const trab = (ruta, cuerpo = {}) => fetch(base + 'api/trabajador/' + ruta, { method: 'POST', headers: T, body: JSON.stringify(cuerpo) });

test('sin la clave del relé: 401', async () => {
  const r = await fetch(base + 'anthropic/v1/messages', { method: 'POST', headers: { ...R, 'x-api-key': 'otra' }, body: '{}' });
  assert.equal(r.status, 401);
});

test('turno interno sin herramientas: título local, sin encargo', async () => {
  const r = await msgs({ tools: undefined, system: 'Generate a short title for this conversation', messages: [{ role: 'user', content: 'Crea una landing para mi cafetería en Cusco' }] });
  const d = await r.json();
  assert.equal(d.content[0].text, 'Crea una landing para mi cafetería');
  assert.equal((await (await trab('siguiente')).json()).encargo, null);
});

test('flujo dsh: encargo, publicar, write en claude/01-<id>/, cierre con próximas acciones', async () => {
  const historia = [{ role: 'user', content: [{ type: 'text', text: '<system-reminder>contexto</system-reminder>Crea index.html con un hola' }] }];
  const p = msgs({ stream: true, messages: historia });
  // el instructor ve el encargo con origen dsh y lo publica
  let s;
  for (let i = 0; i < 50 && !(s = (await (await trab('siguiente')).json()).encargo); i++) await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(s.origen, 'dsh');
  assert.equal(s.nombre, 'Ana Pérez');
  assert.equal(s.prompt, 'Crea index.html con un hola');
  assert.equal(s.modelo, 'haiku');
  await trab(`${s.id}/tomar`);
  await trab(`${s.id}/paso`, { h: 'Write', d: 'index.html' });
  await trab(`${s.id}/publicar`, { texto: 'Creé index.html.', acciones: ['Agrega estilos'], nota: 'Bien',
    archivos: [{ ruta: 'index.html', b64: Buffer.from('<h1>hola</h1>').toString('base64') }, { ruta: 'foto.png', b64: Buffer.from([137, 80, 0, 1]).toString('base64') }] });
  const sse = await (await p).text();
  assert.match(sse, /event: message_start/);
  assert.match(sse, /`Write` index\.html/);
  assert.match(sse, /Creé index\.html/);
  assert.match(sse, /foto\.png/);                                   // binario: sólo en el visor
  assert.match(sse, /"stop_reason":"tool_use"/);
  const delta = sse.split('\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
  const tu = delta.find((d) => d.type === 'content_block_start' && d.content_block.type === 'tool_use').content_block;
  assert.equal(tu.name, 'write');
  const input = JSON.parse(delta.find((d) => d.delta?.type === 'input_json_delta').delta.partial_json);
  assert.equal(input.file_path, `claude/01-${s.id}/index.html`);
  assert.equal(input.content, '<h1>hola</h1>');

  // dsh devuelve el resultado de la escritura → cierre sin nuevo encargo
  const historia2 = [...historia, { role: 'assistant', content: [{ type: 'tool_use', id: tu.id, name: 'write', input }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: tu.id, content: 'ok' }] }];
  const fin = await (await msgs({ messages: historia2 })).json();
  assert.equal(fin.stop_reason, 'end_turn');
  assert.match(fin.content[0].text, /Próximas acciones[\s\S]*Agrega estilos/);
  assert.match(fin.content[0].text, /Nota del instructor:\*\* Bien/);
  assert.equal((await (await trab('siguiente')).json()).encargo, null);

  // siguiente pedido en la misma conversación continúa el encargo publicado
  const historia3 = [...historia2, { role: 'assistant', content: fin.content }, { role: 'user', content: 'Agrega estilos' }];
  const p3 = msgs({ messages: historia3 });
  let s3;
  for (let i = 0; i < 50 && !(s3 = (await (await trab('siguiente')).json()).encargo); i++) await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(s3.sigue, s.id);
  await trab(`${s3.id}/rechazar`, { nota: 'Di qué estilos quieres.' });
  const d3 = await (await p3).json();
  assert.match(d3.content[0].text, /no lo ejecutó[\s\S]*Di qué estilos/);
});

test('se acaba la espera: el siguiente mensaje recoge el mismo encargo sin crear otro', async () => {
  const h = [{ role: 'user', content: 'Haz un juego de memoria en HTML' }];
  const R2 = { ...R, 'x-cola-sub': 'u-beto' };
  const pedir = (m) => fetch(base + 'anthropic/v1/messages', { method: 'POST', headers: R2, body: JSON.stringify({ model: 'x', tools, messages: m }) }).then((r) => r.json());
  const d = await pedir(h);                                           // COLA_ESPERA_JSON_MS = 4 s
  assert.match(d.content[0].text, /sigue en curso/);
  const s = (await (await trab('siguiente')).json()).encargo;
  await trab(`${s.id}/tomar`);
  await trab(`${s.id}/publicar`, { texto: 'Hecho.', archivos: [] });
  const d2 = await pedir([...h, { role: 'assistant', content: d.content }, { role: 'user', content: 'sigue' }]);
  assert.match(d2.content[0].text, /ya salió[\s\S]*Hecho\./);
  assert.equal((await (await trab('siguiente')).json()).encargo, null);
});
