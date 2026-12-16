#!/usr/bin/env python3
"""Free Zoom cloud storage: move to Zoom's trash every meeting whose recordings are already safe on GitHub.

A meeting is trashed only when ALL of its MP4, transcript and chat files are marked as uploaded in
~/Downloads/zoom-grabaciones/estado.json AND the asset of the `zoom-nube` release of davrv93/jmd-grabaciones
has the same sha256. Anything else is left in Zoom and listed.

It uses action=trash: Zoom does not count the trash against storage, and it keeps it 30 days, so any meeting
can be recovered from the web portal (Recordings > Trash) in that time.

Usage:  python3 lms/scripts/zoom_liberar.py            # dry run, lists what it would do
        python3 lms/scripts/zoom_liberar.py --borrar   # moves them to the trash
"""
import argparse, datetime as dt, json, os, subprocess, sys, urllib.parse, urllib.request, urllib.error
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import zoom_grabaciones as z
from zoom_respaldo import REPO, TAG, TIPOS, ESTADO


def digests():
    rid = subprocess.run(["gh", "api", f"repos/{REPO}/releases/tags/{TAG}", "--jq", ".id"],
                         capture_output=True, text=True, check=True).stdout.strip()
    out = subprocess.run(["gh", "api", "--paginate", f"repos/{REPO}/releases/{rid}/assets?per_page=100", "--jq",
                          '.[] | "\\(.name) \\(.digest)"'], capture_output=True, text=True, check=True).stdout
    return {n: d.removeprefix("sha256:") for n, d in (l.split() for l in out.splitlines() if l)}


def uuid_ruta(u):
    # UUIDs that start with / or contain // must be double encoded
    q = urllib.parse.quote(u, safe="")
    return urllib.parse.quote(q, safe="") if u.startswith("/") or "//" in u else q


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--borrar", action="store_true")
    a = ap.parse_args()
    c = z.credenciales()
    tok, _ = z.token(c)
    _, reuniones = z.grabaciones(tok, c.get("ZOOM_USER"), dt.date(2025, 1, 1), dt.date.today())
    estado = json.loads(ESTADO.read_text())
    gh = digests()
    listas, quedan = [], []
    for r in sorted(reuniones, key=lambda r: r["start_time"]):
        problemas = []
        for f in r.get("recording_files", []):
            if f.get("status") != "completed":
                problemas.append(f"{f.get('file_type')} sin terminar en Zoom")
            elif f.get("file_type") in TIPOS:
                e = estado.get(f["id"])
                if not e or not e.get("subido"):
                    problemas.append(f"{f['file_type']} sin respaldo")
                elif gh.get(e["nombre"]) != e["sha256"]:
                    problemas.append(f"{e['nombre']}: GitHub no tiene el mismo sha256")
        mb = sum(f.get("file_size", 0) for f in r.get("recording_files", [])) / 1048576
        (quedan if problemas else listas).append((r, mb, problemas))
    print(f"{len(reuniones)} reuniones en Zoom: {len(listas)} respaldadas ({sum(m for _, m, _ in listas) / 1024:.1f} GB), "
          f"{len(quedan)} se quedan")
    for r, mb, p in quedan:
        print(f"  QUEDA {r['start_time'][:16]} {r.get('topic', '')[:40]} {mb:.0f} MB: {'; '.join(p)}")
    if not a.borrar:
        print("Prueba: no se borró nada. Usa --borrar para mandarlas a la papelera.")
        return
    fallos = 0
    for r, mb, _ in listas:
        req = urllib.request.Request(f"https://api.zoom.us/v2/meetings/{uuid_ruta(r['uuid'])}/recordings?action=trash",
                                     method="DELETE", headers={"Authorization": "Bearer " + tok})
        msg = ""
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                ok = resp.status in (200, 204)
        except urllib.error.HTTPError as e:
            ok, msg = False, e.read().decode()[:200]
        if ok:
            print(f"  papelera {r['start_time'][:16]} {mb:.0f} MB")
        else:
            fallos += 1
            print(f"  FALLO {r['start_time'][:16]}: {msg}")
            if fallos == 1 and "scope" in msg.lower():
                sys.exit("Falta el permiso cloud_recording:delete (o recording:write:admin) en la app de Zoom.")
    print(f"listo — a la papelera: {len(listas) - fallos}, fallos: {fallos}")
    sys.exit(1 if fallos else 0)


if __name__ == "__main__":
    main()
