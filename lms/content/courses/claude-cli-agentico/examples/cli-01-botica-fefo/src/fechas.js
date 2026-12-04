'use strict';

/**
 * Fechas del sistema de la botica.
 *
 * Los lotes llegan del proveedor con la fecha de vencimiento en formato
 * peruano DD/MM/AAAA (así viene impresa en la caja y así la digita el
 * almacenero). Internamente trabajamos con objetos Date en hora local.
 */

/** "20/06/2027" -> Date local a las 00:00 */
function parseFecha(texto) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texto).trim());
  if (!m) throw new Error(`Fecha inválida: "${texto}" (se espera DD/MM/AAAA)`);
  const [, dd, mm, aaaa] = m;
  return new Date(Number(aaaa), Number(mm) - 1, Number(dd));
}

/** "2026-12-04" -> Date local a las 00:00 (formato de la línea de comandos) */
function parseISO(texto) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto).trim());
  if (!m) throw new Error(`Fecha inválida: "${texto}" (se espera AAAA-MM-DD)`);
  const [, aaaa, mm, dd] = m;
  return new Date(Number(aaaa), Number(mm) - 1, Number(dd));
}

/** Date -> "DD/MM/AAAA" */
function formatear(fecha) {
  const dd = String(fecha.getDate()).padStart(2, '0');
  const mm = String(fecha.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${fecha.getFullYear()}`;
}

module.exports = { parseFecha, parseISO, formatear };
