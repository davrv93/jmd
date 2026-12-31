import { $, component$, useSignal, useStore, useStyles$, useVisibleTask$ } from "@builder.io/qwik";
import { Link, type DocumentHead } from "@builder.io/qwik-city";
import { api, errMsg, requireLogin, type EscenaLive } from "~/lib/api";
import { avisarEscena, temaActual, urlEscena } from "~/lib/live";
import { getParam, setParams, setTitle } from "~/lib/url";
import { ClaveDeepseek } from "~/components/clave-deepseek";
import { Icon } from "~/components/icon";
import { Copy, Empty, ErrorState, Loading } from "~/components/ui";

// Láminas de una clase a su ritmo (/pase/laminas/?clase=<id>&n=<n>): las mismas escenas del modo LIVE,
// que en la clase mueve el instructor, aquí se pasan con Anterior y Siguiente o con las flechas. Debajo van
// los pedidos y comandos de la lámina, que en vivo salen en el panel de ayuda.

const CSS = `
.lam-barra { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: .2rem 0 .6rem; }
.lam-barra h1 { font-size: 1.05rem; margin: 0; flex: 1 1 14rem; min-width: 0; }
.lam-barra select { max-width: 20rem; }
.lam-n { font-variant-numeric: tabular-nums; color: var(--muted); font-size: .87rem; }
.lam-marco { display: block; width: 100%; height: calc(100dvh - 12rem); min-height: 24rem; border: 1px solid var(--line); border-radius: var(--r2); background: var(--s1); }
.lam-pedidos { margin-top: .9rem; }
.lam-pedidos h2 { font-size: 1rem; margin: 0 0 .5rem; }
.lam-pedidos > div { margin-bottom: .7rem; }
.lam-pedidos .sm { margin-bottom: .2rem; }
.lam-pedidos .cmd code { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 11rem; overflow-y: auto; }
.lam-marco:fullscreen { border: 0; border-radius: 0; }
@media (max-width: 640px) { .lam-barra h1 { flex-basis: 100%; } .lam-barra select { flex: 1 1 100%; max-width: none; } .lam-marco { height: calc(100dvh - 21rem); } }
`;

export default component$(() => {
  useStyles$(CSS);
  const st = useStore<{ clase: string; titulo: string; escenas: EscenaLive[] | null; error: string }>({ clase: "", titulo: "", escenas: null, error: "" });
  const n = useSignal(0);
  const tema = useSignal("");
  const marco = useSignal<HTMLIFrameElement>();

  const load = $(async () => {
    st.error = "";
    st.clase = getParam("clase");
    try {
      const [l, es] = await Promise.all([api.lesson(st.clase), api.liveEscenas(st.clase)]);
      st.titulo = l.title;
      setTitle(`Láminas · ${l.title}`);
      const lista = es ?? [];
      n.value = Math.min(Math.max(1, parseInt(getParam("n") || "1", 10) || 1), Math.max(1, lista.length)) - 1;
      st.escenas = lista;
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });

  const ir = $((k: number) => {
    if (!st.escenas || k < 0 || k >= st.escenas.length) return;
    n.value = k;
    setParams({ n: k ? k + 1 : "" });
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    tema.value = temaActual();
    const mira = new MutationObserver(() => (tema.value = temaActual()));
    mira.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,select,textarea")) return;
      if (e.key === "ArrowRight") ir(n.value + 1);
      if (e.key === "ArrowLeft") ir(n.value - 1);
    };
    addEventListener("keydown", tecla);
    void load();
    cleanup(() => {
      mira.disconnect();
      removeEventListener("keydown", tecla);
    });
  });

  if (st.error) return <ErrorState message={st.error} retry$={load} />;
  if (!st.escenas) return <Loading lines={6} />;
  const e = st.escenas[n.value];
  if (!e) return <Empty icon="slides" title="Esta clase no tiene láminas" text="Su contenido está en la página de la clase." />;
  const cmds = (e.comandos ?? []).filter((c) => c.cmd);
  return (
    <>
      <div class="lam-barra">
        <h1>{st.titulo}</h1>
        <Link class="btn ghost sm" href={`/lessons/${st.clase}/`}><Icon name="book" size={14} /> Ir a la clase</Link>
        <Link class="btn ghost sm" href="/pase/recorrido/">Mi recorrido</Link>
      </div>
      <div class="lam-barra">
        <button type="button" class="btn ghost" disabled={n.value === 0} onClick$={() => ir(n.value - 1)}><Icon name="chevronLeft" size={15} /> Anterior</button>
        <button type="button" class="btn" disabled={n.value === st.escenas.length - 1} onClick$={() => ir(n.value + 1)}>Siguiente <Icon name="chevronRight" size={15} /></button>
        <span class="lam-n" aria-live="polite">{`${n.value + 1} de ${st.escenas.length}`}</span>
        <select aria-label="Elegir lámina" value={String(n.value)} onChange$={(_, el) => ir(Number(el.value))}>
          {st.escenas.map((x, i) => <option key={x.id} value={String(i)} selected={i === n.value}>{`${i + 1}. ${x.titulo || x.id}`}</option>)}
        </select>
        <button type="button" class="btn ghost sm" onClick$={() => marco.value?.requestFullscreen?.()}><Icon name="expand" size={14} /> Pantalla completa</button>
      </div>
      <iframe
        key={e.id + tema.value}
        ref={marco}
        class="lam-marco"
        title={`Lámina ${n.value + 1}: ${e.titulo}`}
        sandbox="allow-scripts allow-same-origin allow-downloads"
        allow="microphone; clipboard-write; fullscreen"
        src={urlEscena(st.clase, e.id, tema.value)}
        onLoad$={() => avisarEscena(marco.value, { estado: "en_vivo", escena: e.id, visible: true })}
      />
      {(e.dsh || cmds.length > 0) && (
        <section class="lam-pedidos" aria-label="Práctica de esta lámina">
          {e.dsh && <ClaveDeepseek donde="Esta lámina se practica en DeepSeek Harness: copia el pedido de abajo y pégalo ahí." />}
          {cmds.length > 0 && <h2>Para copiar</h2>}
          {cmds.map((c) => (
            <div key={`${e.id}-${c.titulo}`}>
              <div class="sm muted">{c.titulo}</div>
              <Copy text={c.cmd} />
            </div>
          ))}
        </section>
      )}
    </>
  );
});

export const head: DocumentHead = { title: "Láminas" };
