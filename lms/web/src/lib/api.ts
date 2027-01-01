// Cliente del API del LMS (/api/v1). Solo corre en el navegador; en el build estático no se llama.

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    // cuerpo completo de la respuesta (p. ej. {numero} del sorteo en un 409)
    public extra: unknown = null,
  ) {
    super(message);
  }
}

async function leer<T>(res: Response): Promise<T> {
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError(res.status, e.code ?? "error", e.message ?? `HTTP ${res.status}`, data);
  }
  return data as T;
}

/**
 * Lo que el guion de la cabecera (root.tsx) ya pidió mientras bajaba el código de la página. Cada respuesta sirve una sola
 * vez y durante los primeros segundos; cualquier escritura las descarta.
 */
declare global {
  interface Window {
    __antes?: Record<string, Promise<Response | null>>;
  }
}
async function adelantada(method: string, path: string): Promise<Response | null> {
  const a = window.__antes;
  if (!a) return null;
  if (method !== "GET" || performance.now() > 15000) {
    delete window.__antes;
    return null;
  }
  const r = a[path];
  delete a[path];
  return r ?? null;
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const ya = await adelantada(method, path);
  if (ya) return leer<T>(ya);
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return leer<T>(res);
}

/** Envío multipart (la foto de un ejercicio). No se fija Content-Type: el navegador pone el boundary. */
async function reqForm<T>(method: string, path: string, form: FormData): Promise<T> {
  const res = await fetch(path, { method, credentials: "same-origin", body: form });
  return leer<T>(res);
}

export interface Me {
  id: string;
  email: string;
  name: string;
  roles: string[];
  cohorts: string[];
  provider: string;
}
export interface AuthConfig {
  local: boolean;
  register: boolean;
  oidc: boolean;
  issuer?: string;
}
/** Identidad del curso (course.yaml «identidad:», ya completada por el servidor con la del área). */
export interface Identidad {
  color: string;
  icono: string;
  frase: string;
  resultado: string[];
  nivel?: string;
  /** Imagen de portada propia del curso; sin ella, la portada se dibuja en el navegador. */
  portada_url?: string;
}
/** Nombre sin grupo ni emojis, grupo, área e identidad: lo que el portal del alumno muestra de un curso. */
export interface CursoMarca {
  nombre?: string;
  grupo?: string;
  area?: string;
  identidad?: Identidad;
}
export interface CourseSummary extends CursoMarca {
  id: string;
  slug: string;
  title: string;
  role: string;
  description: string;
  lessons_total: number;
  lessons_published: number;
  examples_total?: number;
}
export interface LessonSummary {
  id: string;
  title: string;
  starts_at: string | null;
  published: boolean;
  objectives: number;
  /** Títulos de los objetivos («Al terminar podrás…»). */
  objetivos?: string[];
  steps: number;
  steps_done: number;
  /** Miniatura de la sesión (su primera escena LIVE); "" si no tiene. */
  miniatura?: string;
}
export interface AssignmentSummary {
  id: string;
  title: string;
  due_at: string | null;
  status: string;
  lesson_id: string;
  max_score: number;
  score?: number | null;
  submission_id?: string;
}
export interface Course extends CursoMarca {
  id: string;
  slug: string;
  title: string;
  description: string;
  role: string;
  modules: { id: string; title: string; lessons: LessonSummary[] }[];
  assignments: AssignmentSummary[];
  examples_total?: number;
  /** Ficha del curso (opcionales en el contenido). */
  proyecto_final?: string;
  requisitos?: string[];
  dedicacion?: string;
  /** El curso trae portada (course.yaml «portada:»): se ve en un iframe en /api/v1/courses/{id}/portada. */
  portada?: boolean;
}
export interface ExampleSummary {
  id: string;
  title: string;
  summary: string;
  tags: string[];
  level: string;
  /** Fase del ciclo de Kolb a la que pertenece el ejemplo (opcional). */
  phase?: string;
  lesson_id: string;
  lesson_title: string;
  repo: { url: string; ref: string } | null;
  published: boolean;
}
export interface Example extends ExampleSummary {
  content_html: string;
  course: { id: string; slug: string; title: string };
  prev: string;
  next: string;
}
export interface Material {
  id: string;
  title: string;
  kind: string;
  url: string;
  objective_ids: string[];
  slides?: string[] | null;
}
export interface CycleStep {
  id: string;
  title: string;
  tool: string;
  /** Fase del ciclo de Kolb: experiencia · reflexion · conceptualizacion · experimentacion.
   *  Opcional en el contenido; si falta, se deduce con kolb.ts. */
  phase?: string;
  description: string;
  check: string;
}
export interface Progress {
  steps: Record<string, string | null>;
  done: number;
  total: number;
}
export interface Lesson {
  id: string;
  title: string;
  starts_at: string | null;
  published: boolean;
  course: { id: string; slug: string; title: string };
  module: { id: string; title: string };
  objectives: { id: string; title: string }[];
  recording: { url: string; passcode?: string } | null;
  repo: { url: string; ref: string } | null;
  materials: Material[];
  cycle: CycleStep[];
  content_html: string;
  progress: Progress;
  assignments: { id: string; title: string; due_at: string | null }[];
  open_command: string;
  prev: string;
  next: string;
}
export interface Submission {
  id: string;
  assignment_id: string;
  user_id: string;
  user?: string;
  status: string;
  repo_url: string;
  commit_sha: string;
  notes: string;
  score: number | null;
  max_score: number;
  feedback_md: string;
  created_at: string;
  graded_at: string | null;
  /** Calificación por criterio de la rúbrica (vacía = solo nota global). */
  rubrica?: CriterioCalificado[];
}
export interface CriterioCalificado {
  criterio: string;
  nivel: number;
  titulo: string;
  puntos: number;
  max: number;
  /** Título del nivel más alto: lo que falta para lograr el criterio. */
  mejor: string;
  nota?: string;
}
export interface Assignment {
  id: string;
  title: string;
  description_md: string;
  description_html: string;
  due_at: string | null;
  rubric: { criterion: string; levels: { title: string; points: number }[] }[];
  autograde: boolean;
  max_score: number;
  lesson_id: string;
  lesson_title: string;
  course_id: string;
  status: string;
  my_submissions: Submission[];
  submit_command: string;
}
export interface Grade {
  assignment_id: string;
  title: string;
  course_id: string;
  status: string;
  score: number | null;
  max_score: number;
  graded_at: string | null;
  feedback_md: string;
  rubrica?: CriterioCalificado[];
  /** «ejercicio» cuando la nota viene de un ejercicio autocalificado (assignment_id es el id del ejercicio). */
  kind?: string;
}
export interface RunResult {
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_ms: number;
  timed_out: boolean;
}
export interface LinkItem extends Material {
  lesson_id: string;
  lesson_title: string;
  course_id: string;
  course_title: string;
}
export interface Answer {
  id: string;
  user_id: string;
  user_name: string;
  body_md: string;
  created_at: string;
}
export interface Question {
  id: string;
  lesson_id: string;
  objective_id: string;
  user_id: string;
  user_name: string;
  body_md: string;
  code_ref: { path: string; line: number } | null;
  video_ts: number;
  resolved: boolean;
  created_at: string;
  answers: Answer[];
}
export interface LlmStatus {
  enabled: boolean;
  model: string;
}
export interface LlmConfig {
  url: string;
  model: string;
  enabled: boolean;
  key_set: boolean;
  key_hint: string;
}
export interface LlmTest {
  ok: boolean;
  status: number;
  ms: number;
  model: string;
  detail: string;
}
// Clave de DeepSeek del sistema (panel del instructor): la usa el botón «Abrir DeepSeek Harness» de esos grupos.
export interface DeepSeekSaldo {
  ok: boolean;
  estado: number;
  ms: number;
  saldo?: string;
  disponible?: boolean;
  detalle?: string;
}
export interface DeepSeekSistema {
  disponible: boolean;
  clave_puesta: boolean;
  clave_pista: string;
  grupos: string[];
  por: string;
  fecha: string;
  entorno: string[];
  cohortes: { id: string; cursos: string[] }[];
  saldo?: DeepSeekSaldo;
  proveedor?: "deepseek" | "cola";
  cola_lista?: boolean;
}
export interface CertConfig {
  emisor: string;
  ruc: string;
  instructor: string;
  cargo: string;
  url: string;
}
/** Ficha de un certificado. La verificación pública (estado no_existe) solo trae codigo y estado. */
export interface Certificate {
  codigo: string;
  estado: "valido" | "anulado" | "no_existe";
  alumno?: string;
  curso?: string;
  course_id?: string;
  tipo?: "participacion" | "aprobacion";
  tipo_texto?: string;
  horas?: number;
  emisor?: string;
  ruc?: string;
  instructor?: string;
  cargo?: string;
  emitido_en?: string;
  anulado_en?: string | null;
  url_verificar?: string;
  url_pdf?: string;
  url_badge?: string;
  url_badge_jwt?: string;
  url_insignia?: string;
  url_insignia_png?: string;
  // Ámbito: «curso» (certificado del curso completo) o «clase» (insignia de clase).
  ambito?: "curso" | "clase";
  lesson_id?: string;
  clase?: string; // «Clase 1 · …»
  clase_num?: number;
  // Solo personal o el propio alumno.
  user_id?: string;
  nota?: string;
  emitido_por?: string;
}
/** Resultado de una emisión en lote. */
export interface LoteResult {
  course_id: string;
  lesson_id: string;
  emitidos: { codigo: string; alumno: string; user_id: string; email: string }[];
  omitidos: { alumno: string; user_id: string; email: string; motivo: string; codigo?: string }[];
}
export interface CourseProgress {
  course_id: string;
  lessons: { id: string; title: string; steps: number }[];
  students: { id: string; name: string; email: string; cohorts: string[]; lessons: Record<string, number> | null }[];
}

export interface Sorteo {
  id: string;
  titulo: string;
  subtitulo: string;
  descripcion: string;
  flyer: string;
  max_ganadores: number;
  inicia: string;
  termina: string;
  abierto: boolean;
  participantes: number;
  ganadores: { nombre: string; correo: string; posicion: number; numero: number; codigo?: string }[];
  quedan: number;
  /** Enlace de registro que ofrece la página («¡Inscríbete ya!»); "" si no hay. */
  inscripcion?: string;
  /** Vía de inscripción por WhatsApp: número (solo dígitos), el mismo en bonito y el enlace wa.me. */
  whatsapp?: string;
  whatsapp_bonito?: string;
  whatsapp_url?: string;
  /** El horario del taller, ya redactado (p. ej. «Clases 8, 10 y 11 de noviembre · 9:30 a 10:45 pm»). */
  fechas_texto?: string;
}

// Aviso de sorteo que la inscripción devuelve cuando el cupo queda jugado ahí mismo.
export interface SorteoAviso {
  id: string;
  titulo: string;
  numero: number;
  /** Código de varios caracteres del ticket (MT-XXXXXX), estable desde que se anotó. */
  codigo?: string;
  ganador?: boolean;
}
export interface Inscripcion {
  grupo: string;
  nombre: string;
  cursos: { id: string; slug: string; title: string; description: string; requisitos?: string[]; proyecto_final?: string; fechas: string[] }[];
  /** Vacantes gratuitas del grupo (si el grupo las tiene). Agotadas, la inscripción queda pendiente de pago. */
  cupos?: { total: number; ocupados: number; quedan: number };
  whatsapp?: string;
  /** El grupo cobra la inscripción en línea (Culqi): sin esto, la inscripción es gratuita. */
  pago?: PagoInscripcion;
}
/** Precio y llave pública de Culqi de un grupo que cobra la inscripción. Nada secreto. */
export interface PagoInscripcion {
  precio: number; // soles
  moneda: "PEN";
  culqi_publica: string;
  prueba: boolean;
}
/** Lo que el checkout de Culqi devuelve y viaja al LMS para cobrar. */
export interface EntradaPago {
  token: string;
  auth3ds?: Record<string, string>;
  dispositivo?: string;
}
/** El banco pide autenticarse (3DS): el mismo token vuelve con los parámetros del banco. */
export interface Necesita3DS {
  necesita_3ds?: boolean;
  monto?: number;
}
/** Panel del instructor: llaves de Culqi (la secreta solo como pista), precios y pagos recientes. */
export interface PagosAdmin {
  publica: string;
  secreta_puesta: boolean;
  secreta_pista: string;
  modo: "" | "prueba" | "produccion";
  precios: Record<string, number>;
  grupos: { id: string; nombre: string; cursos: string[]; precio: number; cupos_gratis?: number }[];
  recientes: PagoRegistro[];
  por?: string;
  fecha?: string;
}
export interface PagoRegistro {
  id: string;
  grupo: string;
  email: string;
  nombre: string;
  user_id?: string;
  monto: number; // céntimos
  moneda: string;
  estado: "reservado" | "pagado" | "rechazado" | "error";
  cargo?: string;
  metodo?: "tarjeta" | "yape";
  nota?: string;
  creado_en: string;
}
/** Respuesta de inscribirse/unirse cuando ya no quedaban vacantes gratuitas. */
export interface PendientePago { pendiente_pago?: boolean; mensaje?: string; whatsapp?: string }

export interface TicketSorteo {
  estado: "ganador" | "no_ganador";
  numero: number;
  /** Código de varios caracteres del ticket (MT-XXXXXX). */
  codigo?: string;
  nombre?: string;
}

/** Pase libre (/pase/): todo el catálogo agrupado por curso. La grabación viaja solo en los grupos donde ya está. */
export interface PaseSesion {
  id?: string;
  titulo: string;
  inicio?: string;
  minutos: number;
  publicada: boolean;
  tiene_grabacion: boolean;
  grabacion?: { url: string; passcode?: string };
}
export interface PaseGrupo {
  id: string;
  slug: string;
  grupo: string;
  estado: "dictado" | "en_curso" | "proximo";
  inicio?: string;
  fin?: string;
  inscrito: boolean;
  grabaciones: number;
  sesiones: PaseSesion[];
}
export interface PaseCurso {
  nombre: string;
  area?: string;
  descripcion: string;
  grupos: PaseGrupo[];
}

/** Catálogo (/catalogo/): un grupo que viene o está en curso. Sin datos de otros alumnos. */
export interface CatalogoSesion {
  n: number;
  titulo: string;
  inicio: string;
  minutos: number;
}
export interface CatalogoCurso {
  id: string;
  slug: string;
  nombre: string;
  grupo: string;
  area: string;
  identidad: Identidad;
  inicio: string;
  fin: string;
  estado: "proximo" | "en_curso";
  minutos: number;
  sesiones: CatalogoSesion[];
  inscrito: boolean;
  /** /inscripcion/<grupo>/ cuando la inscripción por enlace está abierta. */
  inscripcion?: string;
  /** Recomendado para quien pregunta (orden 1 = el primero) y por qué. */
  recomendado?: { razon: string; puntos: number; orden: number };
}
export interface Catalogo {
  ahora: string;
  cursos: CatalogoCurso[];
  areas: string[];
}


// ---- Ejercicios autocalificados (contrato: lms/PLAN_EJERCICIOS_AUTOCALIFICADOS.md) ----
export interface EjercicioSimulador {
  name: string;
  url: string;
}
export interface EjercicioResumen {
  id: string;
  title: string;
  kind: "quiz" | "practica";
  lesson_id: string;
  course_id: string;
  points: number;
  /** Intentos permitidos; 0 = sin límite. */
  attempts: number;
  due_at: string | null;
  simulator: EjercicioSimulador | null;
  /** Mejor puntaje del alumno; null si todavía no tiene ningún intento calificado. */
  best_score: number | null;
  attempts_used: number;
  /** Intentos que le quedan; null = sin límite (o es staff); undefined = el servidor no lo informó. */
  attempts_left?: number | null;
  /** La fecha de entrega ya pasó: el servidor rechaza intentos nuevos de alumnos. */
  closed: boolean;
  /** Algún intento espera la revisión del instructor (la foto no se pudo leer sola). */
  pending: boolean;
}
export interface EjercicioPregunta {
  id: string;
  type: "single" | "multiple" | "short" | "open";
  prompt: string;
  options: string[];
  /** Secciones que debe traer una respuesta abierta (plantilla), si la hay. */
  template: string[];
  points: number;
}
export interface EjercicioDetalle extends EjercicioResumen {
  /** Enunciado ya convertido a HTML. */
  description_html: string;
  questions: EjercicioPregunta[];
  evidence: { photo: "required" | "optional" | "none"; prompt: string; points: number };
  course_slug?: string;
  course_title?: string;
  lesson_title?: string;
}
export interface IntentoCriterio {
  /** «q1», «q2»… o «photo». */
  id: string;
  points: number;
  max: number;
  ok?: boolean;
  /** Este criterio espera la revisión del instructor (la captura no se pudo leer). */
  pendiente?: boolean;
  feedback: string[];
  /** Lo que le faltó a una respuesta abierta (reglas no cumplidas y secciones sin escribir). */
  faltan: string[];
  /** Lo que sacó cada motor de una abierta, de 0 a 1: rules (ideas clave), template (estructura), embedding (sentido). */
  motores?: Record<string, number>;
  /** El servidor no muestra todavía la corrección de esta pregunta (le quedan intentos al alumno). */
  oculto?: boolean;
  explain?: string;
}
export interface Intento {
  id: string;
  exercise_id: string;
  user_id?: string;
  user_name?: string;
  user_email?: string;
  score: number;
  max_score: number;
  status: "calificado" | "pendiente_revision";
  created_at: string;
  detail: IntentoCriterio[];
  attempts_left?: number | null;
  has_photo: boolean;
  /** Lo que el alumno contestó: texto, o los índices de las opciones marcadas. */
  answers?: Record<string, unknown>;
  /** Qué parte de la corrección se muestra: oculta (le quedan intentos), sin_motores o completa. */
  correccion?: "oculta" | "sin_motores" | "completa";
  reviewed_at?: string | null;
  /** Solo la ve el staff. */
  ocr_text?: string;
  feedback_md?: string;
  reviewed_by?: string;
}

const num = (v: unknown, d = 0): number => (typeof v === "number" && isFinite(v) ? v : d);
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);

// El servidor puede omitir campos vacíos o nombrarlos en español: aquí se deja todo en una sola forma.
function resumen(r: any): EjercicioResumen {
  const used = r.attempts_used ?? r.intentos_usados ?? r.used;
  const best = r.best_score ?? r.mejor_puntaje ?? r.best;
  return {
    id: String(r.id),
    title: String(r.title ?? r.id),
    kind: r.kind === "quiz" ? "quiz" : "practica",
    lesson_id: r.lesson_id ?? r.lesson ?? "",
    course_id: r.course_id ?? "",
    points: num(r.points),
    attempts: num(r.attempts),
    due_at: r.due_at ?? null,
    simulator: r.simulator?.url ? { name: r.simulator.name ?? "Simulador", url: String(r.simulator.url) } : null,
    best_score: best == null ? null : num(best),
    attempts_used: num(used),
    attempts_left: typeof r.attempts_left === "number" ? r.attempts_left : r.attempts_left === null ? null : undefined,
    closed: !!r.closed,
    pending: !!(r.pending ?? r.pendiente ?? r.status === "pendiente_revision"),
  };
}
function detalle(r: any): EjercicioDetalle {
  return {
    ...resumen(r),
    description_html: r.description_html ?? r.html ?? "",
    questions: (r.questions ?? []).map((q: any) => ({
      id: String(q.id),
      type: q.type,
      prompt: String(q.prompt ?? ""),
      options: lista(q.options),
      template: lista(q.template),
      points: num(q.points),
    })),
    evidence: {
      photo: r.evidence?.photo === "required" || r.evidence?.photo === "optional" ? r.evidence.photo : "none",
      prompt: r.evidence?.prompt ?? "",
      points: num(r.evidence?.points),
    },
    course_slug: r.course_slug,
    course_title: r.course_title,
    lesson_title: r.lesson_title,
  };
}
function intento(r: any): Intento {
  return {
    id: String(r.id),
    exercise_id: String(r.exercise_id ?? ""),
    user_id: r.user?.id ?? r.user_id,
    user_name: r.user?.name ?? r.user_name,
    user_email: r.user?.email ?? r.user_email,
    score: num(r.score),
    max_score: num(r.max_score),
    status: r.status === "pendiente_revision" ? "pendiente_revision" : "calificado",
    created_at: r.created_at ?? "",
    detail: (r.detail ?? []).map((d: any) => ({
      id: String(d.id),
      points: num(d.points),
      max: num(d.max),
      ok: d.ok,
      pendiente: !!d.pendiente,
      feedback: lista(d.feedback),
      faltan: lista(d.faltan),
      motores: d.motores && typeof d.motores === "object" ? d.motores : undefined,
      oculto: !!d.oculto,
      explain: d.explain || undefined,
    })),
    attempts_left: r.attempts_left ?? null,
    has_photo: !!(r.has_photo ?? r.photo ?? (r.detail ?? []).some((d: any) => d.id === "photo")),
    answers: r.answers && typeof r.answers === "object" ? r.answers : {},
    correccion: r.correccion,
    reviewed_at: r.reviewed_at ?? null,
    ocr_text: r.ocr_text,
    feedback_md: r.feedback_md,
    reviewed_by: r.reviewed_by,
  };
}

// Tutor IA del curso (POST /api/v1/tutor/{curso}/preguntar).
export interface TutorFuente {
  n: number;
  cita: string;
  tipo: "leccion" | "escena" | "ejemplo" | "tarea" | "video";
  titulo: string;
  extracto: string;
  url?: string;
  leccion?: string;
  clase?: number;
  minuto?: number;
}

export interface TutorRespuesta {
  responde: boolean;
  mensaje?: string;
  redaccion?: string;
  guarda?: string;
  fuentes: TutorFuente[];
  video?: TutorFuente;
  ms: number;
}

/** Respuesta a una captura de pantalla: lo de siempre más el texto que Mime leyó en la imagen. */
export interface TutorRespuestaCaptura extends TutorRespuesta {
  leido: string;
  id: string;
}

// Mime conversacional (botón flotante).
export interface MimeContexto {
  disponible: boolean;
  curso?: string;
  curso_titulo?: string;
  leccion?: string;
  ejercicio?: string;
  cursos?: { id: string; titulo: string }[];
  redaccion?: boolean;
  codigo?: boolean;
  captura?: boolean;
  voz?: boolean;
}
export interface MimeVerificacion {
  estado: "ok" | "fallo" | "sin_verificar";
  como: "ejecutado" | "compilado" | "sintaxis" | "";
  detalle?: string;
  salida?: string;
  ms: number;
}
export interface MimeBloque {
  lenguaje: string;
  codigo: string;
  verificacion: MimeVerificacion;
  corregido?: boolean;
}
export interface MimeRespuesta {
  id: string;
  intencion: "saludo" | "guia" | "curso" | "codigo" | "pista" | "general";
  texto: string;
  general?: boolean;
  fuentes: TutorFuente[];
  video?: TutorFuente;
  codigo?: MimeBloque[];
  acciones?: { etiqueta: string; url: string }[];
  consulta?: string;
  ms: number;
}
export interface MimeTurno {
  id?: string;
  rol: "alumno" | "mime";
  texto: string;
  intencion?: string;
  en: string;
}

export const api = {
  tutorInfo: (curso: string) =>
    req<{ disponible: boolean; redaccion: boolean; captura?: boolean; voz?: boolean }>("GET", `/api/v1/tutor/${encodeURIComponent(curso)}`),
  tutorCaptura: (curso: string, imagen: Blob, pregunta: string, redactar: boolean) => {
    const f = new FormData();
    f.append("imagen", imagen, "captura");
    if (pregunta) f.append("pregunta", pregunta);
    if (redactar) f.append("redactar", "1");
    return reqForm<TutorRespuestaCaptura>("POST", `/api/v1/tutor/${encodeURIComponent(curso)}/captura`, f);
  },
  mimeContexto: (ruta: string) => req<MimeContexto>("GET", `/api/v1/tutor-contexto?ruta=${encodeURIComponent(ruta)}`),
  mimeChat: (curso: string, mensaje: string, ejercicio?: string) =>
    req<MimeRespuesta>("POST", `/api/v1/tutor/${encodeURIComponent(curso)}/chat`, { mensaje, ejercicio: ejercicio || "" }),
  mimeHistorial: (curso: string) => req<{ turnos: MimeTurno[] }>("GET", `/api/v1/tutor/${encodeURIComponent(curso)}/chat`),
  mimeOlvidar: (curso: string) => req<{ ok: boolean }>("DELETE", `/api/v1/tutor/${encodeURIComponent(curso)}/chat`, {}), // con cookie, las escrituras exigen JSON
  mimeOpinion: (curso: string, id: string, util: boolean) =>
    req<{ ok: boolean }>("POST", `/api/v1/tutor/${encodeURIComponent(curso)}/opinion`, { id, util }),
  /** Audio crudo de MediaRecorder (webm/opus o mp4 en Safari) → lo que entendió el servidor. */
  tutorVoz: async (curso: string, audio: Blob) => {
    const tipo = (audio.type || "audio/webm").split(";")[0];
    const res = await fetch(`/api/v1/tutor/${encodeURIComponent(curso)}/voz`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": tipo },
      body: audio,
    });
    return leer<{ texto: string; recortado: boolean }>(res);
  },
  tutorPreguntar: (curso: string, pregunta: string, redactar: boolean) =>
    req<TutorRespuesta>("POST", `/api/v1/tutor/${encodeURIComponent(curso)}/preguntar`, { pregunta, redactar }),
  config: () => req<AuthConfig>("GET", "/api/v1/auth/config"),
  catalogo: () => req<Catalogo>("GET", "/api/v1/catalogo"),
  pase: () => req<{ cursos: PaseCurso[]; ahora: string }>("GET", "/api/v1/pase"),
  paseUnirme: (curso: string) => req<{ cohorts: string[]; curso: string }>("POST", "/api/v1/pase/unirme", { curso }),
  // Botón «Abrir DeepSeek Harness» (página /deepseek/).
  dshEstado: () => req<DshEstado>("GET", "/api/v1/dsh"),
  dshClave: (clave: string) => req<{ clave: DshEstado["clave"]; propia: boolean }>("POST", "/api/v1/dsh/clave", { clave }),
  dshOlvidar: () => req<{ clave: DshEstado["clave"]; propia: boolean }>("POST", "/api/v1/dsh/olvidar", {}),
  // «Mis claves» del alumno: viven en su aula como variables de entorno; el API nunca devuelve los valores.
  misClaves: () => req<MisClaves>("GET", "/api/v1/claves"),
  guardarClave: (nombre: string, valor: string) => req<MisClaves>("PUT", "/api/v1/claves", { nombre, valor }),
  quitarClave: (nombre: string) => req<MisClaves>("DELETE", `/api/v1/claves/${encodeURIComponent(nombre)}`),
  deepseekSistema: () => req<DeepSeekSistema>("GET", "/api/v1/admin/ia/deepseek"),
  guardarDeepseekSistema: (b: { clave?: string; grupos: string[] }) => req<DeepSeekSistema>("PUT", "/api/v1/admin/ia/deepseek", b),
  probarDeepseekSistema: (clave?: string) => req<DeepSeekSaldo>("POST", "/api/v1/admin/ia/deepseek/probar", { clave: clave ?? "" }),
  ponerProveedorIA: (proveedor: "deepseek" | "cola") =>
    req<{ proveedor: "deepseek" | "cola"; cola_lista: boolean }>("PUT", "/api/v1/admin/ia/proveedor", { proveedor }),
  quitarDeepseekSistema: () => req<DeepSeekSistema>("DELETE", "/api/v1/admin/ia/deepseek", {}),
  dshVer: (sub: string) => req<{ url: string }>("POST", `/api/v1/dsh/ver/${encodeURIComponent(sub)}`, {}),
  liveAccesos: (lesson: string) => req<{ vence: string; curso: string; alumnos: AccesoAlumno[] }>("GET", `/api/v1/live/${encodeURIComponent(lesson)}/accesos`),
  dshAbrir: () => req<{ url: string; modo: "propia" | "clase" }>("POST", "/api/v1/dsh/abrir", {}),
  inscripcion: (grupo: string) => req<Inscripcion>("GET", `/api/v1/inscripcion/${encodeURIComponent(grupo)}`),
  inscribirse: (grupo: string, b: { name: string; email: string; password: string }) =>
    req<{ token: string; user: Me; cursos: string[]; sorteo?: SorteoAviso } & PendientePago>("POST", `/api/v1/inscripcion/${encodeURIComponent(grupo)}`, b),
  unirse: (grupo: string) => req<{ grupo: string; cohorts: string[]; cursos: string[]; sorteo?: SorteoAviso } & PendientePago>("POST", `/api/v1/inscripcion/${encodeURIComponent(grupo)}/unirme`, {}),
  /** Inscripción pagada con Culqi: cobra y crea la cuenta ya dentro del grupo. Puede pedir 3DS. */
  inscribirsePagando: (grupo: string, b: { name: string; email: string; password: string } & EntradaPago) =>
    req<Necesita3DS & { token?: string; user?: Me; cursos?: string[]; sorteo?: SorteoAviso; cargo?: string }>(
      "POST",
      `/api/v1/inscripcion/${encodeURIComponent(grupo)}/pago`,
      b,
    ),
  /** Quien ya tiene cuenta paga y se suma al grupo. Puede pedir 3DS. */
  unirsePagando: (grupo: string, b: EntradaPago) =>
    req<Necesita3DS & { grupo?: string; cohorts?: string[]; cursos?: string[]; sorteo?: SorteoAviso; cargo?: string; ya_inscrito?: boolean }>(
      "POST",
      `/api/v1/inscripcion/${encodeURIComponent(grupo)}/pago/unirme`,
      b,
    ),
  adminPagos: () => req<PagosAdmin>("GET", "/api/v1/admin/pagos"),
  guardarPagos: (b: { publica?: string; secreta?: string; precios: Record<string, number> }) => req<PagosAdmin>("PUT", "/api/v1/admin/pagos", b),
  quitarLlavesCulqi: () => req<PagosAdmin>("DELETE", "/api/v1/admin/pagos/culqi", {}),
  sorteo: (id: string) => req<Sorteo>("GET", `/api/v1/sorteo/${encodeURIComponent(id)}`),
  /** Qué fue de un ticket: número (4964) o código de varios caracteres (MT-7Q4XZP).
   *  Responde ganador / no_ganador; 404 si ese ticket no participó. */
  ticketSorteo: (id: string, valor: string | number) =>
    req<TicketSorteo>("GET", `/api/v1/sorteo/${encodeURIComponent(id)}/ticket/${encodeURIComponent(String(valor))}`),
  participarSorteo: (id: string, email: string) =>
    req<{ ok: boolean; participantes: number; numero?: number; codigo?: string }>("POST", `/api/v1/sorteo/${encodeURIComponent(id)}/participar`, { email }),
  sortear: (id: string, cantidad?: number) =>
    req<{ ganadores: { nombre: string; correo: string; posicion: number; numero: number; codigo?: string }[]; quedan: number }>("POST", `/api/v1/sorteo/${encodeURIComponent(id)}/sortear`, { cantidad: cantidad || 0 }),
  login: (email: string, password: string) => req<{ token: string; user: Me }>("POST", "/api/v1/auth/login", { email, password, label: "web" }),
  register: (b: { email: string; name: string; password: string; invite_code: string }) => req<{ token: string; user: Me }>("POST", "/api/v1/auth/register", b),
  logout: () => req<{ ok: boolean; end_session_url?: string }>("POST", "/api/v1/auth/logout", {}),
  me: () => req<Me>("GET", "/api/v1/me"),
  courses: () => req<CourseSummary[]>("GET", "/api/v1/courses"),
  // Todos mis cursos con sus sesiones. El LMS en Rust los da en una sola petición; el de Go ignora «detalle» y se piden uno por uno.
  coursesFull: async (sirve: (c: Course | CourseSummary) => boolean = () => true): Promise<Course[]> => {
    const l = await req<(Course | CourseSummary)[]>("GET", "/api/v1/courses?detalle=1");
    return Promise.all(l.filter(sirve).map((c) => ("modules" in c ? (c as Course) : req<Course>("GET", `/api/v1/courses/${encodeURIComponent(c.slug)}`))));
  },
  course: (id: string) => req<Course>("GET", `/api/v1/courses/${encodeURIComponent(id)}`),
  lesson: (id: string) => req<Lesson>("GET", `/api/v1/lessons/${encodeURIComponent(id)}`),
  setProgress: (lesson: string, step: string, done: boolean) =>
    req<Progress>("PUT", `/api/v1/lessons/${encodeURIComponent(lesson)}/progress/${encodeURIComponent(step)}`, { done }),
  links: (course?: string) => req<LinkItem[]>("GET", `/api/v1/links${course ? `?course=${encodeURIComponent(course)}` : ""}`),
  assignment: (id: string) => req<Assignment>("GET", `/api/v1/assignments/${encodeURIComponent(id)}`),
  submit: (id: string, b: { repo_url: string; commit_sha: string; notes?: string }) =>
    req<{ id: string; status: string }>("POST", `/api/v1/assignments/${encodeURIComponent(id)}/submissions`, b),
  submissions: (id: string) => req<Submission[]>("GET", `/api/v1/assignments/${encodeURIComponent(id)}/submissions`),
  grade: (id: string, score: number, feedback_md: string, criterios?: { nivel: number; nota?: string }[]) =>
    req<Submission>("POST", `/api/v1/submissions/${encodeURIComponent(id)}/grade`, { score, feedback_md, ...(criterios ? { criterios } : {}) }),
  ejercicios: (curso: string) =>
    req<any[]>("GET", `/api/v1/courses/${encodeURIComponent(curso)}/exercises`).then((l) => (l ?? []).map(resumen)),
  ejercicio: (id: string) => req<any>("GET", `/api/v1/exercises/${encodeURIComponent(id)}`).then(detalle),
  /** Califica al instante. `foto` es opcional; las respuestas viajan como JSON dentro del formulario. */
  enviarIntento: (id: string, answers: Record<string, unknown>, foto?: Blob | null) => {
    const f = new FormData();
    f.set("answers", JSON.stringify(answers));
    if (foto) f.set("photo", foto, (foto as File).name || "captura");
    return reqForm<any>("POST", `/api/v1/exercises/${encodeURIComponent(id)}/attempts`, f).then(intento);
  },
  /** Los intentos del alumno; el staff recibe los de todos o, con `user`, los de uno. */
  intentos: (id: string, user?: string) =>
    req<any>("GET", `/api/v1/exercises/${encodeURIComponent(id)}/attempts${user ? `?user=${encodeURIComponent(user)}` : ""}`).then((r) =>
      ((Array.isArray(r) ? r : r?.attempts ?? []) as any[]).map(intento),
    ),
  revisarIntento: (id: string, score: number, feedback_md: string) =>
    req<any>("POST", `/api/v1/attempts/${encodeURIComponent(id)}/review`, { score, feedback_md }).then(intento),
  /** Dirección de la foto de un intento (solo su autor y el staff; se pide con la cookie de sesión). */
  fotoUrl: (intento: string) => `/api/v1/attempts/${encodeURIComponent(intento)}/photo`,
  grades: (course?: string) => req<Grade[]>("GET", `/api/v1/grades${course ? `?course=${encodeURIComponent(course)}` : ""}`),
  questions: (lesson: string) => req<Question[]>("GET", `/api/v1/lessons/${encodeURIComponent(lesson)}/questions`),
  ask: (lesson: string, b: { body_md: string; objective_id?: string; video_ts?: number }) =>
    req<{ id: string; url: string }>("POST", `/api/v1/lessons/${encodeURIComponent(lesson)}/questions`, b),
  answer: (q: string, body_md: string) => req<Question>("POST", `/api/v1/questions/${encodeURIComponent(q)}/answers`, { body_md }),
  resolve: (q: string, resolved: boolean) => req<Question>("POST", `/api/v1/questions/${encodeURIComponent(q)}/resolve`, { resolved }),
  examples: (course: string) => req<ExampleSummary[]>("GET", `/api/v1/courses/${encodeURIComponent(course)}/examples`),
  example: (id: string) => req<Example>("GET", `/api/v1/examples/${encodeURIComponent(id)}`),
  run: (language: string, code: string) => req<RunResult>("POST", "/api/v1/run", { language, code }),
  generate: (prompt: string) => req<{ html: string }>("POST", "/api/v1/generate", { prompt }),
  courseProgress: (id: string) => req<CourseProgress>("GET", `/api/v1/courses/${encodeURIComponent(id)}/progress`),
  /** Calendario del instructor: sesiones con fecha de sus cursos + content/agenda.yaml, en orden de inicio. */
  agenda: () => req<Agenda>("GET", "/api/v1/instructor/agenda"),
  /** Mi horario: los cursos en los que el usuario está matriculado, sus clases y los cruces. */
  horario: () => req<Horario>("GET", "/api/v1/horario"),
  /** Simulador (staff): los alumnos y grupos que ve el instructor. */
  simulador: () => req<Simulador>("GET", "/api/v1/instructor/simulador"),
  /** Simulador (staff): Mi horario de un alumno, o con los grupos elegidos (`grupos` manda si viene). */
  simuladorHorario: (q: { alumno?: string; grupos?: string[] }) => {
    const p = new URLSearchParams();
    if (q.alumno) p.set("alumno", q.alumno);
    if (q.grupos) p.set("grupos", q.grupos.join(","));
    return req<Horario & { simulado: { alumno: string; grupos: string[] } }>("GET", `/api/v1/instructor/simulador/horario?${p}`);
  },
  // IA del Estudio: estado para cualquier usuario; configuración y prueba solo para el admin.
  llmStatus: () => req<LlmStatus>("GET", "/api/v1/llm/status"),
  llmConfig: () => req<LlmConfig>("GET", "/api/v1/admin/llm"),
  saveLlm: (b: { url: string; model: string; enabled: boolean; key?: string }) => req<LlmConfig>("PUT", "/api/v1/admin/llm", b),
  testLlm: (b: { url?: string; model?: string; key?: string }) => req<LlmTest>("POST", "/api/v1/admin/llm/test", b),
  // Certificados: ajustes del emisor (admin), emisión y lista (personal), los míos (alumno) y
  // verificación pública sin sesión.
  certConfig: () => req<CertConfig>("GET", "/api/v1/admin/certificados/config"),
  saveCertConfig: (b: CertConfig) => req<CertConfig>("PUT", "/api/v1/admin/certificados/config", b),
  certificados: (course: string) => req<Certificate[]>("GET", `/api/v1/admin/certificados?course=${encodeURIComponent(course)}`),
  emitirCertificado: (b: { user_id: string; course_id: string; lesson_id?: string; tipo: string; horas: number; nota?: string }) =>
    req<Certificate>("POST", "/api/v1/admin/certificados", b),
  emitirLote: (b: { course_id: string; lesson_id?: string; tipo: string; horas: number; nota?: string; solo_con_progreso: boolean }) =>
    req<LoteResult>("POST", "/api/v1/admin/certificados/lote", b),
  anularCertificado: (codigo: string) => req<Certificate>("POST", `/api/v1/admin/certificados/${encodeURIComponent(codigo)}/anular`, {}),
  misCertificados: () => req<Certificate[]>("GET", "/api/v1/certificados"),
  // Nombre completo y correo que el alumno confirma para su certificado.
  misDatosCert: () => req<DatosCert>("GET", "/api/v1/mis-datos-certificado"),
  guardarDatosCert: (b: { nombre: string; correo: string }) => req<DatosCert>("PUT", "/api/v1/mis-datos-certificado", b),
  verificar: (codigo: string) => req<Certificate>("GET", `/api/v1/verificar/${encodeURIComponent(codigo)}`),
  // Modo LIVE de una clase: estado, control del instructor y lectura del alumno.
  liveActivas: () => req<{ lesson_id: string; titulo: string }[]>("GET", "/api/v1/live"),
  liveEstado: (lesson: string) => req<LiveEstado>("GET", `/api/v1/live/${encodeURIComponent(lesson)}`),
  liveIniciar: (lesson: string) => req<LiveEstado>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/iniciar`, {}),
  liveCerrar: (lesson: string) => req<LiveEstado>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/cerrar`, {}),
  liveEscenas: (lesson: string) => req<EscenaLive[]>("GET", `/api/v1/live/${encodeURIComponent(lesson)}/escenas`),
  liveEscena: (lesson: string, escena: string, visible: boolean, extra?: { parametro?: string }) =>
    req<LiveEstado>("PUT", `/api/v1/live/${encodeURIComponent(lesson)}/escena`, { escena, visible, ...extra }),
  liveCompuerta: (lesson: string) => req<CompuertaLive>("GET", `/api/v1/live/${encodeURIComponent(lesson)}/compuerta`),
  livePasarIgual: (lesson: string, escena: string) =>
    req<{ ok: boolean }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/pasar-igual`, { escena }),
  liveMensaje: (lesson: string, texto: string, para = "todos") =>
    req<{ ok: boolean }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/mensaje`, { texto, para }),
  liveEmparejar: (lesson: string) =>
    req<{ grupos: { Sub: string; Nombre: string }[][] }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/emparejar`, {}),
  livePareja: (lesson: string) => req<ParejaLive>("GET", `/api/v1/live/${encodeURIComponent(lesson)}/pareja`),
  liveLatido: (lesson: string, escena: string) =>
    req<{ ok: boolean }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/latido`, { escena }),
  liveEvento: (lesson: string, tipo: "terminal" | "agente" | "visor" | "error", detalle = "") =>
    req<{ ok: boolean }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/evento`, { tipo, detalle }),
  vistaProyectos: () => req<{ ruta: string; nombre: string; mod: number }[]>("GET", "/api/v1/vista/proyectos"),
  // dir: carpeta (un segmento) del proyecto que se mira; vacío = todo /trabajo.
  vistaVersion: (dir = "") => req<{ version: string; t: string }>("GET", "/api/v1/vista/version" + (dir ? `?dir=${encodeURIComponent(dir)}` : "")),
  liveEvidencia: (lesson: string, escena: string, tipo: "microfono" | "flyer" | "hallazgo" | "captura", detalle = "") =>
    req<{ ok: boolean }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/evidencia`, { escena, tipo, detalle }),
  liveLogre: (lesson: string, escena: string, hecho: boolean) =>
    req<{ ok: boolean; puntos?: number; suma?: number }>("POST", `/api/v1/live/${encodeURIComponent(lesson)}/logre`, { escena, hecho }),
  liveLogres: (lesson: string) => req<{ escenas: string[]; puntos?: number; suma?: number }>("GET", `/api/v1/live/${encodeURIComponent(lesson)}/logre`),
  liveModo: (lesson: string, modo: "guiado" | "libre") =>
    req<LiveEstado>("PUT", `/api/v1/live/${encodeURIComponent(lesson)}/modo`, { modo }),
  // Votos y muro de una escena del LIVE (en memoria en el servidor; el instructor los puede vaciar).
  liveVotosReiniciar: (lesson: string, escena: string) =>
    req<{ total: number }>("DELETE", `/api/v1/live/${encodeURIComponent(lesson)}/votos?escena=${encodeURIComponent(escena)}`),
  liveMuroVaciar: (lesson: string, escena: string) =>
    req<{ entradas: unknown[] }>("DELETE", `/api/v1/live/${encodeURIComponent(lesson)}/muro?escena=${encodeURIComponent(escena)}`),
  // Muro con «me gusta»: orden "likes" pone primero las más gustadas; el «me gusta» se alterna.
  liveMuro: (lesson: string, escena: string, orden: "" | "likes" = "") =>
    req<{ entradas: EntradaMuro[] }>(
      "GET",
      `/api/v1/live/${encodeURIComponent(lesson)}/muro?escena=${encodeURIComponent(escena)}${orden ? `&orden=${orden}` : ""}`,
    ),
  liveMuroLike: (lesson: string, escena: string, id: string, orden: "" | "likes" = "") =>
    req<{ entrada: EntradaMuro; entradas: EntradaMuro[] }>(
      "POST",
      `/api/v1/live/${encodeURIComponent(lesson)}/muro/like${orden ? `?orden=${orden}` : ""}`,
      { escena, id },
    ),
  // Opiniones de las clases: una por alumno y sesión; «me gusta» de los demás; el personal modera.
  opinionesCurso: (course: string) => req<OpinionesCurso>("GET", `/api/v1/courses/${encodeURIComponent(course)}/opiniones`),
  miOpinion: (lesson: string) =>
    req<{ opinion: Opinion | null; puede: boolean; motivo: string }>("GET", `/api/v1/lessons/${encodeURIComponent(lesson)}/opinion`),
  guardarOpinion: (lesson: string, estrellas: number, texto: string) =>
    req<Opinion>("PUT", `/api/v1/lessons/${encodeURIComponent(lesson)}/opinion`, { estrellas, texto }),
  opinionLike: (id: string) => req<{ id: string; likes: number; me_gusta: boolean }>("POST", `/api/v1/opiniones/${encodeURIComponent(id)}/like`, {}),
  opinionOcultar: (id: string, oculta: boolean) =>
    req<{ id: string; oculta: boolean }>("PUT", `/api/v1/opiniones/${encodeURIComponent(id)}/oculta`, { oculta }),
  // Skills del alumno: cada cuenta guarda las suyas; las del curso son de solo lectura.
  misSkills: () => req<SkillResumen[]>("GET", "/api/v1/mis-skills"),
  miSkill: (nombre: string) => req<Skill>("GET", `/api/v1/mis-skills/${encodeURIComponent(nombre)}`),
  crearSkill: (cuerpo: string, modelo_destino: string) => req<Skill>("POST", "/api/v1/mis-skills", { cuerpo, modelo_destino }),
  saveSkill: (nombre: string, cuerpo: string, modelo_destino: string) =>
    req<Skill>("PUT", `/api/v1/mis-skills/${encodeURIComponent(nombre)}`, { cuerpo, modelo_destino }),
  deleteSkill: (nombre: string) => req<null>("DELETE", `/api/v1/mis-skills/${encodeURIComponent(nombre)}`, {}), // con cookie, las escrituras exigen JSON
  skillsCurso: () => req<SkillCurso[]>("GET", "/api/v1/skills-curso"),
  copiarSkill: (nombre: string, nuevo_nombre?: string) =>
    req<Skill>("POST", `/api/v1/mis-skills/${encodeURIComponent(nombre)}/copiar`, nuevo_nombre ? { nuevo_nombre } : {}),
  skillsDetectadas: () => req<{ nombres: string[] }>("GET", "/api/v1/mis-skills/detectadas"),
  importarSkill: (nombre: string) => req<Skill>("POST", "/api/v1/mis-skills/importar", { nombre }),
};

// Entrada del muro del LIVE (en memoria). id es público (no deja ver al autor); mia y me_gusta son de quien pregunta.
export interface EntradaMuro {
  id: string;
  nombre: string;
  texto: string;
  fecha: string;
  mia: boolean;
  likes: number;
  me_gusta: boolean;
}

// Opinión de una clase: el autor va solo con su primer nombre. oculta solo llega al personal.
export interface Opinion {
  id: string;
  nombre: string;
  estrellas: number;
  texto: string;
  likes: number;
  me_gusta: boolean;
  mia: boolean;
  lesson_id: string;
  lesson_title?: string;
  fecha: string;
  oculta?: boolean;
}
export interface OpinionesCurso {
  promedio: number;
  total: number;
  opiniones: Opinion[];
}

// Skill del alumno (GET /api/v1/mis-skills): la lista trae el resumen; el detalle, cuerpo y variantes.
export interface SkillResumen {
  nombre: string;
  descripcion: string;
  modelo_destino: string;
  version: number;
  origen: "propia" | "copiada" | "importada";
  compartida: boolean;
  actualizada_en: string;
}
export interface Skill extends SkillResumen {
  cuerpo: string;
  variantes: Record<string, string>;
}
export interface SkillCurso {
  nombre: string;
  descripcion: string;
  cuerpo: string;
}

// Alumno conectado, tal como lo ve el instructor en el evento `presencia`.
export interface AccesoAlumno {
  sub: string;
  nombre: string;
  email: string;
  url: string;
}

export interface PresenteLive {
  sub: string;
  nombre: string;
  escena: string;
  visto: string;
  semaforo: "verde" | "ambar" | "rojo" | "gris";
}

// Con quién le toca al alumno (evento `pareja` y GET /pareja).
export interface ParejaLive {
  con: { sub: string; nombre: string }[];
  vista: string;
}

// Compuerta de avance (GET /api/v1/live/{lesson}/compuerta): quién cumplió la escena actual.
export interface CompuertaLive {
  escena: string;
  umbral_pct: number;
  pct: number;
  pasa: boolean;
  cumplieron: { sub: string; nombre: string; motivo: "lo_logre" | "evidencia" }[];
  faltan: { sub: string; nombre: string; ultimo_evento: string; hace_s: number }[];
}

// Escena del modo LIVE (GET /api/v1/live/{lesson}/escenas): lo que declara su escena.yaml.
export interface EscenaLive {
  id: string;
  titulo: string;
  fase: string;
  paso: string;
  duracion_min: number;
  lo_logre: boolean;
  evidencia: string;
  umbral_pct: number;
  compuerta: string;
  comandos: { titulo: string; cmd: string }[] | null;
  tareas: { id: string; titulo: string }[] | null;
  orden: number;
  /** escena.yaml «dsh: true»: muestra el botón «Abrir DeepSeek Harness» (docs/BOTON_DEEPSEEK_HARNESS.md). */
  dsh?: boolean;
}

/** GET /api/v1/dsh: qué clave usaría DeepSeek Harness en el aula (sin mostrarla). */
export interface DshEstado {
  aula: string;
  clave: "propia" | "clase" | "ninguna";
  propia: boolean;
  clase: boolean;
  web: boolean;
}

export interface ClaveAlumno {
  nombre: string;
  /** «…abcd» si la clave es larga; vacío si es corta (no se delata). */
  pista: string;
  largo: number;
}
export interface MisClaves {
  claves: ClaveAlumno[];
  maximo: number;
  archivo: string;
  guardada?: string;
  reemplazada?: boolean;
}
// Estado del modo LIVE de una lección (GET /api/v1/live/{lesson} y evento «estado» del stream).
export interface LiveEstado {
  lesson_id: string;
  estado: "preparando" | "en_vivo" | "cerrada";
  escena: string;
  paso: string;
  visible: boolean;
  modo: "guiado" | "libre";
  mensaje: string;
  parametro?: string; // parámetro libre que el instructor manda a la escena (p. ej. el ánimo del avatar)
  iniciada_en: string | null;
  conectados: number;
  t: string;
}

export interface DatosCert {
  nombre: string;
  correo: string;
  completo: boolean;
  actualizado_en?: string;
  sugerido_nombre: string;
  sugerido_correo: string;
}

/** URL del CSV con el nombre completo y el correo de cada alumno para su certificado (personal). */
export function datosCertCsvUrl(cohort = ""): string {
  return "/api/v1/admin/certificados/datos.csv" + (cohort ? `?cohort=${encodeURIComponent(cohort)}` : "");
}

/** URL del CSV de exportación (personal): formato «generico» o «badgr» (Canvas Credentials). */
export function exportCsvUrl(course: string, lesson: string, formato: "generico" | "badgr" = "generico"): string {
  const f = formato === "badgr" ? "export-badgr.csv" : "export.csv";
  return `/api/v1/admin/certificados/${f}?course=${encodeURIComponent(course)}&lesson=${encodeURIComponent(lesson)}`;
}

/** PNG 600x600 de la insignia del curso o, con lesson, de la clase. */
export function insigniaPngUrl(course: string, lesson?: string): string {
  return `/api/v1/insignias/${encodeURIComponent(course)}${lesson ? `/${encodeURIComponent(lesson)}` : ""}.png`;
}

/** Enlace «Añadir a LinkedIn» (sección Licencias y certificaciones) con los datos del certificado. */
export function linkedinAddUrl(c: Certificate): string {
  const d = c.emitido_en ? new Date(c.emitido_en) : new Date();
  const p = new URLSearchParams({
    startTask: "CERTIFICATION_NAME",
    name: c.ambito === "clase" && c.clase ? `${c.clase} · ${c.curso ?? ""}` : (c.curso ?? ""),
    organizationName: c.emisor ?? "",
    issueYear: String(d.getFullYear()),
    issueMonth: String(d.getMonth() + 1),
    certUrl: c.url_verificar ?? "",
    certId: c.codigo,
  });
  return `https://www.linkedin.com/profile/add?${p.toString()}`;
}

export const CERT_TIPO: Record<string, string> = { participacion: "Participación", aprobacion: "Aprobación" };

/** Si el API dice 401, manda al login conservando a dónde iba. */
export function requireLogin(e: unknown): boolean {
  if (e instanceof ApiError && e.status === 401) {
    const next = location.pathname + location.search;
    location.href = `/?next=${encodeURIComponent(next)}`;
    return true;
  }
  return false;
}

export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export function fmtDate(iso: string | null | undefined, withTime = true): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("es-PE", withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" });
}

export const TOOLS: Record<string, string> = {
  zoom: "Zoom", lectura: "Lectura", vscode: "VS Code", docker: "Docker", terminal: "Terminal", jmd: "jmd",
  "claude-code": "Claude Code", opencode: "OpenCode", git: "git", lms: "LMS",
};

export const KINDS: Record<string, string> = {
  link: "enlace", doc: "documentación", repo: "repositorio", video: "vídeo", slides: "diapositivas", pdf: "PDF", note: "nota", file: "adjunto", zip: "adjunto .zip", pptx: "PowerPoint",
};

export const STATUS: Record<string, { label: string; cls: string; icon: string }> = {
  pending: { label: "Pendiente", cls: "", icon: "circle" },
  overdue: { label: "Vencida", cls: "bad", icon: "alert" },
  queued: { label: "Entregada", cls: "warn", icon: "send" },
  running: { label: "Revisando", cls: "warn", icon: "clock" },
  graded: { label: "Calificada", cls: "ok", icon: "checkCircle" },
  failed: { label: "Falló", cls: "bad", icon: "alert" },
};

export const LEVEL: Record<string, string> = { básico: "", intermedio: "accent", avanzado: "gold" };

/** Fecha relativa corta: «en 3 días», «hace 2 h». */
export function rel(iso: string | null | undefined): string {
  if (!iso) return "";
  const diff = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(diff);
  const f = (n: number, u: string) => (diff >= 0 ? `en ${n} ${u}` : `hace ${n} ${u}`);
  if (abs < 3600e3) return f(Math.max(1, Math.round(abs / 60e3)), "min");
  if (abs < 86400e3) return f(Math.round(abs / 3600e3), "h");
  const d = Math.round(abs / 86400e3);
  return f(d, d === 1 ? "día" : "días");
}

/** Una clase del calendario del instructor (GET /api/v1/instructor/agenda). Horas en RFC 3339 con -05:00. */
export type AgendaClase = {
  id: string;
  tipo: "sesion" | "extra";
  nombre: string;
  grupo: string;
  titulo: string;
  curso_slug?: string;
  area?: string;
  numero?: number;
  total?: number;
  inicio: string;
  fin: string;
  minutos: number;
  live: boolean;
  publicada: boolean;
  /** Grupo con inscripción abierta por enlace (/inscripcion/<grupo>/). */
  inscripcion?: string;
  estado: "confirmado" | "propuesto" | "por-confirmar";
  nota?: string;
};
export type Agenda = { zona: string; clases: AgendaClase[] };

/** Una clase de Mi horario (GET /api/v1/horario). `cruces` lleva los ids de las clases que se solapan. */
export type HorarioClase = AgendaClase & { cruces?: string[] };
export type HorarioCurso = { slug: string; nombre: string; grupo: string; area?: string };
/** Un grupo con inscripción abierta cuyas clases no se cruzan con las del alumno. */
export type HorarioOferta = {
  grupo: string;
  nombre: string;
  nombre_grupo: string;
  area?: string;
  inscripcion: string;
  cursos: { slug: string; nombre: string; descripcion?: string }[];
  clases: { inicio: string; fin: string; minutos: number }[];
};
export type Simulador = {
  alumnos: { id: string; nombre: string; email: string; grupos: string[] }[];
  grupos: { id: string; nombre: string; cursos: string[] }[];
};
export type Horario = { zona: string; cursos: HorarioCurso[]; clases: HorarioClase[]; ofertas?: HorarioOferta[] };

/** La siguiente clase sin terminar. Las clases llegan ordenadas por inicio. */
export const proximaClase = (clases: HorarioClase[], ahora: number) => clases.find((c) => Date.parse(c.fin) > ahora) ?? null;

/** Pares de clases por venir que se solapan, cada par una sola vez. */
export function crucesPendientes(clases: HorarioClase[], ahora: number): [HorarioClase, HorarioClase][] {
  const vivas = clases.filter((c) => Date.parse(c.fin) > ahora);
  const pares: [HorarioClase, HorarioClase][] = [];
  vivas.forEach((a, i) => {
    for (const b of vivas.slice(i + 1)) if (a.cruces?.includes(b.id)) pares.push([a, b]);
  });
  return pares;
}
