import { component$, useContext, useSignal, useStore, useVisibleTask$, $ } from "@builder.io/qwik";
import { Link, type DocumentHead } from "@builder.io/qwik-city";
import { api, errMsg, fmtDate, requireLogin, type AssignmentSummary, type Course, type LessonSummary, type Submission } from "~/lib/api";
import { SessionContext, isStaff } from "~/lib/session";
import { setTitle } from "~/lib/url";
import { Icon } from "~/components/icon";
import { Empty, ErrorState, Loading, Ring } from "~/components/ui";
import { pasoActual, type PasoActual } from "~/components/ahora";

// Inicio («Aprender»). En tres segundos responde: ¿qué pasa hoy?, ¿qué me toca?, ¿dónde están mis
// cursos? Arriba, la fecha y UNA tarjeta protagonista: la próxima clase en vivo (o, para el alumno
// sin clase cerca, el siguiente paso de «Mi ruta»). Debajo, los cursos agrupados por curso y grupo
// con su estado real (en curso · terminado · sin fechas) y los pendientes: entregas del alumno o
// entregas por revisar del instructor. Todas las horas se muestran en hora de Lima.

const TZ = "America/Lima";
const DIA = new Intl.DateTimeFormat("es-PE", { day: "numeric", timeZone: TZ });
const MES = new Intl.DateTimeFormat("es-PE", { month: "short", timeZone: TZ });
const SEM = new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone: TZ });
const HORA = new Intl.DateTimeFormat("es-PE", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const LARGA = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const CLAVE_DIA = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ });

/** Una clase en vivo «ocupa» esta ventana desde su inicio: dentro de ella sigue siendo la clase de hoy. */
const DURACION_CLASE = 3 * 3600e3;
const SEMANA_MS = 7 * 86400e3;

const sinPunto = (s: string) => s.replace(".", "");
/** «mar 27 oct». */
const fechaCorta = (d: Date) => `${sinPunto(SEM.format(d))} ${DIA.format(d)} ${sinPunto(MES.format(d))}`;
/** «mar 27 oct · 7:30 p. m.»; hoy y mañana se dicen con esa palabra. */
function cuando(d: Date, ref: number): string {
  const dia = CLAVE_DIA.format(d);
  const pref = dia === CLAVE_DIA.format(new Date(ref)) ? "Hoy" : dia === CLAVE_DIA.format(new Date(ref + 86400e3)) ? "Mañana" : fechaCorta(d);
  return `${pref} · ${HORA.format(d)}`;
}
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «Grupo 5 · Clase 1 · Instalar…» → { num: "Clase 1", resto: "Instalar…" }. */
function partes(titulo: string): { num: string; resto: string } {
  const seg = titulo.split(" · ");
  const i = seg.findIndex((s) => /^Clase \d+/i.test(s));
  if (i < 0) return { num: "", resto: titulo };
  return { num: seg[i], resto: seg.slice(i + 1).join(" · ") };
}
const tituloClase = (l: LessonSummary) => {
  const p = partes(l.title);
  return p.num ? `${p.num} · ${p.resto}` : l.title;
};

/** «Programación agéntica (vibecoding) · Grupo 5» → curso y grupo. Si lo que sigue al punto no es un
 *  grupo, el título entero es el curso (p. ej. «¿Difícil de explicar? ¡No! · Diseño y edición con IA»). */
function cursoYGrupo(title: string): { curso: string; grupo: string } {
  const i = title.indexOf(" · ");
  if (i < 0) return { curso: title, grupo: "" };
  const resto = title.slice(i + 3).trim();
  if (/^(grupo|g)\s*\d+/i.test(resto)) return { curso: title.slice(0, i).trim(), grupo: resto };
  return { curso: title, grupo: "" };
}
const etiquetaGrupo = (c: Course) => {
  const { curso, grupo } = cursoYGrupo(c.title);
  return grupo ? `${curso} · ${grupo}` : curso;
};

type Estado = "en_curso" | "terminado" | "sin_fechas";

interface Grupo {
  c: Course;
  grupo: string;
  estado: Estado;
  clases: LessonSummary[];
  /** La próxima clase (o la que está en marcha) y la última que ya pasó. */
  proxima: LessonSummary | null;
  ultima: LessonSummary | null;
  pasos: number;
  hechos: number;
}

interface Familia {
  curso: string;
  grupos: Grupo[];
}

interface Revisar {
  s: Submission;
  tarea: AssignmentSummary;
  c: Course;
}

/** Nombre del alumno tal como lo manda el API al personal: «Nombre <correo>». */
const nombreDe = (s: Submission) => (s.user ?? "").replace(/\s*<.*>$/, "") || "Alumno";

const inicio = (l: LessonSummary) => Date.parse(l.starts_at ?? "");

function estadoDe(c: Course, ahora: number): Grupo {
  const clases = c.modules.flatMap((m) => m.lessons).filter((l) => l.published);
  const conFecha = clases.filter((l) => !isNaN(inicio(l))).sort((a, b) => inicio(a) - inicio(b));
  const proxima = conFecha.find((l) => inicio(l) > ahora - DURACION_CLASE) ?? null;
  const pasadas = conFecha.filter((l) => inicio(l) <= ahora - DURACION_CLASE);
  const ultima = pasadas[pasadas.length - 1] ?? null;
  const estado: Estado = conFecha.length === 0 ? "sin_fechas" : proxima ? "en_curso" : "terminado";
  let pasos = 0,
    hechos = 0;
  for (const l of clases) {
    pasos += l.steps;
    hechos += Math.min(l.steps_done, l.steps);
  }
  return { c, grupo: cursoYGrupo(c.title).grupo, estado, clases, proxima, ultima, pasos, hechos };
}

const ORDEN: Record<Estado, number> = { en_curso: 0, sin_fechas: 1, terminado: 2 };
const ESTADO_TXT: Record<Estado, { label: string; cls: string }> = {
  en_curso: { label: "En curso", cls: "ok" },
  terminado: { label: "Terminado", cls: "" },
  sin_fechas: { label: "Sin fechas", cls: "" },
};

/** Agrupa por curso y ordena: en curso (la clase más cercana primero), sin fechas, terminados (el más reciente primero). */
function familias(courses: Course[], ahora: number): Familia[] {
  const map = new Map<string, Grupo[]>();
  for (const c of courses) {
    const { curso } = cursoYGrupo(c.title);
    const g = estadoDe(c, ahora);
    (map.get(curso) ?? map.set(curso, []).get(curso)!).push(g);
  }
  const fams: Familia[] = [];
  for (const [curso, grupos] of map) {
    grupos.sort((a, b) => {
      if (ORDEN[a.estado] !== ORDEN[b.estado]) return ORDEN[a.estado] - ORDEN[b.estado];
      if (a.estado === "en_curso") return inicio(a.proxima!) - inicio(b.proxima!);
      if (a.estado === "terminado") return inicio(b.ultima!) - inicio(a.ultima!);
      return a.c.title.localeCompare(b.c.title);
    });
    fams.push({ curso, grupos });
  }
  // La familia con la clase más próxima va primero; las que solo tienen grupos terminados, al final.
  const peso = (f: Familia) => {
    const g = f.grupos[0];
    if (g.estado === "en_curso") return inicio(g.proxima!);
    if (g.estado === "sin_fechas") return 8.6e15;
    return 8.7e15 - inicio(g.ultima!);
  };
  fams.sort((a, b) => peso(a) - peso(b));
  return fams;
}

/** Cuenta regresiva corta: «en 2 h 10 min», «en 12 min», «está empezando», «empezó hace 20 min». */
function cuenta(t: number, ahora: number): string {
  const d = t - ahora;
  if (d <= 0) {
    const m = Math.round(-d / 60e3);
    if (m < 2) return "está empezando";
    if (m < 60) return `empezó hace ${m} min`;
    return `empezó hace ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  }
  const m = Math.ceil(d / 60e3);
  if (m < 60) return `en ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `en ${h} h${m % 60 ? ` ${m % 60} min` : ""}`;
  const dias = Math.round(d / 86400e3);
  return `en ${dias} ${dias === 1 ? "día" : "días"}`;
}

/** Reparte una lista por curso conservando el orden. */
function porCurso<T extends { c: Course }>(xs: T[]): { c: Course; items: T[] }[] {
  const m = new Map<string, { c: Course; items: T[] }>();
  for (const x of xs) (m.get(x.c.id) ?? m.set(x.c.id, { c: x.c, items: [] }).get(x.c.id)!).items.push(x);
  return [...m.values()];
}

interface Pantalla {
  courses: Course[] | null;
  error: string;
  faltaCert: boolean;
  /** Siguiente paso de «Mi ruta» (alumno sin clase cercana). */
  ruta: { curso: Course; leccion: LessonSummary; paso: PasoActual } | null;
  /** Clases con el LIVE iniciado ahora mismo. */
  enVivo: string[];
  /** Instructor: alumnos por curso (id → cantidad) y entregas por revisar (null = cargando). */
  alumnos: Record<string, number>;
  revisar: Revisar[] | null;
}

export default component$(() => {
  const session = useContext(SessionContext);
  const st = useStore<Pantalla>({ courses: null, error: "", faltaCert: false, ruta: null, enVivo: [], alumnos: {}, revisar: null });
  // Reloj de la pantalla: la cuenta regresiva y «hoy/mañana» se recalculan cada medio minuto.
  const tick = useSignal(Date.now());

  const load = $(async () => {
    st.error = "";
    try {
      const list = await api.courses();
      const courses = await Promise.all(list.map((c) => api.course(c.slug)));
      st.courses = courses;
      const ahora = Date.now();
      const staff = isStaff(session.me);
      const grupos = courses.map((c) => estadoDe(c, ahora));
      const hayClase = grupos.some((g) => g.proxima);

      // Alumno sin clase cerca: el siguiente paso de su ruta en el curso en marcha (o el primero con pasos).
      if (!staff && !hayClase) {
        const g = grupos.find((x) => x.estado !== "terminado" && x.hechos < x.pasos) ?? grupos.find((x) => x.hechos < x.pasos);
        const l = g?.clases.find((x) => x.steps > 0 && x.steps_done < x.steps);
        if (g && l) {
          const det = await api.lesson(l.id).catch(() => null);
          const paso = det ? pasoActual(det) : null;
          st.ruta = paso ? { curso: g.c, leccion: l, paso } : null;
        }
      }

      if (staff) {
        // Alumnos por grupo (una llamada por curso) y entregas por revisar de los grupos vivos: en
        // curso, sin fechas o con alguna tarea que venció hace menos de dos semanas.
        const revisables = grupos.filter((g) => g.estado !== "terminado" || g.c.assignments.some((a) => a.due_at && Date.parse(a.due_at) > ahora - 2 * SEMANA_MS));
        const pares: { c: Course; a: AssignmentSummary }[] = [];
        for (const g of revisables) for (const a of g.c.assignments) pares.push({ c: g.c, a });
        const [prog, subs] = await Promise.all([
          Promise.allSettled(courses.map((c) => api.courseProgress(c.id))),
          Promise.allSettled(pares.map((p) => api.submissions(p.a.id))),
        ]);
        const alumnos: Record<string, number> = {};
        prog.forEach((r, i) => {
          if (r.status === "fulfilled") alumnos[courses[i].id] = r.value.students.length;
        });
        st.alumnos = alumnos;
        const revisar: Revisar[] = [];
        subs.forEach((r, i) => {
          if (r.status !== "fulfilled") return;
          for (const s of r.value) if (s.status !== "graded") revisar.push({ s, tarea: pares[i].a, c: pares[i].c });
        });
        revisar.sort((a, b) => a.s.created_at.localeCompare(b.s.created_at));
        st.revisar = revisar;
      }
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track, cleanup }) => {
    session.help = "inicio";
    setTitle("Aprender");
    track(() => session.loaded);
    if (!session.loaded) return;
    const reloj = setInterval(() => (tick.value = Date.now()), 30e3);
    // Qué clases tienen el LIVE abierto ahora: se consulta al entrar y cada medio minuto.
    const vivas = async () => {
      if (document.hidden) return;
      try {
        st.enVivo = ((await api.liveActivas()) ?? []).map((a) => a.lesson_id);
      } catch {
        /* sin LIVE: no cambia nada */
      }
    };
    vivas();
    const live = setInterval(vivas, 30e3);
    cleanup(() => {
      clearInterval(reloj);
      clearInterval(live);
    });
    if (session.me?.roles.includes("student")) api.misDatosCert().then((d) => (st.faltaCert = !d.completo)).catch(() => undefined);
    await load();
  });

  const ahora = tick.value;
  const staff = isStaff(session.me);
  const esAlumno = !staff && !!session.me?.roles.includes("student");
  const first = session.me?.name.split(" ")[0] ?? "";
  const fams = st.courses ? familias(st.courses, ahora) : [];
  const todos = fams.flatMap((f) => f.grupos);

  // Agenda: las clases de los próximos 7 días (y la que esté en marcha), de todos los grupos.
  const agenda = todos
    .flatMap((g) => g.clases.map((l) => ({ g, l, t: inicio(l) })))
    .filter((x) => !isNaN(x.t) && x.t > ahora - DURACION_CLASE && x.t < ahora + SEMANA_MS)
    .sort((a, b) => a.t - b.t);
  // La protagonista: la que ya está en vivo; si no, la más cercana.
  const hero = agenda.find((x) => st.enVivo.includes(x.l.id)) ?? agenda[0] ?? null;
  const heroEnVivo = !!hero && st.enVivo.includes(hero.l.id);
  const heroHoy = !!hero && CLAVE_DIA.format(new Date(hero.t)) === CLAVE_DIA.format(new Date(ahora));
  const otras = agenda.filter((x) => x !== hero).slice(0, 5);

  // Pendientes del alumno: por entregar (la más cercana primero) y vencidas (la más reciente primero).
  const porEntregar: { c: Course; a: AssignmentSummary }[] = [];
  const vencidas: { c: Course; a: AssignmentSummary }[] = [];
  if (esAlumno)
    for (const g of todos)
      for (const a of g.c.assignments) {
        if (a.status === "pending") porEntregar.push({ c: g.c, a });
        else if (a.status === "overdue") vencidas.push({ c: g.c, a });
      }
  porEntregar.sort((x, y) => (x.a.due_at ?? "9999").localeCompare(y.a.due_at ?? "9999"));
  vencidas.sort((x, y) => (y.a.due_at ?? "").localeCompare(x.a.due_at ?? ""));

  // Grupos de la misma familia (para llamar «Curso base» al que no tiene grupo cuando hay otros).
  const hermanos = (g: Grupo) => fams.find((f) => f.grupos.includes(g))?.grupos ?? [g];

  const filaGrupo = (g: Grupo, destacado: boolean) => {
    const e = ESTADO_TXT[g.estado];
    const n = st.alumnos[g.c.id];
    const enVivo = !!g.proxima && st.enVivo.includes(g.proxima.id);
    return (
      <li key={g.c.id}>
        <Link class={`inicio-grupo${destacado ? " on" : ""}`} href={`/courses/${g.c.slug}/`} data-testid="inicio-grupo">
          <span class="nom">
            {g.grupo || (hermanos(g).length > 1 ? "Curso base" : "Único grupo")}
            {enVivo ? (
              <span class="badge ok">
                <span class="live-punto" aria-hidden="true" /> En vivo
              </span>
            ) : (
              <span class={`badge ${e.cls}`}>{e.label}</span>
            )}
          </span>
          <span class="det">
            {g.estado === "en_curso" && g.proxima
              ? `${partes(g.proxima.title).num || "Próxima clase"} · ${cuando(new Date(inicio(g.proxima)), ahora)}`
              : g.estado === "terminado" && g.ultima
                ? `Terminó el ${fechaCorta(new Date(inicio(g.ultima)))}`
                : `${g.clases.length} ${g.clases.length === 1 ? "clase" : "clases"} sin fecha`}
          </span>
          <span class="lado">
            {staff ? (
              <>
                {n !== undefined && (
                  <b>
                    {n} {n === 1 ? "alumno" : "alumnos"}
                  </b>
                )}
                <span>
                  {g.clases.length} clases · {g.c.assignments.length} proyectos
                </span>
              </>
            ) : g.pasos > 0 ? (
              <Ring pct={(100 * g.hechos) / g.pasos} size={40} label={`${g.hechos} de ${g.pasos} pasos`} />
            ) : (
              <span>{g.clases.length} clases</span>
            )}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <>
      <header class="inicio-cab">
        <div>
          <span class="inicio-fecha">{capital(LARGA.format(new Date(ahora)))}</span>
          <h1>{first ? `Hola, ${first}` : "Aprender"}</h1>
        </div>
        {staff && (
          <Link class="btn ghost sm" href="/instructor/">
            <Icon name="users" size={14} /> Panel del instructor
          </Link>
        )}
      </header>

      {st.error && <ErrorState message={st.error} retry$={load} />}
      {!st.error && st.courses === null && <Loading lines={3} />}

      {hero && (
        <section class={`inicio-hoy${heroEnVivo ? " en-vivo" : ""}`} aria-labelledby="hoy-t" data-testid="inicio-hoy">
          <div class="inicio-hoy-main">
            <span class="inicio-hoy-lbl">
              {heroEnVivo ? (
                <>
                  <span class="live-punto" aria-hidden="true" /> En vivo ahora
                </>
              ) : (
                <>
                  <Icon name="video" size={14} /> {heroHoy ? `Hoy · ${HORA.format(new Date(hero.t))}` : `Próxima clase · ${cuando(new Date(hero.t), ahora)}`}
                </>
              )}
            </span>
            <h2 id="hoy-t">{tituloClase(hero.l)}</h2>
            <div class="inicio-hoy-sub">
              {etiquetaGrupo(hero.g.c)}
              {staff && st.alumnos[hero.g.c.id] !== undefined && ` · ${st.alumnos[hero.g.c.id]} alumnos`}
            </div>
          </div>
          <div class="inicio-hoy-side">
            {(heroHoy || heroEnVivo) && (
              <span class="inicio-cuenta">
                {heroEnVivo ? "LIVE" : capital(cuenta(hero.t, ahora))}
                <small>{heroEnVivo ? "la clase está abierta" : `${HORA.format(new Date(hero.t))} hora de Lima`}</small>
              </span>
            )}
            <a class="btn" href={`/live/${encodeURIComponent(hero.l.id)}/`}>
              <Icon name="play" size={15} /> {staff ? "Abrir el control del LIVE" : "Entrar al LIVE"}
            </a>
            <Link class="inicio-hoy-sec" href={`/lessons/${hero.l.id}/`}>
              {staff ? "Preparar la clase" : "Ver la clase"} <Icon name="chevronRight" size={13} />
            </Link>
          </div>
        </section>
      )}

      {!hero && st.ruta && (
        <section class="inicio-hoy" aria-labelledby="hoy-t" data-testid="inicio-ruta">
          <div class="inicio-hoy-main">
            <span class="inicio-hoy-lbl">
              <i data-ph={st.ruta.paso.fase.token} class="inicio-fase" aria-hidden="true" /> Mi ruta · {partes(st.ruta.leccion.title).num || "Clase"} · paso {st.ruta.paso.n} de{" "}
              {st.ruta.paso.total}
            </span>
            <h2 id="hoy-t">{st.ruta.paso.step.title}</h2>
            <div class="inicio-hoy-sub">{etiquetaGrupo(st.ruta.curso)}</div>
          </div>
          <div class="inicio-hoy-side">
            <Link class="btn" href={`/lessons/${st.ruta.leccion.id}/`}>
              Continuar el paso <Icon name="chevronRight" size={15} />
            </Link>
          </div>
        </section>
      )}

      {otras.length > 0 && (
        <nav class="inicio-agenda" aria-label="Más clases esta semana">
          <span class="inicio-agenda-t">También esta semana</span>
          {otras.map((x) => (
            <Link key={x.l.id} href={`/lessons/${x.l.id}/`}>
              <b>{cuando(new Date(x.t), ahora)}</b> · {x.g.grupo || cursoYGrupo(x.g.c.title).curso} · {partes(x.l.title).num || x.l.title}
            </Link>
          ))}
        </nav>
      )}

      {st.faltaCert && (
        <Link class="card row datos-cert-aviso" href="/grades/" data-testid="aviso-datos-certificado">
          <span class="lead-ico gold">
            <Icon name="award" />
          </span>
          <span class="grow">
            <b>Confirma tus datos para el certificado</b>
            <div class="xs muted">Tu nombre completo tal como saldrá impreso y el correo donde lo recibirás. Toma un minuto.</div>
          </span>
          <span class="btn sm gold">
            Completar <Icon name="chevronRight" size={14} />
          </span>
        </Link>
      )}

      {st.courses && (
        <div class="inicio-grid">
          <section aria-labelledby="cursos-t">
            <h2 id="cursos-t" class="h2-sec">
              Mis cursos
            </h2>
            {fams.length === 0 && <Empty icon="book" title="Todavía no estás en ningún curso" text="Pide al instructor que te añada a tu grupo; aparecerá aquí." />}
            {fams.map((f) => {
              const vivos = f.grupos.filter((g) => g.estado !== "terminado");
              const pasados = f.grupos.filter((g) => g.estado === "terminado");
              // Si todos terminaron, el más reciente queda a la vista para que el curso no se vea vacío.
              const visibles = vivos.length ? vivos : pasados.slice(0, 1);
              const plegados = vivos.length ? pasados : pasados.slice(1);
              return (
                <article key={f.curso} class="inicio-curso" data-testid="inicio-curso">
                  <h3 class="inicio-curso-t">
                    {f.curso}
                    {f.grupos.length > 1 && <small>{f.grupos.length} grupos</small>}
                  </h3>
                  <ul class="inicio-grupos">{visibles.map((g, i) => filaGrupo(g, i === 0 && g.estado === "en_curso"))}</ul>
                  {plegados.length > 0 && (
                    <details class="inicio-anteriores">
                      <summary>
                        <Icon name="chevronDown" size={14} /> Grupos anteriores ({plegados.length})
                      </summary>
                      <ul class="inicio-grupos">{plegados.map((g) => filaGrupo(g, false))}</ul>
                    </details>
                  )}
                </article>
              );
            })}
          </section>

          <aside aria-labelledby="pend-t">
            <h2 id="pend-t" class="h2-sec">
              Pendientes
            </h2>
            {staff ? (
              st.revisar === null ? (
                <Loading lines={2} />
              ) : st.revisar.length === 0 ? (
                <Empty icon="checkCircle" title="Nada por revisar" text="Cuando un alumno entregue un proyecto, aparecerá aquí para calificarlo." />
              ) : (
                porCurso(st.revisar).map(({ c, items }) => (
                  <div key={c.id} data-testid="inicio-revisar">
                    <div class="inicio-pend-curso">{etiquetaGrupo(c)}</div>
                    <div class="inicio-pend">
                      {items.map((r) => (
                        <Link key={r.s.id} href={`/assignments/${r.tarea.id}/`}>
                          <span class="cuando" title={fmtDate(r.s.created_at)}>
                            {cuando(new Date(r.s.created_at), ahora)}
                          </span>
                          <span class="grow" style="min-width:0">
                            <b>{nombreDe(r.s)}</b>
                            <div class="sm muted">{r.tarea.title}</div>
                          </span>
                          <span class="badge warn">Por revisar</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))
              )
            ) : porEntregar.length === 0 && vencidas.length === 0 ? (
              <Empty icon="checkCircle" title="Nada pendiente" text="Cuando haya una entrega cerca, aparecerá aquí." />
            ) : (
              <>
                {porCurso(porEntregar).map(({ c, items }) => (
                  <div key={c.id} data-testid="inicio-pendientes">
                    <div class="inicio-pend-curso">{etiquetaGrupo(c)}</div>
                    <div class="inicio-pend">
                      {items.map(({ a }) => {
                        const d = a.due_at ? new Date(a.due_at) : null;
                        const pronto = !!d && d.getTime() - ahora < 2 * 86400e3;
                        return (
                          <Link key={a.id} href={`/assignments/${a.id}/`}>
                            <span class={`cuando${pronto ? " pronto" : ""}`} title={d ? fmtDate(a.due_at) : undefined}>
                              {d ? cuando(d, ahora) : "Sin fecha"}
                            </span>
                            <span class="grow" style="min-width:0">
                              <b>{a.title}</b>
                              <div class="sm muted">{a.max_score} puntos</div>
                            </span>
                            <Icon name="chevronRight" class="faint" size={16} />
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {vencidas.length > 0 && (
                  <details class="inicio-vencidas" data-testid="inicio-vencidas">
                    <summary>
                      <Icon name="chevronDown" size={14} /> Vencidas ({vencidas.length})
                    </summary>
                    {porCurso(vencidas).map(({ c, items }) => (
                      <div key={c.id}>
                        <div class="inicio-pend-curso">{etiquetaGrupo(c)}</div>
                        <div class="inicio-pend">
                          {items.map(({ a }) => (
                            <Link key={a.id} href={`/assignments/${a.id}/`}>
                              <span class="cuando" title={fmtDate(a.due_at)}>
                                {a.due_at ? fechaCorta(new Date(a.due_at)) : "Sin fecha"}
                              </span>
                              <span class="grow" style="min-width:0">
                                <b>{a.title}</b>
                                <div class="sm muted">{a.max_score} puntos · aún puedes entregarla</div>
                              </span>
                              <span class="badge bad">Vencida</span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    ))}
                  </details>
                )}
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
});

export const head: DocumentHead = { title: "Aprender" };
