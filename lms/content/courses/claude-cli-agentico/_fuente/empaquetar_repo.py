#!/usr/bin/env python3
"""Empaqueta el repositorio de práctica de la sesión 1 (cli-01).

Genera, a partir de examples/:
  materials/cli-01-botica-fefo.zip             repositorio de práctica, sin configuración
  materials/cli-01-botica-fefo-referencia.zip  el mismo repositorio con la configuración de la demo
  live/cli-01/03-laboratorio/repo.js           los dos, como texto, para que el laboratorio arme el ZIP en el navegador

Uso (desde cualquier carpeta):  python3 _fuente/empaquetar_repo.py
Solo usa la biblioteca estándar. Vuelve a ejecutarlo cada vez que cambies examples/.
"""
import json
import pathlib
import zipfile

CURSO = pathlib.Path(__file__).resolve().parent.parent
EJ = CURSO / "examples"
REPO = EJ / "cli-01-botica-fefo"
CONF = EJ / "cli-01-config-referencia"
FECHA_ZIP = (2026, 12, 4, 0, 0, 0)  # fecha fija: el ZIP sale idéntico en cada corrida


def archivos(base: pathlib.Path):
    for p in sorted(base.rglob("*")):
        if p.is_file() and p.name != ".DS_Store":
            yield p.relative_to(base).as_posix(), p.read_text(encoding="utf-8")


def escribir_zip(destino: pathlib.Path, raiz: str, lista):
    destino.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(destino, "w", zipfile.ZIP_DEFLATED) as z:
        for ruta, texto in lista:
            info = zipfile.ZipInfo(f"{raiz}/{ruta}", FECHA_ZIP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            z.writestr(info, texto.encode("utf-8"))
    print(f"{destino.relative_to(CURSO)}  {destino.stat().st_size:,} bytes  {len(lista)} archivos")


def main():
    practica = list(archivos(REPO))
    referencia = dict(practica)
    referencia.update(dict(archivos(CONF)))
    referencia = sorted(referencia.items())

    escribir_zip(CURSO / "materials" / "cli-01-botica-fefo.zip", "botica-fefo", practica)
    escribir_zip(CURSO / "materials" / "cli-01-botica-fefo-referencia.zip", "botica-fefo-referencia", referencia)

    # La referencia contiene a la práctica: cada archivo se guarda una sola vez.
    datos = {
        "archivos": dict(referencia),
        "botica-fefo": [r for r, _ in practica],
        "botica-fefo-referencia": [r for r, _ in referencia],
    }
    js = CURSO / "live" / "cli-01" / "03-laboratorio" / "repo.js"
    js.write_text(
        "/* Generado por _fuente/empaquetar_repo.py a partir de examples/. No lo edites a mano. */\n"
        "window.CLI_REPOS = " + json.dumps(datos, ensure_ascii=True, separators=(",", ":")) + ";\n",
        encoding="ascii",
    )
    print(f"{js.relative_to(CURSO)}  {js.stat().st_size:,} bytes")


if __name__ == "__main__":
    main()
