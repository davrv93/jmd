import { $, component$, useStore, useVisibleTask$ } from "@builder.io/qwik";
import { api, errMsg, requireLogin, type ArchivoAula } from "~/lib/api";
import { Icon } from "~/components/icon";

const tamano = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;
};

const hace = (valor: string) => {
  const fecha = new Date(valor);
  if (!Number.isFinite(fecha.getTime())) return "fecha desconocida";
  const segundos = Math.round((fecha.getTime() - Date.now()) / 1000);
  const abs = Math.abs(segundos);
  if (abs < 45) return "ahora";
  const [cantidad, unidad] = abs < 3600 ? [Math.round(segundos / 60), "minute"] : abs < 86400 ? [Math.round(segundos / 3600), "hour"] : [Math.round(segundos / 86400), "day"];
  return new Intl.RelativeTimeFormat("es-PE", { numeric: "auto" }).format(cantidad, unidad as Intl.RelativeTimeFormatUnit);
};

const urlDescarga = (sub: string, ruta: string) =>
  `/vista/${encodeURIComponent(sub)}/${ruta.split("/").map(encodeURIComponent).join("/")}?descargar=1`;

export const LiveArchivos = component$((props: { sub: string }) => {
  const st = useStore<{ lista: ArchivoAula[]; filtro: string; cargando: boolean; error: string }>({ lista: [], filtro: "", cargando: true, error: "" });

  const cargar = $(async () => {
    st.cargando = true;
    st.error = "";
    try {
      st.lista = (await api.vistaArchivos(props.sub)) ?? [];
    } catch (e) {
      if (!requireLogin(e)) st.error = errMsg(e);
    } finally {
      st.cargando = false;
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async ({ track }) => {
    track(() => props.sub);
    await cargar();
  });

  const filtro = st.filtro.trim().toLocaleLowerCase("es");
  const lista = filtro ? st.lista.filter((a) => a.ruta.toLocaleLowerCase("es").includes(filtro)) : st.lista;

  return (
    <section class="aula-archivos" aria-label="Archivos del aula">
      <div class="aula-archivos-barra">
        <label class="aula-archivos-filtro">
          <Icon name="search" size={15} />
          <span class="sr-only">Filtrar archivos</span>
          <input type="search" value={st.filtro} placeholder="Filtrar por nombre…" onInput$={(e) => (st.filtro = (e.target as HTMLInputElement).value)} />
        </label>
        <button type="button" class="btn ghost sm" disabled={st.cargando} aria-busy={st.cargando} onClick$={cargar}>
          <Icon name="refresh" size={14} /> {st.cargando ? "Actualizando…" : "Actualizar"}
        </button>
      </div>

      <div class="aula-archivos-estado" aria-live="polite">
        {!st.cargando && !st.error && `${lista.length} ${lista.length === 1 ? "archivo" : "archivos"}`}
      </div>

      {st.cargando && st.lista.length === 0 && (
        <div class="aula-archivos-vacio" role="status">
          <Icon name="loader" size={24} />
          <b>Buscando tus archivos…</b>
          <span>Revisamos la carpeta /trabajo.</span>
        </div>
      )}
      {st.error && (
        <div class="aula-archivos-vacio error" role="alert">
          <Icon name="alert" size={24} />
          <b>No pudimos cargar los archivos</b>
          <span>{st.error}</span>
          <button type="button" class="btn ghost sm" onClick$={cargar}>Reintentar</button>
        </div>
      )}
      {!st.cargando && !st.error && lista.length === 0 && (
        <div class="aula-archivos-vacio">
          <Icon name="folder" size={24} />
          <b>{st.filtro ? "No hay coincidencias" : "Aún no hay archivos"}</b>
          <span>{st.filtro ? "Prueba con otro nombre." : "Los archivos que generes en /trabajo aparecerán aquí."}</span>
        </div>
      )}
      {lista.length > 0 && (
        <ul class="aula-archivos-lista">
          {lista.map((archivo) => {
            const partes = archivo.ruta.split("/");
            const nombre = partes.pop() || archivo.ruta;
            const carpeta = partes.join("/");
            return (
              <li key={archivo.ruta}>
                <span class="aula-archivo-icono" aria-hidden="true"><Icon name="file" size={19} /></span>
                <span class="aula-archivo-datos">
                  <b title={archivo.ruta}>{nombre}</b>
                  {carpeta && <span class="aula-archivo-ruta">{carpeta}/</span>}
                </span>
                <span class="aula-archivo-meta">
                  <span>{tamano(archivo.bytes)}</span>
                  <time dateTime={archivo.modificado} title={new Date(archivo.modificado).toLocaleString("es-PE")}>{hace(archivo.modificado)}</time>
                </span>
                {archivo.descargable ? (
                  <a class="btn sm aula-archivo-descarga" href={urlDescarga(props.sub, archivo.ruta)} download>
                    <Icon name="download" size={14} /> Descargar
                  </a>
                ) : (
                  <span class="aula-archivo-no" title="Este tipo de archivo no está habilitado para descarga">No descargable</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});
