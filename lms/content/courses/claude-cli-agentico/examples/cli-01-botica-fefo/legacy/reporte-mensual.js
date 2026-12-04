/*
 * reporte-mensual.js  (2019)
 * ----------------------------------------------------------------------------
 * CONGELADO. Lo reemplaza el tablero del equipo de BI en 2027.
 * No se modifica ni se refactoriza: cualquier cambio rompe la conciliación
 * mensual que el contador cuadra contra este archivo línea por línea.
 * ----------------------------------------------------------------------------
 * Uso: node legacy/reporte-mensual.js data/ventas-2025.csv 03
 */
var fs = require('fs');

var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

function leerCSV(ruta, cb) {
  fs.readFile(ruta, 'utf8', function (err, txt) {
    if (err) return cb(err);
    var filas = txt.split('\n');
    var cab = filas.shift().split(',');
    var out = [];
    for (var i = 0; i < filas.length; i++) {
      if (!filas[i]) continue;
      var cols = filas[i].split(',');
      var o = {};
      for (var j = 0; j < cab.length; j++) o[cab[j]] = cols[j];
      out.push(o);
    }
    cb(null, out);
  });
}

// Ordena las boletas por fecha (DD/MM/AAAA). Funciona para un solo mes,
// que es lo único que este reporte necesita.
function ordenarPorFecha(filas) {
  return filas.sort(function (a, b) {
    if (a.fecha < b.fecha) return -1;
    if (a.fecha > b.fecha) return 1;
    return a.hora < b.hora ? -1 : 1;
  });
}

function delMes(filas, mes) {
  return filas.filter(function (f) { return f.fecha.substr(3, 2) === mes; });
}

function importe(f) {
  var bruto = parseInt(f.precio_centimos, 10) * parseInt(f.cantidad, 10);
  var desc = Math.round(bruto * parseInt(f.descuento_pct, 10) / 100);
  return bruto - desc;
}

function porSku(filas) {
  var t = {};
  filas.forEach(function (f) {
    if (!t[f.sku]) t[f.sku] = { unidades: 0, centimos: 0, boletas: 0 };
    t[f.sku].unidades += parseInt(f.cantidad, 10);
    t[f.sku].centimos += importe(f);
    t[f.sku].boletas += 1;
  });
  return t;
}

function porCajera(filas) {
  var t = {};
  filas.forEach(function (f) {
    t[f.cajera] = (t[f.cajera] || 0) + importe(f);
  });
  return t;
}

function porDia(filas) {
  var t = {};
  filas.forEach(function (f) {
    t[f.fecha] = (t[f.fecha] || 0) + importe(f);
  });
  return t;
}

function pad(s, n) {
  s = String(s);
  while (s.length < n) s += ' ';
  return s;
}

function padIzq(s, n) {
  s = String(s);
  while (s.length < n) s = ' ' + s;
  return s;
}

function soles(c) {
  return 'S/ ' + (c / 100).toFixed(2);
}

function imprimir(mes, filas) {
  var nombre = MESES[parseInt(mes, 10) - 1];
  console.log('REPORTE MENSUAL DE VENTAS - ' + nombre.toUpperCase() + ' 2025');
  console.log('==========================================================');
  console.log('Boletas: ' + filas.length);

  var total = 0;
  filas.forEach(function (f) { total += importe(f); });
  var base = Math.round(total / 1.18);
  console.log('Total con IGV: ' + soles(total));
  console.log('Base imponible: ' + soles(base));
  console.log('IGV: ' + soles(total - base));
  console.log('');

  console.log('POR PRODUCTO');
  console.log('----------------------------------------------------------');
  var ps = porSku(filas);
  Object.keys(ps).sort().forEach(function (k) {
    console.log(pad(k, 20) + padIzq(ps[k].unidades + ' u.', 10) + padIzq(soles(ps[k].centimos), 16) +
      padIzq(ps[k].boletas + ' bol.', 10));
  });
  console.log('');

  console.log('POR CAJERA');
  console.log('----------------------------------------------------------');
  var pc = porCajera(filas);
  Object.keys(pc).sort().forEach(function (k) {
    console.log(pad(k, 20) + padIzq(soles(pc[k]), 16));
  });
  console.log('');

  console.log('POR DÍA');
  console.log('----------------------------------------------------------');
  var pd = porDia(filas);
  Object.keys(pd).sort().forEach(function (k) {
    console.log(pad(k, 20) + padIzq(soles(pd[k]), 16));
  });
}

function main() {
  var ruta = process.argv[2];
  var mes = process.argv[3];
  if (!ruta || !mes) {
    console.error('Uso: node legacy/reporte-mensual.js <csv> <mes 01-12>');
    process.exit(2);
  }
  leerCSV(ruta, function (err, filas) {
    if (err) {
      console.error('No pude leer ' + ruta + ': ' + err.message);
      process.exit(1);
    }
    imprimir(mes, ordenarPorFecha(delMes(filas, mes)));
  });
}

main();
