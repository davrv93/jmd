// Separa la sección «Próximas acciones» del final de la respuesta: el alumno las ve como botones.
export function separarAcciones(texto) {
  const m = /\n[#*\s]*pr[oó]ximas acciones\s*:?[*\s]*\n((?:[ \t]*(?:[-*•]|\d+[.)])[ \t]+.+(?:\n|$))+)\s*$/i.exec('\n' + String(texto || ''));
  if (!m) return { texto: String(texto || '').trim(), acciones: [] };
  const acciones = m[1].split('\n').map((l) => l.replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/, '').replace(/\*\*/g, '').trim()).filter(Boolean).slice(0, 4);
  return { texto: ('\n' + texto).slice(0, m.index).trim(), acciones };
}
