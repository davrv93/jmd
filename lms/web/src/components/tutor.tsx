import { component$, noSerialize, useSignal, useStore, useStyles$, useVisibleTask$, $, type NoSerialize } from "@builder.io/qwik";
import { Link } from "@builder.io/qwik-city";
import { ApiError, api, errMsg, type TutorFuente, type TutorRespuesta, type TutorRespuestaCaptura } from "~/lib/api";
import { Icon } from "./icon";
import { Loading } from "./ui";
import { MascotaArpa, type EstadoMascota } from "./mascota-arpa";

// «Pregúntale al tutor»: busca en el material del curso (lecciones, escenas del LIVE, ejemplos, tareas
// y grabaciones) y responde con los fragmentos citados. La redacción con IA es opcional y solo aparece
// si el servidor la permite; el texto se muestra tal cual (nunca como HTML).
//
// Multimodal (si el servidor lo permite): el alumno adjunta o pega una captura de pantalla —Mime lee su texto
// con OCR y busca el error en el curso— o le habla hasta 30 s —el servidor lo pasa a texto y se pregunta—.
// Ni la imagen ni el audio se guardan.

const MAX_VOZ_S = 30;
const TIPOS_IMG = ["image/png", "image/jpeg", "image/webp"];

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
.tutor-f p { margin: .4rem 0 0; font-size: .88rem; line-height: 1.5; color: var(--fg); overflow-wrap: anywhere; }
.tutor-res { display: grid; grid-template-columns: minmax(0, 1fr); gap: .7rem; }
.tutor-p, .tutor-redaccion p, .tutor-leido pre { overflow-wrap: anywhere; }
.tutor-video { font-size: .85rem; color: var(--muted); display: flex; gap: .4rem; align-items: baseline; }
.tutor-vacio { border: 1px dashed var(--line2); border-radius: 14px; padding: .9rem 1rem; display: grid; gap: .3rem; }
.tutor-vacio b { font-size: .95rem; }
.tutor-vacio p { margin: 0; font-size: .88rem; color: var(--muted); }
.tutor-error { color: var(--bad); font-size: .88rem; margin: 0; }
.tutor-adjunto { display: flex; align-items: center; gap: .55rem; border: 1px solid var(--line); border-radius: 10px; background: var(--s1); padding: .4rem .5rem; font-size: .83rem; color: var(--muted); }
.tutor-adjunto img { width: 3.2rem; height: 2.2rem; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
.tutor-adjunto .grow { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tutor-grabando { display: flex; align-items: center; gap: .5rem; font-size: .85rem; color: var(--fg); font-variant-numeric: tabular-nums; }
.tutor-punto { width: .6rem; height: .6rem; border-radius: 999px; background: var(--bad); animation: tutor-latido 1s ease-in-out infinite; }
@keyframes tutor-latido { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .tutor-punto { animation: none; } }
.tutor-leido summary { cursor: pointer; font-size: .83rem; color: var(--muted); }
.tutor-leido pre { margin: .4rem 0 0; white-space: pre-wrap; font-size: .8rem; line-height: 1.45; color: var(--muted); background: var(--s2); border-radius: 8px; padding: .5rem .65rem; max-height: 9rem; overflow: auto; }
.tutor-subir { position: relative; }
.tutor-oculto { position: absolute; inset: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; opacity: 0; }
.tutor-subir:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (max-width: 40rem) { .tutor-acciones .btn { min-height: 44px; flex: 1; justify-content: center; } .tutor-form textarea { font-size: 16px; } }
`;

export const TutorBoton = component$((props: { curso: string }) => {
  useStyles$(CSS);
  const st = useStore<{
    disponible: boolean;
    redaccion: boolean;
    captura: boolean;
    voz: boolean;
    abierto: boolean;
    cargando: boolean;
    pregunta: string;
    hecha: string;
    redactar: boolean;
    res: TutorRespuesta | null;
    leido: string;
    error: string;
    imagen: NoSerialize<Blob> | undefined;
    imagenUrl: string;
    imagenNombre: string;
    grabando: boolean;
    segundos: number;
    escuchando: boolean;
    grabador: NoSerialize<{ rec: MediaRecorder; stream: MediaStream; reloj: number; tope: number }> | undefined;
  }>({
    disponible: false, redaccion: false, captura: false, voz: false, abierto: false, cargando: false, pregunta: "", hecha: "",
    redactar: false, res: null, leido: "", error: "", imagen: undefined, imagenUrl: "", imagenNombre: "", grabando: false,
    segundos: 0, escuchando: false, grabador: undefined,
  });
  const campo = useSignal<HTMLTextAreaElement>();

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => props.curso);
    try {
      const info = await api.tutorInfo(props.curso);
      st.disponible = info.disponible;
      st.redaccion = info.redaccion;
      st.captura = !!info.captura;
      st.voz = !!info.voz && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
    } catch {
      st.disponible = false; // 404: el curso no tiene tutor; 403: no es su curso
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    track(() => st.abierto);
    if (st.abierto) setTimeout(() => campo.value?.focus(), 30);
  });

  const quitarImagen = $(() => {
    if (st.imagenUrl) URL.revokeObjectURL(st.imagenUrl);
    st.imagen = undefined;
    st.imagenUrl = "";
    st.imagenNombre = "";
  });

  const ponerImagen = $((f: Blob, nombre: string) => {
    if (!TIPOS_IMG.includes(f.type)) {
      st.error = "La captura debe ser PNG, JPEG o WebP.";
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      st.error = "La captura pesa más de 5 MB. Recórtala a la parte del error.";
      return;
    }
    if (st.imagenUrl) URL.revokeObjectURL(st.imagenUrl);
    st.error = "";
    st.imagen = noSerialize(f);
    st.imagenUrl = URL.createObjectURL(f);
    st.imagenNombre = nombre || "Captura pegada";
  });

  const preguntar = $(async () => {
    const q = st.pregunta.trim();
    const img = st.imagen;
    if ((!q && !img) || st.cargando) return;
    st.cargando = true;
    st.error = "";
    st.leido = "";
    st.hecha = q || "¿Qué significa esta captura?";
    const redactar = st.redaccion && st.redactar;
    try {
      if (img) {
        const r: TutorRespuestaCaptura = await api.tutorCaptura(props.curso, img, q, redactar);
        st.res = r;
        st.leido = r.leido;
        quitarImagen();
      } else {
        st.res = await api.tutorPreguntar(props.curso, q, redactar);
      }
    } catch (e) {
      st.res = null;
      st.error = e instanceof ApiError && e.status === 429 ? "Muchas preguntas seguidas. Espera un minuto." : errMsg(e);
    } finally {
      st.cargando = false;
    }
  });

  const pararGrabacion = $(() => {
    const g = st.grabador;
    if (!g) return;
    clearInterval(g.reloj);
    clearTimeout(g.tope);
    if (g.rec.state !== "inactive") g.rec.stop();
  });

  const grabar = $(async () => {
    if (st.grabando || st.escuchando || st.cargando) return;
    st.error = "";
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      st.error = "No tengo permiso para usar el micrófono. Actívalo en el candado de la barra de direcciones.";
      return;
    }
    const tipo = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo, audioBitsPerSecond: 32000 } : undefined);
    const trozos: Blob[] = [];
    rec.ondataavailable = (ev) => ev.data.size > 0 && trozos.push(ev.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      st.grabando = false;
      st.grabador = undefined;
      const audio = new Blob(trozos, { type: rec.mimeType || tipo || "audio/webm" });
      if (audio.size < 1000) {
        st.error = "No se escuchó nada. Mantén pulsado un poco más y habla cerca del micrófono.";
        return;
      }
      st.escuchando = true;
      try {
        const r = await api.tutorVoz(props.curso, audio);
        if (!r.texto.trim()) {
          st.error = "No te entendí. Prueba de nuevo, más cerca del micrófono.";
          return;
        }
        st.pregunta = r.texto;
        st.escuchando = false;
        await preguntar();
      } catch (e) {
        st.error = e instanceof ApiError && e.status === 429 ? "Muchas preguntas seguidas. Espera un minuto." : errMsg(e);
      } finally {
        st.escuchando = false;
      }
    };
    st.segundos = 0;
    st.grabando = true;
    const reloj = window.setInterval(() => (st.segundos += 1), 1000);
    const tope = window.setTimeout(() => pararGrabacion(), MAX_VOZ_S * 1000);
    st.grabador = noSerialize({ rec, stream, reloj, tope });
    rec.start();
  });

  // Al cerrar el panel se suelta el micrófono y la vista previa de la captura.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    track(() => st.abierto);
    if (!st.abierto) pararGrabacion();
    cleanup(() => pararGrabacion());
  });

  if (!st.disponible) return null;

  // Mime acompaña la conversación: saluda al abrir, escucha mientras escribes, busca, responde o duda.
  const mime: EstadoMascota = st.grabando
    ? "escuchando"
    : st.cargando || st.escuchando
    ? "cargando"
    : st.error
      ? "sorprendida"
      : st.res
        ? st.res.responde
          ? "hablando"
          : "confundida"
        : st.pregunta.trim() || st.imagen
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
              <p class="tutor-nota">
                Busco en las lecciones, escenas, ejemplos, tareas y grabaciones de este curso y te digo dónde está cada cosa.
                {st.captura && " Puedes pegarme una captura del error"}
                {st.captura && st.voz ? " o hablarme." : st.captura ? "." : st.voz ? " También puedes hablarme." : ""}
              </p>
            </div>
            <form class="tutor-form" preventdefault:submit onSubmit$={preguntar}>
              <label for="tutor-q" class="sm muted">Tu pregunta</label>
              <textarea
                id="tutor-q"
                ref={campo}
                maxLength={400}
                placeholder={st.captura ? "Escribe tu pregunta o pega una captura (Ctrl+V)" : "Ej.: ¿cómo registro un servidor MCP en OpenCode?"}
                value={st.pregunta}
                onInput$={(_, el) => (st.pregunta = el.value)}
                onPaste$={(e: ClipboardEvent) => {
                  if (!st.captura) return;
                  const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
                  if (f) ponerImagen(f, "Captura pegada");
                }}
                onKeyDown$={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    preguntar();
                  }
                }}
              />
              {st.imagenUrl && (
                <div class="tutor-adjunto">
                  <img src={st.imagenUrl} alt="Vista previa de la captura" width={52} height={36} />
                  <span class="grow">{st.imagenNombre}</span>
                  <button type="button" class="icon-btn" aria-label="Quitar la captura" onClick$={quitarImagen}><Icon name="x" size={14} /></button>
                </div>
              )}
              {st.grabando && (
                <div class="tutor-grabando" role="status">
                  <span class="tutor-punto" aria-hidden="true" />
                  <span class="grow">Te escucho… {st.segundos}/{MAX_VOZ_S} s</span>
                  <button type="button" class="btn sm" onClick$={pararGrabacion}><Icon name="stop" size={14} /> Listo</button>
                </div>
              )}
              {st.escuchando && <p class="tutor-p" role="status">Pasando tu voz a texto…</p>}
              <div class="tutor-acciones">
                {st.captura && (
                  <label class="btn ghost sm tutor-subir" title="Adjuntar una captura de pantalla">
                    <Icon name="image" size={14} /> Captura
                    <input
                      type="file"
                      class="tutor-oculto"
                      accept="image/png,image/jpeg,image/webp"
                      onChange$={(_, el) => {
                        const f = el.files?.[0];
                        if (f) ponerImagen(f, f.name);
                        el.value = "";
                      }}
                    />
                  </label>
                )}
                {st.voz && !st.grabando && (
                  <button type="button" class="btn ghost sm" disabled={st.cargando || st.escuchando} onClick$={grabar} title="Hacer la pregunta hablando (hasta 30 s)">
                    <Icon name="mic" size={14} /> Hablar
                  </button>
                )}
                {st.redaccion && (
                  <label class="tutor-redactar">
                    <input type="checkbox" checked={st.redactar} onChange$={(_, el) => (st.redactar = el.checked)} />
                    Redactar con IA
                  </label>
                )}
                <span class="grow tutor-cuenta">{st.pregunta.length}/400</span>
                <button type="submit" class="btn sm" disabled={st.cargando || st.grabando || st.escuchando || (!st.pregunta.trim() && !st.imagen)}>
                  <Icon name="search" size={14} /> Preguntar
                </button>
              </div>
            </form>

            <div aria-live="polite">
              {st.cargando && <Loading lines={3} />}
              {!st.cargando && st.error && <p class="tutor-error" role="alert">{st.error}</p>}
              {!st.cargando && st.res && (
                <div class="tutor-res">
                  <p class="tutor-p">Preguntaste: <b>{st.hecha}</b></p>
                  {st.leido && (
                    <details class="tutor-leido">
                      <summary>Lo que leí en tu captura</summary>
                      <pre>{st.leido}</pre>
                    </details>
                  )}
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
