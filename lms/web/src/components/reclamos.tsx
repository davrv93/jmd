import { $, component$, useContext, useStore, useVisibleTask$ } from "@builder.io/qwik";
import { Link } from "@builder.io/qwik-city";
import { api, errMsg, fmtDate, requireLogin, type CourseSummary, type Question } from "~/lib/api";
import { esReclamo, porTandas, RECORRIDO } from "~/lib/recorrido";
import { SessionContext, toast } from "~/lib/session";
import { Icon } from "./icon";

// Certificados por emitir (panel del instructor): reclamos hechos desde /pase/recorrido/ que siguen
// abiertos. El avance se vuelve a leer del servidor, porque el texto del reclamo lo puede escribir
// cualquiera. Un reclamo sale de la lista cuando el certificado existe o se marca como atendido.

interface Reclamo {
  q: Question;
  curso: CourseSummary;
  hechos: number;
  total: number;
}

export const Reclamos = component$((p: { cursos: CourseSummary[] }) => {
  const session = useContext(SessionContext);
  const st = useStore<{ lista: Reclamo[] | null; error: string }>({ lista: null, error: "" });

  const load = $(async () => {
    st.error = "";
    const mios = RECORRIDO.filter((r) => !r.lectura).flatMap((r) => {
      const curso = p.cursos.find((c) => c.id === r.id);
      return curso ? [{ r, curso }] : [];
    });
    try {
      const out = await porTandas(mios, 5, async ({ r, curso }): Promise<Reclamo[]> => {
        const qs = (await api.questions(r.ultima)).filter((q) => !q.resolved && esReclamo(q.body_md));
        if (qs.length === 0) return [];
        const [av, certs] = await Promise.all([api.courseProgress(curso.slug), api.certificados(curso.id)]);
        const total = av.lessons.reduce((s, l) => s + l.steps, 0);
        return qs
          .filter((q) => !certs.some((c) => c.user_id === q.user_id && c.estado === "valido" && c.ambito !== "clase"))
          .map((q) => {
            const pasos = av.students.find((a) => a.id === q.user_id)?.lessons ?? {};
            return { q, curso, total, hechos: av.lessons.reduce((s, l) => s + Math.min(pasos[l.id] ?? 0, l.steps), 0) };
          });
      });
      st.lista = out.flat();
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => load());

  const atender = $(async (id: string) => {
    try {
      await api.resolve(id, true);
      st.lista = (st.lista ?? []).filter((x) => x.q.id !== id);
      toast(session, "Reclamo atendido");
    } catch (e) {
      if (!requireLogin(e)) toast(session, errMsg(e), "bad");
    }
  });

  if (st.error)
    return (
      <div class="studio-strip bad" role="alert" style="margin-bottom:1rem">
        <Icon name="alert" size={15} />
        <span>No se pudieron cargar los reclamos de certificado: {st.error}</span>
        <button type="button" class="btn ghost sm" onClick$={load}><Icon name="refresh" size={13} /> Reintentar</button>
      </div>
    );
  if (!st.lista?.length) return null;
  return (
    <section aria-labelledby="recl-t" data-testid="reclamos" style="margin-bottom:1.2rem">
      <div class="section-t" id="recl-t"><Icon name="award" /> Certificados por emitir · {st.lista.length}</div>
      <div class="list">
        {st.lista.map((x) => (
          <div key={x.q.id} class="row" style="padding:.7rem .95rem;gap:.6rem .8rem">
            <span class="grow" style="min-width:14rem">
              <b>{x.q.user_name}</b> · {x.curso.nombre || x.curso.title}
              <div class="xs muted">Lo reclamó el {fmtDate(x.q.created_at)}</div>
            </span>
            <span class={`badge ${x.hechos >= x.total ? "ok" : "warn"}`}>{x.hechos} de {x.total} pasos</span>
            <Link class="btn sm" href={`/instructor/${x.curso.slug}/`}><Icon name="award" size={14} /> Emitir en el curso</Link>
            <button type="button" class="btn ghost sm" onClick$={() => atender(x.q.id)}>Marcar atendido</button>
          </div>
        ))}
      </div>
    </section>
  );
});
