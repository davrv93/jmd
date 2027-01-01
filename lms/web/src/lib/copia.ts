// Lo que se vio la última vez, guardado en este navegador: la página sale al instante con eso y se actualiza por detrás. Solo guarda
// lo que ya muestran las listas (cursos, horario, logros, catálogo) y se borra al salir, al vencer la sesión o si entra otra persona.
import { api, ApiError, type Course, type Horario } from "./api";

const PREFIJO = "lms.copia.";
const DIAS = 7;

export function leerCopia<T>(clave: string): T | null {
  try {
    const t = localStorage.getItem(PREFIJO + clave);
    if (!t) return null;
    const i = t.indexOf("|");
    return Date.now() - Number(t.slice(0, i)) < DIAS * 86400e3 ? (JSON.parse(t.slice(i + 1)) as T) : null;
  } catch {
    return null;
  }
}

export function guardarCopia(clave: string, v: unknown) {
  try {
    localStorage.setItem(PREFIJO + clave, `${Date.now()}|${JSON.stringify(v)}`);
  } catch {
    /* sin almacenamiento o lleno: la próxima visita espera al servidor, como siempre */
  }
}

export function borrarCopias() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIJO)) localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento no hay copias */
  }
}

/**
 * Entrega primero la copia (si hay) y luego la respuesta del servidor, solo si cambió. Con copia, un fallo de red no rompe la
 * página; un 401 sí se lanza, para volver a entrar.
 */
export async function alDia<T>(clave: string, pide: () => Promise<T>, pon: (v: T) => void): Promise<T> {
  const pedido = pide();
  const antes = leerCopia<T>(clave);
  if (antes !== null) pon(antes);
  try {
    const v = await pedido;
    if (antes === null || JSON.stringify(v) !== JSON.stringify(antes)) pon(v);
    guardarCopia(clave, v);
    return v;
  } catch (e) {
    if (antes === null || (e instanceof ApiError && (e.status === 401 || e.status === 403 || e.status === 404))) throw e;
    console.warn(e);
    return antes;
  }
}

/** Los cursos y el horario juntos: una lista sin su horario mostraría por un momento todo como terminado. Lanza si fallan los cursos. */
export async function cursosYHorario(ponHorario: (h: Horario) => void, ponCursos: (l: Course[]) => void): Promise<Course[]> {
  let hay = false;
  let ultima: Course[] | null = null;
  const horario = alDia("horario", api.horario, (h) => {
    hay = true;
    ponHorario(h);
  }).catch(() => undefined).then(() => (hay = true));
  return alDia("cursos", () => api.coursesFull(), (l) => {
    ultima = l;
    if (hay) ponCursos(l);
    else void horario.then(() => ponCursos(ultima!));
  });
}
