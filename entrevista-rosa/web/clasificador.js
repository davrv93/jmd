/* Clasificador de preguntas de «Entrevista a Rosa»: inferencia de fastText supervisado en JS puro, sin WASM ni eval.
 * Lee web/modelo.bin (lo genera entrenar/entrenar.py): "FTJS" + uint32 LE largo + encabezado JSON + matriz de entrada
 * ((nwords+bucket) × dim, por fila float32 de escala + dim int8) + matriz de salida (nlabels × dim, float32).
 * Reproduce exactamente el camino de fastText: palabras + EOS, n-gramas de caracteres sobre "<palabra>" con el hash
 * FNV-1a de fastText (bytes con signo), bigramas de palabras con aritmética de 64 bits, promedio y softmax.
 * Uso: Clasificador.cargar("modelo.bin").then(m => m.predecir("¿por qué no fuiste?"))
 *      → { etiqueta: "porque", p: 0.97, top: [["porque", 0.97], …], ms: 0.2 }
 */
(function (raiz) {
  "use strict";

  function normalizar(texto) {
    return String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  var utf8 = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
  function bytes(s) {
    if (utf8) return utf8.encode(s);
    var out = [], e = unescape(encodeURIComponent(s));
    for (var i = 0; i < e.length; i++) out.push(e.charCodeAt(i));
    return out;
  }

  // FNV-1a de fastText: cada byte se extiende con signo (int8 → uint32) antes del XOR.
  function hashBytes(b, ini, fin) {
    var h = 2166136261 >>> 0;
    for (var i = ini; i < fin; i++) {
      var c = b[i];
      h = (h ^ (c >= 128 ? (c - 256) >>> 0 : c)) >>> 0;
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h;
  }

  // computeSubwords de fastText sobre los bytes UTF-8 de "<palabra>".
  function subpalabras(palabra, cfg, ids) {
    var b = bytes("<" + palabra + ">"), L = b.length;
    for (var i = 0; i < L; i++) {
      if ((b[i] & 0xC0) === 0x80) continue;
      var j = i, n = 1;
      for (; j < L && n <= cfg.maxn; n++) {
        j++;
        while (j < L && (b[j] & 0xC0) === 0x80) j++;
        if (n >= cfg.minn && !(n === 1 && (i === 0 || j === L))) {
          ids.push(cfg.nwords + (hashBytes(b, i, j) % cfg.bucket));
        }
      }
    }
  }

  var MASK64 = (BigInt(1) << BigInt(64)) - BigInt(1);
  var MULT = BigInt(116049371);
  function u64(int32) { return BigInt(int32) & MASK64; } // extensión de signo de int32 a uint64

  function Modelo(buf) {
    var dv = new DataView(buf);
    var magia = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magia !== "FTJS") throw new Error("modelo.bin no es un modelo FTJS");
    var L = dv.getUint32(4, true);
    var cab = JSON.parse(new TextDecoder("utf-8").decode(new Uint8Array(buf, 8, L)));
    if (cab.quant !== "int8") throw new Error("cuantización no soportada: " + cab.quant);
    var dim = cab.dim, nfilas = cab.nwords + cab.bucket, off = 8 + L;
    var esc = new Float32Array(nfilas), q = new Int8Array(nfilas * dim);
    var bruto = new Int8Array(buf);
    for (var r = 0; r < nfilas; r++) {
      esc[r] = dv.getFloat32(off, true);
      q.set(bruto.subarray(off + 4, off + 4 + dim), r * dim);
      off += 4 + dim;
    }
    var nl = cab.labels.length, salida = new Float32Array(nl * dim);
    for (var k = 0; k < nl * dim; k++) { salida[k] = dv.getFloat32(off, true); off += 4; }
    var dic = new Map();
    cab.words.forEach(function (w, i) { dic.set(w, i); });
    this.cfg = { dim: dim, minn: cab.minn, maxn: cab.maxn, wordNgrams: cab.wordNgrams, bucket: cab.bucket, nwords: cab.nwords };
    this.etiquetas = cab.labels;
    this.umbral = typeof cab.umbral === "number" ? cab.umbral : 0.5;
    this._esc = esc; this._q = q; this._salida = salida; this._dic = dic;
    this._sub = new Map(); // caché de subpalabras por palabra
  }

  Modelo.prototype.ids = function (normal) {
    var cfg = this.cfg, dic = this._dic, ids = [], hashes = [];
    var toks = normal ? normal.split(" ") : [];
    toks.push("</s>");
    for (var t = 0; t < toks.length; t++) {
      var w = toks[t];
      var b = bytes(w);
      hashes.push(hashBytes(b, 0, b.length) | 0);
      var cache = this._sub.get(w);
      if (!cache) {
        cache = [];
        var wid = dic.has(w) ? dic.get(w) : -1;
        if (wid >= 0) {
          cache.push(wid);
          if (w !== "</s>" && cfg.maxn > 0) subpalabras(w, cfg, cache);
        } else if (w !== "</s>") {
          subpalabras(w, cfg, cache);
        }
        if (this._sub.size < 5000) this._sub.set(w, cache);
      }
      for (var c = 0; c < cache.length; c++) ids.push(cache[c]);
    }
    if (cfg.wordNgrams > 1) {
      var B = BigInt(cfg.bucket);
      for (var i = 0; i < hashes.length; i++) {
        var h = u64(hashes[i]);
        for (var j = i + 1; j < hashes.length && j < i + cfg.wordNgrams; j++) {
          h = (h * MULT + u64(hashes[j])) & MASK64;
          ids.push(cfg.nwords + Number(h % B));
        }
      }
    }
    return ids;
  };

  Modelo.prototype.predecir = function (texto) {
    var t0 = (typeof performance !== "undefined" ? performance : Date).now();
    var normal = normalizar(texto), ids = this.ids(normal);
    var dim = this.cfg.dim, oculto = new Float64Array(dim), q = this._q, esc = this._esc;
    for (var a = 0; a < ids.length; a++) {
      var r = ids[a], s = esc[r], base = r * dim;
      for (var d = 0; d < dim; d++) oculto[d] += q[base + d] * s;
    }
    for (var d2 = 0; d2 < dim; d2++) oculto[d2] /= ids.length;
    var nl = this.etiquetas.length, pts = new Float64Array(nl), max = -Infinity;
    for (var k = 0; k < nl; k++) {
      var z = 0, bo = k * dim;
      for (var e = 0; e < dim; e++) z += this._salida[bo + e] * oculto[e];
      pts[k] = z; if (z > max) max = z;
    }
    var suma = 0;
    for (var k2 = 0; k2 < nl; k2++) { pts[k2] = Math.exp(pts[k2] - max); suma += pts[k2]; }
    var top = [];
    for (var k3 = 0; k3 < nl; k3++) top.push([this.etiquetas[k3], pts[k3] / suma]);
    top.sort(function (x, y) { return y[1] - x[1]; });
    var ms = (typeof performance !== "undefined" ? performance : Date).now() - t0;
    return { etiqueta: top[0][0], p: top[0][1], top: top, normal: normal, ms: ms };
  };

  function cargar(fuente) {
    var p = typeof fuente === "string"
      ? fetch(fuente, { credentials: "same-origin" }).then(function (r) {
        if (!r.ok) throw new Error("no se pudo cargar el modelo (" + r.status + ")");
        return r.arrayBuffer();
      })
      : Promise.resolve(fuente instanceof ArrayBuffer ? fuente : fuente.buffer.slice(fuente.byteOffset, fuente.byteOffset + fuente.byteLength));
    return p.then(function (buf) { return new Modelo(buf); });
  }

  var api = { normalizar: normalizar, cargar: cargar, version: "1.0.0" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.Clasificador = api;
  else if (raiz) raiz.Clasificador = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
