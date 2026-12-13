/**
 * Llave de idempotencia de un "Confirmar" desde la interfaz.
 *
 * Si la respuesta de un commit no llega o no es definitiva, no sabemos si
 * quedó registrado. Reintentar con los mismos datos debe llevar la misma
 * llave, aunque la página se haya recargado o la sesión se haya renovado: el
 * ejecutor devuelve el resultado guardado en vez de hacer una segunda
 * operación.
 *
 * Esta biblioteca es dueña de la llave pendiente: la guarda en un almacén en
 * memoria único por página, que manda, y además en `localStorage` cuando se
 * puede, para que sobreviva a una recarga. Ninguna llave se entrega sin
 * quedar guardada. El nombre de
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

export interface LlaveGuardada {
  llave: string;
  /** true: sobrevive a una recarga. false: solo sirve en esta página. */
  persistente: boolean;
}

export interface Llavero {
  /** La llave pendiente para este envío, o una nueva que queda guardada. */
  llavePara(actionId: string, payload: unknown): Promise<LlaveGuardada>;
  /**
   * Avisa cómo terminó el envío hecho con `llave`. Un desenlace definitivo
   * borra la entrada, en cada almacén, solo si todavía guarda esa llave.
   */
  registrar(
    actionId: string,
    payload: unknown,
    llave: string,
    desenlace: Desenlace,
  ): Promise<void>;
}

/**
 * `almacen` es el del navegador; `pagina`, el almacén en memoria de esta
 * página, que es la fuente de verdad de las llaves pendientes.
 *
 * Invariante: dentro de una misma vida de la página, `llavePara` devuelve la
 * misma llave desde la primera llamada hasta `registrar(..., esaLlave,
 * "definitivo")`, haga lo que haga el navegador entre tanto (fallar al leer
 * o escribir, o que otra pestaña cambie o borre la entrada).
 *
 * Por eso se mira primero la página. El navegador solo se lee cuando la
 * página no tiene nada (el camino tras una recarga), y lo que trae se copia
 * a la página. Una llave nueva va siempre a la página y, si se puede, al
 * navegador.
 */
export function crearLlavero(
  almacen: Almacen,
  ambito: Ambito,
  nueva: () => string = () => crypto.randomUUID(),
  pagina: Almacen = almacenDePagina(),
): Llavero {
  /** Deja `llave` en el navegador si no hay otra; dice si quedó ahí. */
  function enNavegador(nombre: string, llave: string): boolean {
    if (almacen === pagina) {
      return false;
    }
    try {
      const guardada = almacen.getItem(nombre);
      if (guardada === llave) {
        return true;
      }
      if (guardada === null) {
        almacen.setItem(nombre, llave);
        return true;
      }
    } catch {
      // Sin lectura o sin escritura: la llave vive solo en la página.
    }
    return false;
  }

  return {
    async llavePara(actionId, payload) {
      const nombre = await nombreEntrada(ambito, actionId, payload);
      let llave = pagina.getItem(nombre);
      if (!llave) {
        try {
          llave = almacen.getItem(nombre);
        } catch {
          llave = null;
        }
        llave ||= nueva();
        pagina.setItem(nombre, llave);
      }
      return { llave, persistente: enNavegador(nombre, llave) };
    },
    async registrar(actionId, payload, llave, desenlace) {
      if (desenlace !== "definitivo") {
        return;
      }
      const nombre = await nombreEntrada(ambito, actionId, payload);
      for (const donde of new Set([almacen, pagina])) {
        try {
          if (donde.getItem(nombre) === llave) {
            donde.removeItem(nombre);
          }
        } catch {
          // Si no se puede borrar, la próxima vez se repite la misma llave.
        }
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

let respaldo: Almacen | undefined;

/** El almacén en memoria de esta página: uno solo, memoizado aquí. */
export function almacenDePagina(): Almacen {
  respaldo ??= almacenEnMemoria();
  return respaldo;
}

/**
 * `localStorage` si existe. Si no, el almacén de la página, compartido por
 * cada envío y remontaje.
 */
export function almacenDelNavegador(): AlmacenNavegador {
  try {
    const almacen = window.localStorage;
    if (almacen) {
      return { almacen, persistente: true };
    }
  } catch {
    // Sin window o sin permiso: se usa el almacén de la página.
  }
  return { almacen: almacenDePagina(), persistente: false };
}
