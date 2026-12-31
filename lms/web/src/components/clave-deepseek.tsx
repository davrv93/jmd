import { component$, useStyles$ } from "@builder.io/qwik";
import { Icon } from "./icon";

// Aviso y pasos para practicar con una clave propia de DeepSeek (recorrido del pase libre y visor de
// láminas). La clave se pega en /deepseek/?clave=1: va al aula del alumno, no a la base del LMS, y se
// borra cuando el aula se apaga. `env` es para los cursos que la usan en su computadora.

const CSS = `
.kds { margin: 0 0 .9rem; padding: .8rem .95rem; border: 1px solid var(--line); border-radius: var(--r); background: var(--s2); }
.kds > p { margin: 0; font-size: .9rem; line-height: 1.45; max-width: 46rem; }
.kds-acc { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .65rem; }
.kds details { margin-top: .65rem; font-size: .9rem; }
.kds summary { cursor: pointer; font-weight: 650; color: var(--accent); width: max-content; max-width: 100%; }
.kds ol { margin: .6rem 0 0; padding-left: 1.3rem; display: grid; gap: .5rem; line-height: 1.45; max-width: 46rem; }
.kds ol li::marker { color: var(--gold); font-weight: 750; }
.kds .nota { margin: .7rem 0 0; color: var(--muted); font-size: .87rem; line-height: 1.45; max-width: 46rem; }
`;

const Plataforma = () => <a href="https://platform.deepseek.com" target="_blank" rel="noopener noreferrer">platform.deepseek.com</a>;

export const ClaveDeepseek = component$((p: { donde: string; env?: boolean; abierto?: boolean }) => {
  useStyles$(CSS);
  return (
    <section class="kds" aria-label="Tu clave de DeepSeek" data-testid="clave-deepseek">
      <p><b>Puedes usar tu propia clave (API key) de DeepSeek.</b> {p.donde}</p>
      {!p.env && (
        <div class="kds-acc">
          <a class="btn sm" href="/deepseek/?clave=1" target="_blank" rel="noopener"><Icon name="lock" size={14} /> Poner mi clave</a>
          <a class="btn ghost sm" href="/deepseek/" target="_blank" rel="noopener"><Icon name="sparkles" size={14} /> Abrir DeepSeek Harness</a>
        </div>
      )}
      <details open={p.abierto}>
        <summary>Cómo conseguir y poner tu clave</summary>
        <ol>
          <li><b>Crea tu cuenta</b> en <Plataforma />, con tu correo o con Google. Es una página distinta del chat de DeepSeek.</li>
          <li><b>Recarga saldo</b> en «Top up». Empieza con un monto pequeño: cada uso se descuenta de ahí.</li>
          <li><b>Crea la clave</b> en «API keys», ponle un nombre y cópiala en ese momento. Empieza con <code>sk-</code>.</li>
          {p.env ? (
            <>
              <li>
                <b>Pégala en el archivo <code>.env</code></b> del proyecto, en tu computadora:
                <br />
                <code>LLM_PROVEEDOR=deepseek</code>
                <br />
                <code>LLM_API_KEY=sk-…</code>
              </li>
              <li><b>Vuelve a levantar el proyecto</b> con el mismo comando de la clase. Ya responde con DeepSeek.</li>
            </>
          ) : (
            <>
              <li><b>Toca «Poner mi clave»</b>, pégala y guarda. Si dice que tu grupo usa la clave de la clase, pega la tuya igual: así no dependes del saldo de la clase.</li>
              <li><b>Abre DeepSeek Harness.</b> La primera vez elige «Choose workspace», la carpeta <b>trabajo</b> y «Open».</li>
            </>
          )}
        </ol>
        <p class="nota">
          {p.env
            ? "El archivo .env se queda en tu computadora: no lo subas a GitHub. "
            : "La clave se guarda solo en tu aula y se borra cuando se apaga. Si te la vuelve a pedir, pégala otra vez. "}
          No la compartas ni la pegues en un chat. Error 401: está mal copiada. Error 402: falta saldo.
        </p>
      </details>
    </section>
  );
});
