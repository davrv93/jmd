'use strict';

/**
 * Precios en céntimos (enteros) para no arrastrar errores de coma flotante.
 * El IGV en Perú es 18 %: 16 % de IGV más 2 % de IPM. Los precios de lista
 * de la botica YA incluyen IGV.
 */
const TASA_IGV = 0.18;

/** Redondeo comercial al céntimo más cercano (mitad hacia arriba). */
function redondear(centimos) {
  return Math.round(centimos);
}

/** Separa un precio con IGV en base imponible e IGV. */
function desglosar(totalCentimos) {
  const base = redondear(totalCentimos / (1 + TASA_IGV));
  return { base, igv: totalCentimos - base, total: totalCentimos };
}

/**
 * Total de un pedido. items: [{ precioCentimos, cantidad, descuentoPct? }]
 * El descuento se aplica por línea y se redondea por línea, como en la boleta.
 */
function totalPedido(items) {
  let total = 0;
  for (const it of items) {
    if (!Number.isInteger(it.precioCentimos) || it.precioCentimos < 0) {
      throw new Error('precioCentimos debe ser un entero no negativo');
    }
    const bruto = it.precioCentimos * it.cantidad;
    const desc = redondear(bruto * ((it.descuentoPct || 0) / 100));
    total += bruto - desc;
  }
  return desglosar(total);
}

/** Céntimos -> "S/ 12.50" */
function soles(centimos) {
  return `S/ ${(centimos / 100).toFixed(2)}`;
}

module.exports = { TASA_IGV, desglosar, totalPedido, soles };
