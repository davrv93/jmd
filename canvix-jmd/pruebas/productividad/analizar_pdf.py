"""E3-A4 · ¿En qué espacio de color está un PDF?

Descomprime cada stream (FlateDecode) y cuenta:
  - nombres de espacio de color en diccionarios y streams: /DeviceRGB, /DeviceCMYK, /DeviceGray, /ICCBased, /Separation…
  - operadores de color en el contenido de las páginas: rg/RG (RGB), k/K (CMYK), g/G (gris)
  - imágenes: /ColorSpace de cada XObject /Image
Uso: python3 -I analizar_pdf.py archivo.pdf  →  JSON
Solo biblioteca estándar (sin dependencias).
"""
import json
import re
import sys
import zlib

datos = open(sys.argv[1], 'rb').read()
textos = [datos]
for m in re.finditer(rb'stream\r?\n', datos):
    ini = m.end()
    fin = datos.find(b'endstream', ini)
    if fin < 0:
        continue
    crudo = datos[ini:fin].rstrip(b'\r\n')
    try:
        textos.append(zlib.decompress(crudo))
    except Exception:
        try:
            textos.append(zlib.decompressobj().decompress(crudo))
        except Exception:
            pass

todo = b'\n'.join(textos)
nombres = {n: len(re.findall(rb'/' + n.encode() + rb'\b', todo)) for n in
           ['DeviceRGB', 'DeviceCMYK', 'DeviceGray', 'ICCBased', 'Separation', 'DeviceN', 'Indexed', 'CalRGB', 'Lab']}

# operadores de color: números seguidos del operador (fuera de cadenas, aproximado)
num = rb'-?\d*\.?\d+'
ops = {
    'rg (relleno RGB)': len(re.findall(rb'(?:' + num + rb'\s+){3}rg\b', todo)),
    'RG (trazo RGB)': len(re.findall(rb'(?:' + num + rb'\s+){3}RG\b', todo)),
    'k (relleno CMYK)': len(re.findall(rb'(?:' + num + rb'\s+){4}k\b', todo)),
    'K (trazo CMYK)': len(re.findall(rb'(?:' + num + rb'\s+){4}K\b', todo)),
    'g (relleno gris)': len(re.findall(rb'(?<![\w.])' + num + rb'\s+g\b', todo)),
}
colores_k = sorted({tuple(round(float(x), 3) for x in m.groups()) for m in re.finditer(rb'(' + num + rb')\s+(' + num + rb')\s+(' + num + rb')\s+(' + num + rb')\s+k\b', todo)})[:30]
imagenes = [m.group(1).decode('latin1') for m in re.finditer(rb'/Subtype\s*/Image[^>]*?/ColorSpace\s*(/\w+|\[[^\]]*\]|\d+ \d+ R)', todo)]
imagenes += [m.group(1).decode('latin1') for m in re.finditer(rb'/ColorSpace\s*(/\w+|\[[^\]]*\]|\d+ \d+ R)[^>]*?/Subtype\s*/Image', todo)]
print(json.dumps({'bytes': len(datos), 'streams': len(textos) - 1, 'espacios': nombres, 'operadores': ops, 'imagenes_colorspace': imagenes, 'colores_k': colores_k}, ensure_ascii=False))
