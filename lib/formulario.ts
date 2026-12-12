/**
 * Del esquema zod de una acción (como JSON Schema, `z.toJSONSchema`) a una
 * lista de campos de formulario, y de los valores escritos al `payload`.
 * Puro: no toca la red ni el DOM, para poder probarlo.
 */
import { leerMonto } from "./formato";

/** Tablas cuyas filas alimentan un selector cuando un campo las referencia. */
export const FUENTES = [
  "rubros",
  "actores",
  "proveedores",
  "asignaciones",
  "facturas",
  "alertas",
  "compromisos",
] as const;
export type Fuente = (typeof FUENTES)[number];

const RAICES: Record<string, Fuente> = {
  rubro: "rubros",
  actor: "actores",
  proveedor: "proveedores",
  asignacion: "asignaciones",
  factura: "facturas",
  alerta: "alertas",
  compromiso: "compromisos",
};

export type TipoCampo =
  | "texto"
  | "textoLargo"
  | "listaNombres"
  | "monto"
  | "entero"
  | "numero"
  | "booleano"
  | "opciones"
  | "referencia"
  | "fecha"
  | "json";

export interface Opcion {
  valor: string;
  etiqueta: string;
}

export interface Campo {
  nombre: string;
  etiqueta: string;
  tipo: TipoCampo;
  requerido: boolean;
  ayuda?: string;
  opciones?: Opcion[];
  fuente?: Fuente;
  porDefecto?: string;
}

type Esquema = {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, Esquema>;
  required?: string[];
  description?: string;
  title?: string;
  default?: unknown;
  maxLength?: number;
  anyOf?: Esquema[];
  oneOf?: Esquema[];
  items?: Esquema;
};

/** "precioUnitarioCop" → "Precio unitario (COP)"; "rubroId" → "Rubro". */
export function etiquetaDe(nombre: string): string {
  let base = nombre;
  let sufijo = "";
  if (/Cop$/.test(base)) {
    base = base.slice(0, -3);
    sufijo = " (COP)";
  } else if (/Bps$/.test(base)) {
    base = base.slice(0, -3);
    sufijo = " (puntos básicos)";
  } else if (/Ids?$/.test(base) && base.length > 2) {
    base = base.replace(/Ids?$/, "");
  }
  const palabras = base
    .replace(/_/g, " ")
    .replace(/([a-záéíóúñ0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
  const texto = palabras.charAt(0).toUpperCase() + palabras.slice(1);
  return `${texto}${sufijo}`;
}

/** La tabla a la que apunta un campo id, si el nombre lo dice. */
export function fuenteDe(nombre: string): Fuente | undefined {
  // "desdeRubroId" → ["desde", "rubro", "id"]: la raíz puede ir en cualquier
  // palabra antes del sufijo Id ("rubroOrigenId", "haciaRubroId").
  const palabras = nombre
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[\s_]+/);
  const ultima = palabras.pop();
  if (ultima !== "id" && ultima !== "ids") {
    return undefined;
  }
  for (const palabra of palabras) {
    if (palabra in RAICES) {
      return RAICES[palabra];
    }
  }
  return undefined;
}

/** Quita `null` de un anyOf/oneOf de una sola alternativa (campos .nullable()). */
function simplificar(esquema: Esquema): {
  esquema: Esquema;
  anulable: boolean;
} {
  const variantes = esquema.anyOf ?? esquema.oneOf;
  if (!variantes) {
    return { esquema, anulable: false };
  }
  const noNulos = variantes.filter((v) => v.type !== "null");
  if (noNulos.length === 1) {
    return {
      esquema: {
        ...noNulos[0],
        description: esquema.description ?? noNulos[0].description,
      },
      anulable: noNulos.length < variantes.length,
    };
  }
  return { esquema, anulable: false };
}

function tipoDe(
  nombre: string,
  esquema: Esquema,
): Omit<Campo, "nombre" | "etiqueta" | "requerido"> {
  if (
    Array.isArray(esquema.enum) &&
    esquema.enum.every((v) => typeof v === "string")
  ) {
    return {
      tipo: "opciones",
      opciones: (esquema.enum as string[]).map((v) => ({
        valor: v,
        etiqueta: v,
      })),
    };
  }
  const tipo = Array.isArray(esquema.type) ? undefined : esquema.type;
  if (tipo === "array" && nombre === "beneficiariosFinales") {
    return {
      tipo: "listaNombres",
      ayuda:
        "Separe los nombres con comas. Si un nombre contiene una coma, use una lista en JSON.",
    };
  }
  switch (tipo) {
    case "string": {
      const fuente = fuenteDe(nombre);
      if (
        fuente &&
        (esquema.format === "uuid" || esquema.format === undefined)
      ) {
        return { tipo: "referencia", fuente };
      }
      if (/Cop$/.test(nombre)) {
        return { tipo: "monto", ayuda: "Pesos enteros, sin decimales." };
      }
      if (esquema.format === "date") {
        return { tipo: "fecha" };
      }
      if ((esquema.maxLength ?? 0) > 200) {
        return { tipo: "textoLargo" };
      }
      return { tipo: "texto" };
    }
    case "integer":
      return /Bps$/.test(nombre)
        ? { tipo: "entero", ayuda: "100 puntos básicos = 1 %." }
        : { tipo: "entero" };
    case "number":
      return { tipo: "numero" };
    case "boolean":
      return { tipo: "booleano" };
    default:
      return { tipo: "json", ayuda: "Escribe el valor en JSON." };
  }
}

/** Campos de formulario para el JSON Schema de la entrada de una acción. */
export function camposDesdeEsquema(raiz: unknown): Campo[] {
  const esquema = (raiz ?? {}) as Esquema;
  if (esquema.type !== "object" || !esquema.properties) {
    return Object.keys(esquema).length === 0 || esquema.type === "object"
      ? []
      : [
          {
            nombre: "",
            etiqueta: "Entrada (JSON)",
            tipo: "json",
            requerido: true,
          },
        ];
  }
  const requeridos = new Set(esquema.required ?? []);
  return Object.entries(esquema.properties).map(([nombre, propio]) => {
    const { esquema: simple, anulable } = simplificar(propio);
    const tipo = tipoDe(nombre, simple);
    const campo: Campo = {
      nombre,
      etiqueta: simple.title ?? etiquetaDe(nombre),
      requerido: requeridos.has(nombre) && !anulable,
      ...tipo,
    };
    if (simple.description) {
      campo.ayuda = simple.description;
    }
    if (simple.default !== undefined) {
      campo.porDefecto =
        typeof simple.default === "string"
          ? simple.default
          : JSON.stringify(simple.default);
    }
    return campo;
  });
}

export type Valores = Record<string, string | boolean | undefined>;

export type Armado =
  | { ok: true; payload: unknown }
  | { ok: false; errores: Record<string, string> };

function convertir(campo: Campo, valor: string | boolean): unknown {
  if (campo.tipo === "booleano") {
    return valor === true || valor === "true";
  }
  const texto = String(valor).trim();
  switch (campo.tipo) {
    case "monto": {
      const monto = leerMonto(texto);
      if (!monto.ok) {
        throw new Error(monto.mensaje);
      }
      return monto.valor;
    }
    case "entero": {
      if (!/^-?\d+$/.test(texto)) {
        throw new Error("Debe ser un número entero.");
      }
      return Number.parseInt(texto, 10);
    }
    case "numero": {
      const numero = Number(texto.replace(",", "."));
      if (!Number.isFinite(numero)) {
        throw new Error("Debe ser un número.");
      }
      return numero;
    }
    case "listaNombres": {
      let nombres: unknown[] = texto.split(",");
      if (texto.startsWith("[")) {
        try {
          const lista: unknown = JSON.parse(texto);
          if (Array.isArray(lista)) nombres = lista;
        } catch {
          // Un nombre como «[Socio] Ana» también es texto válido.
        }
      }
      if (campo.requerido && nombres.length === 0)
        throw new Error("Requerido.");
      if (
        !nombres.every(
          (n): n is string => typeof n === "string" && n.trim() !== "",
        )
      ) {
        throw new Error("Escriba un nombre por beneficiario.");
      }
      return nombres.map((n) => n.trim());
    }
    case "json":
      try {
        return JSON.parse(texto);
      } catch {
        throw new Error("JSON inválido.");
      }
    default:
      return texto;
  }
}

/** Arma el payload. Los campos opcionales vacíos no se envían. */
export function armarPayload(campos: Campo[], valores: Valores): Armado {
  if (campos.length === 1 && campos[0].nombre === "") {
    const unico = campos[0];
    try {
      return { ok: true, payload: convertir(unico, valores[""] ?? "") };
    } catch (error) {
      return { ok: false, errores: { "": (error as Error).message } };
    }
  }
  const payload: Record<string, unknown> = {};
  const errores: Record<string, string> = {};
  for (const campo of campos) {
    const valor = valores[campo.nombre];
    const vacio =
      valor === undefined || (typeof valor === "string" && valor.trim() === "");
    if (campo.tipo === "booleano") {
      payload[campo.nombre] = convertir(campo, valor ?? false);
      continue;
    }
    if (vacio) {
      if (campo.requerido) {
        errores[campo.nombre] = "Requerido.";
      }
      continue;
    }
    try {
      payload[campo.nombre] = convertir(campo, valor);
    } catch (error) {
      errores[campo.nombre] = (error as Error).message;
    }
  }
  return Object.keys(errores).length > 0
    ? { ok: false, errores }
    : { ok: true, payload };
}
