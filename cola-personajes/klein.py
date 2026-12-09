"""Lote de ediciones con FLUX.2 klein 4B (mflux, MLX) en UN solo proceso.

Carga el modelo una vez y hace varias imágenes seguidas (las vistas de una hoja de poses, por ejemplo).
Corre con el Python de mflux, no con el del trabajador:

    ~/.local/share/uv/tools/mflux/bin/python klein.py trabajos.json

trabajos.json es una lista de {"imagenes": [...], "prompt": str, "semilla": int, "ancho": int, "alto": int,
"salida": ruta}. Por la salida estándar avisa, una línea por evento:

    CARGADO <seg>
    PASO <i> <n> <paso> <pasos>     (i = imagen, empieza en 1)
    LISTO <i> <n> <seg>

Al terminar, el proceso muere y su memoria (unos 4,3 GB) vuelve al sistema: así no se acumula en el trabajador.
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

MODELO = Path.home() / "Downloads/paisajes500/flux2-klein-4b-mflux-q4"
PASOS = 4          # klein 4B viene destilado a 4 pasos


def main() -> None:
    trabajos = json.loads(Path(sys.argv[1]).read_text())
    t0 = time.time()
    from mflux.models.flux2.cli.flux2_edit_generate import Flux2EditCommand, build_parser

    sys.argv = [sys.argv[0], "--model", str(MODELO), "--base-model", "flux2-klein-4b", "--prompt", "x",
                                      "--image-paths", trabajos[0]["imagenes"][0], "--steps", str(PASOS)]
    args = build_parser().parse_args()
    modelo = Flux2EditCommand.load(args)
    print(f"CARGADO {time.time() - t0:.1f}", flush=True)
    n = len(trabajos)
    for i, t in enumerate(trabajos, 1):
        t1 = time.time()
        args.image_paths = t["imagenes"]
        args.width, args.height = int(t["ancho"]) // 16 * 16, int(t["alto"]) // 16 * 16
        _avisar_pasos(modelo, i, n)
        img = Flux2EditCommand.generate(modelo, args, int(t["semilla"]), t["prompt"])
        img.image.save(t["salida"])
        print(f"LISTO {i} {n} {time.time() - t1:.1f}", flush=True)


class _Aviso:
    """Callback de mflux: una línea por paso de difusión de la imagen en curso."""
    i = n = 0

    def call_before_loop(self, *a, **k) -> None:
        print(f"PASO {self.i} {self.n} 0 {PASOS}", flush=True)

    def call_in_loop(self, t, *a, **k) -> None:      # noqa: ANN001
        print(f"PASO {self.i} {self.n} {min(int(t) + 1, PASOS)} {PASOS}", flush=True)


_AVISO = _Aviso()


def _avisar_pasos(modelo, i: int, n: int) -> None:
    _AVISO.i, _AVISO.n = i, n
    if not getattr(modelo, "_aviso_puesto", False):
        try:
            modelo.callbacks.register(_AVISO)
            modelo._aviso_puesto = True
        except Exception:  # noqa: BLE001  sin avisos por paso, quedan los de cada imagen
            pass


if __name__ == "__main__":
    main()
