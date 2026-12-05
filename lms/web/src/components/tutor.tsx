import { component$, useSignal, useStore, useStyles$, useVisibleTask$, $ } from "@builder.io/qwik";
import { Link } from "@builder.io/qwik-city";
import { ApiError, api, errMsg, type TutorFuente, type TutorRespuesta } from "~/lib/api";
import { Icon } from "./icon";
import { Loading } from "./ui";
import { MascotaArpa, type EstadoMascota } from "./mascota-arpa";

// «Pregúntale al tutor»: busca en el material del curso (lecciones, escenas del LIVE, ejemplos, tareas
// y grabaciones) y responde con los fragmentos citados. La redacción con IA es opcional y solo aparece
// si el servidor la permite; el texto se muestra tal cual (nunca como HTML).

const TIPO: Record<string, { label: string; icon: string }> = {
  leccion: { label: "Lección", icon: "book" },
  escena: { label: "Escena del LIVE", icon: "escena" },
  ejemplo: { label: "Ejemplo", icon: "code" },
  tarea: { label: "Tarea", icon: "task" },
  video: { label: "Grabación", icon: "video" },
};

const CSS = `
.drawer.tutor-panel { width: min(30rem, 94vw); display: flex; flex-direction: column; gap: .8rem; padding-bottom: calc(1rem + env(safe-area-inset-bottom)); }
/* .page crea su propio contexto de apilado (z-index 1) por debajo de la barra superior: mientras el panel
   está abierto la página sube por encima de la barra y de la navegación inferior del celular. */
.page:has(.tutor-panel) { z-index: 45; }
.tutor-panel h2 { margin: 0; font-size: 1.05rem; display: flex; align-items: center; gap: .45rem; }
.tutor-nota { margin: 0; font-size: .85rem; color: var(--muted); }
.tutor-mime { display: flex; align-items: center; gap: .8rem; padding-top: .6rem; }
.tutor-mime .mascota-arpa { flex: none; }
.tutor-form { display: grid; gap: .5rem; }
.tutor-form textarea { min-height: 4.6rem; }
.tutor-acciones { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
.tutor-acciones .grow { flex: 1; }
.tutor-redactar { display: flex; align-items: center; gap: .4rem; font-size: .83rem; color: var(--muted); }
.tutor-redactar input { width: auto; }
.tutor-cuenta { font-size: var(--t-xs, .75rem); color: var(--faint); font-variant-numeric: tabular-nums; }
.tutor-p { margin: 0; font-size: .86rem; color: var(--muted); }
.tutor-p b { color: var(--fg); font-weight: 600; }
.tutor-redaccion { background: var(--s2); border: 1px solid var(--line); border-radius: 10px; padding: .7rem .85rem; }
.tutor-redaccion p { margin: .3rem 0 0; font-size: .92rem; line-height: 1.5; white-space: pre-wrap; }
.tutor-lista { list-style: none; margin: 0; padding: 0; display: grid; gap: .55rem; }
.tutor-f { border: 1px solid var(--line); border-radius: 10px; background: var(--s1); padding: .65rem .8rem; }
.tutor-f-cab { display: flex; align-items: center; gap: .45rem; font-size: .83rem; flex-wrap: wrap; }
.tutor-f-cab a, .tutor-f-cab b { font-weight: 650; color: var(--fg); }
.tutor-f-n { display: inline-grid; place-items: center; min-width: 1.35rem; height: 1.35rem; border-radius: 999px; background: var(--accent-bg); color: var(--accent); font-size: .75rem; font-weight: 700; font-variant-numeric: tabular-nums; }
.tutor-f p { margin: .4rem 0 0; font-size: .88rem; line-height: 1.5; color: var(--fg); }
.tutor-video { font-size: .85rem; color: var(--muted); display: flex; gap: .4rem; align-items: baseline; }
.tutor-vacio { border: 1px dashed var(--line2); border-radius: 14px; padding: .9rem 1rem; display: grid; gap: .3rem; }
.tutor-vacio b { font-size: .95rem; }
.tutor-vacio p { margin: 0; font-size: .88rem; color: var(--muted); }
.tutor-error { color: var(--bad); font-size: .88rem; margin: 0; }
@media (max-width: 40rem) { .tutor-acciones .btn { min-height: 44px; flex: 1; justify-content: center; } .tutor-form textarea { font-size: 16px; } }
`;

export const TutorBoton = component$((props: { curso: string }) => {
  useStyles$(CSS);
  const st = useStore<{
    disponible: boolean;
    redaccion: boolean;
    abierto: boolean;
    cargando: boolean;
    pregunta: string;
    hecha: string;
    redactar: boolean;
    res: TutorRespuesta | null;
    error: string;
  }>({ disponible: false, redaccion: false, abierto: false, cargando: false, pregunta: "", hecha: "", redactar: false, res: null, error: "" });
  const campo = useSignal<HTMLTextAreaElement>();

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => props.curso);
    try {
      const info = await api.tutorInfo(props.curso);
      st.disponible = info.disponible;
      st.redaccion = info.redaccion;
    } catch {
      st.disponible = false; // 404: el curso no tiene tutor; 403: no es su curso
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    track(() => st.abierto);
    if (st.abierto) setTimeout(() => campo.value?.focus(), 30);
  });

  const preguntar = $(async () => {
    const q = st.pregunta.trim();
    if (!q || st.cargando) return;
    st.cargando = true;
    st.error = "";
    st.hecha = q;
    try {
      st.res = await api.tutorPreguntar(props.curso, q, st.redaccion && st.redactar);
    } catch (e) {
      st.res = null;
      st.error = e instanceof ApiError && e.status === 429 ? "Muchas preguntas seguidas. Espera un minuto." : errMsg(e);
    } finally {
      st.cargando = false;
    }
  });

  if (!st.disponible) return null;

  // Mime acompaña la conversación: saluda al abrir, escucha mientras escribes, busca, responde o duda.
  const mime: EstadoMascota = st.cargando
    ? "cargando"
    : st.error
      ? "sorprendida"
      : st.res
        ? st.res.responde
          ? "hablando"
          : "confundida"
        : st.pregunta.trim()
          ? "escuchando"
          : "saludando";

  const fuente = (f: TutorFuente) => {
    const t = TIPO[f.tipo] ?? TIPO.leccion;
    return (
      <li key={f.n} class="tutor-f">
        <div class="tutor-f-cab">
          <span class="tutor-f-n" aria-label={`Fuente ${f.n}`}>{f.n}</span>
          <span class="badge"><Icon name={t.icon} size={12} /> {t.label}</span>
          {f.url ? <Link href={f.url}>{f.cita}</Link> : <b>{f.cita}</b>}
        </div>
        <p>{f.extracto}</p>
      </li>
    );
  };

  return (
    <>
      <button type="button" class="btn ghost sm" onClick$={() => (st.abierto = true)}>
        <Icon name="sparkles" size={14} /> Pregúntale a Mime
      </button>
      {st.abierto && (
        <>
          <div class="drawer-bg" onClick$={() => (st.abierto = false)} />
          <aside
            class="drawer tutor-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tutor-t"
            document:onKeyDown$={(e: KeyboardEvent) => {
              if (e.key === "Escape") st.abierto = false;
            }}
          >
            <div class="row">
              <h2 id="tutor-t" class="grow">Mime, tu tutora del curso</h2>
              <button type="button" class="icon-btn" aria-label="Cerrar" onClick$={() => (st.abierto = false)}><Icon name="x" /></button>
            </div>
            <div class="tutor-mime">
              <MascotaArpa estado={mime} tamano={64} etiqueta="" />
              <p class="tutor-nota">Busco en las lecciones, escenas, ejemplos, tareas y grabaciones de este curso y te digo dónde está cada cosa.</p>
            </div>
            <form class="tutor-form" preventdefault:submit onSubmit$={preguntar}>
              <label for="tutor-q" class="sm muted">Tu pregunta</label>
              <textarea
                id="tutor-q"
                ref={campo}
                maxLength={400}
                placeholder="Ej.: ¿cómo registro un servidor MCP en OpenCode?"
                value={st.pregunta}
                onInput$={(_, el) => (st.pregunta = el.value)}
                onKeyDown$={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    preguntar();
                  }
                }}
              />
              <div class="tutor-acciones">
                {st.redaccion && (
                  <label class="tutor-redactar">
                    <input type="checkbox" checked={st.redactar} onChange$={(_, el) => (st.redactar = el.checked)} />
                    Redactar con IA
                  </label>
                )}
                <span class="grow tutor-cuenta">{st.pregunta.length}/400</span>
                <button type="submit" class="btn sm" disabled={st.cargando || !st.pregunta.trim()}>
                  <Icon name="search" size={14} /> Preguntar
                </button>
              </div>
            </form>

            <div aria-live="polite">
              {st.cargando && <Loading lines={3} />}
              {!st.cargando && st.error && <p class="tutor-error" role="alert">{st.error}</p>}
              {!st.cargando && st.res && (
                <div style="display:grid;gap:.7rem">
                  <p class="tutor-p">Preguntaste: <b>{st.hecha}</b></p>
                  {!st.res.responde ? (
                    <div class="tutor-vacio">
                      <b>No está en el curso</b>
                      <p>{st.res.mensaje}</p>
                    </div>
                  ) : (
                    <>
                      {st.res.redaccion && (
                        <div class="tutor-redaccion">
                          <span class="badge accent"><Icon name="sparkles" size={12} /> Respuesta breve con IA, comprobada contra las fuentes</span>
                          <p>{st.res.redaccion}</p>
                        </div>
                      )}
                      {st.res.guarda && st.redactar && (
                        <p class="tutor-p">No muestro la redacción con IA ({st.res.guarda}). Estas son las fuentes:</p>
                      )}
                      <ol class="tutor-lista">{st.res.fuentes.map(fuente)}</ol>
                      {st.res.video && (
                        <p class="tutor-video">
                          <Icon name="video" size={14} />
                          <span>
                            También lo explicó el instructor:{" "}
                            {st.res.video.url ? <Link href={st.res.video.url}>{st.res.video.cita}</Link> : st.res.video.cita}
                          </span>
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
});
