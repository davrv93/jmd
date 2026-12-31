import { $, component$, useContext, useSignal, useStore, useStyles$, useVisibleTask$ } from "@builder.io/qwik";
import { Link, type DocumentHead } from "@builder.io/qwik-city";
import { api, ApiError, errMsg, requireLogin, type Certificate, type Course, type ExampleSummary, type LessonSummary, type PaseGrupo, type Question } from "~/lib/api";
import { SessionContext, toast } from "~/lib/session";
import { loadLast, type LastSeen } from "~/lib/url";
import { esReclamo, porTandas, RECORRIDO, TEMAS, textoReclamo, type CursoRecorrido } from "~/lib/recorrido";
import { CarruselRecorrido } from "~/components/carrusel-recorrido";
import { ClaveDeepseek } from "~/components/clave-deepseek";
import { DatosCertificado } from "~/components/datos-certificado";
import { Hex, limpiarClase, type EstadoHab } from "~/components/habilidad";
import { Icon } from "~/components/icon";
import { Copy, Empty, ErrorState, Loading } from "~/components/ui";

// Recorrido del pase libre (/pase/recorrido/): los cursos que se pueden hacer completos a su ritmo.
// Cada clase da una medalla al marcar todos sus pasos. Con todas las medallas de un curso se habilita
// «Reclamar certificado», que deja el reclamo en la última clase; el instructor lo ve en /instructor/
// (components/reclamos.tsx) y emite el certificado desde el panel del curso.

// Una imagen por curso: media/recorrido/cursos/<id>.webp. Sin imagen, la fila sale igual.
const IMAGENES = import.meta.glob<string>("/src/media/recorrido/cursos/*.webp", { eager: true, import: "default" });
const imagenDe = (id: string): string | undefined => Object.entries(IMAGENES).find(([k]) => k.endsWith(`/${id}.webp`))?.[1];

interface Fila {
  r: CursoRecorrido;
  nombre: string;
  g: PaseGrupo;
}

interface St {
  filas: Fila[] | null;
  error: string;
  sinPase: boolean;
  cursos: Record<string, Course>;
  ejemplos: Record<string, ExampleSummary[]>;
  reclamos: Record<string, Question>;
  /** Clases con láminas (escenas LIVE); se averigua al abrir el curso. */
  laminas: Record<string, boolean>;
  certs: Certificate[];
  ocupado: string;
  reclamando: string;
  ultima: LastSeen | null;
}

const publicadas = (c?: Course): LessonSummary[] => (c ? c.modules.flatMap((m) => m.lessons).filter((l) => l.published) : []);
const hecha = (l: LessonSummary) => l.steps > 0 && l.steps_done >= l.steps;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const CSS = `
.rec-como { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: .5rem 1.6rem; list-style: none; margin: 0 0 1.1rem; padding: 0; counter-reset: rec; }
.rec-como li { counter-increment: rec; display: flex; gap: .55rem; color: var(--muted); font-size: .9rem; line-height: 1.4; }
.rec-como li::before { content: counter(rec); font-weight: 750; color: var(--gold); font-variant-numeric: tabular-nums; }
.rec-como b { color: var(--fg); font-weight: 650; }
.rec-sigue { display: flex; flex-wrap: wrap; align-items: center; gap: .8rem; margin-bottom: 1.1rem; }
.rec-temas { scroll-margin-top: 4.5rem; display: flex; flex-wrap: wrap; gap: .35rem; margin-bottom: .7rem; }
.rec-fila { display: flex; align-items: center; gap: .9rem; width: 100%; padding: .7rem .95rem .7rem .7rem; font: inherit; color: inherit; text-align: left; background: transparent; border: 0; cursor: pointer; }
.rec-fila:hover { background: var(--s2); }
.rec-fila:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.rec-fila .foto { flex: none; width: 9rem; height: 6rem; object-fit: cover; border-radius: var(--r); background: #0c0b1f; }
.rec-fila .t { font-weight: 650; }
.rec-fila .d { font-size: .87rem; color: var(--muted); margin-top: .1rem; line-height: 1.4; }
.rec-fila .medallas { display: flex; gap: .2rem; flex: none; }
.rec-fila .flecha { color: var(--faint); flex: none; }
html:has(dialog.rec-modal[open]) { overflow: hidden; }
dialog.rec-modal { width: min(72rem, calc(100vw - 3rem)); max-height: min(88dvh, 50rem); padding: 0; border: 0; border-radius: var(--r3); background: var(--s1); color: var(--fg); box-shadow: var(--shadow); overflow: hidden; }
dialog.rec-modal[open] { display: flex; flex-direction: column; animation: rec-entra .22s cubic-bezier(.16, 1, .3, 1); }
dialog.rec-modal::backdrop { background: rgba(20, 16, 60, .55); }
@keyframes rec-entra { from { opacity: 0; transform: translateY(14px); } }
.rec-cab { flex: none; display: flex; align-items: center; gap: 1.1rem; padding: 1.1rem 4rem 1.1rem 1.2rem; border-bottom: 1px solid var(--line); }
.rec-cab img { flex: none; width: 10.5rem; height: 7rem; object-fit: cover; border-radius: var(--r); background: #0c0b1f; }
.rec-cab h2 { outline: none; margin: 0; font-size: 1.35rem; line-height: 1.25; text-wrap: balance; }
.rec-cab p { margin: .25rem 0 0; color: var(--muted); font-size: .92rem; line-height: 1.4; }
.rec-cab .medallas { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem; margin-top: .6rem; }
.rec-x { position: absolute; top: .9rem; right: .9rem; }
.rec-cuerpo { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 1.1rem 1.2rem; display: grid; gap: 1.4rem; align-items: start; }
.rec-cuerpo.dos { grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr); }
.rec-cuerpo.dos .que { flex-basis: 11rem; }
.rec-cuerpo .kds { margin: 0; }
.rec-pie { flex: none; border-top: 1px solid var(--line); padding: .8rem 1.2rem; }
.rec-prueba { margin: 0 0 .8rem; font-size: .92rem; line-height: 1.45; }
.rec-clases { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
.rec-clases li { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .8rem; padding: .65rem 0; border-bottom: 1px solid var(--line); }
.rec-clases .que { flex: 1 1 15rem; min-width: 0; }
.rec-clases .que small { display: block; color: var(--muted); font-size: var(--t-xs); margin-top: .1rem; }
.rec-clases .acc { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; }
.rec-lado { display: grid; gap: 1.1rem; }
.rec-ej h3 { margin: 0 0 .4rem; font-size: .92rem; }
.rec-ej ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .35rem; }
.rec-cert { display: flex; flex-wrap: wrap; align-items: center; gap: .7rem; }
.rec-cert p { margin: 0; flex: 1 1 16rem; font-size: .9rem; color: var(--muted); }
@media (max-width: 640px) {
  .rec-fila { display: grid; grid-template-columns: 6.6rem 1fr auto; gap: .3rem .8rem; align-items: center; }
  .rec-fila .foto { width: 6.6rem; height: 6.6rem; grid-row: 1 / span 2; }
  .rec-fila .grow { align-self: end; }
  .rec-fila .medallas, .rec-fila .badge { grid-column: 2; grid-row: 2; justify-self: start; align-self: start; }
  .rec-fila .flecha { grid-column: 3; grid-row: 1 / span 2; }
  .rec-clases .acc { flex: 1 0 100%; padding-left: 2.9rem; }
  dialog.rec-modal { width: 100vw; max-width: 100vw; max-height: 94dvh; margin: auto 0 0; border-radius: var(--r3) var(--r3) 0 0; }
  .rec-cab { gap: .8rem; padding: .9rem 3.4rem .9rem .9rem; }
  .rec-cab img { width: 5.4rem; height: 5.4rem; }
  .rec-cab h2 { font-size: 1.1rem; }
  .rec-cab p { font-size: .87rem; }
  .rec-cuerpo { padding: .9rem; }
  .rec-cert p { flex-basis: 8rem; }
  .rec-pie { padding: .7rem .9rem calc(.7rem + env(safe-area-inset-bottom)); }
  .rec-clases .que { flex-basis: 12rem; }
}
@media (min-width: 861px) and (max-width: 1200px) { .rec-cuerpo.dos .acc { flex: 1 0 100%; padding-left: 2.9rem; } }
@media (max-width: 860px) { .rec-cuerpo.dos { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { dialog.rec-modal[open] { animation: none; } }
`;

export default component$(() => {
  useStyles$(CSS);
  const session = useContext(SessionContext);
  const st = useStore<St>({
    filas: null, error: "", sinPase: false, cursos: {}, ejemplos: {}, reclamos: {}, laminas: {}, certs: [], ocupado: "", reclamando: "", ultima: null,
  });
  const tema = useSignal("");
  const abierto = useSignal("");
  const dlg = useSignal<HTMLDialogElement>();

  /** Detalle de un curso donde ya está: clases con su avance, ejemplos y, si lo terminó, su reclamo. */
  const detalle = $(async (f: Fila) => {
    try {
      const c = await api.course(f.g.slug);
      const ls = publicadas(c);
      if (c.examples_total) {
        const ejs = await api.examples(f.g.slug).catch(() => [] as ExampleSummary[]);
        st.ejemplos = { ...st.ejemplos, [f.r.id]: ejs.filter((e) => e.published !== false) };
      }
      if (!f.r.lectura && ls.length > 0 && ls.every(hecha)) {
        const mia = (await api.questions(f.r.ultima).catch(() => [])).filter((q) => q.user_id === session.me?.id && esReclamo(q.body_md)).pop();
        if (mia) st.reclamos = { ...st.reclamos, [f.r.id]: mia };
      }
      st.cursos = { ...st.cursos, [f.r.id]: c };
    } catch (e) {
      if (!requireLogin(e)) toast(session, `${f.nombre}: ${errMsg(e)}`, "bad");
    }
  });

  const load = $(async () => {
    st.error = "";
    try {
      const [pase, certs] = await Promise.all([api.pase(), api.misCertificados().catch(() => [] as Certificate[])]);
      const grupos = new Map(pase.cursos.flatMap((c) => c.grupos.map((g) => [g.id, { nombre: c.nombre, g }] as const)));
      st.certs = certs.filter((c) => c.estado === "valido");
      const filas = RECORRIDO.flatMap((r) => {
        const x = grupos.get(r.id);
        return x ? [{ r, ...x }] : [];
      });
      await porTandas(filas.filter((f) => f.g.inscrito), 4, detalle);
      st.filas = filas;
    } catch (e) {
      if (requireLogin(e)) return;
      if (e instanceof ApiError && e.status === 403) st.sinPase = true;
      else st.error = errMsg(e);
    }
  });

  // Al abrir un curso (o al entrar en él) se mira qué clases traen láminas.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    const id = track(() => abierto.value);
    const faltan = publicadas(track(() => st.cursos[id])).filter((l) => st.laminas[l.id] === undefined);
    if (faltan.length === 0) return;
    const hay = await porTandas(faltan, 4, async (l) => [l.id, ((await api.liveEscenas(l.id).catch(() => null)) ?? []).length > 0] as const);
    st.laminas = { ...st.laminas, ...Object.fromEntries(hay) };
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    if (!track(() => session.loaded)) return;
    session.help = "pase";
    if (session.me) st.ultima = loadLast(session.me.id);
    abierto.value = decodeURIComponent(location.hash.slice(1));
    await load();
  });

  // El curso abierto se ve en un modal: showModal da el foco, Escape y el fondo.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    const d = track(() => dlg.value);
    const id = track(() => abierto.value);
    if (!d || !id || !st.filas?.some((f) => f.r.id === id)) return;
    if (!d.open) d.showModal();
    // Queda en la dirección: al volver de una clase, el curso se abre otra vez.
    history.replaceState(history.state, "", `#${id}`);
  });

  const cerrado = $(() => {
    abierto.value = "";
    st.reclamando = "";
    history.replaceState(history.state, "", location.pathname);
  });

  const empezar = $(async (f: Fila) => {
    st.ocupado = f.r.id;
    try {
      await api.paseUnirme(f.r.id);
      await load();
      api.me().then((m) => (session.me = m)).catch(() => {});
    } catch (e) {
      if (!requireLogin(e)) toast(session, errMsg(e), "bad");
    } finally {
      st.ocupado = "";
    }
  });

  const reclamar = $(async (f: Fila) => {
    st.ocupado = f.r.id;
    try {
      if (!(await api.misDatosCert()).completo) {
        toast(session, "Guarda primero tu nombre y tu correo.", "bad");
        return;
      }
      await api.ask(f.r.ultima, { body_md: textoReclamo(f.nombre, publicadas(st.cursos[f.r.id]).length) });
      await detalle(f);
      st.reclamando = "";
      toast(session, "Reclamo enviado. Tu instructor ya lo puede ver.");
    } catch (e) {
      if (!requireLogin(e)) toast(session, errMsg(e), "bad");
    } finally {
      st.ocupado = "";
    }
  });

  if (st.sinPase) return <Empty icon="lock" title="Esta página es para quien tiene pase libre" text="Si te invitaron, abre el enlace que te enviaron. Tus cursos están en Mis cursos." />;
  if (st.error) return <ErrorState message={st.error} retry$={load} />;
  if (!st.filas) return <Loading lines={8} />;

  const medallaClase = (id: string, l: LessonSummary) => hecha(l) || st.certs.some((c) => c.course_id === id && c.ambito === "clase" && c.lesson_id === l.id);
  const certDe = (id: string) => st.certs.find((c) => c.course_id === id && c.ambito !== "clase");
  const filas = st.filas;
  const visibles = filas.filter((f) => !tema.value || f.r.tema === tema.value);
  const ganadas = filas.reduce((s, f) => s + publicadas(st.cursos[f.r.id]).filter((l) => medallaClase(f.r.id, l)).length, 0);
  const listos = filas.filter((f) => {
    const ls = publicadas(st.cursos[f.r.id]);
    return !f.r.lectura && ls.length > 0 && ls.every(hecha) && !certDe(f.r.id) && !st.reclamos[f.r.id];
  });
  const nombre = session.me?.name.split(" ")[0] ?? "";
  const primero = filas[0];

  /** Lo que comparten la fila y el modal de un curso. */
  const datos = (f: Fila) => {
    const { r, g } = f;
    const c = st.cursos[r.id];
    const ls = publicadas(c);
    const total = ls.length || g.sesiones.length;
    const n = ls.filter((l) => medallaClase(r.id, l)).length;
    const completo = !r.lectura && ls.length > 0 && ls.every(hecha);
    const cert = certDe(r.id);
    const sigue = ls.findIndex((l) => !medallaClase(r.id, l));
    const estado = (i: number): EstadoHab => (ls[i] && medallaClase(r.id, ls[i]) ? "ganada" : i === sigue ? "camino" : "pendiente");
    const medallas = r.lectura ? (
      <span class="badge">Para leer y ver</span>
    ) : (
      <span class="medallas" role="img" aria-label={`${n} de ${plural(total, "medalla", "medallas")}`}>
        {Array.from({ length: total }, (_, i) => <Hex key={`${i}-${estado(i)}`} estado={estado(i)} n={i + 1} size="1.75rem" />)}
        {(cert || completo) && <Hex key={cert ? "cert" : "listo"} estado={cert ? "ganada" : "camino"} cert size="1.75rem" />}
      </span>
    );
    return { c, ls, n, completo, cert, sigue, estado, medallas };
  };

  const fila = (f: Fila) => (
    <div key={f.r.id} id={f.r.id}>
      <button type="button" class="rec-fila" aria-haspopup="dialog" onClick$={() => (abierto.value = f.r.id)}>
        {imagenDe(f.r.id) && <img class="foto" src={imagenDe(f.r.id)} alt="" width={480} height={320} loading="lazy" decoding="async" />}
        <span class="grow">
          <div class="t">{f.nombre}</div>
          <div class="d">{f.r.para}</div>
        </span>
        {datos(f).medallas}
        <Icon name="chevronRight" class="flecha" />
      </button>
    </div>
  );

  const modal = (f: Fila) => {
    const { r, g } = f;
    const { c, ls, completo, cert, sigue, estado, medallas } = datos(f);
    const reclamo = st.reclamos[r.id];
    const ejs = st.ejemplos[r.id] ?? [];
    const reclamando = st.reclamando === r.id && !reclamo && completo;
    const faltan = ls.filter((l) => !hecha(l)).length;
    const lado = !reclamando && (r.deepseek || ejs.length > 0);
    return (
      <>
        <header class="rec-cab">
          {imagenDe(r.id) && <img src={imagenDe(r.id)} alt="" width={480} height={320} decoding="async" />}
          <div class="grow">
            <h2 id="rec-modal-t" tabIndex={-1} autoFocus>{f.nombre}</h2>
            <p>{r.para}</p>
            <div class="medallas">{medallas}</div>
          </div>
          <button type="button" class="btn ghost sm rec-x" aria-label="Cerrar" onClick$={() => dlg.value?.close()}><Icon name="x" size={16} /></button>
        </header>
        <div class={`rec-cuerpo ${lado ? "dos" : ""}`} key={`${r.id}-${reclamando}`}>
          {reclamando ? (
            <DatosCertificado />
          ) : (
            <div>
              <p class="rec-prueba"><b>Para probar:</b> {r.prueba}</p>
              <ol class="rec-clases">
                {c
                  ? ls.map((l, i) => {
                      const grab = g.sesiones.find((s) => s.id === l.id)?.grabacion;
                      return (
                        <li key={`${l.id}-${l.steps_done}`}>
                          {!r.lectura && <Hex estado={estado(i)} n={i + 1} size="2.1rem" />}
                          <span class="que">
                            {limpiarClase(l.title)}
                            {l.steps > 0 && <small>{medallaClase(r.id, l) ? "Medalla ganada" : `${l.steps_done} de ${plural(l.steps, "paso", "pasos")}`}</small>}
                          </span>
                          <span class="acc">
                            <Link class={`btn sm ${i === sigue ? "" : "ghost"}`} href={`/lessons/${l.id}/`}><Icon name="book" size={14} /> Abrir clase</Link>
                            {st.laminas[l.id] && <Link class="btn ghost sm" href={`/pase/laminas/?clase=${encodeURIComponent(l.id)}`}><Icon name="slides" size={14} /> Láminas</Link>}
                            {grab && <a class="btn ghost sm" href={grab.url} target="_blank" rel="noopener noreferrer"><Icon name="video" size={14} /> Grabación</a>}
                            {grab?.passcode && <Copy text={grab.passcode} />}
                          </span>
                        </li>
                      );
                    })
                  : g.sesiones.map((s, i) => (
                      <li key={i}>
                        {!r.lectura && <Hex estado="pendiente" n={i + 1} size="2.1rem" />}
                        <span class="que">{limpiarClase(s.titulo)}{s.tiene_grabacion && <small>Con grabación</small>}</span>
                      </li>
                    ))}
              </ol>
            </div>
          )}
          {lado && (
            <div class="rec-lado">
              {r.deepseek && <ClaveDeepseek donde={r.deepseek.donde} env={r.deepseek.env} />}
              {ejs.length > 0 && (
                <div class="rec-ej">
                  <h3>Ejemplos para probar</h3>
                  <ul>
                    {ejs.map((e) => <li key={e.id}><Link class="chip" href={`/examples/${e.id}/`}>{e.title}</Link></li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
        {!c ? (
          <footer class="rec-pie rec-cert">
            <p>Es gratis con tu pase. Se agrega a Mis cursos.</p>
            <button type="button" class="btn" disabled={st.ocupado !== ""} onClick$={() => empezar(f)}>
              <Icon name={st.ocupado === r.id ? "loader" : "play"} size={14} /> Empezar este curso
            </button>
          </footer>
        ) : !r.lectura ? (
          <footer class="rec-pie rec-cert" data-testid={`cert-${r.id}`}>
            {cert ? (
              <>
                <p>Ya tienes el certificado de este curso.</p>
                {cert.url_pdf && <a class="btn" href={cert.url_pdf} target="_blank" rel="noopener"><Icon name="award" size={14} /> Ver certificado</a>}
              </>
            ) : reclamo ? (
              <>
                <p>{reclamo.resolved ? "Tu instructor revisó el reclamo. Mira su respuesta en la última clase." : "Reclamo enviado. Cuando tu instructor lo emita, el certificado aparece aquí."}</p>
                <span class="badge gold"><Icon name="clock" size={12} /> {reclamo.resolved ? "Revisado" : "En revisión"}</span>
                {reclamo.resolved && <Link class="btn ghost sm" href={`/lessons/${r.ultima}/?tab=preguntas`}>Ver respuesta</Link>}
              </>
            ) : reclamando ? (
              <>
                <p>Revisa tu nombre: así sale en el certificado.</p>
                <button type="button" class="btn ghost" onClick$={() => (st.reclamando = "")}>Cancelar</button>
                <button type="button" class="btn" disabled={st.ocupado !== ""} onClick$={() => reclamar(f)}>
                  <Icon name={st.ocupado === r.id ? "loader" : "send"} size={14} /> Enviar reclamo
                </button>
              </>
            ) : (
              <>
                <p>{completo ? "Completaste todas las clases." : `Te ${faltan === 1 ? "falta" : "faltan"} ${plural(faltan, "clase", "clases")} para el certificado.`}</p>
                <button type="button" class="btn" disabled={!completo || st.ocupado !== ""} onClick$={() => (st.reclamando = r.id)}>
                  <Icon name="award" size={14} /> Reclamar certificado
                </button>
              </>
            )}
          </footer>
        ) : null}
        {/* El modal tapa los avisos del armazón: aquí se repiten encima. */}
        <div class="toasts" aria-live="polite">
          {session.toasts.map((t) => (
            <div key={t.id} class={`toast ${t.kind}`}>
              <Icon name={t.kind === "ok" ? "checkCircle" : t.kind === "bad" ? "alert" : "info"} size={17} />
              <span>{t.text}</span>
            </div>
          ))}
        </div>
      </>
    );
  };
  const elegido = filas.find((f) => f.r.id === abierto.value);

  return (
    <>
      <div class="head">
        <div class="grow">
          <h1>{nombre ? `${nombre}, este es tu recorrido` : "Tu recorrido"}</h1>
          <p>
            {filas.length} cursos para leer y probar a tu ritmo; {filas.filter((f) => !f.r.lectura).length} dan certificado.{" "}
            {ganadas > 0 ? `Llevas ${plural(ganadas, "medalla", "medallas")}.` : "Todavía no tienes medallas: la primera sale al terminar una clase."}
          </p>
        </div>
        <Link class="btn ghost sm" href="/pase/">Todos los cursos</Link>
      </div>

      <CarruselRecorrido
        cuantos={Object.fromEntries(TEMAS.map((t) => [t.id, filas.filter((f) => f.r.tema === t.id).length]))}
        onTema$={(t) => {
          tema.value = t;
          setTimeout(() => document.getElementById("temas")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
        }}
      />

      <ol class="rec-como">
        <li><span><b>Abre una clase.</b> Lee, mira la grabación o pasa las láminas.</span></li>
        <li><span><b>Marca cada paso que hagas.</b> Con todos, ganas la medalla de esa clase.</span></li>
        <li><span><b>Junta las medallas del curso</b> y reclama tu certificado.</span></li>
      </ol>

      {listos.length > 0 ? (
        <div class="card rec-sigue">
          <Hex estado="ganada" cert />
          <span class="grow">
            <b>{plural(listos.length, "certificado listo para reclamar", "certificados listos para reclamar")}</b>
            <div class="sm muted">{listos.map((f) => f.nombre).join(", ")}</div>
          </span>
          <button type="button" class="btn" onClick$={() => { tema.value = ""; abierto.value = listos[0].r.id; st.reclamando = listos[0].r.id; }}>
            <Icon name="award" size={14} /> Reclamar certificado
          </button>
        </div>
      ) : st.ultima ? (
        <div class="card rec-sigue">
          <span class="grow">
            <div class="sm muted">Continúa donde quedaste</div>
            <b>{limpiarClase(st.ultima.title)}</b>
          </span>
          <Link class="btn" href={`/lessons/${st.ultima.lesson}/`}><Icon name="play" size={14} /> Continuar</Link>
        </div>
      ) : primero && !primero.g.inscrito ? (
        <div class="card rec-sigue">
          <span class="grow">
            <div class="sm muted">Para empezar</div>
            <b>{primero.nombre}</b>
            <div class="sm muted">{primero.r.para}</div>
          </span>
          <button type="button" class="btn" disabled={st.ocupado !== ""} onClick$={async () => { abierto.value = primero.r.id; await empezar(primero); }}>
            <Icon name={st.ocupado === primero.r.id ? "loader" : "play"} size={14} /> Empezar este curso
          </button>
        </div>
      ) : null}

      <div class="rec-temas" id="temas" role="group" aria-label="Filtrar por tema">
        <button type="button" class={`chip ${tema.value === "" ? "on" : ""}`} aria-pressed={tema.value === ""} onClick$={() => (tema.value = "")}>Todos</button>
        {TEMAS.map((t) => (
          <button key={t.id} type="button" class={`chip ${tema.value === t.id ? "on" : ""}`} aria-pressed={tema.value === t.id} onClick$={() => (tema.value = t.id)}>{t.label}</button>
        ))}
      </div>
      <div class="list">{visibles.map(fila)}</div>

      <dialog
        ref={dlg}
        class="rec-modal"
        aria-labelledby="rec-modal-t"
        data-testid="modal-curso"
        onClose$={cerrado}
        onClick$={(e, el) => {
          if (e.target === el) el.close();
        }}
      >
        {elegido && modal(elegido)}
      </dialog>
    </>
  );
});

export const head: DocumentHead = { title: "Tu recorrido" };
