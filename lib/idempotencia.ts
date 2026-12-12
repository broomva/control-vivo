/**
 * Llave de idempotencia de un "Confirmar" desde la interfaz.
 *
 * Si la respuesta de un commit no llega o no es definitiva, no sabemos si
 * quedó registrado. Reintentar con los mismos datos debe llevar la misma
 * llave, aunque la página se haya recargado o la sesión se haya renovado: el
 * ejecutor devuelve el resultado guardado en vez de hacer una segunda
 * operación.
 *
 * Esta biblioteca es dueña de la llave pendiente, en un almacén persistente
 * (`localStorage`, o un respaldo en memoria único por página). El nombre de
 * la entrada es un SHA-256 de [workspace, usuario, acción, payload] en forma
 * canónica: nada del payload queda en claro. Solo una decisión del servidor
 * para esa misma llave borra la entrada.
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

/** JSON con las llaves de cada objeto ordenadas; los arreglos conservan su orden. */
export function canonico(valor: unknown): string {
  if (valor === null || typeof valor !== "object") {
    return JSON.stringify(valor ?? null);
  }
  if (Array.isArray(valor)) {
    return `[${valor.map(canonico).join(",")}]`;
  }
  const objeto = valor as Record<string, unknown>;
  return `{${Object.keys(objeto)
    .filter((llave) => objeto[llave] !== undefined)
    .sort()
    .map((llave) => `${JSON.stringify(llave)}:${canonico(objeto[llave])}`)
    .join(",")}}`;
}

async function nombreEntrada(
  ambito: Ambito,
  actionId: string,
  payload: unknown,
): Promise<string> {
  const texto = canonico([
    ambito.workspaceId,
    ambito.usuarioId,
    actionId,
    payload ?? null,
  ]);
  const resumen = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(texto),
  );
  const hex = [...new Uint8Array(resumen)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${PREFIJO}${hex}`;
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
  llavePara(actionId: string, payload: unknown): Promise<string>;
  /**
   * Avisa cómo terminó el envío hecho con `llave`. Un desenlace definitivo
   * borra la entrada solo si todavía guarda esa misma llave.
   */
  registrar(
    actionId: string,
    payload: unknown,
    llave: string,
    desenlace: Desenlace,
  ): Promise<void>;
}

export function crearLlavero(
  almacen: Almacen,
  ambito: Ambito,
  nueva: () => string = () => crypto.randomUUID(),
): Llavero {
  return {
    async llavePara(actionId, payload) {
      const nombre = await nombreEntrada(ambito, actionId, payload);
      const guardada = almacen.getItem(nombre);
      if (guardada) {
        return guardada;
      }
      const llave = nueva();
      almacen.setItem(nombre, llave);
      return llave;
    },
    async registrar(actionId, payload, llave, desenlace) {
      if (desenlace !== "definitivo") {
        return;
      }
      const nombre = await nombreEntrada(ambito, actionId, payload);
      if (almacen.getItem(nombre) === llave) {
        almacen.removeItem(nombre);
      }
    },
  };
}

/** Almacén en memoria. */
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

export interface AlmacenNavegador {
  almacen: Almacen;
  /** true: sobrevive a una recarga (localStorage). false: solo esta página. */
  persistente: boolean;
}

let respaldo: AlmacenNavegador | undefined;

/**
 * `localStorage` si se puede usar. Si no, un único almacén en memoria para
 * toda la página (memoizado aquí), compartido por cada envío y remontaje.
 */
export function almacenDelNavegador(): AlmacenNavegador {
  try {
    const almacen = window.localStorage;
    if (almacen) {
      return { almacen, persistente: true };
    }
  } catch {
    // Sin window o sin permiso: se usa el respaldo.
  }
  respaldo ??= { almacen: almacenEnMemoria(), persistente: false };
  return respaldo;
}
