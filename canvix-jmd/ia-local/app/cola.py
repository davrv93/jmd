"""Cola única de trabajos: concurrencia 1 por familia de modelos, tope global de pendientes y tiempo límite.

- Cada familia (fondo, inpainting, segmentar, mejorar, ocr) tiene un semáforo de 1: nunca corren dos
  inferencias del mismo modelo a la vez (el servidor tiene 2 vCPU y RAM justa).
- Si ya hay MAX_PENDIENTES trabajos esperando o corriendo, se rechaza de inmediato (503 + Retry-After)
  en vez de acumular memoria.
- El tiempo límite cuenta desde que llega la petición (espera + cómputo). Un hilo de onnxruntime no se
  puede matar: si vence el plazo se responde 504, pero el semáforo de la familia solo se libera cuando el
  hilo termina de verdad, para no tener nunca dos inferencias simultáneas.
"""
from __future__ import annotations

import asyncio
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from typing import Any, Callable

FAMILIAS = ("fondo", "inpainting", "segmentar", "mejorar", "ocr")


class ColaLlena(Exception):
    pass


class TiempoAgotado(Exception):
    pass


@dataclass
class Estadistica:
    atendidos: int = 0
    errores: int = 0
    agotados: int = 0
    rechazados: int = 0
    ultimo_ms: int | None = None
    ultimo_uso: float = 0.0
    en_curso: int = 0
    esperando: int = 0


@dataclass
class Cola:
    max_pendientes: int = 6
    timeout_s: float = 60.0
    _sem: dict[str, asyncio.Semaphore] = field(default_factory=dict)
    _pendientes: int = 0
    stats: dict[str, Estadistica] = field(default_factory=lambda: defaultdict(Estadistica))
    _hilos: ThreadPoolExecutor = field(default_factory=lambda: ThreadPoolExecutor(max_workers=len(FAMILIAS), thread_name_prefix="ia"))

    def sem(self, familia: str) -> asyncio.Semaphore:
        if familia not in self._sem:
            self._sem[familia] = asyncio.Semaphore(1)
        return self._sem[familia]

    async def ejecutar(self, familia: str, fn: Callable[..., Any], *args: Any) -> tuple[Any, int]:
        """Corre fn(*args) en un hilo, en orden de llegada dentro de su familia. Devuelve (resultado, ms)."""
        st = self.stats[familia]
        if self._pendientes >= self.max_pendientes:
            st.rechazados += 1
            raise ColaLlena()
        self._pendientes += 1
        st.esperando += 1
        limite = time.monotonic() + self.timeout_s
        sem = self.sem(familia)
        adquirido = False
        try:
            try:
                await asyncio.wait_for(sem.acquire(), timeout=max(0.01, limite - time.monotonic()))
                adquirido = True
            except asyncio.TimeoutError:
                st.agotados += 1
                raise TiempoAgotado()
            finally:
                st.esperando -= 1
            st.en_curso += 1
            loop = asyncio.get_running_loop()
            t0 = time.perf_counter()
            fut = loop.run_in_executor(self._hilos, fn, *args)
            try:
                res = await asyncio.wait_for(asyncio.shield(fut), timeout=max(0.01, limite - time.monotonic()))
            except asyncio.TimeoutError:
                st.agotados += 1
                st.en_curso -= 1
                # el semáforo se suelta cuando el hilo de verdad termine
                fut.add_done_callback(lambda _f: sem.release())
                adquirido = False
                raise TiempoAgotado()
            except Exception:
                st.errores += 1
                st.en_curso -= 1
                raise
            ms = round((time.perf_counter() - t0) * 1000)
            st.en_curso -= 1
            st.atendidos += 1
            st.ultimo_ms = ms
            st.ultimo_uso = time.time()
            return res, ms
        finally:
            if adquirido:
                sem.release()
            self._pendientes -= 1

    def resumen(self) -> dict:
        return {
            "pendientes": self._pendientes, "max_pendientes": self.max_pendientes, "timeout_s": self.timeout_s,
            "familias": {f: vars(s) for f, s in self.stats.items()},
        }
