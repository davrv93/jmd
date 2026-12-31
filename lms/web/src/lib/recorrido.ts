// Recorrido del pase libre (/pase/recorrido/): los cursos que se pueden hacer completos sin clase en
// vivo, elegidos a mano. De los cursos con varios grupos va el que tiene más material (grabaciones,
// láminas y ejemplos). El nombre, las clases y el avance salen de la API; aquí solo vive la elección.
// `ultima` es la última clase publicada: ahí queda el reclamo del certificado.

export type TemaRecorrido = "agentes" | "programar" | "datos" | "calidad" | "diseno" | "negocio";

export interface CursoRecorrido {
  id: string;
  tema: TemaRecorrido;
  /** Qué se lleva la persona, en una línea. */
  para: string;
  /** Lo que puede probar sin esperar a nadie. */
  prueba: string;
  ultima: string;
  /** Solo para leer y ver: no tiene pasos en todas sus clases, o piden estar en vivo. No llega a certificado. */
  lectura?: boolean;
  /** Dónde se usa una clave propia de DeepSeek; `env`: va en el .env de su computadora, no en el aula. */
  deepseek?: { donde: string; env?: boolean };
}

export const TEMAS: { id: TemaRecorrido; label: string }[] = [
  { id: "agentes", label: "IA y agentes" },
  { id: "programar", label: "Programar" },
  { id: "datos", label: "Datos" },
  { id: "calidad", label: "Pruebas y seguridad" },
  { id: "diseno", label: "Diseño y video" },
  { id: "negocio", label: "Negocio" },
];

export const RECORRIDO: CursoRecorrido[] = [
  { id: "programacion-agentica-g6", tema: "agentes", para: "Construye tu asistente con un agente, de la instalación al chatbot de WhatsApp.", prueba: "Escribe tu primera skill y arma el chatbot con sus 19 ejemplos.", ultima: "g6-03", deepseek: { donde: "La usas en la clase 2, donde le pides al agente que construya tu asistente en DeepSeek Harness." } },
  { id: "claude-code-pro", tema: "agentes", para: "Un proyecto de punta a punta cuidando los tokens en cada paso.", prueba: "Mide tu línea base, afina tu pedido y haz tu render.", ultima: "ccp-04" },
  { id: "ia-para-todos-deepseek", tema: "agentes", para: "Usa un asistente de IA en el día a día, sin programar.", prueba: "Crea algo útil, mide cuánto gasta y reescribe un texto para que suene a ti.", ultima: "ipt-04", deepseek: { donde: "La usas en las clases 1, 2 y 3, que se practican en DeepSeek Harness." } },
  { id: "deepseek-harness-3", tema: "agentes", para: "Documenta un sistema real con tu propia cuenta de DeepSeek.", prueba: "Compara dos corridas, con foto del sistema y sin ella.", ultima: "dhc-03", deepseek: { donde: "La usas en todo el curso: las tres clases se practican en DeepSeek Harness." } },
  { id: "potencia-agentes-2", tema: "agentes", para: "Que tu agente gaste menos y entienda más.", prueba: "Instala RTK, Cortex, Graphify y Caveman, y mide el ahorro.", ultima: "pt2-03" },
  { id: "menos-chat-mas-orquesta", tema: "agentes", para: "Del chat suelto a varios agentes que se reparten el trabajo.", prueba: "Mira la orquesta en marcha y lo que falló.", ultima: "mco-01" },
  { id: "orquestacion-qwen-coder-3", tema: "agentes", para: "Planificador, ejecutores y verificador en tu propia máquina.", prueba: "Sigue un proyecto real orquestado y llévalo a tu equipo.", ultima: "oq3-02" },
  { id: "claude-cli-agentico", tema: "agentes", para: "Claude Code a fondo: subagentes, skills, hooks y MCP.", prueba: "Corrige el error del repositorio de práctica botica-fefo.", ultima: "cli-02", lectura: true },

  { id: "python-api", tema: "programar", para: "Aprende Python hasta tener tu propia API documentada.", prueba: "Un recibo, un CRUD con FastAPI y un panel con Django.", ultima: "py-03" },
  { id: "diseno-de-requerimientos", tema: "programar", para: "Pide un módulo y comprueba que haga lo que querías.", prueba: "Mapea tu proceso, escribe tu pitch y comprueba criterio por criterio.", ultima: "dr-03", deepseek: { donde: "La usas en la clase 3, donde la IA construye tu módulo en DeepSeek Harness. En las clases 1 y 2, si la IA de la clase no responde, copia el pedido y pégalo ahí." } },
  { id: "web-scraping-etico", tema: "programar", para: "Saca datos de una web respetando sus reglas.", prueba: "Extrae con Tampermonkey y exporta desde el servidor.", ultima: "ws-01" },
  { id: "eventos-redis-kafka-rabbitmq", tema: "programar", para: "Productores y consumidores con Redis, Kafka y RabbitMQ.", prueba: "Levanta el laboratorio y corre sus tres ejemplos.", ultima: "ev-01", lectura: true },
  { id: "ready-set-go", tema: "programar", para: "Tu propio videojuego con IA, sin instalar nada.", prueba: "Rivales que persiguen, arte y música, hasta publicarlo.", ultima: "rsg-04", lectura: true },

  { id: "goldenquerys-ia", tema: "datos", para: "Pregúntale a tus datos en español y verifica la respuesta.", prueba: "Encuentra tus tres preguntas de oro y adjunta tus archivos.", ultima: "gq-03", deepseek: { donde: "La usas en las clases 1 y 2, donde DeepSeek Harness escribe las consultas y arma tu tablero." } },
  { id: "analisis-sentimiento-ia", tema: "datos", para: "Lee lo que sienten tus clientes en lo que escriben.", prueba: "Analiza un conjunto de textos y arma tu tablero. Si la IA de la clase no responde, usa «Estimación rápida sin IA».", ultima: "as-03" },
  { id: "bi-clickhouse", tema: "datos", para: "De un Excel a un tablero para decidir.", prueba: "Limpia tu archivo y arma el dashboard.", ultima: "ch-02", lectura: true },

  { id: "pruebas-qa-ia", tema: "calidad", para: "Un robot que prueba tu sistema de punta a punta.", prueba: "Pasa de un caso de uso a tu primera prueba E2E.", ultima: "qa-01" },
  { id: "web-qa-bots", tema: "calidad", para: "Bots que encuentran fallos y te avisan con evidencia.", prueba: "Levanta la tienda, suelta los bots y corrige lo que encuentren.", ultima: "wqb-04", deepseek: { donde: "Es opcional: el bot de la parte 4 también funciona con la IA de prueba o con Ollama.", env: true } },
  { id: "seguridad-codificacion-ia", tema: "calidad", para: "Revisa el código que escribe la IA antes de publicarlo.", prueba: "Caza los fallos de un login y audita dependencias.", ultima: "sc-03", deepseek: { donde: "La usas en la clase 2, para pedirle la revisión de un archivo en DeepSeek Harness. También puedes pegar esos pedidos en otro asistente." } },
  { id: "charla-seguridad-ia", tema: "calidad", para: "La seguridad del código con IA, en dos charlas.", prueba: "Corre las simulaciones y revisa tu propio código.", ultima: "cs-02" },
  { id: "laboratorio-caos", tema: "calidad", para: "Tumba un sistema a propósito y aprende a levantarlo.", prueba: "Repasa la partida y los ataques de la clase.", ultima: "lc-01", lectura: true },

  { id: "hard-to-explain-diseno", tema: "diseno", para: "Explica una idea con una pieza que se ve.", prueba: "Construye a Willie y tu pieza de 15 a 20 segundos.", ultima: "de-03" },
  { id: "design-thinking-claude", tema: "diseno", para: "Convierte tu idea en algo que la gente quiere.", prueba: "Entrevista a Rosa, arma tu mapa de empatía y tu MVP.", ultima: "dtc-03" },
  { id: "diseno-interfaces", tema: "diseno", para: "Pantallas que se entienden solas, del diseño al código.", prueba: "Diagnostica una pantalla tuya y rediséñala.", ultima: "di-03", deepseek: { donde: "La usas en las clases 1 y 2, para revisar tus colores y tus textos en DeepSeek Harness." } },
  { id: "crea-contenido-openmontage", tema: "diseno", para: "Un video explicativo hecho con un agente.", prueba: "Instala OpenMontage y saca tu primer video.", ultima: "om-04" },
  { id: "clonacion-de-voz", tema: "diseno", para: "Tu voz clonada en tu computadora.", prueba: "Graba 15 segundos y haz que diga lo que escribas.", ultima: "cdv-02", lectura: true },
  { id: "taller-personajes", tema: "diseno", para: "Diseña un personaje y enséñaselo a un modelo de IA.", prueba: "Crea tu personaje y anímalo.", ultima: "tpe-03", lectura: true },

  { id: "tienda-web-facturacion-2", tema: "negocio", para: "Vende por internet y entrega tu comprobante.", prueba: "Haz un pedido como cliente y emite un comprobante de práctica.", ultima: "tw2-03" },
  { id: "bot-whatsapp-avanzado", tema: "negocio", para: "Un bot que entiende lo que pide el cliente.", prueba: "Mide un modelo local y ajusta las reglas con 10 mensajes.", ultima: "bwa-02" },
];

export const RECLAMO = "Reclamo mi certificado";

/** Lo que queda escrito en la última clase del curso al reclamar. */
export const textoReclamo = (curso: string, clases: number): string =>
  `${RECLAMO}: completé ${clases === 1 ? "la clase" : `las ${clases} clases`} de «${curso}».`;

export const esReclamo = (cuerpo: string): boolean => cuerpo.trimStart().startsWith(RECLAMO);

/** Varias tareas a la vez, sin pasar de `n` peticiones en vuelo. */
export async function porTandas<A, B>(xs: A[], n: number, f: (x: A) => Promise<B>): Promise<B[]> {
  const out: B[] = new Array(xs.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, xs.length) }, async () => {
      while (i < xs.length) {
        const k = i++;
        out[k] = await f(xs[k]);
      }
    }),
  );
  return out;
}
