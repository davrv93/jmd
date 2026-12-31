import { component$, useStyles$ } from "@builder.io/qwik";
import { KINDS, TOOLS, type Lesson } from "~/lib/api";
import { LECTURA, PASO } from "~/lib/live";
import { Icon, KIND_ICON, TOOL_ICON } from "~/components/icon";
import { Copy } from "~/components/ui";
import { Prose } from "~/components/prose";
import { VideosClase } from "~/components/videos-clase";

// Lo que se ve en el LIVE de una clase sin escenas propias: su lectura y materiales, y después cada
// paso en su pantalla. El botón «Lo logré» de la cabecera marca el mismo paso que «Mi ruta».

const CSS = `
.lvp { flex: 1; min-width: 0; overflow-y: auto; background: var(--s1); padding: clamp(1.1rem, 4vw, 2.6rem); }
.lvp-hoja { max-width: 50rem; margin: 0 auto; display: grid; gap: 1.2rem; }
.lvp-hoja > h2 { margin: 0; font-size: clamp(1.35rem, 3.2vw, 1.9rem); line-height: 1.2; text-wrap: balance; }
.lvp-n { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; color: var(--muted); font-size: .9rem; font-variant-numeric: tabular-nums; }
.lvp-d { margin: 0; font-size: 1.08rem; line-height: 1.6; max-width: 42rem; }
.lvp-c { padding: .9rem 1rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--s2); font-size: .95rem; line-height: 1.5; }
.lvp-c b { display: block; margin-bottom: .25rem; }
.lvp-c code { overflow-wrap: anywhere; }
`;

export const LivePaso = component$((p: { l: Lesson; escena: string; hecho: boolean }) => {
  useStyles$(CSS);
  const { l } = p;
  if (p.escena === LECTURA) {
    const videos = l.materials.filter((m) => m.kind === "video");
    const otros = l.materials.filter((m) => m.kind !== "video");
    return (
      <div class="lvp" data-testid="live-paso">
        <div class="lvp-hoja">
          {!/^\s*<h[12]/.test(l.content_html) && <h2>{l.title}</h2>}
          {l.recording && (
            <div class="row">
              <a class="btn" href={l.recording.url} target="_blank" rel="noopener noreferrer"><Icon name="video" size={15} /> Ver grabación</a>
              {l.recording.passcode && <Copy text={l.recording.passcode} />}
            </div>
          )}
          {videos.length > 0 && <VideosClase videos={videos} />}
          {l.content_html.trim() !== "" && <Prose html={l.content_html} />}
          {otros.length > 0 && (
            <div class="list">
              {otros.map((m) => (
                <a key={m.id} class="item" href={m.url} target="_blank" rel="noopener">
                  <span class="lead-ico"><Icon name={KIND_ICON[m.kind] ?? "link"} /></span>
                  <span class="grow">
                    <div class="t sm">{m.title}</div>
                    <div class="d">{KINDS[m.kind] ?? m.kind}</div>
                  </span>
                  <Icon name="external" class="faint" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }
  const i = l.cycle.findIndex((s) => PASO + s.id === p.escena);
  const s = l.cycle[i];
  if (!s) return null;
  return (
    <div class="lvp" data-testid="live-paso">
      <div class="lvp-hoja">
        <div class="lvp-n">
          <span>Paso {i + 1} de {l.cycle.length}</span>
          <span class="badge"><Icon name={TOOL_ICON[s.tool] ?? "zap"} size={12} /> {TOOLS[s.tool] ?? s.tool}</span>
          {p.hecho && <span class="badge ok"><Icon name="check" size={12} /> Hecho</span>}
        </div>
        <h2>{s.title}</h2>
        {s.description && <p class="lvp-d">{s.description}</p>}
        {s.check && (
          <div class="lvp-c">
            <b>Sabrás que lo lograste cuando:</b>
            <code>{s.check}</code>
          </div>
        )}
      </div>
    </div>
  );
});
