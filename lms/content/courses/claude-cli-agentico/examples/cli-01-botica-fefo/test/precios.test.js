'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { desglosar, totalPedido, soles } = require('../src/precios');

test('desglosa un precio con IGV en base e IGV', () => {
  assert.deepEqual(desglosar(1180), { base: 1000, igv: 180, total: 1180 });
});

test('la base más el IGV siempre suman el total', () => {
  for (let total = 1; total < 5000; total += 7) {
    const d = desglosar(total);
    assert.equal(d.base + d.igv, total);
  }
});

test('aplica el descuento por línea y redondea por línea', () => {
  const r = totalPedido([
    { precioCentimos: 350, cantidad: 3, descuentoPct: 10 }, // 1050 - 105
    { precioCentimos: 1290, cantidad: 1 },
  ]);
  assert.equal(r.total, 945 + 1290);
});

test('rechaza precios que no son enteros en céntimos', () => {
  assert.throws(() => totalPedido([{ precioCentimos: 3.5, cantidad: 1 }]));
});

test('formatea soles con dos decimales', () => {
  assert.equal(soles(1250), 'S/ 12.50');
});
