import { component$, useStore, useVisibleTask$, $ } from "@builder.io/qwik";
import { api, errMsg, requireLogin, type PagosAdmin, type PagoRegistro } from "~/lib/api";
import { Icon } from "./icon";
import { Help } from "./help-tip";

// Tarjeta «Pago en línea (Culqi)» del panel del instructor (admin). Las llaves de Culqi y el precio de cada grupo
// con la inscripción abierta viven en la base del LMS. La llave secreta nunca vuelve al navegador: solo su pista.
// Con precio y llaves puestas, /inscripcion/<grupo>/ cobra con tarjeta o Yape y el alumno entra al instante.

interface St {
  loaded: boolean;
  loadError: string;
  cfg: PagosAdmin | null;
  publica: string; // vacío = conservar la guardada
  secreta: string; // vacío = conservar la guardada
  precios: Record<string, number>;
  dirty: boolean;
  saving: boolean;
  error: string;
  saved: string;
  quitar: boolean;
}

const FECHA = new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeStyle: "short", timeZone: "America/Lima" });

const ESTADO: Record<PagoRegistro["estado"], { t: string; c: string }> = {
  pagado: { t: "Pagado", c: "ok" },
  rechazado: { t: "Rechazado", c: "bad" },
  error: { t: "Sin confirmar", c: "warn" },
  reservado: { t: "En curso", c: "" },
};

export const PagoCulqi = component$(() => {
  const st = useStore<St>({
    loaded: false,
    loadError: "",
    cfg: null,
    publica: "",
    secreta: "",
    precios: {},
    dirty: false,
    saving: false,
    error: "",
    saved: "",
    quitar: false,
  });

  const aplicar = $((c: PagosAdmin) => {
    st.cfg = c;
    st.publica = "";
    st.secreta = "";
    st.precios = Object.fromEntries(c.grupos.map((g) => [g.id, g.precio || 0]));
    st.dirty = false;
    st.loaded = true;
  });

  const load = $(async () => {
    st.loadError = "";
    try {
      await aplicar(await api.adminPagos());
    } catch (e) {
      if (!requireLogin(e)) st.loadError = errMsg(e);
    }
  });
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async () => {
    await load();
  });

  const guardar = $(async () => {
    st.saving = true;
    st.error = "";
    st.saved = "";
    const llaveNueva = st.secreta.trim() !== "";
    try {
      const precios: Record<string, number> = {};
      for (const [g, n] of Object.entries(st.precios)) if (n > 0) precios[g] = Math.round(n);
      await aplicar(await api.guardarPagos({ publica: st.publica.trim() || undefined, secreta: st.secreta.trim() || undefined, precios }));
      const cobran = Object.keys(precios).length;
      st.saved = `${llaveNueva ? "Culqi aceptó la llave secreta. " : ""}Guardado: ${
        cobran === 0 ? "ningún grupo cobra la inscripción." : cobran === 1 ? "1 grupo cobra la inscripción en línea." : `${cobran} grupos cobran la inscripción en línea.`
      }`;
      setTimeout(() => (st.saved = ""), 7000);
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    } finally {
      st.saving = false;
    }
  });

  const quitar = $(async () => {
    if (!st.quitar) {
      st.quitar = true;
      setTimeout(() => (st.quitar = false), 4000);
      return;
    }
    st.quitar = false;
    st.saving = true;
    st.error = "";
    try {
      await aplicar(await api.quitarLlavesCulqi());
      st.saved = "Llaves quitadas. Las inscripciones vuelven a ser gratuitas o por WhatsApp, como antes.";
      setTimeout(() => (st.saved = ""), 7000);
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    } finally {
      st.saving = false;
    }
  });

  const c = st.cfg;
  const puestas = !!c?.publica && !!c.secreta_puesta;
  const prueba = c?.modo === "prueba";
  const faltaPar = !puestas && (st.publica.trim() === "") !== (st.secreta.trim() === "");

  return (
    <section class="studio-card ia-card" aria-labelledby="pc-t" data-testid="pago-culqi">
      <div class="studio-card__bar">
        <Icon name="store" size={14} />
        <span id="pc-t">Pago en línea (Culqi)</span>
        <span class="studio-right">
          <span class={`studio-state ${st.loaded ? (puestas ? (prueba ? "warn" : "ok") : "") : ""}`} role="status">
            <Icon name={st.loaded ? (puestas ? "plug" : "plugOff") : "loader"} size={13} />
            {st.loaded ? (puestas ? (prueba ? "Modo prueba" : "Cobrando de verdad") : "Sin llaves") : "Cargando"}
          </span>
          <Help title="Cómo funciona">
            <p>
              Pon las dos llaves de <b>CulqiPanel → Desarrollo → API Keys</b> y el precio de cada grupo. El enlace{" "}
              <code>/inscripcion/&lt;grupo&gt;/</code> pasa a cobrar con <b>tarjeta o Yape</b> y el alumno entra al curso al instante.
            </p>
            <p>
              Con llaves de prueba (<code>pk_test_</code>) nadie paga de verdad: sirve para ensayar con las tarjetas de prueba de Culqi. Las de producción
              (<code>pk_live_</code>) las da Culqi cuando valida tu negocio.
            </p>
            <p>Si el grupo tiene vacantes gratuitas, cobra recién cuando se acaban. Precio 0 = inscripción gratuita.</p>
          </Help>
        </span>
      </div>

      {st.loadError && (
        <div class="studio-strip bad" role="alert">
          <Icon name="alert" size={15} />
          <span>No se pudo cargar: {st.loadError}</span>
          <button type="button" class="btn ghost sm" onClick$={load}>
            <Icon name="refresh" size={13} /> Reintentar
          </button>
        </div>
      )}

      {st.loaded && c && (
        <form class="ia-form pc-form" preventdefault:submit onSubmit$={guardar} aria-busy={st.saving}>
          <div class="pc-llaves">
            <div>
              <label for="pc-publica">Llave pública</label>
              <input
                id="pc-publica"
                class="mono"
                autoComplete="off"
                spellcheck={false}
                placeholder={c.publica || "pk_test_…"}
                value={st.publica}
                onInput$={(_, el) => {
                  st.publica = el.value;
                  st.dirty = true;
                }}
              />
            </div>
            <div>
              <label for="pc-secreta">Llave secreta</label>
              <input
                id="pc-secreta"
                class="mono"
                type="password"
                autoComplete="new-password"
                spellcheck={false}
                placeholder={c.secreta_puesta ? `Guardada ${c.secreta_pista}` : "sk_test_…"}
                value={st.secreta}
                onInput$={(_, el) => {
                  st.secreta = el.value;
                  st.dirty = true;
                }}
              />
            </div>
          </div>
          <div class="hint">
            Vacío = conservar la guardada. Al guardar una llave secreta nueva, el LMS la prueba con Culqi antes de aceptarla.
            {puestas && c.por && (
              <>
                {" "}
                Última vez: {c.por}
                {c.fecha && <>, {FECHA.format(new Date(c.fecha))}</>}
              </>
            )}
          </div>

          <fieldset class="ds-grupos">
            <legend>Precio de la inscripción por grupo</legend>
            {c.grupos.length === 0 && <div class="hint">Ningún grupo tiene la inscripción por enlace abierta.</div>}
            <div class="pc-precios">
              {c.grupos.map((g) => {
                const n = st.precios[g.id] || 0;
                return (
                  <div key={g.id} class={`pc-precio${n > 0 ? " on" : ""}`}>
                    <label for={`pc-p-${g.id}`}>
                      <b>{g.nombre}</b>
                      <small>
                        {g.cursos.join(" · ")}
                        {g.cupos_gratis ? ` · cobra al acabarse sus ${g.cupos_gratis} vacantes gratuitas` : ""}
                      </small>
                    </label>
                    <span class="pc-monto">
                      <span aria-hidden="true">S/</span>
                      <input
                        id={`pc-p-${g.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={5000}
                        step={1}
                        value={n || ""}
                        placeholder="Gratis"
                        aria-label={`Precio del ${g.nombre} en soles`}
                        onInput$={(_, el) => {
                          st.precios = { ...st.precios, [g.id]: Math.max(0, Math.floor(Number(el.value) || 0)) };
                          st.dirty = true;
                        }}
                      />
                    </span>
                  </div>
                );
              })}
            </div>
            <div class="hint">Mínimo S/ 3 (lo que acepta Culqi). Sin llaves puestas, ningún grupo cobra aunque tenga precio.</div>
          </fieldset>

          <div class="studio-actions">
            <button type="submit" class="btn" disabled={st.saving || !st.dirty || faltaPar} aria-busy={st.saving}>
              {st.saving ? <Icon name="loader" size={14} class="studio-spin" /> : <Icon name="check" size={14} />}
              {st.saving ? "Guardando" : st.secreta.trim() ? "Guardar y probar" : "Guardar"}
            </button>
            {puestas && (
              <button type="button" class={`btn ${st.quitar ? "danger" : "ghost"}`} disabled={st.saving} onClick$={quitar}>
                <Icon name="trash" size={14} /> {st.quitar ? "Pulsa otra vez para quitarlas" : "Quitar llaves"}
              </button>
            )}
            {faltaPar && <span class="xs faint">Pega las dos llaves</span>}
            {!faltaPar && st.dirty && !st.saving && <span class="xs faint">Cambios sin guardar</span>}
          </div>

          {st.error && (
            <div class="studio-strip bad" role="alert">
              <Icon name="alert" size={15} />
              <span>{st.error}</span>
            </div>
          )}
          {st.saved && (
            <div class="studio-strip ok" role="status" aria-live="polite">
              <Icon name="checkCircle" size={15} />
              <span>{st.saved}</span>
            </div>
          )}

          <div class="pc-recientes">
            <div class="pc-recientes__t">Pagos recientes</div>
            {c.recientes.length === 0 ? (
              <div class="hint">Todavía no hay pagos.</div>
            ) : (
              <div class="scroll-x">
                <table class="t">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Alumno</th>
                      <th>Grupo</th>
                      <th style="text-align:right">Monto</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.recientes.map((p) => {
                      const e = ESTADO[p.estado] ?? { t: p.estado, c: "" };
                      return (
                        <tr key={p.id}>
                          <td class="xs muted" style="white-space:nowrap">{FECHA.format(new Date(p.creado_en))}</td>
                          <td>
                            <div>{p.nombre || p.email}</div>
                            <div class="xs muted">{p.email}</div>
                          </td>
                          <td class="xs" style="white-space:nowrap">{p.grupo}</td>
                          <td style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">
                            S/ {(p.monto / 100).toFixed(2)}
                            {p.metodo && <div class="xs muted">{p.metodo === "yape" ? "Yape" : "Tarjeta"}</div>}
                          </td>
                          <td>
                            <span class={`studio-state ${e.c}`}>{e.t}</span>
                            {p.cargo && <div class="xs muted mono">{p.cargo}</div>}
                            {p.nota && <div class="xs muted">{p.nota}</div>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </form>
      )}
    </section>
  );
});
