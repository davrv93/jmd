// Checkout de Culqi (tarjeta y Yape) para la inscripción pagada. Solo corre en el navegador: los scripts de Culqi
// se cargan al momento de pagar y el LMS solo recibe el token (tkn_… / ype_…). La llave secreta nunca pasa por aquí.

import { ApiError, type EntradaPago, type Necesita3DS } from "./api";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    Culqi?: any;
    Culqi3DS?: any;
    culqi?: () => void;
  }
}

const CHECKOUT = "https://checkout.culqi.com/js/v4";
const TRES_DS = "https://3ds.culqi.com";

const cargados = new Map<string, Promise<void>>();

function cargarScript(src: string): Promise<void> {
  let p = cargados.get(src);
  if (!p) {
    p = new Promise<void>((ok, mal) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => ok();
      s.onerror = () => {
        cargados.delete(src);
        s.remove();
        mal(new Error("No se pudo abrir el pago en línea. Revisa tu conexión y vuelve a intentarlo."));
      };
      document.head.appendChild(s);
    });
    cargados.set(src, p);
  }
  return p;
}

let huella: Promise<string> | null = null;

/** Huella del dispositivo que pide el antifraude de Culqi. Si no carga, se cobra sin ella. */
export function huellaDispositivo(publica: string): Promise<string> {
  if (!huella) {
    huella = cargarScript(TRES_DS)
      .then(async () => {
        window.Culqi3DS.publicKey = publica;
        return String((await window.Culqi3DS.generateDevice()) || "");
      })
      .catch(() => "");
  }
  return huella;
}

/** Error que ya trae el texto para el alumno; cancelar el checkout no es error (devuelve null). */
export class PagoError extends Error {}

/**
 * Abre el checkout y resuelve con el token. Culqi no avisa si el alumno lo cierra sin pagar: entonces la promesa
 * no se resuelve nunca, y la página no debe quedar bloqueada esperándola (al volver a abrir, manda el último).
 */
export async function abrirCheckout(o: { publica: string; soles: number; titulo: string; descripcion: string }): Promise<string> {
  await cargarScript(CHECKOUT);
  const C = window.Culqi;
  if (!C) throw new PagoError("No se pudo abrir el pago en línea. Recarga la página y vuelve a intentarlo.");
  C.publicKey = o.publica;
  C.settings({ title: o.titulo, currency: "PEN", amount: Math.round(o.soles * 100), description: o.descripcion });
  C.options({
    lang: "es",
    installments: false,
    modal: true,
    paymentMethods: { tarjeta: true, yape: true, bancaMovil: false, agente: false, billetera: false, cuotealo: false },
    // buttonText es la etiqueta del botón (Culqi le suma el monto); el color va en buttonTextColor.
    style: { bannerColor: "#14111f", buttonBackground: "#4d6bfe", buttonText: "Pagar", buttonTextColor: "#ffffff", priceColor: "#14111f" },
  });
  return new Promise<string>((ok, mal) => {
    let listo = false;
    window.culqi = () => {
      if (listo) return;
      if (C.token?.id) {
        listo = true;
        const t = String(C.token.id);
        C.close();
        ok(t);
      } else if (C.error) {
        listo = true;
        C.close();
        mal(new PagoError(C.error.user_message || C.error.merchant_message || "No se pudo procesar el pago."));
      }
    };
    C.open();
  });
}

/** Corre la autenticación del banco (3DS) y resuelve con sus parámetros para reenviar el cobro. */
export async function autenticar3DS(o: { publica: string; soles: number; email: string; token: string }): Promise<Record<string, string>> {
  await cargarScript(TRES_DS);
  const D = window.Culqi3DS;
  D.publicKey = o.publica;
  D.settings = { charge: { totalAmount: Math.round(o.soles * 100), returnUrl: location.href, currency: "PEN" }, card: { email: o.email } };
  D.options = { showModal: true, showLoading: true, showIcon: true, closeModalAction() {}, style: { btnColor: "#4d6bfe", btnTextColor: "#ffffff" } };
  return new Promise((ok, mal) => {
    const alRecibir = (ev: MessageEvent) => {
      if (ev.origin !== location.origin || !ev.data || typeof ev.data !== "object") return;
      if (ev.data.parameters3DS) {
        window.removeEventListener("message", alRecibir);
        ok(ev.data.parameters3DS as Record<string, string>);
      } else if (ev.data.error) {
        window.removeEventListener("message", alRecibir);
        mal(new PagoError(`Tu banco no confirmó el pago: ${String(ev.data.error)}`));
      }
    };
    window.addEventListener("message", alRecibir);
    D.initAuthentication(o.token);
  });
}

/**
 * Flujo completo: checkout, cobro en el LMS y, si el banco lo pide, 3DS y segundo envío con el mismo token.
 * `alAbrir` avisa que el checkout ya está en pantalla (la página suelta el botón: si el alumno lo cierra, esta
 * promesa queda sin resolver y no pasa nada). `enviar` es la llamada al LMS (inscribirse o unirse pagando).
 */
export async function pagarConCulqi<T extends Necesita3DS>(o: {
  publica: string;
  soles: number;
  email: string;
  descripcion: string;
  alAbrir?: () => void;
  alCobrar?: () => void;
  alBanco?: () => void;
  enviar: (e: EntradaPago) => Promise<T>;
}): Promise<T> {
  const dispositivo = await Promise.race([huellaDispositivo(o.publica), new Promise<string>((ok) => setTimeout(() => ok(""), 2500))]);
  const abierto = abrirCheckout({ publica: o.publica, soles: o.soles, titulo: "JMD Learning", descripcion: o.descripcion });
  void abierto.then(
    () => undefined,
    () => undefined,
  );
  await cargarScript(CHECKOUT).then(o.alAbrir, () => undefined);
  const token = await abierto;
  o.alCobrar?.();
  const r = await o.enviar({ token, dispositivo });
  if (!r.necesita_3ds) return r;
  o.alBanco?.();
  const auth3ds = await autenticar3DS({ publica: o.publica, soles: o.soles, email: o.email, token });
  o.alCobrar?.();
  const r2 = await o.enviar({ token, dispositivo, auth3ds });
  if (r2.necesita_3ds) throw new PagoError("Tu banco no terminó de confirmar el pago. Vuelve a intentarlo o usa otra tarjeta o Yape.");
  return r2;
}

/** Texto para el alumno según el error del cobro. */
export function mensajePago(e: unknown): string {
  if (e instanceof PagoError) return e.message;
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return "No pudimos procesar tu pago. Vuelve a intentarlo.";
}
