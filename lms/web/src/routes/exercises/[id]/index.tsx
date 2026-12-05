import { component$, noSerialize, useContext, useSignal, useStore, useStyles$, useVisibleTask$, $, type NoSerialize } from "@builder.io/qwik";
import { Link, useLocation, type DocumentHead, type StaticGenerateHandler } from "@builder.io/qwik-city";
import { api, errMsg, fmtDate, rel, requireLogin, type EjercicioDetalle, type Intento } from "~/lib/api";
import { SessionContext, isStaff, toast } from "~/lib/session";
import { getParam, pathId, setParams, setTitle } from "~/lib/url";
import { fmtPts, intentosQuedan, palabras, TIPO_EJ, validarFoto } from "~/lib/ejercicios";
import { sinMovimiento } from "~/lib/movimiento";
import { Icon } from "~/components/icon";
import { Crumbs, Empty, ErrorState, Loading, Tabs } from "~/components/ui";
import { Prose } from "~/components/prose";
import { ComoSeCalifica, IntentoDesglose } from "~/components/ejercicios";
import { MascotaArpa, type EstadoMascota } from "~/components/mascota-arpa";
import CSS from "./ejercicio.css?inline";

const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** El comentario del instructor: solo existe si alguien revisó el intento a mano (nada automático cuenta). */
const comentarioDe = (i: Intento) => (i.reviewed_by || i.reviewed_at ? i.feedback_md ?? "" : "");
const quien = (i: Intento) => i.user_name || i.user_email || i.user_id || "Alumno";

interface Estado {
  ex: EjercicioDetalle | null;
  hist: Intento[];
  todos: Intento[] | null;
  error: string;
  enviando: boolean;
  formError: string;
  resultado: Intento | null;
  foto: NoSerialize<File> | undefined;
  fotoUrl: string;
  fotoError: string;
  arrastra: boolean;
}

export default component$(() => {
  useStyles$(CSS);
  const loc = useLocation();
  const session = useContext(SessionContext);
  const st = useStore<Estado>({ ex: null, hist: [], todos: null, error: "", enviando: false, formError: "", resultado: null, foto: undefined, fotoUrl: "", fotoError: "", arrastra: false });
  // Respuestas del alumno: textos (short/open) y opciones marcadas (single/multiple).
  const resp = useStore<Record<string, string>>({});
  const sel = useStore<Record<string, number[]>>({});
  const vista = useSignal("alumno");
  const filtro = useSignal("todos");
  const busca = useSignal("");
  const abierto = useStore<Record<string, boolean>>({});
  const rev = useStore<Record<string, { score: string; feedback: string; guardando: boolean }>>({});

  const cargarTodos = $(async () => {
    try {
      st.todos = await api.intentos(pathId("exercises"));
    } catch (e) {
      if (!requireLogin(e)) {
        st.todos = [];
        toast(session, errMsg(e), "bad");
      }
    }
  });

  const load = $(async () => {
    st.error = "";
    const id = pathId("exercises");
    try {
      const ex = await api.ejercicio(id);
      st.ex = ex;
      setTitle(ex.title);
      // El staff ve aquí solo sus propios intentos; los de todos están en la vista del instructor.
      st.hist = await api.intentos(id, isStaff(session.me) ? session.me?.id : undefined).catch(() => [] as Intento[]);
      if (vista.value === "staff") await cargarTodos();
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => loc.url.pathname);
    track(() => session.loaded);
    session.help = "tarea";
    if (!session.loaded) return;
    vista.value = getParam("vista") === "staff" && isStaff(session.me) ? "staff" : "alumno";
    await load();
  });

  const ponerFoto = $((f: File | null | undefined) => {
    if (!f) return;
    const err = validarFoto(f);
    if (err) {
      st.fotoError = err;
      return;
    }
    st.fotoError = "";
    st.formError = "";
    if (st.fotoUrl) URL.revokeObjectURL(st.fotoUrl);
    st.foto = noSerialize(f);
    st.fotoUrl = URL.createObjectURL(f);
  });

  const quitarFoto = $(() => {
    if (st.fotoUrl) URL.revokeObjectURL(st.fotoUrl);
    st.foto = undefined;
    st.fotoUrl = "";
    st.fotoError = "";
  });

  // Ctrl/Cmd+V con una imagen en el portapapeles: es la forma más rápida de subir una captura.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    const alPegar = (ev: ClipboardEvent) => {
      const img = Array.from(ev.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!img || !st.ex || st.ex.evidence.photo === "none" || st.resultado || vista.value === "staff") return;
      ev.preventDefault();
      ponerFoto(img);
    };
    document.addEventListener("paste", alPegar);
    cleanup(() => {
      document.removeEventListener("paste", alPegar);
      if (st.fotoUrl) URL.revokeObjectURL(st.fotoUrl);
    });
  });

  const elegirVista = $(async (id: string) => {
    vista.value = id;
    setParams({ vista: id === "staff" ? "staff" : "" });
    if (id === "staff" && st.todos === null) await cargarTodos();
  });

  const marcar = $((qid: string, i: number, multiple: boolean) => {
    if (!multiple) {
      sel[qid] = [i];
      return;
    }
    const act = sel[qid] ?? [];
    sel[qid] = act.includes(i) ? act.filter((x) => x !== i) : [...act, i].sort((a, b) => a - b);
  });

  const enviar = $(async () => {
    const ex = st.ex;
    if (!ex || st.enviando) return;
    st.formError = "";
    const answers: Record<string, unknown> = {};
    for (const q of ex.questions) {
      if (q.type === "single" || q.type === "multiple") {
        if (sel[q.id]?.length) answers[q.id] = sel[q.id];
      } else if ((resp[q.id] ?? "").trim()) {
        answers[q.id] = resp[q.id].trim();
      }
    }
    if (ex.evidence.photo === "required" && !st.foto) {
      st.formError = "Falta la captura del sistema: este ejercicio la pide para calificarse.";
      return;
    }
    if (Object.keys(answers).length === 0 && !st.foto) {
      st.formError = "Contesta al menos una pregunta antes de enviar.";
      return;
    }
    st.enviando = true;
    try {
      const r = await api.enviarIntento(ex.id, answers, st.foto);
      st.resultado = r;
      quitarFoto();
      // Refresca el historial y los intentos usados sin perder lo escrito.
      const [ex2, hist] = await Promise.all([api.ejercicio(ex.id).catch(() => ex), api.intentos(ex.id, isStaff(session.me) ? session.me?.id : undefined).catch(() => st.hist)]);
      st.ex = ex2;
      st.hist = hist;
      if (st.todos !== null) st.todos = null;
      setTimeout(() => {
        const el = document.getElementById("ej-resultado");
        el?.scrollIntoView({ behavior: sinMovimiento() ? "auto" : "smooth", block: "start" });
        el?.focus({ preventScroll: true });
      }, 80);
    } catch (e) {
      if (!requireLogin(e)) st.formError = errMsg(e);
    } finally {
      st.enviando = false;
    }
  });

  const otraVez = $(() => {
    st.resultado = null;
    st.formError = "";
    setTimeout(() => document.getElementById("ej-form")?.scrollIntoView({ behavior: sinMovimiento() ? "auto" : "smooth", block: "start" }), 60);
  });

  const guardarRevision = $(async (it: Intento) => {
    const r = rev[it.id] ?? { score: String(it.score), feedback: comentarioDe(it), guardando: false };
    const nota = parseFloat(r.score.replace(",", "."));
    if (!isFinite(nota) || nota < 0 || nota > it.max_score) {
      toast(session, `El puntaje debe estar entre 0 y ${fmtPts(it.max_score)}.`, "bad");
      return;
    }
    rev[it.id] = { ...r, guardando: true };
    try {
      const nuevo = await api.revisarIntento(it.id, nota, r.feedback);
      st.todos = (st.todos ?? []).map((x) => (x.id === it.id ? { ...x, ...nuevo, ocr_text: nuevo.ocr_text ?? x.ocr_text, user_name: nuevo.user_name ?? x.user_name, user_email: nuevo.user_email ?? x.user_email, user_id: nuevo.user_id ?? x.user_id, has_photo: nuevo.has_photo || x.has_photo, status: "calificado" } : x));
      rev[it.id] = { score: String(nuevo.score), feedback: nuevo.feedback_md ?? r.feedback, guardando: false };
      toast(session, "Puntaje guardado");
    } catch (e) {
      rev[it.id] = { ...r, guardando: false };
      if (!requireLogin(e)) toast(session, errMsg(e), "bad");
    }
  });

  if (st.error) return <ErrorState message={st.error} retry$={load} />;
  const ex = st.ex;
  if (!ex) return <Loading lines={6} />;

  const staff = isStaff(session.me);
  const quedan = intentosQuedan({ attempts: ex.attempts, attempts_used: Math.max(ex.attempts_used, st.hist.length), attempts_left: ex.attempts_left });
  const agotado = quedan === 0;
  const vencido = ex.closed || (!!ex.due_at && Date.parse(ex.due_at) < Date.now());
  const cerrado = vencido && !staff;
  const mejor = st.hist.reduce<number | null>((m, i) => (m === null || i.score > m ? i.score : m), ex.best_score);
  const hayPendiente = ex.pending || st.hist.some((i) => i.status === "pendiente_revision");
  const pideFoto = ex.evidence.photo !== "none";
  const res = st.resultado;
  const resQuedan = res && typeof res.attempts_left === "number" ? res.attempts_left : quedan;
  const provisionales = res ? res.detail.filter((c) => c.pendiente).reduce((t, c) => t + c.points, 0) : 0;
  const pct = res && res.max_score > 0 ? Math.min(100, Math.round((res.score / res.max_score) * 100)) : 0;
  // Mime reacciona a la nota: lee la captura pendiente, celebra 80 % o más, se enorgullece desde 50 % y anima por debajo.
  const mime: EstadoMascota = !res ? "reposo" : res.status === "pendiente_revision" ? "leyendo" : pct >= 80 ? "celebrando" : pct >= 50 ? "orgullosa" : "animando";

  // Pasos visibles: simulador (si hay), preguntas, captura (si se pide).
  let n = 0;
  const paso = (txt: string) => (
    <h2 class="ej-paso"><span class="n" aria-hidden="true">{++n}</span> {txt}</h2>
  );

  const filas = (st.todos ?? [])
    .filter((i) => (filtro.value === "revisar" ? i.status === "pendiente_revision" : true))
    .filter((i) => !busca.value.trim() || quien(i).toLowerCase().includes(busca.value.trim().toLowerCase()));
  const porRevisar = (st.todos ?? []).filter((i) => i.status === "pendiente_revision").length;
  const alumnos = new Set((st.todos ?? []).map((i) => i.user_id || quien(i))).size;

  return (
    <>
      <Crumbs items={[{ href: "/courses/", label: "Mis cursos" }, ...(ex.course_id ? [{ href: `/courses/${ex.course_slug || ex.course_id}/`, label: ex.course_title || "Curso" }] : []), { label: ex.title }]} />
      <div class="head">
        <span class="lead-ico gold" style="width:46px;height:46px"><Icon name={ex.kind === "quiz" ? "target" : "terminal"} size={22} /></span>
        <div class="grow">
          <h1>{ex.title}</h1>
          <div class="row sm muted" style="margin-top:.35rem;gap:.8rem">
            <span class="badge accent">{TIPO_EJ[ex.kind]}</span>
            <span><Icon name="award" size={13} /> {fmtPts(ex.points)} puntos</span>
            {ex.due_at && (
              <span title={fmtDate(ex.due_at)}><Icon name="calendar" size={13} /> {vencido ? "Venció" : "Entrega"} {rel(ex.due_at)} · {fmtDate(ex.due_at)}</span>
            )}
            {ex.lesson_id && <Link href={`/lessons/${ex.lesson_id}/`}><Icon name="book" size={13} /> {ex.lesson_title || ex.lesson_id}</Link>}
          </div>
        </div>
        {mejor !== null && (
          <div class="fact" style="text-align:center;min-width:6rem">
            <div class="k">Tu mejor nota{hayPendiente ? " (provisional)" : ""}</div>
            <div class="v" style="font-size:1.3rem">{fmtPts(mejor)}<span class="sm muted">/{fmtPts(ex.points)}</span></div>
          </div>
        )}
      </div>

      {staff && (
        <Tabs
          active={vista.value}
          onSelect$={elegirVista}
          tabs={[
            { id: "alumno", label: "Resolver", icon: "target" },
            { id: "staff", label: "Intentos del grupo", icon: "users", count: st.todos?.filter((i) => i.status === "pendiente_revision").length ?? 0 },
          ]}
        />
      )}

      {vista.value === "staff" && staff ? (
        <section aria-label="Intentos de los alumnos" data-testid="ej-staff">
          {st.todos === null ? (
            <Loading lines={4} />
          ) : st.todos.length === 0 ? (
            <Empty icon="users" title="Nadie ha intentado este ejercicio" text="Cuando un alumno envíe su intento, aparecerá aquí con su captura y su desglose." />
          ) : (
            <>
              <p class="sm muted" style="margin:0 0 .7rem">
                {st.todos.length} {st.todos.length === 1 ? "intento" : "intentos"} de {alumnos} {alumnos === 1 ? "alumno" : "alumnos"}
                {porRevisar > 0 ? ` · ${porRevisar} por revisar` : ""}.
              </p>
              <div class="ej-filtros">
                <button type="button" class={`chip ${filtro.value === "todos" ? "on" : ""}`} aria-pressed={filtro.value === "todos"} onClick$={() => (filtro.value = "todos")}>Todos</button>
                <button type="button" class={`chip ${filtro.value === "revisar" ? "on" : ""}`} aria-pressed={filtro.value === "revisar"} onClick$={() => (filtro.value = "revisar")}>Por revisar ({porRevisar})</button>
                <label for="ej-busca" class="ej-sr">Buscar alumno</label>
                <input id="ej-busca" type="search" placeholder="Buscar alumno…" value={busca.value} onInput$={(_, el) => (busca.value = el.value)} />
              </div>
              {filas.length === 0 ? (
                <Empty icon="check" title="Nada con ese filtro" text="Prueba con otra búsqueda o muestra todos los intentos." />
              ) : (
                <div class="ej-tabla">
                  <table class="t">
                    <thead>
                      <tr>
                        <th scope="col">Alumno</th>
                        <th scope="col">Enviado</th>
                        <th scope="col">Puntaje</th>
                        <th scope="col">Estado</th>
                        <th scope="col">Captura</th>
                        <th scope="col"><span class="ej-sr">Acciones</span></th>
                      </tr>
                    </thead>
                      {filas.map((i) => {
                        const r = rev[i.id] ?? { score: String(i.score), feedback: comentarioDe(i), guardando: false };
                        const abre = !!abierto[i.id];
                        return (
                          <tbody key={i.id}>
                            <tr>
                              <td><b>{quien(i)}</b>{i.user_email && i.user_name && <div class="xs muted">{i.user_email}</div>}</td>
                              <td title={fmtDate(i.created_at)}>{rel(i.created_at)}</td>
                              <td style="font-variant-numeric:tabular-nums"><b>{fmtPts(i.score)}</b><span class="muted">/{fmtPts(i.max_score)}</span></td>
                              <td>
                                {i.status === "pendiente_revision" ? <span class="badge warn"><Icon name="clock" size={12} /> Por revisar</span> : <span class="badge ok"><Icon name="checkCircle" size={12} /> Calificado{i.reviewed_by ? " a mano" : ""}</span>}
                              </td>
                              <td>
                                {i.has_photo ? (
                                  <a href={api.fotoUrl(i.id)} target="_blank" rel="noopener" aria-label={`Abrir la captura de ${quien(i)}`}>
                                    <img class="ej-mini" src={api.fotoUrl(i.id)} loading="lazy" alt={`Captura de ${quien(i)}`} width={67} height={50} />
                                  </a>
                                ) : (
                                  <span class="xs faint">Sin captura</span>
                                )}
                              </td>
                              <td>
                                <button type="button" class="btn ghost sm" aria-expanded={abre} aria-controls={`det-${i.id}`} onClick$={() => (abierto[i.id] = !abierto[i.id])}>
                                  <Icon name={abre ? "chevronDown" : "eye"} size={14} /> {abre ? "Cerrar" : "Revisar"}
                                </button>
                              </td>
                            </tr>
                            {abre && (
                              <tr class="ej-det" id={`det-${i.id}`}>
                                <td colSpan={6}>
                                  <div class={`ej-det-grid ${i.has_photo ? "con-foto" : ""}`}>
                                    <div>
                                      <IntentoDesglose intento={i} preguntas={ex.questions} staff />
                                      {i.ocr_text !== undefined && (
                                        <details class="ej-ocr">
                                          <summary>Texto leído de la captura (OCR)</summary>
                                          <pre>{i.ocr_text.trim() || "No se leyó texto en la imagen."}</pre>
                                        </details>
                                      )}
                                      <form class="ej-rev" preventdefault:submit onSubmit$={() => guardarRevision(i)}>
                                        <div class="ej-rev__campos">
                                          <div>
                                            <label for={`rs-${i.id}`}>Puntaje / {fmtPts(i.max_score)}</label>
                                            <input id={`rs-${i.id}`} type="number" inputMode="decimal" min="0" max={i.max_score} step="0.5" required value={r.score} onInput$={(_, el) => (rev[i.id] = { ...r, score: el.value })} />
                                          </div>
                                          <div>
                                            <label for={`rf-${i.id}`}>Comentario para el alumno</label>
                                            <textarea id={`rf-${i.id}`} style="min-height:4.5rem" value={r.feedback} onInput$={(_, el) => (rev[i.id] = { ...r, feedback: el.value })} />
                                          </div>
                                        </div>
                                        <div class="row">
                                          <button type="submit" class="btn sm" disabled={r.guardando}><Icon name="check" size={14} /> {r.guardando ? "Guardando…" : "Guardar puntaje"}</button>
                                          <span class="hint">Reemplaza el puntaje automático de este intento.</span>
                                        </div>
                                      </form>
                                    </div>
                                    {i.has_photo && (
                                      <a class="ej-foto-grande" href={api.fotoUrl(i.id)} target="_blank" rel="noopener" aria-label="Abrir la captura en otra pestaña">
                                        <img src={api.fotoUrl(i.id)} loading="lazy" alt={`Captura completa de ${quien(i)}`} width={352} height={220} />
                                      </a>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        );
                      })}
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <div class="split">
          <div style="min-width:0">
            {ex.description_html && <Prose html={ex.description_html} />}
            <ComoSeCalifica foto={pideFoto} intentos={ex.attempts} />

            {/* El resultado va en una región viva: el lector de pantalla lo anuncia al llegar. */}
            <div aria-live="polite" aria-atomic="false">
              {res && (
                <section id="ej-resultado" class="ej-res" tabIndex={-1} aria-labelledby="ej-res-t" data-testid="ej-resultado" style="margin-top:1.2rem">
                  <h2 id="ej-res-t" class="ej-sr">Resultado de tu intento</h2>
                  <div class="ej-res__top">
                    <MascotaArpa estado={mime} tamano={72} etiqueta="" class="ej-mime" />
                    <div class="ej-nota" data-testid="ej-puntaje">
                      {fmtPts(res.score)}<small> / {fmtPts(res.max_score)}</small>
                    </div>
                    <div class="grow" style="min-width:12rem">
                      <div class="row" style="margin-bottom:.4rem">
                        {res.status === "pendiente_revision" ? (
                          <span class="badge warn"><Icon name="clock" size={12} /> Pendiente de revisión</span>
                        ) : (
                          <span class="badge ok"><Icon name="checkCircle" size={12} /> Calificado</span>
                        )}
                        <span class="sm muted">{pct} %</span>
                      </div>
                      <div class={`ej-barra ${pct >= 80 ? "ok" : pct >= 50 ? "" : "warn"}`} role="img" aria-label={`${pct} por ciento del puntaje`}><i style={`width:${pct}%`} /></div>
                    </div>
                  </div>

                  {res.status === "pendiente_revision" && (
                    <div class="ej-pend" role="note">
                      <b>Una parte espera la revisión del instructor</b>
                      Tu nota ahora es {fmtPts(res.score)} de {fmtPts(res.max_score)}. {provisionales > 0 ? `${fmtPts(provisionales)} de esos puntos ${provisionales === 1 ? "es provisional" : "son provisionales"}` : "Una parte es provisional"}: el instructor revisa la captura y la nota puede subir. Vuelve más tarde; verás la nota final en tu historial y en Logros.
                    </div>
                  )}

                  <IntentoDesglose intento={res} preguntas={ex.questions} />

                  <div class="row" style="justify-content:space-between">
                    <span class="sm muted" data-testid="ej-quedan">
                      {resQuedan === null ? "Puedes intentarlo las veces que quieras; cuenta tu mejor nota." : resQuedan === 0 ? "Usaste todos tus intentos. Cuenta tu mejor nota." : resQuedan === 1 ? "Te queda 1 intento. Cuenta tu mejor nota." : `Te quedan ${resQuedan} intentos. Cuenta tu mejor nota.`}
                    </span>
                    {resQuedan !== 0 && (
                      <button type="button" class="btn" onClick$={otraVez}><Icon name="refresh" size={14} /> Intentar de nuevo</button>
                    )}
                  </div>
                </section>
              )}
            </div>

            {!res &&
              (cerrado ? (
                <div class="card" style="margin-top:1.2rem" data-testid="ej-cerrado">
                  <div class="row"><Icon name="clock" size={16} /><b>La entrega ya cerró</b></div>
                  <p class="sm muted" style="margin:.4rem 0 0">Venció el {fmtDate(ex.due_at)}. {mejor !== null ? `Tu mejor nota es ${fmtPts(mejor)} de ${fmtPts(ex.points)}.` : "No enviaste ningún intento."}</p>
                </div>
              ) : agotado ? (
                <div class="card" style="margin-top:1.2rem" data-testid="ej-agotado">
                  <div class="row"><Icon name="alert" size={16} /><b>Ya usaste tus {ex.attempts} {ex.attempts === 1 ? "intento" : "intentos"}</b></div>
                  <p class="sm muted" style="margin:.4rem 0 0">Tu mejor nota es {fmtPts(mejor)} de {fmtPts(ex.points)} y es la que cuenta. Abajo puedes repasar cada intento.</p>
                </div>
              ) : (
                <form id="ej-form" preventdefault:submit onSubmit$={enviar} noValidate data-testid="ej-form" aria-busy={st.enviando}>
                  {ex.simulator && (
                    <>
                      {paso("Abre el simulador")}
                      <div class="card ej-sim">
                        <div class="grow">
                          <b>{ex.simulator.name}</b>
                          <div class="sm muted">Se abre en otra pestaña. Haz la práctica allí y vuelve aquí con tu captura.</div>
                        </div>
                        <a class="btn" href={ex.simulator.url} target="_blank" rel="noopener noreferrer" data-testid="ej-simulador">
                          <Icon name="external" size={14} /> Abrir simulador
                        </a>
                      </div>
                    </>
                  )}

                  {ex.questions.length > 0 && (
                    <>
                      {paso(ex.kind === "quiz" ? "Contesta" : "Contesta las preguntas")}
                      {ex.questions.map((q, qi) => {
                        const largo = q.type === "single" || q.type === "multiple";
                        const texto = resp[q.id] ?? "";
                        const tipo = q.type === "single" ? "Elige una" : q.type === "multiple" ? "Marca todas las que apliquen" : q.type === "short" ? "Respuesta corta" : "Respuesta abierta";
                        return (
                          <fieldset key={q.id} class="ej-preg" data-testid={`preg-${q.id}`}>
                            <legend>
                              <span class="ej-preg__meta">Pregunta {qi + 1} de {ex.questions.length} · {tipo} · {fmtPts(q.points)} {q.points === 1 ? "punto" : "puntos"}</span>
                              {q.prompt}
                            </legend>
                            {largo ? (
                              <div class="ej-opciones">
                                {q.options.map((o, oi) => (
                                  <label key={oi} class="ej-op">
                                    <input
                                      type={q.type === "single" ? "radio" : "checkbox"}
                                      name={`q-${q.id}`}
                                      value={oi}
                                      checked={(sel[q.id] ?? []).includes(oi)}
                                      onChange$={() => marcar(q.id, oi, q.type === "multiple")}
                                    />
                                    <span>{o}</span>
                                  </label>
                                ))}
                              </div>
                            ) : q.type === "short" ? (
                              <>
                                <label for={`r-${q.id}`} class="ej-sr">Tu respuesta a la pregunta {qi + 1}</label>
                                <input id={`r-${q.id}`} type="text" autoComplete="off" maxLength={200} placeholder="Escribe tu respuesta" value={texto} onInput$={(_, el) => (resp[q.id] = el.value)} />
                              </>
                            ) : (
                              <>
                                <label for={`r-${q.id}`} class="ej-sr">Tu respuesta a la pregunta {qi + 1}</label>
                                {q.template.length > 0 && (
                                  <p class="sm muted" style="margin:0 0 .4rem" id={`t-${q.id}`}>Estructura tu respuesta con estas secciones: {q.template.map((t, k) => <code key={k} style="margin-right:.35rem">{t}</code>)}</p>
                                )}
                                <textarea id={`r-${q.id}`} placeholder="Explícalo con tus palabras" value={texto} onInput$={(_, el) => (resp[q.id] = el.value)} aria-describedby={`c-${q.id}`} />
                                <div class="ej-cuenta" id={`c-${q.id}`}>
                                  <span>Una respuesta clara y completa suma más.</span>
                                  <span>{palabras(texto)} {palabras(texto) === 1 ? "palabra" : "palabras"}</span>
                                </div>
                              </>
                            )}
                          </fieldset>
                        );
                      })}
                    </>
                  )}

                  {pideFoto && (
                    <>
                      {paso(ex.evidence.photo === "required" ? "Sube la captura del sistema" : "Sube la captura (opcional)")}
                      {ex.evidence.prompt && <p class="sm" style="margin:0 0 .6rem">{ex.evidence.prompt}{ex.evidence.points > 0 ? ` Vale ${fmtPts(ex.evidence.points)} puntos.` : ""}</p>}
                      <div
                        class={`ej-zona ${st.arrastra ? "arrastra" : ""} ${st.fotoError ? "error" : ""}`}
                        data-testid="ej-zona"
                        preventdefault:dragover
                        preventdefault:drop
                        onDragOver$={() => (st.arrastra = true)}
                        onDragLeave$={() => (st.arrastra = false)}
                        onDrop$={(ev) => {
                          st.arrastra = false;
                          ponerFoto((ev as DragEvent).dataTransfer?.files?.[0]);
                        }}
                      >
                        {st.foto ? (
                          <div class="ej-prev">
                            <img src={st.fotoUrl} alt="Vista previa de tu captura" width={640} height={400} />
                            <div class="sm"><b>{st.foto.name}</b> · {kb(st.foto.size)}</div>
                          </div>
                        ) : (
                          <>
                            <span class="ej-zona__ico" aria-hidden="true"><Icon name="clip" size={20} /></span>
                            <div>
                              <b>Arrastra tu captura aquí</b>
                              <div class="sm muted">o pégala con Ctrl + V (⌘ + V en Mac)</div>
                            </div>
                          </>
                        )}
                        <div class="row" style="justify-content:center">
                          <input
                            id="ej-foto"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            data-testid="ej-archivo"
                            onChange$={(_, el) => {
                              ponerFoto(el.files?.[0]);
                              el.value = "";
                            }}
                          />
                          <label for="ej-foto" class={`btn ${st.foto ? "ghost sm" : ""}`}><Icon name="plus" size={14} /> {st.foto ? "Cambiar captura" : "Elegir archivo"}</label>
                          {st.foto && <button type="button" class="btn ghost sm" onClick$={quitarFoto}><Icon name="trash" size={14} /> Quitar</button>}
                        </div>
                        <div class="hint" style="margin:0">JPEG, PNG o WebP · hasta 5 MB</div>
                        <div class="ej-sr" role="status">{st.foto ? `Captura lista: ${st.foto.name}` : ""}</div>
                      </div>
                      {st.fotoError && <div class="ej-error" role="alert"><Icon name="alert" size={15} /> {st.fotoError}</div>}
                      <div class="ej-aviso" data-testid="ej-aviso-datos">
                        <Icon name="shieldCheck" size={16} />
                        <span><b>Tapa datos personales antes de subir.</b> Oculta nombres, correos, teléfonos y claves de tu pantalla. La captura la ven solo tú y tu instructor.</span>
                      </div>
                    </>
                  )}

                  {st.formError && <div class="ej-error" role="alert" data-testid="ej-error"><Icon name="alert" size={15} /> {st.formError}</div>}

                  <div class="ej-enviar">
                    <button type="submit" class="btn" disabled={st.enviando} data-testid="ej-enviar">
                      <Icon name="send" size={14} /> {st.enviando ? "Calificando…" : "Enviar y calificar"}
                    </button>
                    <span class="hint" style="margin:0">
                      {quedan === null ? "Intentos sin límite; cuenta tu mejor nota." : `Intento ${Math.max(ex.attempts_used, st.hist.length) + 1} de ${ex.attempts}; cuenta tu mejor nota.`}
                    </span>
                  </div>
                </form>
              ))}

            <h2 class="ej-paso" style="margin-top:2rem">Mis intentos{st.hist.length > 0 && <span class="badge" style="margin-left:.3rem">{st.hist.length}</span>}</h2>
            {st.hist.length === 0 ? (
              <p class="sm muted" style="margin:0">Todavía no enviaste ningún intento.</p>
            ) : (
              <div class="ej-hist" data-testid="ej-historial">
                {st.hist.map((i, k) => (
                  <details key={i.id}>
                    <summary>
                      <b style="font-variant-numeric:tabular-nums">{fmtPts(i.score)}<span class="muted">/{fmtPts(i.max_score)}</span></b>
                      {i.status === "pendiente_revision" ? <span class="badge warn"><Icon name="clock" size={12} /> Pendiente</span> : <span class="badge ok">Calificado</span>}
                      {i.score === mejor && st.hist.length > 1 && <span class="badge gold"><Icon name="star" size={12} /> la que cuenta</span>}
                      <span class="grow sm muted" title={fmtDate(i.created_at)}>Intento {st.hist.length - k} · {rel(i.created_at)}</span>
                      <Icon name="chevronDown" size={15} class="chev" />
                    </summary>
                    <div class="cuerpo">
                      <IntentoDesglose intento={i} preguntas={ex.questions} />
                      {comentarioDe(i) && <div class="sm" style="white-space:pre-wrap;margin-top:.5rem;padding:.5rem .65rem;background:var(--s2);border-radius:6px"><b>Instructor:</b> {comentarioDe(i)}</div>}
                      {i.has_photo && <div style="margin-top:.5rem"><a class="sm" href={api.fotoUrl(i.id)} target="_blank" rel="noopener"><Icon name="external" size={13} /> Ver mi captura</a></div>}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>

          <aside class="card ej-avance" aria-label="Tu avance">
            <h2 class="ej-lat-t"><Icon name="award" size={15} /> Tu avance</h2>
            <dl>
              <div><dt>Mejor nota</dt><dd>{mejor === null ? "Aún sin nota" : `${fmtPts(mejor)} de ${fmtPts(ex.points)}`}</dd></div>
              <div>
                <dt>Intentos</dt>
                <dd>{ex.attempts > 0 ? `${Math.max(ex.attempts_used, st.hist.length)} de ${ex.attempts} usados` : `${Math.max(ex.attempts_used, st.hist.length)} (sin límite)`}</dd>
              </div>
              {hayPendiente && <div><dt>Revisión</dt><dd><span class="badge warn"><Icon name="clock" size={12} /> Pendiente del instructor</span></dd></div>}
              {ex.due_at && <div><dt>{vencido ? "Venció" : "Entrega"}</dt><dd title={fmtDate(ex.due_at)}>{fmtDate(ex.due_at)}</dd></div>}
            </dl>
            <p class="xs muted" style="margin:.2rem 0 0">La nota se califica al instante con reglas, plantilla y similitud de significado. Siempre cuenta tu mejor intento.</p>
          </aside>
        </div>
      )}
    </>
  );
});

export const onStaticGenerate: StaticGenerateHandler = async () => ({ params: [{ id: "_" }] });

export const head: DocumentHead = { title: "Ejercicio" };
