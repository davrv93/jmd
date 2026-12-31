import { component$, useSignal, useVisibleTask$, type QRL } from "@builder.io/qwik";
import { api } from "~/lib/api";
import { claseEnVivo } from "~/lib/live";
import { Icon } from "~/components/icon";

// Aviso global «Clase en vivo»: cuando el instructor inicia el LIVE de una clase que el usuario puede ver,
// aparece en cualquier pantalla del LMS con el botón para entrar. Se consulta cada 10 s.
export const LiveAviso = component$(() => {
  const activas = useSignal<{ lesson_id: string; titulo: string }[]>([]);
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    const mirar = async () => {
      if (document.hidden) return;
      try {
        activas.value = (await api.liveActivas()) ?? [];
      } catch {
        /* sin sesión o sin red: no se muestra nada */
      }
    };
    mirar();
    const t = setInterval(mirar, 10000);
    cleanup(() => clearInterval(t));
  });
  if (activas.value.length === 0) return null;
  return (
    <div class="live-aviso-global" role="status">
      {activas.value.map((a) => (
        <a key={a.lesson_id} class="btn sm ok" href={`/live/${encodeURIComponent(a.lesson_id)}/`}>
          <span class="live-punto" aria-hidden="true" /> Clase en vivo: {a.titulo} · Entrar
        </a>
      ))}
    </div>
  );
});

// Acceso al modo LIVE dentro de la página de la clase.
// El alumno entra cuando quiere: con el instructor, sigue sus escenas; sin él, las pasa a su ritmo. Una clase
// sin escenas propias se recorre por sus pasos (components/live-paso.tsx). Si tiene teoría escrita (pestaña
// «Contenido»), también la puede leer desde aquí.
export const LiveEntrada = component$((props: { lesson: string; staff: boolean; pasos?: boolean; teoria?: boolean; onTeoria$?: QRL<() => void> }) => {
  const hay = useSignal(false); // la clase tiene escenas LIVE
  const enVivo = useSignal(false);
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    const mirar = async () => {
      if (document.hidden) return;
      try {
        const [esc, est] = await Promise.all([api.liveEscenas(props.lesson), api.liveEstado(props.lesson)]);
        hay.value = (esc ?? []).length > 0;
        enVivo.value = claseEnVivo(est);
      } catch {
        /* sin LIVE para esta clase */
      }
    };
    mirar();
    const t = setInterval(mirar, 10000);
    cleanup(() => clearInterval(t));
  });
  if (!hay.value && (props.staff || !(props.pasos || props.teoria))) return null;
  const href = `/live/${encodeURIComponent(props.lesson)}/`;
  return (
    <div class={`live-entrada card${enVivo.value ? " en-vivo" : ""}`}>
      <div class="grow">
        <b>{enVivo.value ? "La clase está en vivo ahora" : "Modo LIVE de esta clase"}</b>
        <div class="muted sm">
          {enVivo.value
            ? "Entra para seguir las escenas, abrir tu terminal y tu visor."
            : props.staff
              ? "Abre el control para iniciar la clase y llevar a todos de escena en escena."
              : "Entra cuando quieras y avanza a tu ritmo, con tu terminal y tu visor al lado."}
        </div>
      </div>
      {!enVivo.value && !props.staff && props.teoria && props.onTeoria$ && (
        <button type="button" class="btn ghost" onClick$={() => props.onTeoria$?.()}>
          <Icon name="book" size={14} /> Leer la teoría
        </button>
      )}
      <a class="btn ok" href={href}>
        <Icon name="play" size={14} /> {props.staff ? (enVivo.value ? "Abrir el control" : "Abrir el control del LIVE") : "Entrar al LIVE"}
      </a>
    </div>
  );
});
