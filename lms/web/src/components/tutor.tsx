import { component$, noSerialize, useSignal, useStore, useStyles$, useVisibleTask$, $, type NoSerialize } from "@builder.io/qwik";
import { Link, useLocation } from "@builder.io/qwik-city";
import {
  ApiError,
  api,
  errMsg,
  type MimeBloque,
  type MimeContexto,
  type MimeRespuesta,
  type MimeTurno,
  type TutorFuente,
  type TutorRespuestaCaptura,
} from "~/lib/api";
import { Icon } from "./icon";
import { MascotaArpa, type EstadoMascota } from "./mascota-arpa";

// Mime, la tutora del LMS, como botón flotante en todas las pantallas del alumno.
//
// - Sabe dónde está el alumno (curso, lección, ejercicio) por la ruta: GET /api/v1/tutor-contexto.
// - Conversa: recuerda los últimos turnos (en el servidor, 24 h) y entiende el seguimiento.
// - Guía («¿qué hago ahora?»), busca en el curso con citas, lee capturas, escucha preguntas habladas y
//   escribe código que el servidor prueba antes de mostrarlo.
// - En un ejercicio calificado solo da pistas.
// Todo el texto se pinta como texto (nunca como HTML).
//
// TutorBoton es el botón «Pregúntale a Mime» de las páginas de curso y lección: abre el mismo panel.

const MAX_VOZ_S = 30;
const TIPOS_IMG = ["image/png", "image/jpeg", "image/webp"];
const EVENTO_ABRIR = "mime:abrir";
const OCULTO_KEY = "lms.mime.oculto";

const TIPO: Record<string, { label: string; icon: string }> = {
  leccion: { label: "Lección", icon: "book" },
  escena: { label: "Escena del LIVE", icon: "escena" },
  ejemplo: { label: "Ejemplo", icon: "code" },
  tarea: { label: "Tarea", icon: "task" },
  video: { label: "Grabación", icon: "video" },
};

const VERIF: Record<string, string> = {
  ejecutado: "Probado: corre",
  compilado: "Probado: compila",
  sintaxis: "Sintaxis correcta",
};

const CSS = `
.mime-fab { position: fixed; right: 1.1rem; bottom: 1.1rem; z-index: 35; display: flex; align-items: center; gap: .5rem; border: 1px solid var(--line2); background: var(--s1); color: var(--fg); border-radius: 999px; padding: .25rem .9rem .25rem .3rem; box-shadow: var(--shadow); cursor: pointer; font: inherit; font-size: .88rem; font-weight: 600; }
.mime-fab:hover { border-color: var(--accent); }
.mime-fab:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.mime-fab .mascota-arpa { flex: none; }
@media (max-width: 54rem) { .mime-fab { right: .8rem; padding-right: .3rem; } .mime-fab .mime-fab-txt { display: none; } }
@media (max-width: 40rem) { .mime-fab { bottom: calc(4.4rem + env(safe-area-inset-bottom)); } }
.drawer.mime-panel { width: min(32rem, 96vw); display: flex; flex-direction: column; gap: 0; padding: 0; overflow: hidden; }
.mime-cab { display: flex; align-items: center; gap: .6rem; padding: .7rem .8rem .6rem 1rem; border-bottom: 1px solid var(--line); }
.mime-cab h2 { margin: 0; font-size: 1rem; line-height: 1.2; }
.mime-cab .sub { font-size: .78rem; color: var(--muted); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mime-cab select { font-size: .78rem; padding: .1rem .3rem; max-width: 100%; }
.mime-hilo { flex: 1; overflow-y: auto; padding: .9rem 1rem; display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: .85rem; }
.mime-vacio { display: grid; gap: .7rem; justify-items: start; }
.mime-vacio p { margin: 0; font-size: .9rem; color: var(--muted); line-height: 1.5; }
.mime-sug { display: flex; flex-wrap: wrap; gap: .4rem; }
.mime-sug button { font: inherit; font-size: .82rem; border: 1px solid var(--line2); background: var(--s2); color: var(--fg); border-radius: 999px; padding: .3rem .7rem; cursor: pointer; text-align: left; }
.mime-sug button:hover { border-color: var(--accent); }
.mime-yo { justify-self: end; max-width: 85%; background: var(--accent-bg); color: var(--fg); border-radius: 14px 14px 4px 14px; padding: .5rem .75rem; font-size: .9rem; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.mime-yo img { display: block; max-width: 100%; height: auto; max-height: 9rem; object-fit: contain; border-radius: 8px; margin-bottom: .35rem; }
.mime-ella { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; }
.mime-txt { margin: 0; font-size: .92rem; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.mime-nota { font-size: .75rem; color: var(--muted); display: inline-flex; gap: .3rem; align-items: center; overflow-wrap: anywhere; }
.mime-code { border: 1px solid var(--line); border-radius: 10px; overflow: hidden; background: var(--s2); }
.mime-code-cab { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; padding: .35rem .5rem .35rem .7rem; border-bottom: 1px solid var(--line); font-size: .78rem; }
.mime-code-cab b { font-family: var(--mono, ui-monospace, monospace); font-weight: 600; }
.mime-code pre { margin: 0; padding: .6rem .75rem; overflow-x: auto; font-size: .8rem; line-height: 1.5; max-height: 22rem; }
.mime-v { display: inline-flex; align-items: center; gap: .25rem; border-radius: 999px; padding: .05rem .5rem; font-size: .72rem; font-weight: 600; }
.mime-v.ok { background: color-mix(in srgb, var(--ok) 16%, transparent); color: var(--ok); }
.mime-v.bad { background: color-mix(in srgb, var(--bad) 16%, transparent); color: var(--bad); }
.mime-v.nd { background: var(--s1); color: var(--muted); }
.mime-code details { border-top: 1px solid var(--line); font-size: .78rem; }
.mime-code details summary { cursor: pointer; padding: .35rem .7rem; color: var(--muted); }
.mime-code details pre { max-height: 10rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.mime-fuentes summary { cursor: pointer; font-size: .82rem; color: var(--muted); }
.mime-fuentes ol { list-style: none; margin: .4rem 0 0; padding: 0; display: grid; gap: .45rem; }
.mime-f { border: 1px solid var(--line); border-radius: 10px; background: var(--s1); padding: .5rem .65rem; font-size: .84rem; }
.mime-f-cab { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
.mime-f-cab a, .mime-f-cab b { font-weight: 650; color: var(--fg); }
.mime-f p { margin: .3rem 0 0; line-height: 1.45; overflow-wrap: anywhere; }
.mime-n { display: inline-grid; place-items: center; min-width: 1.25rem; height: 1.25rem; border-radius: 999px; background: var(--accent-bg); color: var(--accent); font-size: .72rem; font-weight: 700; }
.mime-acc { display: flex; flex-wrap: wrap; gap: .4rem; }
.mime-op { display: flex; gap: .2rem; align-items: center; font-size: .75rem; color: var(--faint); }
.mime-op button { border: 0; background: none; color: var(--faint); padding: .25rem; border-radius: 6px; cursor: pointer; }
.mime-op button:hover, .mime-op button[aria-pressed="true"] { color: var(--accent); }
.mime-leido summary { cursor: pointer; font-size: .8rem; color: var(--muted); }
.mime-leido pre { margin: .3rem 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: .78rem; color: var(--muted); background: var(--s2); border-radius: 8px; padding: .45rem .6rem; max-height: 8rem; overflow: auto; }
.mime-pie { border-top: 1px solid var(--line); padding: .6rem .8rem calc(.7rem + env(safe-area-inset-bottom)); display: grid; gap: .45rem; background: var(--s1); }
.mime-pie textarea { min-height: 2.8rem; max-height: 9rem; resize: vertical; }
.mime-fila { display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
.mime-esp { flex: 1; }
.mime-adj { display: flex; align-items: center; gap: .5rem; font-size: .8rem; color: var(--muted); }
.mime-adj img { width: 3rem; height: 2rem; object-fit: cover; border-radius: 6px; border: 1px solid var(--line); }
.mime-grab { display: flex; align-items: center; gap: .5rem; font-size: .85rem; font-variant-numeric: tabular-nums; }
.mime-punto { width: .6rem; height: .6rem; border-radius: 999px; background: var(--bad); animation: mime-latido 1s ease-in-out infinite; }
@keyframes mime-latido { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .mime-punto { animation: none; } }
.mime-subir { position: relative; }
.mime-oculto { position: absolute; inset: 0; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; opacity: 0; }
.mime-subir:focus-within { outline: 2px solid var(--accent); outline-offset: 2px; }
.mime-error { color: var(--bad); font-size: .85rem; margin: 0; }
.mime-pensando { margin: 0; font-size: .85rem; color: var(--muted); }
@media (max-width: 40rem) { .mime-pie textarea { font-size: 16px; } .mime-fila .btn { min-height: 40px; } }
`;

/** Botón «Pregúntale a Mime» dentro de una página: abre el panel flotante. */
export const TutorBoton = component$<{ curso: string }>(() => {
  return (
    <button type="button" class="btn ghost sm" onClick$={() => window.dispatchEvent(new CustomEvent(EVENTO_ABRIR))}>
      <Icon name="sparkles" size={14} /> Pregúntale a Mime
    </button>
  );
});

interface TurnoUI {
  rol: "alumno" | "mime";
  texto: string;
  imagenUrl?: string;
  res?: MimeRespuesta;
  leido?: string;
  vista?: boolean;
  opinion?: boolean;
}

// El historial guardado en el servidor es texto plano: el código va entre ``` y la captura empieza con
// «[captura] pregunta» seguida de lo leído. Se rearma para pintarlo igual que una respuesta nueva; el código
// del historial no lleva sello de verificación (ya no se sabe si se probó).
const RE_BLOQUE = /```([\w+#.-]*)\n([\s\S]*?)```/g;
function desdeHistorial(t: MimeTurno): TurnoUI {
  if (t.rol === "alumno") {
    if (t.texto.startsWith("[captura]")) {
      const [primera, ...resto] = t.texto.split("\n");
      const pregunta = primera.replace("[captura]", "").trim();
      return { rol: "alumno", texto: pregunta ? `📎 Captura · ${pregunta}` : "📎 Captura de pantalla", leido: resto.join("\n").trim() };
    }
    return { rol: "alumno", texto: t.texto };
  }
  const codigo: MimeBloque[] = [];
  const texto = t.texto
    .replace(RE_BLOQUE, (_, lenguaje: string, cod: string) => {
      codigo.push({ lenguaje, codigo: cod.replace(/\n$/, ""), verificacion: { estado: "", como: "" } as unknown as MimeBloque["verificacion"] });
      return "";
    })
    .trim();
  return { rol: "mime", texto, res: codigo.length ? { id: "", intencion: "codigo", texto, fuentes: [], codigo, ms: 0 } : undefined };
}

function estadoDe(turnos: TurnoUI[], escribiendo: boolean): EstadoMascota {
  const ult = turnos[turnos.length - 1];
  if (!ult) return escribiendo ? "escuchando" : "saludando";
  if (ult.rol === "mime" && ult.res) {
    if (ult.res.codigo?.[0]?.verificacion.estado === "ok") return "orgullosa";
    if (!ult.res.fuentes.length && !ult.res.codigo?.length && ult.res.intencion === "curso" && !ult.res.general) return "confundida";
    return "hablando";
  }
  return escribiendo ? "escuchando" : "reposo";
}

export const MimeFlotante = component$(() => {
  useStyles$(CSS);
  const loc = useLocation();
  const st = useStore<{
    ctx: MimeContexto | null;
    curso: string;
    oculto: boolean;
    abierto: boolean;
    cargando: boolean;
    texto: string;
    turnos: TurnoUI[];
    error: string;
    cargado: string; // curso cuyo historial ya se trajo
    imagen: NoSerialize<Blob> | undefined;
    imagenUrl: string;
    grabando: boolean;
    segundos: number;
    escuchando: boolean;
    mirando: boolean;
    grabador: NoSerialize<{ rec: MediaRecorder; stream: MediaStream; reloj: number; tope: number }> | undefined;
  }>({
    ctx: null, curso: "", oculto: false, abierto: false, cargando: false, texto: "", turnos: [], error: "", cargado: "",
    imagen: undefined, imagenUrl: "", grabando: false, segundos: 0, escuchando: false, mirando: false, grabador: undefined,
  });
  const campo = useSignal<HTMLTextAreaElement>();
  const hilo = useSignal<HTMLElement>();

  // Contexto de la pantalla: se pide en cada cambio de ruta (es una consulta barata).
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    const ruta = track(() => loc.url.pathname);
    if (ruta === "/" || ruta.startsWith("/live/")) {
      st.ctx = null;
      return;
    }
    try {
      st.oculto = localStorage.getItem(OCULTO_KEY) === "1";
    } catch {
      /* sin almacenamiento */
    }
    try {
      const c = await api.mimeContexto(ruta);
      st.ctx = c;
      const enCurso = ruta.startsWith("/courses/") || ruta.startsWith("/lessons/") || ruta.startsWith("/exercises/");
      if (c.disponible && c.curso && (!st.curso || enCurso)) st.curso = c.curso;
    } catch {
      st.ctx = null; // sin sesión o sin tutor
    }
  });

  // «Pregúntale a Mime» desde una página: abre el panel aunque el botón flotante esté escondido.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    const abrir = () => {
      st.oculto = false;
      st.abierto = true;
      try {
        localStorage.removeItem(OCULTO_KEY);
      } catch {
        /* sin almacenamiento */
      }
    };
    window.addEventListener(EVENTO_ABRIR, abrir);
    cleanup(() => window.removeEventListener(EVENTO_ABRIR, abrir));
  });

  // Al abrir (o cambiar de curso) se trae la conversación guardada.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    const abierto = track(() => st.abierto);
    const curso = track(() => st.curso);
    if (!abierto || !curso) return;
    setTimeout(() => campo.value?.focus(), 40);
    if (st.cargado === curso) return;
    st.cargado = curso;
    st.turnos = [];
    try {
      const h = await api.mimeHistorial(curso);
      st.turnos = h.turnos.map(desdeHistorial);
    } catch {
      /* conversación nueva */
    }
  });

  // El hilo baja solo cuando llega algo nuevo.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    track(() => st.turnos.length);
    track(() => st.cargando);
    requestAnimationFrame(() => hilo.value?.scrollTo({ top: hilo.value.scrollHeight }));
  });

  const quitarImagen = $(() => {
    if (st.imagenUrl) URL.revokeObjectURL(st.imagenUrl);
    st.imagen = undefined;
    st.imagenUrl = "";
  });

  const ponerImagen = $((f: Blob) => {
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
  });

  const enviar = $(async (forzado?: string) => {
    const msg = (forzado ?? st.texto).trim();
    const img = st.imagen;
    if ((!msg && !img) || st.cargando || !st.curso) return;
    st.error = "";
    st.cargando = true;
    st.texto = "";
    const yo: TurnoUI = { rol: "alumno", texto: msg || "¿Qué significa esta captura?" };
    if (img) yo.imagenUrl = URL.createObjectURL(img);
    st.turnos = [...st.turnos, yo];
    try {
      if (img) {
        st.mirando = true;
        quitarImagen();
        const r: TutorRespuestaCaptura = await api.tutorCaptura(st.curso, img, msg, !!st.ctx?.redaccion);
        const texto = r.responde ? r.redaccion || "Esto encontré en el material del curso:" : r.mensaje || "";
        st.turnos = [
          ...st.turnos,
          { rol: "mime", texto, leido: r.leido, vista: r.vista, res: { id: r.id, intencion: "curso", texto, fuentes: r.fuentes, video: r.video, ms: r.ms } },
        ];
      } else {
        const r = await api.mimeChat(st.curso, msg, st.ctx?.ejercicio);
        st.turnos = [...st.turnos, { rol: "mime", texto: r.texto, res: r }];
      }
    } catch (e) {
      st.error = e instanceof ApiError && e.status === 429 ? "Muchas preguntas seguidas. Espera un minuto." : errMsg(e);
    } finally {
      st.cargando = false;
      st.mirando = false;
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
    if (st.grabando || st.escuchando || st.cargando || !st.curso) return;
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
        st.error = "No se escuchó nada. Habla un poco más, cerca del micrófono.";
        return;
      }
      st.escuchando = true;
      try {
        const r = await api.tutorVoz(st.curso, audio);
        st.escuchando = false;
        if (!r.texto.trim()) {
          st.error = "No te entendí. Prueba de nuevo, más cerca del micrófono.";
          return;
        }
        await enviar(r.texto);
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

  // Escape cierra y devuelve el foco al botón flotante; al cerrar se suelta el micrófono.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    if (!track(() => st.abierto)) {
      pararGrabacion();
      return;
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        st.abierto = false;
        setTimeout(() => document.querySelector<HTMLElement>(".mime-fab")?.focus(), 30);
      }
    };
    document.addEventListener("keydown", tecla);
    cleanup(() => {
      document.removeEventListener("keydown", tecla);
      pararGrabacion();
    });
  });

  const nueva = $(async () => {
    if (!st.curso) return;
    try {
      await api.mimeOlvidar(st.curso);
    } catch {
      /* igual se limpia la vista */
    }
    st.turnos = [];
    st.error = "";
  });

  const opinar = $(async (i: number, util: boolean) => {
    const t = st.turnos[i];
    if (!t?.res?.id || t.opinion !== undefined) return;
    const copia = [...st.turnos];
    copia[i] = { ...t, opinion: util };
    st.turnos = copia;
    try {
      await api.mimeOpinion(st.curso, t.res.id, util);
    } catch {
      /* la opinión es opcional */
    }
  });

  const copiar = $(async (codigo: string, b: HTMLButtonElement) => {
    try {
      await navigator.clipboard.writeText(codigo);
      b.textContent = "Copiado";
      setTimeout(() => (b.textContent = "Copiar"), 1400);
    } catch {
      /* sin portapapeles */
    }
  });

  const ctx = st.ctx;
  if (!ctx?.disponible || !st.curso) return null;

  const mime: EstadoMascota = st.grabando
    ? "escuchando"
    : st.cargando || st.escuchando
      ? "pensando"
      : st.error
        ? "sorprendida"
        : estadoDe(st.turnos, !!st.texto.trim());

  const sugerencias = [
    "¿Qué hago ahora?",
    ctx.ejercicio ? "No entiendo qué pide este ejercicio" : "¿Qué vimos en la última clase?",
    ctx.codigo ? "Escribe en JavaScript una función que valide un correo" : "¿Cómo instalo lo que usamos en el curso?",
    ctx.captura ? "Me sale un error: te paso la captura" : "",
  ].filter(Boolean);

  const fuente = (f: TutorFuente) => {
    const t = TIPO[f.tipo] ?? TIPO.leccion;
    return (
      <li key={f.n} class="mime-f">
        <div class="mime-f-cab">
          <span class="mime-n">{f.n}</span>
          <span class="badge"><Icon name={t.icon} size={11} /> {t.label}</span>
          {f.url ? <Link href={f.url}>{f.cita}</Link> : <b>{f.cita}</b>}
        </div>
        <p>{f.extracto}</p>
      </li>
    );
  };

  const bloque = (b: MimeBloque, k: number) => {
    const v = b.verificacion;
    const marca = !v.estado
      ? null
      : v.estado === "ok"
        ? { txt: VERIF[v.como] ?? "Probado", cls: "ok", icon: "checkCircle" }
        : v.estado === "fallo"
          ? { txt: "Falló al probarlo", cls: "bad", icon: "alert" }
          : { txt: "Sin probar", cls: "nd", icon: "info" };
    const extra = v.estado === "ok" ? v.salida : v.detalle;
    return (
      <div key={k} class="mime-code">
        <div class="mime-code-cab">
          <b>{b.lenguaje || "código"}</b>
          {marca && (
            <span class={`mime-v ${marca.cls}`}>
              <Icon name={marca.icon} size={11} /> {marca.txt}
            </span>
          )}
          {b.corregido && <span class="sm muted">corregido tras probarlo</span>}
          <span class="mime-esp" />
          <button type="button" class="btn ghost sm" onClick$={(_, el) => copiar(b.codigo, el)}>Copiar</button>
        </div>
        <pre><code>{b.codigo}</code></pre>
        {extra && (
          <details>
            <summary>{v.estado === "ok" ? "Salida del programa" : v.estado === "fallo" ? "Error al probarlo" : "Por qué no se probó"}</summary>
            <pre>{extra}</pre>
          </details>
        )}
      </div>
    );
  };

  return (
    <>
      {!st.abierto && !st.oculto && (
        <button type="button" class="mime-fab" aria-label="Pregúntale a Mime" onClick$={() => (st.abierto = true)}>
          <MascotaArpa estado="saludando" tamano={40} etiqueta="" />
          <span class="mime-fab-txt">Pregúntale a Mime</span>
        </button>
      )}
      {st.abierto && (
        <>
          <div class="drawer-bg" onClick$={() => (st.abierto = false)} />
          <aside
            class="drawer mime-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mime-t"
          >
            <div class="mime-cab">
              <MascotaArpa estado={mime} tamano={48} etiqueta="" />
              <div style="flex:1;min-width:0">
                <h2 id="mime-t">Mime</h2>
                {(ctx.cursos?.length ?? 0) > 1 ? (
                  <select aria-label="Curso" value={st.curso} onChange$={(_, el) => (st.curso = el.value)}>
                    {ctx.cursos!.map((c) => (
                      <option key={c.id} value={c.id}>{c.titulo}</option>
                    ))}
                  </select>
                ) : (
                  <span class="sub">{ctx.curso_titulo}</span>
                )}
              </div>
              <button type="button" class="icon-btn" title="Empezar de nuevo" aria-label="Empezar una conversación nueva" onClick$={nueva}><Icon name="refresh" /></button>
              <button
                type="button"
                class="icon-btn"
                title="Esconder el botón flotante"
                aria-label="Esconder el botón flotante (vuelve con «Pregúntale a Mime» en el curso)"
                onClick$={() => {
                  st.oculto = true;
                  st.abierto = false;
                  try {
                    localStorage.setItem(OCULTO_KEY, "1");
                  } catch {
                    /* sin almacenamiento */
                  }
                }}
              >
                <Icon name="eyeOff" />
              </button>
              <button type="button" class="icon-btn" aria-label="Cerrar" onClick$={() => (st.abierto = false)}><Icon name="x" /></button>
            </div>

            <div class="mime-hilo" ref={hilo} aria-live="polite">
              {st.turnos.length === 0 && !st.cargando && (
                <div class="mime-vacio">
                  <p>
                    Hola, soy Mime. Te digo qué te toca, busco cualquier tema en las clases y grabaciones de tu curso
                    {ctx.captura ? ", leo capturas de tu error" : ""}
                    {ctx.codigo ? " y escribo código que pruebo antes de dártelo" : ""}.
                    {ctx.ejercicio ? " En este ejercicio te doy pistas, no la respuesta." : ""}
                  </p>
                  <div class="mime-sug">
                    {sugerencias.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick$={() => {
                          if (s.startsWith("Me sale un error")) {
                            st.texto = "Me sale este error, ¿qué hago?";
                            campo.value?.focus();
                          } else enviar(s);
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {st.turnos.map((t, i) =>
                t.rol === "alumno" ? (
                  <div key={i} class="mime-yo">
                    {t.imagenUrl && <img src={t.imagenUrl} alt="Tu captura" width={240} height={140} />}
                    {t.texto}
                    {t.leido && (
                      <details class="mime-leido">
                        <summary>Lo que leí</summary>
                        <pre>{t.leido}</pre>
                      </details>
                    )}
                  </div>
                ) : (
                  <div key={i} class="mime-ella">
                    {t.res?.general && (
                      <span class="mime-nota"><Icon name="info" size={12} /> No está en tu curso: respuesta general</span>
                    )}
                    {t.res?.consulta && <span class="mime-nota"><Icon name="search" size={12} /> Busqué: {t.res.consulta}</span>}
                    {t.texto && <p class="mime-txt">{t.texto}</p>}
                    {t.leido && (
                      <details class="mime-leido">
                        <summary>{t.vista ? "Lo que vi en tu imagen" : "Lo que leí en tu captura"}</summary>
                        <pre>{t.leido}</pre>
                      </details>
                    )}
                    {t.res?.codigo?.map(bloque)}
                    {!!t.res?.acciones?.length && (
                      <div class="mime-acc">
                        {t.res.acciones.map((a) => (
                          <Link key={a.url} class="btn ghost sm" href={a.url} onClick$={() => (st.abierto = false)}>{a.etiqueta}</Link>
                        ))}
                      </div>
                    )}
                    {!!t.res?.fuentes.length && (
                      <details class="mime-fuentes" open={!t.res.codigo?.length && t.res.fuentes.length <= 3}>
                        <summary>Fuentes del curso ({t.res.fuentes.length})</summary>
                        <ol>{t.res.fuentes.map(fuente)}</ol>
                      </details>
                    )}
                    {t.res?.video && (
                      <span class="mime-nota">
                        <Icon name="video" size={12} /> También lo explicó el instructor:{" "}
                        {t.res.video.url ? <Link href={t.res.video.url}>{t.res.video.cita}</Link> : t.res.video.cita}
                      </span>
                    )}
                    {t.res?.id && (
                      <div class="mime-op">
                        <span>¿Te sirvió?</span>
                        <button type="button" aria-label="Me sirvió" aria-pressed={t.opinion === true} onClick$={() => opinar(i, true)}><Icon name="thumbUp" size={14} /></button>
                        <button type="button" aria-label="No me sirvió" aria-pressed={t.opinion === false} onClick$={() => opinar(i, false)}><Icon name="thumbDown" size={14} /></button>
                      </div>
                    )}
                  </div>
                ),
              )}
              {(st.cargando || st.escuchando) && (
                <p class="mime-pensando" role="status">{st.escuchando ? "Pasando tu voz a texto…" : st.mirando ? "Mirando tu imagen… si es una foto puede tardar hasta un minuto." : "Mime está pensando…"}</p>
              )}
              {st.error && <p class="mime-error" role="alert">{st.error}</p>}
            </div>

            <form class="mime-pie" preventdefault:submit onSubmit$={() => enviar()}>
              {st.imagenUrl && (
                <div class="mime-adj">
                  <img src={st.imagenUrl} alt="Vista previa de la captura" width={48} height={32} />
                  <span class="mime-esp">Captura lista para enviar</span>
                  <button type="button" class="icon-btn" aria-label="Quitar la captura" onClick$={quitarImagen}><Icon name="x" size={14} /></button>
                </div>
              )}
              {st.grabando ? (
                <div class="mime-grab" role="status">
                  <span class="mime-punto" aria-hidden="true" />
                  <span class="mime-esp">Te escucho… {st.segundos}/{MAX_VOZ_S} s</span>
                  <button type="button" class="btn sm" onClick$={pararGrabacion}><Icon name="stop" size={14} /> Listo</button>
                </div>
              ) : (
                <textarea
                  ref={campo}
                  aria-label="Tu mensaje para Mime"
                  maxLength={4000}
                  rows={2}
                  placeholder={ctx.captura ? "Pregunta, pide código o pega una captura (Ctrl+V)" : "Pregunta o pide código"}
                  value={st.texto}
                  onInput$={(_, el) => (st.texto = el.value)}
                  onPaste$={(e: ClipboardEvent) => {
                    if (!ctx.captura) return;
                    const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
                    if (f) ponerImagen(f);
                  }}
                  onKeyDown$={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                />
              )}
              <div class="mime-fila">
                {ctx.captura && (
                  <label class="btn ghost sm mime-subir" title="Adjuntar una captura de pantalla">
                    <Icon name="image" size={14} /> Captura
                    <input
                      type="file"
                      class="mime-oculto"
                      accept="image/png,image/jpeg,image/webp"
                      onChange$={(_, el) => {
                        const f = el.files?.[0];
                        if (f) ponerImagen(f);
                        el.value = "";
                      }}
                    />
                  </label>
                )}
                {ctx.voz && !st.grabando && (
                  <button type="button" class="btn ghost sm" disabled={st.cargando || st.escuchando} onClick$={grabar} title="Pregunta hablando (hasta 30 s)">
                    <Icon name="mic" size={14} /> Hablar
                  </button>
                )}
                <span class="mime-esp" />
                <button type="submit" class="btn sm" disabled={st.cargando || st.grabando || st.escuchando || (!st.texto.trim() && !st.imagen)}>
                  <Icon name="send" size={14} /> Enviar
                </button>
              </div>
            </form>
          </aside>
        </>
      )}
    </>
  );
});
