/**
 * Llave de idempotencia de un "Confirmar" desde la interfaz.
 *
 * Si la respuesta de un commit no llega o no es definitiva, no sabemos si
 * quedó registrado. Reintentar con los mismos datos debe llevar la misma
 * llave, aunque la página se haya recargado o la sesión se haya renovado: el
 * ejecutor devuelve el resultado guardado en vez de hacer una segunda
 * operación.
 *
 * Por eso esta biblioteca es dueña de la llave pendiente, guardada en un
 * almacén persistente (`window.localStorage` en el navegador, uno en memoria
 * en las pruebas). La entrada se identifica por workspace, usuario, acción y
 * firma del payload, y solo se borra cuando el servidor contestó con una
 * decisión. El componente no guarda llaves: pide una y avisa el desenlace.
 */

/** Lo mínimo de `Storage` que se usa. */
export interface Almacen {
  getItem(llave: string): string | null;
  setItem(llave: string, valor: string): void;
  removeItem(llave: string): void;
}

export interface Ambito {
  workspaceId: string;
  usuarioId: string;
}

export type Desenlace = "definitivo" | "incierto";

const PREFIJO = "control-vivo:idempotencia:";

/** Firma de un envío: misma acción y mismo payload, misma firma. */
export function firmaEnvio(actionId: string, payload: unknown): string {
  return JSON.stringify([actionId, payload ?? null]);
}

function entrada(ambito: Ambito, actionId: string, payload: unknown): string {
  return `${PREFIJO}${JSON.stringify([
    ambito.workspaceId,
    ambito.usuarioId,
    firmaEnvio(actionId, payload),
  ])}`;
}

/**
 * Definitivo solo si el servidor contestó con una decisión (un
 * ResultadoAccion, incluso un rechazo del ejecutor). Una red caída, un 5xx
 * sin cuerpo o un SIN_SESION dejan la duda: la llave se conserva.
 */
export function desenlaceDe(cuerpo: unknown): Desenlace {
  return typeof (cuerpo as { decision?: unknown } | null)?.decision === "string"
    ? "definitivo"
    : "incierto";
}

export interface Llavero {
  /** La llave pendiente para este envío, o una nueva que queda pendiente. */
  llavePara(actionId: string, payload: unknown): string;
  /** Avisa cómo terminó el envío. Solo un desenlace definitivo la suelta. */
  registrar(actionId: string, payload: unknown, desenlace: Desenlace): void;
}

export function crearLlavero(
  almacen: Almacen,
  ambito: Ambito,
  nueva: () => string = () => crypto.randomUUID(),
): Llavero {
  return {
    llavePara(actionId, payload) {
      const clave = entrada(ambito, actionId, payload);
      const guardada = almacen.getItem(clave);
      if (guardada) {
        return guardada;
      }
      const llave = nueva();
      almacen.setItem(clave, llave);
      return llave;
    },
    registrar(actionId, payload, desenlace) {
      if (desenlace === "definitivo") {
        almacen.removeItem(entrada(ambito, actionId, payload));
      }
    },
  };
}

/** Almacén en memoria: para pruebas, o si el navegador no deja usar el suyo. */
export function almacenEnMemoria(): Almacen {
  const datos = new Map<string, string>();
  return {
    getItem: (llave) => datos.get(llave) ?? null,
    setItem: (llave, valor) => {
      datos.set(llave, valor);
    },
    removeItem: (llave) => {
      datos.delete(llave);
    },
  };
}
