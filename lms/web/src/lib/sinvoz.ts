// Modo «sin voz» de los videos de las clases.
//
// Convención de archivos (la misma en el repo de cada curso y en sus GitHub Releases):
//   <base>-resumen-1min.mp4   resumen de 1 minuto, con voz
//   <base>-resumen-5min.mp4   resumen de 5 minutos, con voz
//   <base>-pasoapaso.mp4      paso a paso de la clase, con voz (mismo trato: -sinvoz.mp4 y .vtt)
//   <base>-resumen-Nmin-sinvoz.mp4   la misma pieza sin narración, con los subtítulos quemados
//   <base>-resumen-Nmin.vtt   subtítulos en español (solo si el navegador puede pedirlos, ver trackPermitido)
// Cualquier otro video no tiene versión sin voz: en modo sin voz solo se silencia.

export const CLAVE_SINVOZ = "jmd-sinvoz";
export const EVENTO_SINVOZ = "jmd-sinvoz";

export type DuracionResumen = "1min" | "5min" | "paso";

export interface VideoInfo {
  /** Resumen de 1 o 5 minutos, paso a paso, o null si es otro video. */
  resumen: DuracionResumen | null;
  /** Dirección sin la terminación -resumen-Nmin.mp4 (solo si es resumen). */
  base: string;
  /** Video con voz tal como está en el curso. */
  conVoz: string;
  /** Video sin voz (solo resúmenes). */
  sinVoz: string | null;
  /** Subtítulos .vtt (solo resúmenes). */
  vtt: string | null;
  etiqueta: string | null;
}

const RE_RESUMEN = /^(.*)-(resumen-(1|5)min|pasoapaso)\.mp4((?:\?.*)?)$/i;

export function infoVideo(url: string): VideoInfo {
  const m = RE_RESUMEN.exec(url);
  if (!m) return { resumen: null, base: url, conVoz: url, sinVoz: null, vtt: null, etiqueta: null };
  const d: DuracionResumen = m[2].toLowerCase() === "pasoapaso" ? "paso" : m[3] === "1" ? "1min" : "5min";
  const base = d === "paso" ? `${m[1]}-pasoapaso` : `${m[1]}-resumen-${d}`;
  const q = m[4] ?? "";
  return {
    resumen: d,
    base,
    conVoz: url,
    sinVoz: `${base}-sinvoz.mp4${q}`,
    vtt: `${base}.vtt`,
    etiqueta: d === "1min" ? "Resumen de 1 minuto" : d === "5min" ? "Resumen de 5 minutos" : "Paso a paso de la clase",
  };
}

/** Orden en la lista: resumen de 1 minuto, de 5 minutos, paso a paso y después los demás (conservan su orden). */
export function ordenVideo(url: string): number {
  const r = infoVideo(url).resumen;
  return r === "1min" ? 0 : r === "5min" ? 1 : r === "paso" ? 2 : 3;
}

// Un <track> de otro origen solo carga si ese servidor manda Access-Control-Allow-Origin.
// Comprobado el 05-12-2026: GitHub Releases (github.com → release-assets.githubusercontent.com)
// NO lo manda, así que los .vtt de un release no se pueden usar desde el LMS. Por eso el modo sin
// voz de los videos alojados allí confía en los subtítulos quemados del -sinvoz.mp4. Si algún día
// los .vtt viven en este mismo origen (ruta relativa) o en un host con CORS, el track se activa solo.
export const HOSTS_CON_CORS: string[] = [];

export function trackPermitido(url: string, origen: string): boolean {
  try {
    const u = new URL(url, origen);
    return u.origin === origen || HOSTS_CON_CORS.includes(u.host);
  } catch {
    return false;
  }
}

export function leerSinVoz(): boolean {
  try {
    return localStorage.getItem(CLAVE_SINVOZ) === "1";
  } catch {
    return false;
  }
}

/** Guarda la preferencia y avisa a los demás controles y videos abiertos en la página. */
export function guardarSinVoz(v: boolean): void {
  try {
    localStorage.setItem(CLAVE_SINVOZ, v ? "1" : "0");
  } catch {
    /* sin almacenamiento: la preferencia dura mientras la página esté abierta */
  }
  window.dispatchEvent(new CustomEvent<boolean>(EVENTO_SINVOZ, { detail: v }));
}

/** Llama a cb con la preferencia actual y cada vez que cambie (este control, otro, u otra pestaña). */
export function suscribirSinVoz(cb: (v: boolean) => void): () => void {
  cb(leerSinVoz());
  const enEvento = (e: Event) => cb((e as CustomEvent<boolean>).detail === true);
  const enAlmacen = (e: StorageEvent) => {
    if (e.key === CLAVE_SINVOZ) cb(e.newValue === "1");
  };
  window.addEventListener(EVENTO_SINVOZ, enEvento);
  window.addEventListener("storage", enAlmacen);
  return () => {
    window.removeEventListener(EVENTO_SINVOZ, enEvento);
    window.removeEventListener("storage", enAlmacen);
  };
}
