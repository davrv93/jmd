// Cliente SSE del modo LIVE: abre el stream de una lección y reparte los eventos.
// En error cierra y reabre con espera creciente (1, 2, 4, 8 s; tope 8 s). `alCambiar`, si se pasa,
// recibe el estado de la conexión para mostrarlo (barra de estado del alumno).

import type { EscenaLive, Lesson, LiveEstado } from "~/lib/api";

const EVENTOS = ["estado", "presencia", "logre", "mensaje", "pareja", "cierre", "skill_nueva", "muro"] as const;

export type EventoLive = (typeof EVENTOS)[number];

export type ConexionLive = "conectando" | "conectado" | "reconectando";

export function abrirStream(lesson: string, on: (evento: string, data: any) => void, alCambiar?: (c: ConexionLive) => void): () => void {
  let fuente: EventSource | null = null;
  let cerrado = false;
  let reintento = 0;
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  const conectar = () => {
    if (cerrado) return;
    fuente = new EventSource(`/api/v1/live/${encodeURIComponent(lesson)}/stream`);
    fuente.onopen = () => alCambiar?.("conectado");
    for (const nombre of EVENTOS) {
      fuente.addEventListener(nombre, (e: MessageEvent) => {
        reintento = 0; // un evento en limpio borra la espera acumulada
        alCambiar?.("conectado");
        let data: any = null;
        try {
          data = e.data ? JSON.parse(e.data) : null;
        } catch {
          data = e.data;
        }
        on(nombre, data);
      });
    }
    fuente.onerror = () => {
      fuente?.close();
      fuente = null;
      if (cerrado) return;
      alCambiar?.("reconectando");
      const espera = [1000, 2000, 4000, 8000][Math.min(reintento, 3)];
      reintento++;
      temporizador = setTimeout(conectar, espera);
    };
  };

  conectar();

  return () => {
    cerrado = true;
    if (temporizador) clearTimeout(temporizador);
    fuente?.close();
    fuente = null;
  };
}

// Tema que el LMS tiene puesto ("dark", "light" o "" si manda el sistema). Las escenas lo reciben
// por ?tema= para verse igual que el resto de la plataforma.
export function temaActual(): string {
  const t = document.documentElement.getAttribute("data-theme");
  return t === "dark" || t === "light" ? t : "";
}

// URL del HTML de una escena, con tema y, si se pide, la cortina.
export function urlEscena(lesson: string, escena: string, tema: string, cortina = false): string {
  const q: string[] = [];
  if (tema) q.push(`tema=${tema}`);
  if (cortina) q.push("cortina=1");
  return `/api/v1/live/${encodeURIComponent(lesson)}/escenas/${encodeURIComponent(escena)}/html${q.length ? "?" + q.join("&") : ""}`;
}

// Entrega el estado a la escena (ámbito: mismo origen). La escena decide qué hacer con `parametro`.
export function avisarEscena(marco: HTMLIFrameElement | undefined | null, estado: unknown): void {
  try {
    marco?.contentWindow?.postMessage({ tipo: "estado", estado }, location.origin);
  } catch {
    /* el marco aún no cargó */
  }
}

// LIVE a tu ritmo: el alumno entra aunque el instructor no haya iniciado la clase (o ya la haya cerrado).
// Una sesión que quedó «en vivo» y nunca se cerró deja de contar como clase en vivo a las 12 horas.
const TOPE_VIVO = 12 * 3600e3;

export function claseEnVivo(e: LiveEstado): boolean {
  if (e.estado !== "en_vivo") return false;
  const ini = Date.parse(e.iniciada_en ?? "");
  return Number.isNaN(ini) || Date.now() - ini < TOPE_VIVO;
}

/** Prefijo de las escenas que no salen de escena.html, sino de los pasos y el contenido de la clase. */
export const PASO = "paso:";
export const LECTURA = `${PASO}lectura`;
export const esGuia = (escena: string) => escena.startsWith(PASO);

/** Una clase sin escenas LIVE se recorre con su lectura y sus pasos, uno por pantalla. */
export function guiaDeClase(l: Lesson): EscenaLive[] {
  const base = { fase: "", paso: "", duracion_min: 0, evidencia: "", umbral_pct: 80, compuerta: "ninguna", comandos: null, tareas: null };
  const lectura = l.content_html.trim() !== "" || l.materials.length > 0 || !!l.recording;
  return [
    ...(lectura ? [{ ...base, id: LECTURA, titulo: l.title, lo_logre: false, orden: 0 }] : []),
    ...l.cycle.map((s, i) => ({ ...base, id: PASO + s.id, titulo: s.title, lo_logre: true, orden: i + 1 })),
  ];
}

/** La escena que ve el alumno: la que eligió, la del instructor si la clase está en vivo, o la primera. */
export function escenaDelAlumno(local: string, delInstructor: string, solo: boolean, escenas: EscenaLive[] | undefined): string {
  return local || (solo ? (escenas?.[0]?.id ?? "") : delInstructor);
}

const claveSitio = (lesson: string) => `lms.live.sitio.${lesson}`;
export function guardarSitio(lesson: string, escena: string): void {
  try {
    localStorage.setItem(claveSitio(lesson), escena);
  } catch {
    /* sin almacenamiento: la próxima vez empieza en la primera */
  }
}
export function leerSitio(lesson: string): string {
  try {
    return localStorage.getItem(claveSitio(lesson)) ?? "";
  } catch {
    return "";
  }
}
