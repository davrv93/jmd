'use strict';

const { parseFecha } = require('./fechas');

/**
 * Selección de lotes por FEFO (First Expired, First Out): al despachar,
 * sale primero el lote que vence antes. Ver docs/REGLAS.md.
 *
 * Un lote: { codigo: "P500-2612", sku: "PARACETAMOL-500",
 *            vence: "28/12/2026", cantidad: 25 }
 */

/** Lotes que todavía se pueden vender, en el orden en que deben salir. */
function lotesDisponibles(lotes, hoy = new Date()) {
  return lotes
    .filter((l) => l.cantidad > 0 && parseFecha(l.vence) >= hoy)
    .sort((a, b) => a.vence.localeCompare(b.vence));
}

/**
 * Reserva `cantidad` unidades de un SKU recorriendo los lotes por FEFO.
 * Devuelve las líneas de despacho [{ codigo, vence, cantidad }] y descuenta
 * el stock de cada lote usado.
 */
function reservar(lotes, sku, cantidad, hoy = new Date()) {
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    throw new Error('La cantidad debe ser un entero positivo');
  }
  const candidatos = lotesDisponibles(lotes.filter((l) => l.sku === sku), hoy);
  const lineas = [];
  let falta = cantidad;
  for (const lote of candidatos) {
    if (falta === 0) break;
    const toma = Math.min(lote.cantidad, falta);
    lote.cantidad -= toma;
    falta -= toma;
    lineas.push({ codigo: lote.codigo, vence: lote.vence, cantidad: toma });
  }
  if (falta > 0) {
    const err = new Error(`Stock insuficiente de ${sku}: faltan ${falta} unidades`);
    err.code = 'STOCK_INSUFICIENTE';
    throw err;
  }
  return lineas;
}

module.exports = { lotesDisponibles, reservar };
