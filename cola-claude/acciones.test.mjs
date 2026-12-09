import { test } from 'node:test';
import assert from 'node:assert/strict';
import { separarAcciones } from './acciones.mjs';

test('separa las próximas acciones del final', () => {
  const r = separarAcciones('Creé index.html.\n\nÁbrelo con doble clic.\n\n**Próximas acciones:**\n- Agrega un menú de precios\n- **Hazla** responsive\n3. Cambia los colores a tonos tierra\n');
  assert.equal(r.texto, 'Creé index.html.\n\nÁbrelo con doble clic.');
  assert.deepEqual(r.acciones, ['Agrega un menú de precios', 'Hazla responsive', 'Cambia los colores a tonos tierra']);
  assert.deepEqual(separarAcciones('### Próximas acciones\n1) Uno\n2) Dos').acciones, ['Uno', 'Dos']);
  const sin = separarAcciones('Sólo texto.\n- una lista normal');
  assert.deepEqual(sin.acciones, []);
  assert.equal(sin.texto, 'Sólo texto.\n- una lista normal');
});
