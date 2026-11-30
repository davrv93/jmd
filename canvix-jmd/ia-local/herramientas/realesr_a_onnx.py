"""realesr-general-x4v3 (.pth, SRVGGNetCompact, BSD-3, xinntao/Real-ESRGAN v0.2.5.0) → ONNX, SIN torch.

Lee el .pth (zip de torch) con un unpickler de lista blanca (solo OrderedDict, FloatStorage y
_rebuild_tensor_v2: no ejecuta nada más), arma el grafo a mano con `onnx` y lo verifica contra una pasada
en numpy sobre un recorte pequeño.

  uv run --frozen python -I herramientas/realesr_a_onnx.py <x4v3.pth> <salida.onnx> [--wdn <wdn.pth> --dni 0.5] [--fp16]

Arquitectura (basicsr/archs/srvgg_arch.py): conv 3→64 + PReLU, 32 × (conv 64→64 + PReLU), conv 64→48,
PixelShuffle ×4 (= DepthToSpace CRD) + entrada agrandada por vecino más cercano ×4. Entrada y salida RGB
0..1, NCHW, alto y ancho dinámicos.
--dni 0.5 mezcla los pesos con realesr-general-wdn-x4v3 como hace inference_realesrgan.py por defecto
(denoise_strength 0,5): menos alisado, más textura.
"""
import argparse
import collections
import pickle
import sys
import zipfile

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper


def cargar_pth(ruta):
    zf = zipfile.ZipFile(ruta)
    raiz = zf.namelist()[0].split('/')[0]

    def rebuild(storage, offset, size, stride, requires_grad=False, hooks=None, metadata=None):
        it = storage.itemsize
        return np.lib.stride_tricks.as_strided(storage[offset:], shape=size, strides=[s * it for s in stride]).copy()

    class Unp(pickle.Unpickler):
        def find_class(self, mod, name):
            if (mod, name) == ('collections', 'OrderedDict'):
                return collections.OrderedDict
            if (mod, name) == ('torch._utils', '_rebuild_tensor_v2'):
                return rebuild
            if (mod, name) == ('torch', 'FloatStorage'):
                return 'FloatStorage'
            raise pickle.UnpicklingError(f'clase no permitida: {mod}.{name}')

        def persistent_load(self, pid):
            _, tipo, clave, _loc, numel = pid
            assert tipo == 'FloatStorage', tipo
            a = np.frombuffer(zf.read(f'{raiz}/data/{clave}'), dtype='<f4')
            assert a.size == numel
            return a

    d = Unp(zf.open(f'{raiz}/data.pkl')).load()
    return d.get('params_ema') or d.get('params') or d


def capas(sd):
    convs, prelus = [], []
    i = 0
    while f'body.{i}.weight' in sd:
        w = sd[f'body.{i}.weight']
        if w.ndim == 4:
            convs.append((w.astype(np.float32), sd[f'body.{i}.bias'].astype(np.float32)))
        else:
            prelus.append(w.astype(np.float32))
        i += 1
    return convs, prelus


def construir(convs, prelus, escala=4, fp16=False):
    nodos, inits = [], []
    tf = TensorProto.FLOAT16 if fp16 else TensorProto.FLOAT
    npdt = np.float16 if fp16 else np.float32

    def ini(nombre, arr):
        inits.append(numpy_helper.from_array(arr.astype(npdt), nombre))
        return nombre

    x = 'entrada'
    nodos.append(helper.make_node('Identity', ['entrada'], ['x0']))
    cur = 'x0'
    for k, (w, b) in enumerate(convs):
        out = f'c{k}'
        nodos.append(helper.make_node('Conv', [cur, ini(f'w{k}', w), ini(f'b{k}', b)], [out], pads=[1, 1, 1, 1], kernel_shape=[3, 3]))
        cur = out
        if k < len(prelus):
            pa = f'p{k}'
            nodos.append(helper.make_node('PRelu', [cur, ini(f'a{k}', prelus[k].reshape(-1, 1, 1))], [pa]))
            cur = pa
    nodos.append(helper.make_node('DepthToSpace', [cur], ['ps'], blocksize=escala, mode='CRD'))
    scales = numpy_helper.from_array(np.array([1, 1, escala, escala], np.float32), 'escalas')
    inits.append(scales)
    nodos.append(helper.make_node('Resize', [x, '', 'escalas'], ['base'], mode='nearest', coordinate_transformation_mode='asymmetric', nearest_mode='floor'))
    nodos.append(helper.make_node('Add', ['ps', 'base'], ['salida']))
    g = helper.make_graph(
        nodos, 'realesr_general_x4v3',
        [helper.make_tensor_value_info('entrada', tf, [1, 3, 'alto', 'ancho'])],
        [helper.make_tensor_value_info('salida', tf, [1, 3, 'alto4', 'ancho4'])],
        inits,
    )
    m = helper.make_model(g, opset_imports=[helper.make_opsetid('', 17)], producer_name='canvix-jmd')
    m.ir_version = 8
    onnx.checker.check_model(m)
    return m


def numpy_forward(x, convs, prelus, escala=4):
    """Referencia lenta en numpy (solo para verificar en un recorte pequeño)."""
    def conv(x, w, b):
        c, h, ww = x.shape
        xp = np.pad(x, ((0, 0), (1, 1), (1, 1)))
        cols = np.stack([xp[:, i:i + h, j:j + ww] for i in range(3) for j in range(3)], 1)  # c, 9, h, w
        return (w.reshape(w.shape[0], c * 9) @ cols.reshape(c * 9, h * ww)).reshape(-1, h, ww) + b[:, None, None]
    out = x
    for k, (w, b) in enumerate(convs):
        out = conv(out, w, b)
        if k < len(prelus):
            a = prelus[k][:, None, None]
            out = np.where(out >= 0, out, a * out)
    c, h, w = out.shape
    oc = c // (escala * escala)
    out = out.reshape(oc, escala, escala, h, w).transpose(0, 3, 1, 4, 2).reshape(oc, h * escala, w * escala)
    return out + x.repeat(escala, 1).repeat(escala, 2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pth')
    ap.add_argument('salida')
    ap.add_argument('--wdn')
    ap.add_argument('--dni', type=float, default=1.0, help='peso de x4v3; 1 − dni va a wdn-x4v3')
    ap.add_argument('--fp16', action='store_true')
    a = ap.parse_args()
    sd = cargar_pth(a.pth)
    if a.wdn and a.dni != 1.0:
        sd2 = cargar_pth(a.wdn)
        sd = {k: a.dni * v + (1 - a.dni) * sd2[k] for k, v in sd.items()}
    convs, prelus = capas(sd)
    print(f'{len(convs)} conv, {len(prelus)} PReLU, parámetros: {sum(w.size + b.size for w, b in convs) + sum(p.size for p in prelus):,}')
    m = construir(convs, prelus, fp16=a.fp16)
    onnx.save(m, a.salida)
    import onnxruntime as ort
    s = ort.InferenceSession(a.salida, providers=['CPUExecutionProvider'])
    rng = np.random.default_rng(0)
    x = rng.random((3, 24, 20), dtype=np.float32)
    y = s.run(None, {'entrada': x[None].astype(np.float16 if a.fp16 else np.float32)})[0][0].astype(np.float32)
    ref = numpy_forward(x.astype(np.float64), [(w.astype(np.float64), b.astype(np.float64)) for w, b in convs], [p.astype(np.float64) for p in prelus])
    err = float(np.abs(y - ref).max())
    print(f'salida {y.shape}, error máx. frente a numpy: {err:.2e}')
    if err > (5e-2 if a.fp16 else 1e-3):
        sys.exit('la conversión no coincide con la referencia')


if __name__ == '__main__':
    main()
