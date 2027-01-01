import { component$, useContext, useSignal, useStore, useStyles$, useVisibleTask$, $ } from "@builder.io/qwik";
import { Link, type DocumentHead } from "@builder.io/qwik-city";
import { api, errMsg, requireLogin, type Catalogo } from "~/lib/api";
import { alDia } from "~/lib/copia";
import { SessionContext } from "~/lib/session";
import { getParam, setParams, setTitle } from "~/lib/url";
import { AREAS, nombreArea } from "~/lib/marca";
import { Icon } from "~/components/icon";
import { Empty, ErrorState, Loading } from "~/components/ui";
import { TarjetaCurso } from "~/components/tarjeta-curso";
import { LineaTiempo } from "~/components/graficos";
import CSS from "./catalogo.css?inline";

// Catálogo (/catalogo/): todo lo que viene y lo que está en curso, para cualquier alumno con sesión.
// Funciona como horario, no como tienda: las tarjetas van por fecha de inicio (próximos 7 días, más
// adelante), el área es un filtro y hay búsqueda por nombre. La otra vista es la línea de tiempo de
// las próximas 8 semanas, para que «qué viene después» se vea de un golpe.

type Vista = "tarjetas" | "tiempo";

const DIA = 86_400_000;
/** Minúsculas y sin tildes, para que «analisis» encuentre «Análisis». */
const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default component$(() => {
  useStyles$(CSS);
  const session = useContext(SessionContext);
  const st = useStore<{ cat: Catalogo | null; error: string }>({ cat: null, error: "" }, { deep: false });
  const vista = useSignal<Vista>("tarjetas");
  const area = useSignal("");
  const q = useSignal("");

  const load = $(async () => {
    st.error = "";
    try {
      await alDia("catalogo", api.catalogo, (c) => (st.cat = c));
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async () => {
    session.help = "catalogo";
    setTitle("Catálogo");
    vista.value = getParam("vista") === "tiempo" ? "tiempo" : "tarjetas";
    area.value = getParam("area");
    q.value = getParam("q");
    await load();
  });

  const elegirVista = $((v: Vista) => {
    vista.value = v;
    setParams({ vista: v === "tarjetas" ? "" : v });
  });
  const buscar = $((t: string) => {
    q.value = t;
    setParams({ q: t.trim() });
  });
  const elegirArea = $((a: string) => {
    area.value = a;
    setParams({ area: a });
  });

  // Desde la línea de tiempo, el nombre de un curso lleva a su tarjeta (donde está la inscripción).
  const irATarjeta = $((id: string) => {
    vista.value = "tarjetas";
    setParams({ vista: "" });
    setTimeout(() => {
      const el = document.getElementById(`curso-${id}`);
      const pliegue = el?.closest("details");
      if (pliegue) pliegue.open = true;
      el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el?.querySelector<HTMLElement>(".btn")?.focus({ preventScroll: true });
    }, 60);
  });

  const cat = st.cat;
  const ahora = cat ? Date.parse(cat.ahora) : Date.now();
  const todos = cat?.cursos ?? [];
  const busca = plano(q.value.trim());
  const coincide = (c: (typeof todos)[number]) =>
    !busca || plano(`${c.nombre} ${c.grupo} ${c.identidad.frase ?? ""} ${nombreArea(c.area)}`).includes(busca);
  const visibles = todos.filter((c) => (!area.value || c.area === area.value) && coincide(c));
  const areas = AREAS.filter((a) => todos.some((c) => c.area === a.id));
  // Tarjetas: arriba «Para ti» (lo recomendado), luego lo que empieza, por fecha. Lo que ya está en
  // curso queda plegado al final: sirve para preguntar por el próximo grupo, no para elegir hoy. Con
  // una búsqueda, «Para ti» se aparta y lo en curso se abre: se está buscando algo concreto.
  const paraTi = area.value || busca ? [] : visibles.filter((c) => c.recomendado).sort((a, b) => a.recomendado!.orden - b.recomendado!.orden);
  const vienen = visibles.filter((c) => c.estado === "proximo" && !paraTi.includes(c)).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const enCurso = visibles.filter((c) => c.estado === "en_curso");
  const grupos = [
    { id: "semana", titulo: "En los próximos 7 días", cursos: vienen.filter((c) => Date.parse(c.inicio) - ahora < 7 * DIA) },
    { id: "despues", titulo: "Más adelante", cursos: vienen.filter((c) => Date.parse(c.inicio) - ahora >= 7 * DIA) },
  ].filter((g) => g.cursos.length > 0);
  const proximos = todos.filter((c) => c.estado === "proximo").length;
  const pase = session.me?.cohorts.includes("pase-libre");

  return (
    <div class="cat">
      <div class="cat-cab">
        <div class="grow">
          <h1>Catálogo</h1>
          <p>
            {cat ? `${proximos} ${proximos === 1 ? "curso empieza" : "cursos empiezan"} pronto y ${todos.length - proximos} están en curso.` : "Lo que empieza en las próximas semanas."} Busca por nombre, filtra por área o mira todo en la línea de tiempo.
          </p>
        </div>
        {pase && (
          <Link class="btn ghost sm" href="/pase/"><Icon name="grad" size={14} /> Tu pase libre</Link>
        )}
      </div>

      {st.error && <ErrorState message={st.error} retry$={load} />}
      {!st.error && !cat && <Loading lines={6} />}

      {cat && (
        <>
          <div class="cat-barra" role="group" aria-label="Filtros del catálogo">
            <label class="cat-buscar">
              <Icon name="search" size={15} />
              <span class="sr">Buscar curso</span>
              <input type="search" placeholder="Buscar curso" value={q.value} onInput$={(_, el) => buscar(el.value)} autoComplete="off" enterKeyHint="search" />
            </label>
            <div class="cat-vista" role="radiogroup" aria-label="Vista">
              <button type="button" role="radio" aria-checked={vista.value === "tarjetas"} onClick$={() => elegirVista("tarjetas")}>
                <Icon name="layout" size={15} /> Tarjetas
              </button>
              <button type="button" role="radio" aria-checked={vista.value === "tiempo"} onClick$={() => elegirVista("tiempo")}>
                <Icon name="calendar" size={15} /> Línea de tiempo
              </button>
            </div>
            <div class="cat-areas" role="group" aria-label="Área">
              <button type="button" class={`chip ${area.value === "" ? "on" : ""}`} aria-pressed={area.value === ""} onClick$={() => elegirArea("")}>
                Todas <span class="cat-n">{todos.length}</span>
              </button>
              {areas.map((a) => {
                const n = todos.filter((c) => c.area === a.id).length;
                return (
                  <button key={a.id} type="button" data-area={a.id} class={`chip ${area.value === a.id ? "on" : ""}`} aria-pressed={area.value === a.id} onClick$={() => elegirArea(area.value === a.id ? "" : a.id)}>
                    <i class="cat-pto" aria-hidden="true" /> {a.nombre} <span class="cat-n">{n}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {visibles.length === 0 &&
            (busca ? (
              <Empty icon="search" title={`Ningún curso coincide con «${q.value.trim()}»`} text={area.value ? "Busca en todas las áreas o prueba con otra palabra." : "Prueba con otra palabra o con el nombre del área."} />
            ) : (
              <Empty icon="compass" title="No hay cursos en esta área por ahora" text="Prueba con otra área o mira todas." />
            ))}

          {vista.value === "tiempo" && visibles.length > 0 && (
            <section class="cat-tiempo" aria-label="Línea de tiempo de las próximas 8 semanas">
              <LineaTiempo cursos={visibles} ahora={ahora} onCurso$={irATarjeta} />
            </section>
          )}

          {vista.value === "tarjetas" && paraTi.length > 0 && (
            <section class="cat-grupo cat-parati" aria-labelledby="para-ti">
              <h2 id="para-ti" class="cat-h2">Para ti</h2>
              <p class="cat-sub">Según lo que ya llevaste y lo que empieza pronto.</p>
              <div class="cat-grid">
                {paraTi.map((c) => (
                  <TarjetaCurso key={c.id} c={c} ahora={ahora} razon />
                ))}
              </div>
            </section>
          )}

          {vista.value === "tarjetas" &&
            grupos.map((g) => (
              <section key={g.id} class="cat-grupo" aria-labelledby={`cuando-${g.id}`}>
                <h2 id={`cuando-${g.id}`} class="cat-h2">
                  {g.titulo} <span class="cat-n">{g.cursos.length}</span>
                </h2>
                <div class="cat-grid" data-testid="catalogo-tarjetas">
                  {g.cursos.map((c) => (
                    <TarjetaCurso key={c.id} c={c} ahora={ahora} />
                  ))}
                </div>
              </section>
            ))}

          {vista.value === "tarjetas" && enCurso.length > 0 && (
            <details class="cat-grupo cat-encurso" open={!!busca}>
              <summary>
                <span class="cat-h2">Ya empezaron <span class="cat-n">{enCurso.length}</span></span>
                <span class="cat-sub">Grupos en curso. Pregunta por el próximo grupo de cualquiera de ellos.</span>
              </summary>
              <div class="cat-grid">
                {enCurso.map((c) => (
                  <TarjetaCurso key={c.id} c={c} ahora={ahora} />
                ))}
              </div>
            </details>
          )}

          {vista.value === "tiempo" && visibles.length > 0 && (
            <p class="cat-nota sm muted">
              Toca un punto para ver la fecha y la hora de esa sesión. Toca el nombre de un curso para ver su tarjeta e inscribirte.
            </p>
          )}
        </>
      )}
    </div>
  );
});

export const head: DocumentHead = { title: "Catálogo" };
