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

const MOTOR: Record<string, string> = { rules: "Ideas clave", template: "Estructura", embedding: "Parecido de sentido" };

/** Lo que contestó el alumno, listo para mostrar: el texto o las opciones marcadas resueltas desde la pregunta. */
export function textoRespuesta(q: EjercicioPregunta | undefined, v: unknown): string {
  if (v == null || v === "") return "";
  if (q && (q.type === "single" || q.type === "multiple")) {
    const idx = Array.isArray(v) ? v : [v];
    return idx.map((i) => q.options[Number(i)] ?? String(i)).join(" · ");
  }
  return String(v);
}

/**
 * Desglose de un intento: por criterio, sus puntos sobre el máximo, lo que contestó el alumno, lo que le faltó
 * y lo que dijo el calificador. Mientras al alumno le quedan intentos el servidor oculta la corrección por
 * pregunta (solo se ve el total): aquí se avisa en una línea. `staff` cambia solo los rótulos.
 */
export const IntentoDesglose = component$((props: { intento: Intento; preguntas: EjercicioPregunta[]; staff?: boolean }) => {
  const nombre = (id: string) => (id === "photo" ? "Captura del sistema" : props.preguntas.find((q) => q.id === id)?.prompt ?? id);
  const visibles = props.intento.detail.filter((c) => !c.oculto);
  const hayOcultos = visibles.length < props.intento.detail.length;
  const respuestas = props.intento.answers ?? {};
  if (props.intento.detail.length === 0) return <p class="sm muted" style="margin:.3rem 0">Este intento no trae desglose.</p>;
  return (
    <>
      {hayOcultos && (
        <p class="sm muted ej-oculto" data-testid="desglose-oculto">
          <Icon name="info" size={14} /> El detalle por pregunta se muestra cuando termines tus intentos o venza el plazo. Mientras tanto ves tu total.
        </p>
      )}
      {visibles.length > 0 && (
        <ul class="ej-crit" data-testid="intento-desglose">
          {visibles.map((c) => {
            const e = ESTADO_CRIT(c, props.intento.status === "pendiente_revision");
            const q = props.preguntas.find((x) => x.id === c.id);
            const dijo = c.id === "photo" ? null : textoRespuesta(q, respuestas[c.id]);
            const motores = c.motores ? ["rules", "template", "embedding"].filter((k) => k in c.motores!).map((k) => `${MOTOR[k]} ${Math.round((c.motores![k] ?? 0) * 100)} %`) : [];
            return (
              <li key={c.id} class="ej-crit__it">
                <span class={`badge ${e.cls}`}>{e.texto} · {fmtPts(c.points)}/{fmtPts(c.max)}</span>
                <div class="grow" style="min-width:0">
                  <b class="sm">{nombre(c.id)}</b>
                  {dijo !== null && (
                    <blockquote class="ej-resp" data-testid={`resp-${c.id}`}>
                      <span class="xs muted">{props.staff ? "Respuesta del alumno" : "Tu respuesta"}</span>
                      {dijo ? <div>{dijo}</div> : <div class="muted"><i>Sin respuesta</i></div>}
                    </blockquote>
                  )}
                  {c.faltan.length > 0 && (
                    <div class="ej-faltan">
                      <span class="xs"><Icon name="alert" size={12} /> <b>{props.staff ? "Le faltó" : "Te faltó"}</b></span>
                      <ul class="ej-fb">{c.faltan.map((f, i) => <li key={i}>{f}</li>)}</ul>
                    </div>
                  )}
                  {c.feedback.length > 0 && (
                    <ul class="ej-fb">
                      {c.feedback.map((f, i) => <li key={i}>{f}</li>)}
                    </ul>
                  )}
                  {motores.length > 0 && <div class="xs muted ej-motores" data-testid={`motores-${c.id}`}>{motores.join(" · ")}</div>}
                  {c.explain && <div class="sm muted ej-explica"><b>Explicación:</b> {c.explain}</div>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
});

/** «Cómo se califica»: texto común a todos los ejercicios (antes se repetía en cada enunciado). */
export const ComoSeCalifica = component$((props: { foto: boolean; intentos: number }) => (
  <details class="ej-como" data-testid="ej-como">
    <summary>Cómo se califica</summary>
    <ul>
      <li>Las preguntas cerradas se califican al instante. Las abiertas, con tres criterios: las ideas clave que debe contener tu respuesta, que uses las líneas pedidas y que el sentido se parezca a una respuesta modelo.</li>
      {props.foto && <li>La captura vale la mitad por ser una imagen válida y la otra mitad por lo que se lee en ella. Si la lectura automática falla o la captura se parece a la de otro intento, tu instructor la revisa a mano.</li>}
      <li>{props.intentos > 0 ? `Tienes ${props.intentos} ${props.intentos === 1 ? "intento" : "intentos"} y cuenta el mejor. ` : "Puedes intentarlo las veces que quieras y cuenta el mejor. "}Mientras te queden intentos ves tu total; el detalle por pregunta aparece al terminarlos o al vencer el plazo.</li>
    </ul>
  </details>
));
