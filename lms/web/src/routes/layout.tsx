import { LiveAviso } from "~/components/live-entrada";
import { component$, Fragment, Slot, useContextProvider, useSignal, useStore, useVisibleTask$, $ } from "@builder.io/qwik";
import { Link, useLocation, useNavigate } from "@builder.io/qwik-city";
import { api, ApiError } from "~/lib/api";
import { SessionContext, initials, isStaff, type Session } from "~/lib/session";
import { HELP, SHORTCUTS } from "~/lib/help";
import { PHASES } from "~/lib/kolb";
import { atlas, DEFS_ATLAS, polvo, viaLactea } from "~/lib/atlas";
import { conGsap } from "~/lib/movimiento";
import { Icon } from "~/components/icon";
import { MimeFlotante } from "~/components/tutor";

// El cielo se calcula una vez (determinista) y va como SVG en línea: sin peticiones ni JS.
// Estilo de atlas estelar (lib/atlas.ts): las tres figuras de la marca —la estrella del logo arriba
// a la derecha, el arpa a la izquierda y las letras JMD abajo a la derecha— y cuatro asterismos
// reales tenues. Las figuras se «escriben» una vez al cargar, con CSS. Dentro de la app el cielo
// queda tenue y quieto, para que el scroll no pague repintados.
const CIELO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${DEFS_ATLAS}${viaLactea(9, 520, 1600, 1000)}${polvo(41, 260, 1600, 1000)}${[
  atlas.osa(330, 96, 1, 8),
  atlas.casiopea(560, 905, 1.05, -6),
  atlas.orion(1150, 430, 1.05, 4),
  atlas.cruz(1480, 540, 1, 10),
  atlas.arpa(170, 300, 1.3, -4, { dibujar: true }),
  atlas.logo(1360, 200, 0.95, { dibujar: true }),
  // Solo en el login del celular: el cielo se recorta al centro y las demás figuras quedan fuera.
  atlas.logo(800, 880, 0.6, { dibujar: true, clase: "solo-movil" }),
  atlas.jmd(800, 680, 1.2, { clase: "jmd-fondo", dibujar: true }),
].join("")}</svg>`;

// «admin», «instructor», «student» son nombres internos; en el menú se leen en castellano y juntos.
const ROL: Record<string, string> = { admin: "Administrador", instructor: "Instructor", student: "Alumno" };
function rolLegible(roles: string[]): string {
  const r = ["admin", "instructor", "student"].filter((x) => roles.includes(x)).map((x) => ROL[x]);
  if (r.length === 0) return "Alumno";
  return r.length === 1 ? r[0] : `${r.slice(0, -1).join(", ")} e ${r[r.length - 1].toLowerCase()}`;
}

/** Recuerda si en este navegador hay sesión: con ella, root.tsx pide los datos de la página por adelantado. */
function dentro(si: boolean) {
  try {
    if (si) localStorage.setItem("lms.dentro", "1");
    else localStorage.removeItem("lms.dentro");
  } catch {
    /* sin almacenamiento: la página pide los datos como siempre */
  }
}

type Tema = "auto" | "light" | "dark";
const TEMAS: { id: Tema; label: string; icon: string }[] = [
  { id: "dark", label: "Noche", icon: "moon" },
  { id: "light", label: "Claro", icon: "sun" },
  { id: "auto", label: "Sistema", icon: "monitor" },
];
const MARCA = `<svg class="mark" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.5 14.1 9.9 22.5 12 14.1 14.1 12 22.5 9.9 14.1 1.5 12 9.9 9.9z"/></svg>`;

// Navegación principal del alumno: cuatro destinos. Lo demás vive dentro de ellos: Horario, Proyectos y
// Recursos en Mis cursos (y en Perfil); Logros y Estudio en Perfil. `match` decide qué pestaña queda
// marcada en cada página, para que el alumno siempre sepa dónde está.
const NAV = [
  { href: "/inicio/", label: "Inicio", icon: "home", match: ["/inicio/"] },
  { href: "/courses/", label: "Mis cursos", icon: "book", match: ["/courses/", "/lessons/", "/projects/", "/assignments/", "/examples/", "/links/", "/horario/", "/live/"] },
  { href: "/catalogo/", label: "Catálogo", icon: "compass", match: ["/catalogo/", "/pase/", "/inscripcion/"] },
  { href: "/perfil/", label: "Perfil", icon: "user", match: ["/perfil/", "/grades/", "/studio/", "/deepseek/"] },
];

export default component$(() => {
  const session = useStore<Session>({ me: null, loaded: false, help: "", helpOpen: false, toasts: [] });
  useContextProvider(SessionContext, session);
  const loc = useLocation();
  const nav = useNavigate();
  const menu = useSignal(false);
  const tema = useSignal<Tema>("dark");
  const cieloRef = useSignal<HTMLElement>();

  // Cielo animado con GSAP (lib/cielo-anim.ts): entrada en el login y ambiente tenue en la app. Se
  // rehace al cambiar de página para pasar de una intensidad a otra.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track, cleanup }) => {
    const ruta = track(() => loc.url.pathname);
    let parar: (() => void) | void;
    let vivo = true;
    void conGsap((gsap) => {
      if (!vivo || !cieloRef.value) return;
      const login = ruta === "/";
      void import("~/lib/cielo-anim").then((m) => {
        if (!vivo || !cieloRef.value) return;
        const extras = login ? Array.from(document.querySelectorAll(".jmd-svg")) : [];
        parar = m.animarCielo(gsap, cieloRef.value, extras, login);
      });
    });
    cleanup(() => {
      vivo = false;
      parar?.();
    });
  });

  // Tema guardado por el usuario (root.tsx ya lo aplicó antes de pintar; aquí solo se lee).
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(() => {
    try {
      const t = localStorage.getItem("lms.tema");
      tema.value = t === "light" || t === "auto" ? t : "dark";
    } catch {
      /* sin almacenamiento: queda en noche */
    }
  });

  const setTema = $((t: Tema) => {
    tema.value = t;
    if (t === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", t);
    try {
      localStorage.setItem("lms.tema", t);
    } catch {
      /* sin almacenamiento: el tema dura la sesión */
    }
  });

  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(async () => {
    try {
      session.me = await api.me();
      dentro(true);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) console.error(e);
      session.me = null;
      if (e instanceof ApiError && e.status === 401) dentro(false);
    }
    session.loaded = true;
  });

  // Atajos de teclado globales: ? ayuda, g i / g e / g n navegar, Esc cierra.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ cleanup }) => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        session.helpOpen = false;
        menu.value = false;
        return;
      }
      if (e.key === "?") {
        session.helpOpen = !session.helpOpen;
        e.preventDefault();
        return;
      }
      if (e.key === "g") {
        g = Date.now();
        return;
      }
      if (Date.now() - g < 1200) {
        const to = { i: "/inicio/", c: "/courses/", k: "/catalogo/", p: "/projects/", e: "/examples/", n: "/grades/", l: "/links/" }[e.key];
        if (to) nav(to);
        g = 0;
      }
    };
    document.addEventListener("keydown", onKey);
    cleanup(() => document.removeEventListener("keydown", onKey));
  });

  // En móvil la navegación se desplaza en horizontal: la pestaña activa queda a la vista.
  // eslint-disable-next-line qwik/no-use-visible-task
  useVisibleTask$(({ track }) => {
    track(() => loc.url.pathname);
    track(() => session.me);
    const nav = document.querySelector<HTMLElement>(".nav");
    const on = nav?.querySelector<HTMLElement>("a.on");
    if (nav && on && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, on.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2);
  });

  const logout = $(async () => {
    try {
      const r = await api.logout();
      session.me = null;
      dentro(false);
      location.href = r.end_session_url ? r.end_session_url : "/";
    } catch (e) {
      console.error(e);
    }
  });

  const path = loc.url.pathname;
  const isLogin = path === "/";
  const isLive = path.startsWith("/live/");
  const help = HELP[session.help];
  const me = session.me;

  return (
    <>
      <div ref={cieloRef} class={`cielo${isLogin ? "" : " tenue"}`} dangerouslySetInnerHTML={CIELO} />
      <header class="top" style={isLive ? "display:none" : undefined} aria-hidden={isLive ? "true" : undefined}>
        <div class="in">
          <Link class="brand" href={me ? (isStaff(me) ? "/instructor/agenda/" : "/inicio/") : "/"}>
            <span style="display:inline-flex" dangerouslySetInnerHTML={MARCA} />
            <span>
              JMD <small>Learning</small>
            </span>
          </Link>
          {me && (
            <nav class="nav" aria-label="Principal">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} class={n.match.some((m) => path.startsWith(m)) ? "on" : ""}>
                  <Icon name={n.icon} size={15} />
                  {n.label}
                </Link>
              ))}
              {isStaff(me) && (
                <Link href="/instructor/" class={path.startsWith("/instructor/") ? "on" : ""}>
                  <Icon name="users" size={15} />
                  Instructor
                </Link>
              )}
            </nav>
          )}
          <span class="grow" />
          {me && (
            <button type="button" class="icon-btn" title="Ayuda (?)" aria-label="Ayuda" onClick$={() => (session.helpOpen = !session.helpOpen)}>
              <Icon name="help" size={18} />
            </button>
          )}
          {me ? (
            <span style="position:relative">
              <button type="button" class="avatar" aria-label="Mi cuenta" aria-expanded={menu.value} onClick$={() => (menu.value = !menu.value)}>
                {initials(me.name)}
              </button>
              {menu.value && (
                <div class="menu-pop">
                  <div class="who">
                    <b>{me.name}</b>
                    <div class="xs muted">{me.email}</div>
                    <div class="who-rol">{rolLegible(me.roles)}{me.cohorts.length > 0 && ` · ${me.cohorts.length} ${me.cohorts.length === 1 ? "grupo" : "grupos"}`}</div>
                  </div>
                  <Link href="/perfil/" onClick$={() => (menu.value = false)}><Icon name="user" /> Mi perfil</Link>
                  <Link href="/grades/" onClick$={() => (menu.value = false)}><Icon name="award" /> Mis logros</Link>
                  <Link href="/horario/" onClick$={() => (menu.value = false)}><Icon name="calendar" /> Mi horario</Link>
                  <button type="button" onClick$={() => ((session.helpOpen = true), (menu.value = false))}><Icon name="keyboard" /> Ayuda y atajos</button>
                  <button type="button" onClick$={() => ((menu.value = false), logout())}><Icon name="logout" /> Salir</button>
                  <div class="tema" role="group" aria-label="Tema de la interfaz">
                    <span class="lbl" id="tema-lbl">Tema</span>
                    <div class="tema-seg" aria-labelledby="tema-lbl">
                      {TEMAS.map((t) => (
                        <button key={t.id} type="button" aria-pressed={tema.value === t.id} onClick$={() => setTema(t.id)}>
                          <Icon name={t.icon} size={14} /> {t.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </span>
          ) : (
            session.loaded && !isLogin && <Link class="btn sm" href="/">Entrar</Link>
          )}
        </div>
      </header>
      {!isLive && !isLogin && me && <LiveAviso />}
      <main class={isLive ? "page live-page" : "page"}>
        <Slot />
      </main>
      {me && !isLogin && !isLive && <MimeFlotante />}

      {session.helpOpen && (
        <>
          <div class="drawer-bg" onClick$={() => (session.helpOpen = false)} />
          <aside class="drawer" role="dialog" aria-label="Ayuda">
            <div class="row">
              <h2 class="grow" style="margin:0"><Icon name="help" size={18} /> Ayuda{help ? ` · ${help.title}` : ""}</h2>
              <button type="button" class="icon-btn" aria-label="Cerrar" onClick$={() => (session.helpOpen = false)}><Icon name="x" /></button>
            </div>
            {help && (
              <ul>
                {help.points.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <div class="section-t"><Icon name="cycle" /> Ciclo de aprendizaje (Kolb)</div>
            <p class="sm muted" style="margin:.2rem 0 .5rem">
              Cada sesión se recorre en cuatro fases. Marca cada paso al terminarlo y tu avance queda guardado.
            </p>
            <div class="cycle-legend" style="padding-left:.1rem">
              {PHASES.map((p) => (
                <span key={p.id} data-ph={p.token}>
                  <i />
                  <span class="ct"><b>{p.n}. {p.short}</b> · {p.verb}</span>
                </span>
              ))}
            </div>
            <div class="section-t"><Icon name="keyboard" /> Atajos</div>
            <div class="keys">
              {SHORTCUTS.map(([k, d]) => (
                <Fragment key={k}>
                  <span>{k.split(" ").map((x) => <kbd key={x} style="margin-right:.2rem">{x}</kbd>)}</span>
                  <span class="muted">{d}</span>
                </Fragment>
              ))}
            </div>
            <div class="section-t"><Icon name="terminal" /> Desde la terminal</div>
            <p class="sm muted">
              Todo el curso funciona también con <code>jmd</code>: <code>jmd login --sso --lms https://jmd-learn.online</code>, luego{" "}
              <code>jmd lesson pa-01</code>, <code>jmd ask</code>, <code>jmd submit</code> y <code>jmd grades</code>.
            </p>
            <div class="section-t"><Icon name="chat" /> ¿Sigues con dudas?</div>
            <p class="sm muted">Publica tu pregunta en la pestaña «Preguntas» de la sesión, con el error completo.</p>
          </aside>
        </>
      )}

      <div class="toasts" aria-live="polite">
        {session.toasts.map((t) => (
          <div key={t.id} class={`toast ${t.kind}`}>
            <Icon name={t.kind === "ok" ? "checkCircle" : t.kind === "bad" ? "alert" : "info"} size={17} />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </>
  );
});
