import { component$, useContext, useStore, useStyles$, useVisibleTask$, $ } from "@builder.io/qwik";
import { Link, type DocumentHead } from "@builder.io/qwik-city";
import { api, crucesPendientes, errMsg, proximaClase, requireLogin, type Certificate, type Course, type Horario, type HorarioClase, type Lesson, type LessonSummary } from "~/lib/api";
import { alDia, cursosYHorario, guardarCopia, leerCopia } from "~/lib/copia";
import { SessionContext, isStaff } from "~/lib/session";
import { setTitle } from "~/lib/url";
import { avanceCurso, fDia, fHora, identidadDe, nombreDe } from "~/lib/marca";
import { Icon } from "~/components/icon";
import { Empty, ErrorState, Loading } from "~/components/ui";
import { Ahora, pasoActual, type PasoActual } from "~/components/ahora";
import { Portada } from "~/components/portada";
import CSS from "./mis-cursos.css?inline";

// Mis cursos: arriba «Ahora» (el siguiente paso de verdad, con su comprobación); debajo, los cursos
// con su portada, en curso primero y luego los terminados; y a mano lo que antes estaba en la barra:
// horario, proyectos, recursos y estudio. La próxima clase, lo pendiente y lo que viene viven en Inicio.

interface AhoraCurso {
  curso: Course;
  leccion: LessonSummary;
  /** undefined: todavía no llega (se le guarda el sitio); null: no hay paso pendiente. */
  paso: PasoActual | null | undefined;
}

/** La clase en la que va el alumno: la primera publicada sin terminar (o la última publicada). */
function claseActual(c: Course, certs: Certificate[] = []): LessonSummary | null {
  const ls = c.modules.flatMap((m) => m.lessons).filter((l) => l.published);
  const ganada = (id: string) => certs.some((x) => x.ambito === "clase" && x.lesson_id === id && x.estado === "valido");
  return ls.find((l) => !ganada(l.id) && l.steps > 0 && l.steps_done < l.steps) ?? ls.find((l) => !ganada(l.id)) ?? ls[ls.length - 1] ?? null;
}

/** Porcentaje de pasos hechos sobre las clases publicadas. */
function pctPasos(c: Course): number {
  let d = 0, t = 0;
  for (const m of c.modules) for (const l of m.lessons) if (l.published) {
    d += Math.min(l.steps_done, l.steps);
    t += l.steps;
  }
  return t ? (100 * d) / t : 0;
}

/** Cuántas tarjetas se dibujan por tanda. */
const TANDA = 12;

const ATAJOS = [
  { href: "/horario/", icon: "calendar", t: "Mi horario" },
  { href: "/projects/", icon: "task", t: "Proyectos y tareas" },
  { href: "/links/", icon: "link", t: "Recursos" },
  { href: "/studio/", icon: "wand", t: "Estudio" },
];

/** Tarjeta de un curso. Es un componente aparte para que, al llegar más tarjetas, las que ya están no se vuelvan a dibujar. */
const TarjetaMia = component$((p: { c: Course; total: number; inicio?: string; cerrado: boolean }) => {
  const c = p.c;
  const id = identidadDe(c);
  const nombre = nombreDe(c);
  const v = avanceCurso(c, p.total);
  const pct = v.sesiones ? Math.round((100 * v.hechas) / v.sesiones) : 0;
  return (
    <li>
      <Link class="mc-card" href={`/courses/${c.slug}/`} data-idc={id.color} data-testid="curso">
        <Portada class="mc-portada" nombre={nombre} area={c.area} identidad={id} aspecto={2.6} />
        <span class="mc-cuerpo">
          <b class="mc-nombre">{nombre}</b>
          <span class="mc-grupo">{c.grupo || (c.title.split(" · ").slice(1).join(" · ") || " ")}</span>
          <span class="mc-prox">
            {p.inicio ? (
              <><Icon name="calendar" size={13} /> Próxima: {fDia(p.inicio)}, {fHora(p.inicio)}</>
            ) : p.cerrado ? (
              v.hechas >= v.sesiones ? <><Icon name="checkCircle" size={13} /> Terminado</> : <><Icon name="clock" size={13} /> Cerrado · puedes repasarlo</>
            ) : (
              <>{v.sesiones} {v.sesiones === 1 ? "sesión" : "sesiones"}</>
            )}
          </span>
          <span class="mc-barra" role="img" aria-label={`${v.hechas} de ${v.sesiones} sesiones hechas`}>
            <i style={`width:${pct}%`} />
          </span>
          <span class="mc-pie">
            {v.hechas} de {v.sesiones} {v.sesiones === 1 ? "sesión hecha" : "sesiones hechas"}
            {v.tareas > 0 && ` · ${v.entregadas} de ${v.tareas} ${v.tareas === 1 ? "tarea" : "tareas"}`}
          </span>
        </span>
      </Link>
    </li>
  );
});

export default component$(() => {
  useStyles$(CSS);
  const session = useContext(SessionContext);
  const st = useStore<{ courses: Course[] | null; error: string; faltaCert: boolean; ahora: AhoraCurso | null; horario: Horario | null; certs: Certificate[]; tope: number }>({
    tope: TANDA,
    courses: null,
    certs: [],
    error: "",
    faltaCert: false,
    ahora: null,
    horario: null,
  }, { deep: false }); // los datos llegan completos y no se editan: vigilar cada campo de cada curso costaba medio segundo

  // Con muchos cursos, las primeras tarjetas salen enseguida y las demás se agregan por tandas, sin trabar la página.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    const hay = track(() => st.courses?.length ?? 0);
    const van = track(() => st.tope);
    if (van >= hay) return;
    const t = setTimeout(() => (st.tope = van + TANDA), 60);
    cleanup(() => clearTimeout(t));
  });

  const load = $(async () => {
    st.error = "";
    // El curso «de ahora»: el que tiene avance sin terminar; si no hay, el primero.
    const elegir = (cursos: Course[], certs: Certificate[]) => {
      const abiertos = cursos.map((c) => ({ c, a: pctPasos(c) })).filter((x) => x.a > 0 && x.a < 100).sort((x, y) => y.a - x.a);
      const c = abiertos[0]?.c ?? cursos[0];
      const l = c ? claseActual(c, certs) : null;
      if (!c || !l) st.ahora = null;
      else if (st.ahora?.leccion.id !== l.id) {
        const copia = leerCopia<Lesson>("ahora");
        st.ahora = { curso: c, leccion: l, paso: copia?.id === l.id ? pasoActual(copia) : undefined };
      } else st.ahora = { ...st.ahora, curso: c, leccion: l };
    };
    try {
      const certs = alDia("certificados", api.misCertificados, (c) => (st.certs = c)).catch(() => undefined);
      const lista = await cursosYHorario((h) => (st.horario = h), (l) => {
        st.courses = l;
        elegir(l, st.certs);
      });
      await certs;
      elegir(lista, st.certs);
      const a = st.ahora;
      if (a) {
        const det = await api.lesson(a.leccion.id).catch(() => null);
        if (det) guardarCopia("ahora", det);
        st.ahora = { ...a, paso: det ? pasoActual(det) : null };
      }
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    session.help = "curso";
    setTitle("Mis cursos");
    track(() => session.loaded);
    if (!session.loaded) return;
    // Aviso para alumnos que aún no confirmaron su nombre y correo para el certificado.
    if (session.me?.roles.includes("student")) void alDia("datos", async () => (await api.misDatosCert()).completo, (ok) => (st.faltaCert = !ok)).catch(() => undefined);
    await load();
  });

  const ahoraMs = Date.now();
  const clases = st.horario?.clases ?? [];
  const cruces = crucesPendientes(clases, ahoraMs).length;
  const ah = st.ahora;
  const claseN = (c: Course, id: string) => `Clase ${c.modules.flatMap((m) => m.lessons).filter((x) => x.published).findIndex((x) => x.id === id) + 1}`;
  const porCurso = new Map<string, HorarioClase[]>();
  for (const k of clases) if (k.curso_slug) porCurso.set(k.curso_slug, [...(porCurso.get(k.curso_slug) ?? []), k]);
  const de = (slug: string) => porCurso.get(slug) ?? [];
  const finDe = (slug: string) => Math.max(0, ...de(slug).map((k) => Date.parse(k.fin)));
  const totalSes = (slug: string) => de(slug).length;
  const proxima = (slug: string) => proximaClase(de(slug), ahoraMs);
  const terminado = (c: Course) => {
    const f = finDe(c.slug);
    return f > 0 ? f < ahoraMs : pctPasos(c) >= 100;
  };
  const staff = isStaff(session.me);
  const enCurso = (st.courses ?? []).filter((c) => !terminado(c)).sort((a, b) => (proxima(a.slug)?.inicio ?? "9").localeCompare(proxima(b.slug)?.inicio ?? "9"));
  const hechos = (st.courses ?? []).filter(terminado).sort((a, b) => finDe(b.slug) - finDe(a.slug));

  const tarjeta = (c: Course) => {
    const k = proxima(c.slug);
    return <TarjetaMia key={c.id} c={c} total={totalSes(c.slug)} inicio={k?.inicio} cerrado={terminado(c)} />;
  };

  return (
    <div class="mc">
      <div class="mc-cab">
        <h1>Mis cursos</h1>
        {st.courses && st.courses.length > 0 && <span class="mc-sub">{enCurso.length} en curso · {hechos.length} {hechos.length === 1 ? "terminado" : "terminados"}</span>}
      </div>

      {st.error && <ErrorState message={st.error} retry$={load} />}
      {!st.error && st.courses === null && <Loading lines={3} />}

      {ah && ah.paso === undefined && <div class="ahora mc-espera" aria-busy="true" aria-label="Cargando tu siguiente paso" />}
      {ah && ah.paso && (
        <Ahora
          etiqueta={`${claseN(ah.curso, ah.leccion.id)} · paso ${ah.paso.n} de ${ah.paso.total} · ${nombreDe(ah.curso)}`}
          titulo={ah.paso.step.title}
          descripcion={ah.paso.step.description}
          check={ah.paso.step.check}
          accion="Continuar el paso"
          href={`/lessons/${ah.leccion.id}/`}
          avance={`${ah.paso.hechos} de ${ah.paso.total} pasos`}
          pct={ah.paso.total ? (100 * ah.paso.hechos) / ah.paso.total : 0}
        />
      )}

      {st.faltaCert && (
        <Link class="card row datos-cert-aviso" href="/grades/" data-testid="aviso-datos-certificado">
          <span class="lead-ico gold"><Icon name="award" /></span>
          <span class="grow">
            <b>Confirma tus datos para el certificado</b>
            <div class="xs muted">Tu nombre completo tal como saldrá impreso y el correo donde lo recibirás. Toma un minuto.</div>
          </span>
          <span class="btn sm gold">Completar <Icon name="chevronRight" size={14} /></span>
        </Link>
      )}

      {cruces > 0 && (
        <Link class="agenda-vencidas" href="/horario/" data-testid="aviso-cruces">
          <Icon name="alert" size={14} />
          <span class="grow">{cruces === 1 ? "Tienes 1 cruce de horario" : `Tienes ${cruces} cruces de horario`}</span>
          Ver mi horario <Icon name="chevronRight" size={14} />
        </Link>
      )}

      <nav class="mc-atajos" aria-label="Tus herramientas">
        {ATAJOS.map((a) => (
          <Link key={a.href} href={a.href}>
            <Icon name={a.icon} size={15} /> {a.t}
          </Link>
        ))}
        {staff && (
          <Link href="/instructor/agenda/">
            <Icon name="users" size={15} /> Agenda del instructor
          </Link>
        )}
      </nav>

      {st.courses && st.courses.length === 0 && (
        <Empty icon="book" title="Todavía no estás en ningún curso" text="Mira lo que empieza pronto en el Catálogo y elige tu primer curso.">
          <Link class="btn sm" href="/catalogo/">Ver el catálogo</Link>
        </Empty>
      )}

      {enCurso.length > 0 && (
        <section aria-labelledby="mc-curso-t">
          <h2 id="mc-curso-t" class="mc-h2">En curso</h2>
          <ul class="mc-grid">{enCurso.slice(0, st.tope).map(tarjeta)}</ul>
        </section>
      )}
      {hechos.length > 0 && st.tope > enCurso.length && (
        <section aria-labelledby="mc-hechos-t">
          <h2 id="mc-hechos-t" class="mc-h2">Terminados</h2>
          <ul class="mc-grid">{hechos.slice(0, st.tope - enCurso.length).map(tarjeta)}</ul>
        </section>
      )}
      {st.courses && st.courses.length > 0 && (
        <Link class="mc-mas" href="/catalogo/">
          <Icon name="compass" size={18} />
          <span class="grow">
            <b>¿Qué sigue?</b>
            <span>Mira los cursos que empiezan en las próximas semanas.</span>
          </span>
          <Icon name="chevronRight" size={16} />
        </Link>
      )}
    </div>
  );
});

export const head: DocumentHead = { title: "Mis cursos" };
