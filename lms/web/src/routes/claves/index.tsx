import { $, component$, useContext, useSignal, useStore, useStyles$, useVisibleTask$ } from "@builder.io/qwik";
import { type DocumentHead } from "@builder.io/qwik-city";
import { api, errMsg, requireLogin, type ClaveAlumno } from "~/lib/api";
import { SessionContext } from "~/lib/session";
import { setTitle } from "~/lib/url";
import { Icon } from "~/components/icon";

// /claves/ «Mis claves»: cada alumno guarda las claves de sus proyectos (Culqi, OpenRouter, Gemini…) con el nombre
// que quiera. Viven en su aula, en /trabajo/.claves, como variables de entorno: la terminal y DeepSeek Harness las
// cargan solas. El LMS no las guarda en su base y nunca devuelve los valores: solo el nombre y «…abcd».

const SUGERIDAS = ["CULQI_PUBLIC_KEY", "CULQI_SECRET_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY"];

const USOS = [
  { id: "terminal", t: "Terminal" },
  { id: "node", t: "Node o Bun" },
  { id: "python", t: "Python" },
];

function codigoUso(id: string, n: string): string {
  if (id === "node") return `const clave = process.env.${n};`;
  if (id === "python") return `import os\nclave = os.environ["${n}"]`;
  return `echo "$${n}" | cut -c1-6`;
}

type Fase = "cargando" | "lista" | "error";

export default component$(() => {
  useStyles$(`
.mc { max-width: 44rem; margin: 0 auto; }
.mc h1 { margin: .2rem 0 .3rem; }
.mc-intro { color: var(--muted); margin: 0 0 1.2rem; max-width: 60ch; }
.mc-lista { list-style: none; margin: 0; padding: 0; border: 1px solid var(--line); border-radius: var(--r2); background: var(--s1); overflow: hidden; }
.mc-lista li { display: flex; align-items: center; gap: .8rem; padding: .7rem 1rem; min-height: 56px; }
.mc-lista li + li { border-top: 1px solid var(--line); }
.mc-nombre { font-family: var(--mono); font-weight: 650; font-size: .9rem; overflow-wrap: anywhere; }
.mc-pista { font-family: var(--mono); font-size: .8rem; color: var(--muted); }
.mc-vacio { padding: 1.4rem 1rem; text-align: center; color: var(--muted); }
.mc-form { margin-top: 1.2rem; }
.mc-form .fila { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: .8rem; }
@media (max-width: 560px) { .mc-form .fila { grid-template-columns: 1fr; gap: 0; } }
.mc-form input { width: 100%; }
.mc-form .nombre { font-family: var(--mono); text-transform: uppercase; }
.mc-valor { position: relative; }
.mc-valor input { padding-right: 2.6rem; font-family: var(--mono); }
.mc-ojo { position: absolute; right: .3rem; top: 50%; transform: translateY(-50%); background: none; border: 0; color: var(--muted); padding: .35rem; border-radius: 6px; cursor: pointer; }
.mc-ojo:hover { color: var(--fg); background: var(--s2); }
.mc-sug { display: flex; flex-wrap: wrap; gap: .35rem; margin: .55rem 0 0; }
.mc-sug .chip { font-family: var(--mono); font-size: .76rem; }
.mc-acciones { display: flex; gap: .5rem; align-items: center; margin-top: .9rem; flex-wrap: wrap; }
.mc-uso { margin-top: 1.4rem; }
.mc-uso h2 { font-size: 1rem; margin: 0 0 .5rem; }
.mc-uso pre { margin: .5rem 0 0; padding: .7rem .8rem; border-radius: 8px; background: var(--s2); border: 1px solid var(--line); font-size: .82rem; overflow-x: auto; }
.mc-uso ul { margin: .6rem 0 0; padding-left: 1.1rem; color: var(--muted); font-size: .88rem; }
.mc-uso li + li { margin-top: .25rem; }
.mc-ok { color: var(--good); font-weight: 600; }
`);
  const session = useContext(SessionContext);
  const st = useStore<{ fase: Fase; claves: ClaveAlumno[]; maximo: number; error: string; aviso: string; confirmar: string; uso: string }>({
    fase: "cargando",
    claves: [],
    maximo: 40,
    error: "",
    aviso: "",
    confirmar: "",
    uso: "terminal",
  });
  const nombre = useSignal("");
  const valor = useSignal("");
  const ver = useSignal(false);
  const ocupado = useSignal(false);
  const errForm = useSignal("");
  const valorRef = useSignal<HTMLInputElement>();

  const cargar = $(async () => {
    st.fase = "cargando";
    st.error = "";
    try {
      const r = await api.misClaves();
      st.claves = r.claves;
      st.maximo = r.maximo;
      st.fase = "lista";
    } catch (e) {
      if (requireLogin(e)) return;
      st.error = errMsg(e);
      st.fase = "error";
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => session.loaded);
    if (!session.loaded) return;
    setTitle("Mis claves");
    await cargar();
  });

  const guardar = $(async () => {
    errForm.value = "";
    st.aviso = "";
    const n = nombre.value.trim().toUpperCase();
    if (!n) {
      errForm.value = "Escribe el nombre de la clave, por ejemplo CULQI_SECRET_KEY.";
      return;
    }
    if (!valor.value.trim()) {
      errForm.value = "Pega el valor de la clave.";
      valorRef.value?.focus();
      return;
    }
    ocupado.value = true;
    try {
      const r = await api.guardarClave(n, valor.value);
      st.claves = r.claves;
      st.aviso = r.reemplazada ? `${r.guardada} quedó cambiada.` : `${r.guardada} quedó guardada.`;
      nombre.value = "";
      valor.value = "";
      ver.value = false;
    } catch (e) {
      if (requireLogin(e)) return;
      errForm.value = errMsg(e);
    } finally {
      ocupado.value = false;
    }
  });

  const quitar = $(async (n: string) => {
    ocupado.value = true;
    st.aviso = "";
    try {
      const r = await api.quitarClave(n);
      st.claves = r.claves;
      st.aviso = `${n} quedó quitada.`;
    } catch (e) {
      if (requireLogin(e)) return;
      st.error = errMsg(e);
    } finally {
      ocupado.value = false;
      st.confirmar = "";
    }
  });

  const ejemplo = (st.claves[0]?.nombre ?? nombre.value.trim().toUpperCase()) || "CULQI_SECRET_KEY";

  return (
    <div class="mc">
      <h1>Mis claves</h1>
      <p class="mc-intro">
        Guarda aquí las claves de tus proyectos (Culqi, OpenRouter, Gemini o la que necesites) con el nombre que quieras. Tu aula las recibe como
        variables de entorno, así tu código las usa sin escribirlas dentro.
      </p>

      {st.fase === "cargando" && (
        <div class="card row" role="status" aria-live="polite" style="gap:.7rem">
          <Icon name="loader" size={18} /> <span>Encendiendo tu aula para leer tus claves…</span>
        </div>
      )}

      {st.fase === "error" && (
        <div class="card" role="alert">
          <p class="sm bad row" style="flex-wrap:nowrap;margin:0">
            <Icon name="alert" /> {st.error}
          </p>
          <button type="button" class="btn ghost sm" style="margin-top:.7rem" onClick$={cargar}>
            <Icon name="refresh" size={14} /> Intentar de nuevo
          </button>
        </div>
      )}

      {st.fase === "lista" && (
        <>
          <ul class="mc-lista" aria-label="Tus claves">
            {st.claves.length === 0 && <li class="mc-vacio">Aún no guardaste ninguna clave.</li>}
            {st.claves.map((c) => (
              <li key={c.nombre}>
                <span class="lead-ico" aria-hidden="true">
                  <Icon name="lock" size={16} />
                </span>
                <span class="grow">
                  <span class="mc-nombre">{c.nombre}</span>
                  <br />
                  <span class="mc-pista">{c.pista ? `termina en ${c.pista.slice(1)}` : `${c.largo} caracteres`}</span>
                </span>
                {st.confirmar === c.nombre ? (
                  <>
                    <span class="sm">¿Quitarla?</span>
                    <button type="button" class="btn danger sm" disabled={ocupado.value} onClick$={() => quitar(c.nombre)}>
                      Sí, quitar
                    </button>
                    <button type="button" class="btn ghost sm" onClick$={() => (st.confirmar = "")}>
                      No
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      class="btn ghost sm"
                      aria-label={`Cambiar ${c.nombre}`}
                      onClick$={() => {
                        nombre.value = c.nombre;
                        valor.value = "";
                        errForm.value = "";
                        valorRef.value?.focus();
                      }}
                    >
                      <Icon name="edit" size={14} /> Cambiar
                    </button>
                    <button type="button" class="btn ghost sm" aria-label={`Quitar ${c.nombre}`} onClick$={() => (st.confirmar = c.nombre)}>
                      <Icon name="trash" size={14} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {st.aviso && (
            <p class="sm mc-ok row" role="status" style="margin:.6rem 0 0">
              <Icon name="checkCircle" size={16} /> {st.aviso}
            </p>
          )}

          <form class="card mc-form" preventdefault:submit onSubmit$={guardar}>
            <div class="fila">
              <div>
                <label for="mc-nombre">Nombre</label>
                <input
                  id="mc-nombre"
                  class="nombre"
                  type="text"
                  autoComplete="off"
                  spellcheck={false}
                  maxLength={64}
                  placeholder="CULQI_SECRET_KEY"
                  bind:value={nombre}
                  disabled={ocupado.value}
                />
              </div>
              <div>
                <label for="mc-valor">Valor</label>
                <div class="mc-valor">
                  <input
                    id="mc-valor"
                    ref={valorRef}
                    type={ver.value ? "text" : "password"}
                    autoComplete="off"
                    spellcheck={false}
                    maxLength={4096}
                    placeholder="Pega aquí la clave"
                    bind:value={valor}
                    disabled={ocupado.value}
                  />
                  <button type="button" class="mc-ojo" aria-label={ver.value ? "Ocultar el valor" : "Mostrar el valor"} onClick$={() => (ver.value = !ver.value)}>
                    <Icon name={ver.value ? "eyeOff" : "eye"} size={16} />
                  </button>
                </div>
              </div>
            </div>
            <div class="mc-sug" aria-label="Nombres frecuentes">
              {SUGERIDAS.map((s) => (
                <button key={s} type="button" class={`chip${nombre.value.trim().toUpperCase() === s ? " on" : ""}`} onClick$={() => (nombre.value = s)}>
                  {s}
                </button>
              ))}
            </div>
            {errForm.value && (
              <p class="sm bad row" role="alert" style="flex-wrap:nowrap;margin:.7rem 0 0">
                <Icon name="alert" /> {errForm.value}
              </p>
            )}
            <div class="mc-acciones">
              <button type="submit" class="btn" disabled={ocupado.value || st.claves.length >= st.maximo && !st.claves.some((c) => c.nombre === nombre.value.trim().toUpperCase())}>
                <Icon name="save" size={14} /> {ocupado.value ? "Guardando…" : st.claves.some((c) => c.nombre === nombre.value.trim().toUpperCase()) ? "Cambiar clave" : "Guardar clave"}
              </button>
              <span class="xs muted">
                {st.claves.length} de {st.maximo}
              </span>
            </div>
          </form>

          <section class="card mc-uso" aria-labelledby="mc-uso-t">
            <h2 id="mc-uso-t">Cómo usarlas en tu aula</h2>
            <div class="row" style="gap:.35rem;flex-wrap:wrap" role="group" aria-label="Lenguaje">
              {USOS.map((u) => (
                <button key={u.id} type="button" class={`chip${st.uso === u.id ? " on" : ""}`} aria-pressed={st.uso === u.id} onClick$={() => (st.uso = u.id)}>
                  {u.t}
                </button>
              ))}
            </div>
            <pre>
              <code>{codigoUso(st.uso, ejemplo)}</code>
            </pre>
            <ul>
              <li>La terminal las carga al abrirse: si ya la tenías abierta, ábrela de nuevo.</li>
              <li>DeepSeek Harness y lo que arranques desde la terminal (tu backend, tus scripts) también las ven.</li>
              <li>Se guardan en tu aula, en la carpeta oculta /trabajo/.claves. No las pegues en tu código ni las subas a GitHub.</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
});

export const head: DocumentHead = { title: "Mis claves" };
