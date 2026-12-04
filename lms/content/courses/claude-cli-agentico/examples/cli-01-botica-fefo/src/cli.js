#!/usr/bin/env node
'use strict';

/**
 * Uso:
 *   node src/cli.js despachar <SKU> <cantidad> [--hoy=AAAA-MM-DD] [--simular]
 *   node src/cli.js stock <SKU> [--hoy=AAAA-MM-DD]
 *
 * Lee y (salvo con --simular) escribe data/lotes.json.
 */
const fs = require('node:fs');
const path = require('node:path');
const { reservar, lotesDisponibles } = require('./lotes');
const { parseISO } = require('./fechas');

const ARCHIVO = path.join(__dirname, '..', 'data', 'lotes.json');

function opciones(args) {
  const op = { hoy: new Date(), simular: false, resto: [] };
  for (const a of args) {
    if (a.startsWith('--hoy=')) op.hoy = parseISO(a.slice(6));
    else if (a === '--simular') op.simular = true;
    else op.resto.push(a);
  }
  return op;
}

function main(argv) {
  const [orden, ...args] = argv;
  const op = opciones(args);
  const lotes = JSON.parse(fs.readFileSync(ARCHIVO, 'utf8'));

  if (orden === 'stock') {
    const [sku] = op.resto;
    for (const l of lotesDisponibles(lotes.filter((x) => x.sku === sku), op.hoy)) {
      console.log(`${l.codigo}\tvence ${l.vence}\t${l.cantidad} u.`);
    }
    return 0;
  }

  if (orden === 'despachar') {
    const [sku, cant] = op.resto;
    try {
      const lineas = reservar(lotes, sku, Number(cant), op.hoy);
      for (const l of lineas) console.log(`${l.codigo}\tvence ${l.vence}\t-${l.cantidad} u.`);
      if (!op.simular) fs.writeFileSync(ARCHIVO, JSON.stringify(lotes, null, 2) + '\n');
      return 0;
    } catch (e) {
      console.error(e.message);
      return 1;
    }
  }

  console.error('Uso: node src/cli.js despachar <SKU> <cantidad> [--hoy=AAAA-MM-DD] [--simular]');
  return 2;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { main };
