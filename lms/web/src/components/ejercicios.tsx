import { component$ } from "@builder.io/qwik";
import { Link } from "@builder.io/qwik-city";
import { fmtDate, rel, type EjercicioPregunta, type EjercicioResumen, type Intento, type IntentoCriterio } from "~/lib/api";
import { estadoEjercicio, fmtPts, intentosQuedan, TIPO_EJ } from "~/lib/ejercicios";
import { Icon } from "~/components/icon";

// Lista de ejercicios con su estado (sin empezar / mejor puntaje / pendiente de revisión).
// Se usa en la lección y en el curso; quien la monta decide si hay algo que mostrar.
export const EjerciciosLista = component$((props: { items: EjercicioResumen[] }) => (
  <div class="list" data-testid="ejercicios-lista">
    {props.items.map((e) => {
      const est = estadoEjercicio(e);
      const quedan = intentosQuedan(e);
      return (
        <Link key={e.id} class="item" href={`/exercises/${e.id}/`}>
          <span class="lead-ico"><Icon name={e.kind === "quiz" ? "target" : "terminal"} /></span>
          <span class="grow">
            <div class="t">{e.title}</div>
            <div class="d">
              {TIPO_EJ[e.kind]} · {fmtPts(e.points)} puntos
              {e.due_at ? ` · Entrega ${rel(e.due_at)} · ${fmtDate(e.due_at)}` : ""}
              {quedan !== null ? ` · ${quedan === 0 ? "sin intentos" : quedan === 1 ? "queda 1 intento" : `quedan ${quedan} intentos`}` : ""}
            </div>
            <div style="margin-top:.35rem"><span class={`badge ${est.cls}`}><Icon name={est.icon} size={12} /> {est.texto}</span></div>
          </span>
          <Icon name="chevronRight" class="faint" />
        </Link>
      );
    })}
  </div>
));

// En un intento pendiente, la captura sin leer no es «sin puntos»: está por revisar.
const ESTADO_CRIT = (c: IntentoCriterio, pendiente: boolean): { cls: string; texto: string } =>
  c.pendiente || (pendiente && c.id === "photo" && c.points < c.max) ? { cls: "warn", texto: "Por revisar" } : c.max > 0 && c.points >= c.max ? { cls: "ok", texto: "Completo" } : c.points > 0 ? { cls: "warn", texto: "Parcial" } : { cls: "bad", texto: "Sin puntos" };

/** Desglose de un intento: por criterio, sus puntos sobre el máximo y lo que dijo el calificador. */
export const IntentoDesglose = component$((props: { intento: Intento; preguntas: EjercicioPregunta[] }) => {
  const nombre = (id: string) => (id === "photo" ? "Captura del sistema" : props.preguntas.find((q) => q.id === id)?.prompt ?? id);
  if (props.intento.detail.length === 0) return <p class="sm muted" style="margin:.3rem 0">Este intento no trae desglose.</p>;
  return (
    <ul class="ej-crit" data-testid="intento-desglose">
      {props.intento.detail.map((c) => {
        const e = ESTADO_CRIT(c, props.intento.status === "pendiente_revision");
        return (
          <li key={c.id} class="ej-crit__it">
            <span class={`badge ${e.cls}`}>{e.texto} · {fmtPts(c.points)}/{fmtPts(c.max)}</span>
            <div class="grow" style="min-width:0">
              <b class="sm">{nombre(c.id)}</b>
              {c.feedback.length > 0 && (
                <ul class="ej-fb">
                  {c.feedback.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              )}
              {c.explain && <div class="sm muted ej-explica"><b>Explicación:</b> {c.explain}</div>}
            </div>
          </li>
        );
      })}
    </ul>
  );
});
