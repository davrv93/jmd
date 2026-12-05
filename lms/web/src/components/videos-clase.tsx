import { component$, useSignal, useStore, useStyles$, useVisibleTask$, $ } from "@builder.io/qwik";
import type { Material } from "~/lib/api";
import { guardarSinVoz, infoVideo, ordenVideo, suscribirSinVoz, trackPermitido } from "~/lib/sinvoz";
import { Icon } from "./icon";

// «Con voz / Sin voz» para los videos de las clases. La preferencia vive en localStorage (jmd-sinvoz) y se
// cambia desde aquí o desde /perfil; todos los controles y videos abiertos se enteran por un evento.

const CSS = `
.sv-bar { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .9rem; margin: 0 0 .8rem; }
.sv-seg { display: inline-grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 2px; border-radius: var(--radio-s); background: var(--s2); border: 1px solid var(--line); }
.sv-seg button { display: inline-flex; justify-content: center; align-items: center; gap: .4rem; min-height: 2.5rem; padding: .3rem .9rem; font-size: var(--t-sm); font-weight: 600; border-radius: var(--radio-s); color: var(--muted); background: transparent; border: 0; cursor: pointer; }
.sv-seg button:hover { color: var(--text); }
.sv-seg button[aria-pressed="true"] { background: var(--s1); color: var(--accent); box-shadow: var(--shadow-xs); }
.sv-seg button .ico { color: inherit; }
.sv-nota { margin: 0; font-size: var(--t-xs); line-height: 1.4; color: var(--muted); flex: 1 1 14rem; }
.sv-fig { margin: 0; display: grid; gap: .35rem; align-content: start; }
.sv-fig video { display: block; width: 100%; aspect-ratio: 16/9; border-radius: 8px; background: #000; }
.sv-cap { display: grid; gap: .1rem; }
.sv-cap b { font-size: var(--t-sm); font-weight: 650; }
.sv-cap span { font-size: var(--t-xs); color: var(--muted); }
.sv-aviso { margin: 0; font-size: var(--t-xs); line-height: 1.4; color: var(--muted); }
`;

/** Control segmentado accesible. Sirve en la lección y en /perfil. */
export const ControlSinVoz = component$((props: { nota?: boolean }) => {
  useStyles$(CSS);
  const sinVoz = useSignal(false);
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    cleanup(suscribirSinVoz((v) => (sinVoz.value = v)));
  });
  const elegir = $((v: boolean) => guardarSinVoz(v));
  return (
    <div class="sv-bar" data-testid="control-sinvoz">
      <div class="sv-seg" role="group" aria-label="Sonido de los videos">
        <button type="button" aria-pressed={!sinVoz.value} onClick$={() => elegir(false)}>
          <Icon name="volume" size={16} /> Con voz
        </button>
        <button type="button" aria-pressed={sinVoz.value} onClick$={() => elegir(true)}>
          <Icon name="volumeOff" size={16} /> Sin voz
        </button>
      </div>
      {props.nota !== false && (
        <p class="sv-nota">
          {sinVoz.value
            ? "Los resúmenes se ven sin narración y con los subtítulos en pantalla. Los demás videos se reproducen en silencio."
            : "Los resúmenes se escuchan con la narración. Pasa a «Sin voz» si estás en un lugar donde no puedes usar audio."}
        </p>
      )}
    </div>
  );
});

// Pone el video en el modo pedido sin perder el punto en que iba: cambia el archivo (solo los resúmenes
// tienen versión sin voz), silencia los demás y activa o deja disponible los subtítulos.
function aplicarModo(v: HTMLVideoElement, url: string, sinVoz: boolean, alFallar: () => void) {
  const info = infoVideo(url);
  const quiere = sinVoz && info.sinVoz ? info.sinVoz : info.conVoz;
  const track = info.vtt && trackPermitido(info.vtt, location.origin) ? info.vtt : null;

  // Silencio: un video sin versión sin voz solo se silencia; si quien lo silenció fuimos nosotros, lo devolvemos.
  const silenciar = sinVoz && !info.sinVoz;
  if (silenciar) {
    if (!v.muted) v.dataset.silenciado = "1";
    v.muted = true;
  } else if (v.dataset.silenciado === "1") {
    v.muted = false;
    delete v.dataset.silenciado;
  }

  // Subtítulos: el <track> de otro origen necesita CORS (ver lib/sinvoz.ts); sin permiso no se pide.
  v.querySelectorAll("track[data-sv]").forEach((t) => t.remove());
  let recargar = false;
  if (track) {
    if (new URL(track, location.href).origin !== location.origin && v.crossOrigin !== "anonymous") {
      v.crossOrigin = "anonymous";
      recargar = true;
    }
    const t = document.createElement("track");
    t.kind = "captions";
    t.srclang = "es";
    t.label = "Español";
    t.src = track;
    t.default = sinVoz;
    t.dataset.sv = "1";
    v.appendChild(t);
    t.track.mode = sinVoz ? "showing" : "hidden";
  }

  if (v.getAttribute("src") !== quiere || recargar) {
    const t0 = v.currentTime;
    const seguia = !v.paused;
    v.addEventListener(
      "loadedmetadata",
      () => {
        if (t0 > 0 && isFinite(v.duration)) v.currentTime = Math.min(t0, v.duration);
        if (seguia) v.play().catch(() => undefined);
      },
      { once: true },
    );
    // Si la versión sin voz todavía no existe, se vuelve al video con voz, en silencio.
    const previo = (v as HTMLVideoElement & { _svErr?: () => void })._svErr;
    if (previo) v.removeEventListener("error", previo);
    if (quiere !== info.conVoz) {
      const alError = () => {
        v.removeEventListener("error", alError);
        if (v.getAttribute("src") !== info.sinVoz) return;
        if (!v.muted) v.dataset.silenciado = "1";
        v.muted = true;
        v.src = info.conVoz;
        v.load();
        alFallar();
      };
      (v as HTMLVideoElement & { _svErr?: () => void })._svErr = alError;
      v.addEventListener("error", alError);
    }
    v.src = quiere;
    v.load();
  }
}

const Reproductor = component$((props: { url: string; titulo: string; sinVoz: boolean }) => {
  const ref = useSignal<HTMLVideoElement>();
  const est = useStore({ sinVersion: false });
  const info = infoVideo(props.url);
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    const sv = track(() => props.sinVoz);
    const v = ref.value;
    if (!v) return;
    est.sinVersion = false;
    aplicarModo(v, props.url, sv, () => (est.sinVersion = true));
  });
  const detalle = info.etiqueta ? props.titulo.replace(/^\s*(resumen de [15] minutos?|paso a paso( de la clase)?)\s*[·:\-–—|]*\s*/i, "").trim() : "";
  return (
    <figure class="sv-fig">
      <video ref={ref} controls preload="metadata" playsInline src={props.url} aria-label={info.etiqueta ?? props.titulo} />
      <figcaption class="sv-cap">
        <b>{info.etiqueta ?? props.titulo}</b>
        {detalle && <span>{detalle}</span>}
        {props.sinVoz && info.resumen && !est.sinVersion && <span>Sin voz · con subtítulos</span>}
      </figcaption>
      <p class="sv-aviso" role="status" aria-live="polite">
        {est.sinVersion ? "Este video aún no tiene versión sin voz: se reproduce en silencio." : ""}
      </p>
    </figure>
  );
});

/** Sección «Videos de la clase»: los resúmenes de 1 y 5 minutos primero, el control de voz arriba. */
export const VideosClase = component$((props: { videos: Material[] }) => {
  useStyles$(CSS);
  const sinVoz = useSignal(false);
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    cleanup(suscribirSinVoz((v) => (sinVoz.value = v)));
  });
  const lista = props.videos
    .map((m, i) => ({ m, i }))
    .sort((a, b) => ordenVideo(a.m.url) - ordenVideo(b.m.url) || a.i - b.i)
    .map((x) => x.m);
  const propios = lista.filter((m) => /\.(mp4|webm)(\?|$)/i.test(m.url));
  return (
    <>
      {propios.length > 0 && <ControlSinVoz />}
      <div style="display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))">
        {lista.map((m) =>
          /\.(mp4|webm)(\?|$)/i.test(m.url) ? (
            <Reproductor key={m.id} url={m.url} titulo={m.title} sinVoz={sinVoz.value} />
          ) : (
            <a key={m.id} class="btn ghost" href={m.url} target="_blank" rel="noopener">
              <Icon name="video" size={15} /> {m.title}
            </a>
          ),
        )}
      </div>
    </>
  );
});
