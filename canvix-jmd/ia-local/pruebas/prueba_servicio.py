"""Prueba de extremo a extremo del servicio ia-local ya levantado (../laboratorio.sh ia).

Mide /quitar-fondo (normal y calidad=alta) a 512 y 1024 px, comprueba el alfa, la reducción de
imágenes grandes, los 501, los errores de entrada, la cola (concurrencia 1 y rechazo con 503) y la RAM.
Uso: uv run python pruebas/prueba_servicio.py   (URL=http://127.0.0.1:8770)
"""
from __future__ import annotations

import asyncio, io, json, os, statistics, sys, time
from pathlib import Path

import httpx
from PIL import Image

URL = os.environ.get("URL", "http://127.0.0.1:8770")
ENT = Path(__file__).parent / "entradas"
SAL = Path(__file__).parent / "salidas"
checks: list[str] = []
datos: dict = {}


def ok(nombre: str, cond: bool, extra: str = "") -> None:
    checks.append(f"{'OK  ' if cond else 'FAIL'} {nombre}{' — ' + extra if extra else ''}")


def png_bytes(img: Image.Image) -> bytes:
    b = io.BytesIO(); img.save(b, "PNG"); return b.getvalue()


async def main() -> None:
    async with httpx.AsyncClient(base_url=URL, timeout=120) as c:
        s = (await c.get("/salud")).json()
        ok("/salud responde", s["ok"], f"RAM en reposo {s['ram_mb']} MB, modelos cargados {list(s['modelos_cargados'])}")
        datos["ram_reposo_mb"] = s["ram_mb"]

        # ── tiempos por tamaño y calidad (primera llamada = carga del modelo, aparte) ──
        for calidad in ("normal", "alta"):
            for lado in (512, 1024):
                img = (ENT / f"persona-{lado}.png").read_bytes()
                t = time.perf_counter()
                r = await c.post(f"/quitar-fondo?calidad={calidad}", files={"imagen": ("p.png", img, "image/png")})
                primera = round((time.perf_counter() - t) * 1000)
                tiempos, ms_srv = [], []
                for _ in range(5):
                    t = time.perf_counter()
                    r = await c.post(f"/quitar-fondo?calidad={calidad}", content=img, headers={"Content-Type": "image/png"})
                    tiempos.append((time.perf_counter() - t) * 1000); ms_srv.append(int(r.headers["x-ia-ms"]))
                out = Image.open(io.BytesIO(r.content))
                a = out.getchannel("A")
                clave = f"{calidad}-{lado}"
                datos[clave] = {"modelo": r.headers["x-ia-modelo"], "primera_ms": primera,
                                "mediana_ms_cliente": round(statistics.median(tiempos)), "mediana_ms_servidor": round(statistics.median(ms_srv))}
                ok(f"quitar-fondo {clave}: PNG RGBA del mismo tamaño", r.status_code == 200 and out.mode == "RGBA" and out.size == (lado, lado),
                   f"{r.headers['x-ia-modelo']} · mediana {datos[clave]['mediana_ms_cliente']} ms (servidor {datos[clave]['mediana_ms_servidor']} ms) · 1.ª llamada {primera} ms")
                ok(f"quitar-fondo {clave}: fondo transparente y cara opaca",
                   a.getpixel((5, 5)) < 10 and a.getpixel((lado // 2, lado // 4)) > 245, f"alfa esquina {a.getpixel((5, 5))}, cara {a.getpixel((lado // 2, lado // 4))}")
                SAL.mkdir(exist_ok=True); out.save(SAL / f"servicio-{clave}.png")
        s = (await c.get("/salud")).json()
        datos["ram_tras_ambos_modelos_mb"], datos["ram_pico_mb"] = s["ram_mb"], s["ram_pico_mb"]

        # ── imagen grande: el modelo trabaja a 1024 y la máscara vuelve al tamaño original ──
        grande = Image.open(ENT / "producto-1024.png").resize((2400, 1600), Image.Resampling.LANCZOS)
        r = await c.post("/quitar-fondo", content=png_bytes(grande), headers={"Content-Type": "image/png"})
        out = Image.open(io.BytesIO(r.content))
        ok("imagen de 2400×1600: sale al tamaño original", r.status_code == 200 and out.size == (2400, 1600), f"{r.headers.get('x-ia-ms')} ms, lado procesado {r.headers.get('x-ia-lado-proceso')}")

        # ── entradas inválidas ──
        r = await c.post("/quitar-fondo", content=b"hola", headers={"Content-Type": "text/plain"})
        ok("texto plano → 415", r.status_code == 415, r.json().get("error", ""))
        r = await c.post("/quitar-fondo", content=b"\x89PNG roto", headers={"Content-Type": "image/png"})
        ok("PNG dañado → 400", r.status_code == 400, r.json().get("error", ""))
        enorme = png_bytes(Image.new("RGB", (5000, 300), (255, 255, 255)))
        r = await c.post("/quitar-fondo", content=enorme, headers={"Content-Type": "image/png"})
        ok("lado de 5000 px → 413", r.status_code == 413, r.json().get("error", ""))
        r = await c.post("/quitar-fondo?calidad=maxima", content=enorme, headers={"Content-Type": "image/png"})
        ok("calidad desconocida → 400", r.status_code == 400)

        # ── endpoints pendientes ──
        for ep in ("/borrar", "/expandir", "/segmentar", "/mejorar", "/ocr"):
            r = await c.post(ep, content=b"x", headers={"Content-Type": "image/png"})
            ok(f"{ep} → 501 documentado", r.status_code == 501 and "etapa" in r.json().get("error", ""), r.json().get("modelo_previsto", ""))

        # ── cola: 4 a la vez se atienden de una en una (familia fondo, concurrencia 1) ──
        img = (ENT / "persona-1024.png").read_bytes()
        t = time.perf_counter()
        rs = await asyncio.gather(*[c.post("/quitar-fondo", content=img, headers={"Content-Type": "image/png"}) for _ in range(4)])
        total = (time.perf_counter() - t) * 1000
        uno = datos["normal-1024"]["mediana_ms_servidor"]
        ok("4 peticiones simultáneas: todas 200 y en serie", all(r.status_code == 200 for r in rs) and total >= 3 * uno,
           f"total {round(total)} ms ≈ {total / max(uno, 1):.1f}× una sola ({uno} ms)")
        # ── 10 a la vez con MAX_PENDIENTES=6: las que sobran reciben 503 al instante ──
        rs = await asyncio.gather(*[c.post("/quitar-fondo", content=img, headers={"Content-Type": "image/png"}) for _ in range(10)])
        cod = [r.status_code for r in rs]
        ok("10 simultáneas: 6 en cola y 4 rechazadas con 503", cod.count(200) == 6 and cod.count(503) == 4, str(sorted(cod)))
        s = (await c.get("/salud")).json()
        datos["cola"] = s["cola"]["familias"].get("fondo")
        datos["ram_final_mb"], datos["ram_pico_final_mb"] = s["ram_mb"], s["ram_pico_mb"]
        ok("RAM tras la prueba", True, f"actual {s['ram_mb']} MB, pico {s['ram_pico_mb']} MB")

    print("\n".join(checks))
    print(json.dumps(datos, indent=1, ensure_ascii=False))
    (SAL / "servicio.json").write_text(json.dumps({"checks": checks, "datos": datos}, indent=1, ensure_ascii=False))
    sys.exit(1 if any(c.startswith("FAIL") for c in checks) else 0)


asyncio.run(main())
