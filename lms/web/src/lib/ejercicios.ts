// Utilidades de los ejercicios autocalificados: formato de puntos, validación de la foto y estado.
import type { EjercicioResumen } from "~/lib/api";

export const FOTO_MAX_BYTES = 5 * 1024 * 1024;
export const FOTO_TIPOS = ["image/jpeg", "image/png", "image/webp"];

const nf = new Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });
/** Un decimal como mucho y con punto, igual que las cifras de las demos: 17.5 → «17.5»; 2.97 → «3»; 20 → «20». */
export const fmtPts = (n: number | null | undefined): string => (n == null ? "—" : nf.format(n));

/** null si la imagen sirve; si no, la frase que se le muestra al alumno. */
export function validarFoto(f: { type: string; size: number }): string | null {
  if (!FOTO_TIPOS.includes(f.type)) return "La captura debe ser una imagen JPEG, PNG o WebP.";
  if (f.size > FOTO_MAX_BYTES) return `La captura pesa ${(f.size / 1048576).toFixed(1)} MB y el máximo es 5 MB.`;
  if (f.size === 0) return "El archivo está vacío.";
  return null;
}

export const palabras = (t: string): number => (t.trim() ? t.trim().split(/\s+/).length : 0);

/** Intentos que le quedan; null = sin límite. */
export function intentosQuedan(e: Pick<EjercicioResumen, "attempts" | "attempts_used" | "attempts_left">): number | null {
  if (e.attempts_left !== undefined) return e.attempts_left;
  return e.attempts > 0 ? Math.max(0, e.attempts - e.attempts_used) : null;
}

export interface EstadoEj {
  texto: string;
  cls: string;
  icon: string;
}
/** Sin empezar, pendiente de revisión o mejor puntaje. */
export function estadoEjercicio(e: EjercicioResumen): EstadoEj {
  if (e.attempts_used === 0 && e.best_score == null) return { texto: "Sin empezar", cls: "", icon: "circle" };
  if (e.pending) return { texto: "Pendiente de revisión", cls: "warn", icon: "clock" };
  return { texto: `Mejor: ${fmtPts(e.best_score)}/${fmtPts(e.points)}`, cls: "ok", icon: "checkCircle" };
}

export const TIPO_EJ: Record<string, string> = { quiz: "Quiz", practica: "Práctica con simulador" };
