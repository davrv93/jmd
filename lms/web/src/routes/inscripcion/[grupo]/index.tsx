import { component$, useContext, useSignal, useStore, useVisibleTask$, $ } from "@builder.io/qwik";
import { useLocation, type DocumentHead, type StaticGenerateHandler } from "@builder.io/qwik-city";
import { api, ApiError, errMsg, type Inscripcion, type PendientePago, type SorteoAviso } from "~/lib/api";
import { SessionContext } from "~/lib/session";
import { getParam, pathId, setTitle } from "~/lib/url";
import { Icon } from "~/components/icon";
import { ErrorState, Loading } from "~/components/ui";
import { huellaDispositivo, mensajePago, pagarConCulqi } from "~/lib/culqi";

// Inscripción por enlace (/inscripcion/<grupo>/): nombre completo, correo y contraseña crean la cuenta
// ya dentro del grupo. Quien ya tiene cuenta entra y pulsa «Unirme». No pide código: el enlace es la
// invitación y el servidor solo lo acepta para los grupos con la inscripción abierta.

const FECHA = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "America/Lima" });

export default component$(() => {
  const loc = useLocation();
  const session = useContext(SessionContext);
  const st = useStore<{ info: Inscripcion | null; error: string; grupo: string }>({ info: null, error: "", grupo: "" });
  const form = useStore({ name: "", email: "", password: "" });
  const error = useSignal("");
  const yaTiene = useSignal(false);
  const busy = useSignal(false);
  // Si el curso tiene sorteo, el cupo queda jugado AHÍ MISMO con el número
  // aleatorio: primero se muestra el número y recién después se entra al curso.
  const sorteoAviso = useSignal<SorteoAviso | null>(null);
  const cursosPend = useSignal<string[]>([]);
  // Vacantes gratuitas agotadas: la cuenta queda creada y se coordina el pago por WhatsApp.
  const pago = useSignal<PendientePago | null>(null);
  // Grupo que cobra en línea (Culqi): en qué va el pago y, al aprobarse, su código y los cursos a los que entra.
  const fase = useSignal<"" | "abriendo" | "cobrando" | "banco">("");
  const pagado = useSignal<{ cargo: string; cursos: string[] } | null>(null);

  // Enlaces personalizados: /inscripcion/<grupo>/?nombre=Ana+Torres&correo=ana@x.com
  // (lo que reparte el instructor; el alumno solo confirma y crea su clave).
  // getParam() lee de `location`: en estas rutas loc.url devuelve la plantilla.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    const nombre = getParam("nombre").trim();
    const correo = getParam("correo").trim();
    if (nombre && !form.name) form.name = nombre;
    if (correo && !form.email) form.email = correo;
  });

  const load = $(async () => {
    st.error = "";
    st.grupo = pathId("inscripcion");
    try {
      st.info = await api.inscripcion(st.grupo);
      setTitle(`Inscripción · ${st.info.nombre}`);
      // El antifraude de Culqi pide la huella del dispositivo: se prepara antes de que el alumno pulse pagar.
      if (st.info.pago) void huellaDispositivo(st.info.pago.culqi_publica);
    } catch (e) {
      st.error = e instanceof ApiError && e.status === 404 ? "Esta inscripción está cerrada o el enlace no es correcto. Pide el enlace actualizado a tu instructor." : errMsg(e);
    }
  });
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => loc.url.pathname);
    await load();
  });

  const irAlCurso = $((cursos: string[]) => {
    location.href = cursos.length ? `/courses/${encodeURIComponent(cursos[0])}/` : "/courses/";
  });

  // Tras un pago aprobado: sorteo si el curso lo tiene; si no, aviso con el código del pago y botón al curso.
  const trasPagar = $((cargo: string | undefined, cursos: string[], sorteo: SorteoAviso | undefined) => {
    if (sorteo) {
      sorteoAviso.value = sorteo;
      cursosPend.value = cursos;
    } else {
      pagado.value = { cargo: cargo || "", cursos };
    }
  });

  // Cobro con Culqi. El botón queda libre mientras el checkout está abierto: si el alumno lo cierra, vuelve a pulsar.
  const pagar = $(async (conCuenta: boolean) => {
    const p = st.info?.pago;
    if (!p || fase.value) return;
    error.value = "";
    yaTiene.value = false;
    fase.value = "abriendo";
    const grupo = st.grupo;
    const datos = { name: form.name, email: form.email.trim(), password: form.password };
    try {
      const comun = {
        publica: p.culqi_publica,
        soles: p.precio,
        email: conCuenta ? session.me?.email || "" : datos.email,
        descripcion: `Inscripción ${st.info?.nombre || grupo}`,
        alAbrir: () => {
          if (fase.value === "abriendo") fase.value = "";
        },
        alCobrar: () => {
          fase.value = "cobrando";
        },
        alBanco: () => {
          fase.value = "banco";
        },
      };
      if (conCuenta) {
        const r = await pagarConCulqi({ ...comun, enviar: (e) => api.unirsePagando(grupo, e) });
        if (session.me && r.cohorts) session.me = { ...session.me, cohorts: r.cohorts };
        if (r.ya_inscrito) await irAlCurso(r.cursos || []);
        else await trasPagar(r.cargo, r.cursos || [], r.sorteo);
      } else {
        const r = await pagarConCulqi({ ...comun, enviar: (e) => api.inscribirsePagando(grupo, { ...datos, ...e }) });
        if (r.user) session.me = r.user;
        await trasPagar(r.cargo, r.cursos || [], r.sorteo);
      }
    } catch (e) {
      yaTiene.value = e instanceof ApiError && e.code === "ya_registrado";
      error.value = mensajePago(e);
    } finally {
      fase.value = "";
    }
  });

  const inscribirme = $(async () => {
    if (st.info?.pago) return pagar(false);
    error.value = "";
    yaTiene.value = false;
    busy.value = true;
    try {
      const r = await api.inscribirse(st.grupo, { name: form.name, email: form.email, password: form.password });
      session.me = r.user;
      if (r.pendiente_pago) {
        pago.value = r;
      } else if (r.sorteo) {
        sorteoAviso.value = r.sorteo;
        cursosPend.value = r.cursos;
      } else {
        await irAlCurso(r.cursos);
      }
    } catch (e) {
      yaTiene.value = e instanceof ApiError && e.code === "ya_registrado";
      error.value = errMsg(e);
    } finally {
      busy.value = false;
    }
  });

  const unirme = $(async () => {
    if (st.info?.pago) return pagar(true);
    error.value = "";
    busy.value = true;
    try {
      const r = await api.unirse(st.grupo);
      if (session.me) session.me = { ...session.me, cohorts: r.cohorts };
      if (r.pendiente_pago) {
        pago.value = r;
      } else if (r.sorteo) {
        sorteoAviso.value = r.sorteo;
        cursosPend.value = r.cursos;
      } else {
        await irAlCurso(r.cursos);
      }
    } catch (e) {
      error.value = errMsg(e);
    } finally {
      busy.value = false;
    }
  });

  if (st.error) return <ErrorState message={st.error} retry$={load} />;
  if (!st.info || !session.loaded) return <Loading lines={6} />;
  const info = st.info;
  const me = session.me;
  const dentro = !!me && me.cohorts.includes(info.grupo);
  const pendiente = !!me && !dentro && me.cohorts.includes(`${info.grupo}-pago`);
  const cupos = info.cupos;
  const waGeneral = info.whatsapp
    ? `https://wa.me/${info.whatsapp}?text=${encodeURIComponent(`Hola, quiero inscribirme al ${info.nombre} de Programación agéntica y coordinar el pago.`)}`
    : "";
  const curso = info.cursos[0];
  const entrar = `/?next=${encodeURIComponent(`/inscripcion/${info.grupo}/`)}`;

  const precio = info.pago?.precio || 0;
  const textoPago =
    fase.value === "abriendo"
      ? "Abriendo el pago…"
      : fase.value === "cobrando"
        ? "Confirmando tu pago…"
        : fase.value === "banco"
          ? "Confirma el pago con tu banco…"
          : "";
  const titulo = curso.title.split(" · ");
  return (
    <div class="hte">
      <section class="hte-hero">
        <p class="hte-eyebrow">Inscripción · {info.nombre}</p>
        <h1 class="hte-title">{titulo[0]} {titulo.length > 1 && <span class="neon">!</span>}</h1>
        {titulo.length > 1 && <p class="hte-sub">{titulo.slice(1).join(" · ")}</p>}
        {curso.description && <p class="hte-desc">{curso.description}</p>}
        {curso.fechas.length > 0 && (
          <ul class="hte-fechas">
            {curso.fechas.map((f, i) => (
              <li key={f}>
                <Icon name="calendar" size={13} /> Clase {i + 1}: {FECHA.format(new Date(f))}
              </li>
            ))}
          </ul>
        )}
        {cupos && (
          <p class="hte-cupos" role="status" style={{ marginTop: ".9rem", fontWeight: 700 }}>
            {cupos.quedan > 0
              ? <>🎟️ Quedan <b>{cupos.quedan}</b> de {cupos.total} vacantes gratuitas</>
              : precio
                ? <>Las {cupos.total} vacantes gratuitas ya se ocuparon. Inscríbete pagando S/ {precio} con tarjeta o Yape y entras al instante.</>
                : <>Las {cupos.total} vacantes gratuitas ya se ocuparon. Puedes inscribirte: para completar tu inscripción envía un WhatsApp y coordina el pago.</>}
          </p>
        )}
        {precio > 0 && !cupos && (
          <p class="hte-cupos" style={{ marginTop: ".9rem", fontWeight: 700 }}>
            Inscripción S/ {precio}: pagas con tarjeta o Yape y entras al curso al instante.
          </p>
        )}
      </section>
      <div class="login">
        <div class="card" style="padding:1.1rem 1.2rem">
          {pagado.value ? (
            <div style={{ margin: 0 }} role="status">
              <p style={{ marginTop: 0, flexWrap: "nowrap", alignItems: "flex-start" }} class="row">
                <Icon name="checkCircle" class="ok" /> <b>Pago aprobado. Ya estás en el {info.nombre}.</b>
              </p>
              <p class="sm muted">
                {me ? <>Entras siempre con <b>{me.email}</b> y tu contraseña.</> : <>Entras con tu correo y tu contraseña.</>}
                {pagado.value.cargo && (
                  <>
                    {" "}Código de tu pago: <code>{pagado.value.cargo}</code>. Guárdalo por si necesitas escribirnos.
                  </>
                )}
              </p>
              <button type="button" class="btn" style={{ width: "100%", justifyContent: "center" }} onClick$={() => irAlCurso(pagado.value!.cursos)}>
                Ir al curso
              </button>
            </div>
          ) : pago.value || (pendiente && !precio) ? (
            <div style={{ margin: 0 }}>
              <p style={{ marginTop: 0 }}>
                <b>Tu cuenta ya está creada.</b> {pago.value?.mensaje || `Las vacantes gratuitas del ${info.nombre} ya se ocuparon. Para completar tu inscripción envía un WhatsApp y coordina el pago.`}
              </p>
              <p class="sm muted">Cuando se confirme tu pago, el curso aparece en tu cuenta. Entras con tu correo y la contraseña que acabas de crear.</p>
              {(pago.value?.whatsapp || waGeneral) && (
                <a class="btn" style={{ width: "100%", justifyContent: "center", background: "#25d366", borderColor: "#25d366" }} href={pago.value?.whatsapp || waGeneral} target="_blank" rel="noopener">
                  Enviar WhatsApp y coordinar el pago
                </a>
              )}
            </div>
          ) : sorteoAviso.value ? (
            <div style={{ margin: 0 }}>
              <p class="sm" style={{ marginTop: 0 }}>
                {sorteoAviso.value.ganador
                  ? <>¡Ganaste el sorteo del <b>{sorteoAviso.value.titulo}</b>! Tu cupo ya está en esta cuenta.</>
                  : <>¡Listo! Te anotaste en el sorteo con tu cupo del <b>{sorteoAviso.value.titulo}</b>.</>}
              </p>
              <div style={{ border: "1.5px dashed var(--line, #dde4ec)", borderRadius: 12, padding: ".9rem 1rem", margin: ".6rem 0", textAlign: "center" }}>
                <p class="xs muted" style={{ margin: 0, letterSpacing: ".14em", textTransform: "uppercase" }}>Tu número de sorteo</p>
                <p style={{ margin: ".25rem 0 0", fontSize: "2.6rem", fontWeight: 800, lineHeight: 1 }}>{sorteoAviso.value.numero}</p>
                {sorteoAviso.value.codigo && (
                  <p style={{ margin: ".5rem 0 0" }}>Código de tu ticket: <code style="font-size:1.05rem;font-weight:700">{sorteoAviso.value.codigo}</code></p>
                )}
                <p class="xs muted" style={{ margin: ".35rem 0 0" }}>Se fijaron al anotarte y no cambian: si ganas, es tu número.</p>
              </div>
              <button type="button" class="btn" style={{ width: "100%", justifyContent: "center" }} onClick$={() => irAlCurso(cursosPend.value)}>
                Ir al curso
              </button>
            </div>
          ) : dentro ? (
            <>
              <p style="margin-top:0">
                Ya estás en el <b>{info.nombre}</b>, {me!.name.split(" ")[0]}.
              </p>
              <button type="button" class="btn" style="width:100%;justify-content:center" onClick$={() => irAlCurso(info.cursos.map((c) => c.slug || c.id))}>
                Ir al curso
              </button>
            </>
          ) : me ? (
            <>
              <p style="margin-top:0">
                Entraste como <b>{me.name}</b> ({me.email}). Súmate al <b>{info.nombre}</b> con tu misma cuenta: no pierdes lo que ya tenías.
              </p>
              {error.value && (
                <p class="sm bad row" style="flex-wrap:nowrap" role="alert"><Icon name="alert" /> {error.value}</p>
              )}
              <button type="button" class="btn" style="width:100%;justify-content:center" disabled={busy.value || !!fase.value} onClick$={unirme}>
                {busy.value ? "Uniéndote…" : textoPago || (precio ? `Pagar S/ ${precio} y unirme` : `Unirme al ${info.nombre}`)}
              </button>
              {precio > 0 && <MediosPago prueba={!!info.pago?.prueba} />}
            </>
          ) : (
            <form preventdefault:submit onSubmit$={inscribirme}>
              <label for="name" style="margin-top:0">Nombre completo</label>
              <input id="name" required minLength={5} maxLength={80} autoComplete="name" placeholder="Nombres y apellidos" value={form.name} onInput$={(_, el) => (form.name = el.value)} />
              <div class="hint">Así saldrá en tu certificado.</div>
              <label for="email">Correo</label>
              <input id="email" type="email" required autoComplete="email" value={form.email} onInput$={(_, el) => (form.email = el.value)} />
              <label for="password">Crea una contraseña</label>
              <input id="password" type="password" required minLength={8} autoComplete="new-password" value={form.password} onInput$={(_, el) => (form.password = el.value)} />
              <div class="hint">Mínimo 8 caracteres. La usarás para entrar a las clases.</div>
              {error.value && (
                <p class="sm bad row" style="flex-wrap:nowrap" role="alert"><Icon name="alert" /> {error.value}</p>
              )}
              {yaTiene.value && (
                <a class="btn ghost" style="width:100%;justify-content:center;margin-top:.5rem" href={entrar}>
                  Entrar con mi cuenta
                </a>
              )}
              <button type="submit" class="btn" style="width:100%;justify-content:center;margin-top:.9rem" disabled={busy.value || !!fase.value}>
                {busy.value ? "Inscribiendo…" : textoPago || (precio ? `Pagar S/ ${precio} y crear mi cuenta` : "Inscribirme")}
              </button>
              {precio > 0 && <MediosPago prueba={!!info.pago?.prueba} />}
            </form>
          )}
        </div>
        {!me && (
          <p class="xs muted" style="text-align:center;margin-top:.8rem">
            ¿Ya tienes cuenta de un curso anterior? <a href={entrar}>Entra con ella</a> y te sumas al {info.nombre}.
          </p>
        )}
      </div>
    </div>
  );
});

// Pie del botón de pago: medios aceptados y, con llaves de prueba, que no se cobra de verdad.
const MediosPago = component$<{ prueba: boolean }>(({ prueba }) => (
  <p class="xs muted" style={{ textAlign: "center", margin: ".6rem 0 0", lineHeight: 1.4 }}>
    <Icon name="lock" size={12} /> Pago seguro con Culqi: tarjeta Visa, Mastercard, Amex, Diners o Yape.
    {prueba && (
      <>
        <br />
        <b>Modo prueba:</b> usa una tarjeta de prueba de Culqi, no se cobra de verdad.
      </>
    )}
  </p>
));

export const onStaticGenerate: StaticGenerateHandler = async () => ({ params: [{ grupo: "_" }] });

export const head: DocumentHead = { title: "Inscripción" };
