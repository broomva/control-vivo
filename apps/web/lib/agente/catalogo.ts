/**
 * El catálogo cerrado del agente por rol: las intenciones que puede elegir el
 * modelo y, para cada parámetro, las claves válidas que el servidor ofrece.
 * Un plan fuera del catálogo nunca se ejecuta: se responde con la ayuda.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { IdLiteral } from "./plantillas";

export const ROLES_AGENTE = [
  "publico",
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
] as const;

export type RolWa = (typeof ROLES_AGENTE)[number];

/** Los roles que ven las intenciones oficiales. Lista permitida, no negada. */
export const ROLES_OFICIALES = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
] as const satisfies readonly RolWa[];

export type RolOficial = (typeof ROLES_OFICIALES)[number];

export function esRolOficial(rol: unknown): rol is RolOficial {
  return (ROLES_OFICIALES as readonly unknown[]).includes(rol);
}

/**
 * El rol con que se atiende una entrada de la librería. Quien llama en
 * proceso (la ruta de envío del agente) puede pasar el rol de una fila de
 * base de datos: un rol desconocido, vacío o ausente se atiende como público,
 * nunca como oficial.
 */
export function rolEfectivo(rol: unknown): RolWa {
  return (ROLES_AGENTE as readonly unknown[]).includes(rol)
    ? (rol as RolWa)
    : "publico";
}

export const INTENCIONES = [
  "ayuda",
  "resumen",
  "rubro",
  "contratos_sismo",
  "municipio",
  "proveedor",
  "metrica",
  "fuera_de_alcance",
  "mis_pendientes",
  "alertas",
  "rubro_estado",
] as const;

export type Intencion = (typeof INTENCIONES)[number];

export interface Plan {
  intencion: string;
  parametros: Record<string, string>;
}

export type ParametroCatalogo =
  | {
      nombre: string;
      tipo: "clave";
      valores: Array<{ clave: string; etiqueta: string }>;
    }
  | { nombre: string; tipo: "consulta"; maxLargo: number };

export interface IntencionCatalogo {
  id: Intencion;
  descripcion: string;
  menu: number | null;
  parametros: ParametroCatalogo[];
}

export interface Catalogo {
  version: string;
  intenciones: IntencionCatalogo[];
}

/** Largo de una búsqueda de proveedor. */
export const CONSULTA_MIN = 3;
export const CONSULTA_MAX = 60;

type Parametro = "rubro" | "municipio" | "consulta";

interface Definicion {
  id: Intencion;
  descripcion: string;
  menu: number | null;
  oficial: boolean;
  parametros: Parametro[];
  etiquetaMenu: IdLiteral | null;
}

export const DEFINICIONES: readonly Definicion[] = [
  {
    id: "ayuda",
    descripcion: "Menú numerado de opciones.",
    menu: null,
    oficial: false,
    parametros: [],
    etiquetaMenu: null,
  },
  {
    id: "resumen",
    descripcion:
      "El plan de la emergencia: total, tope y disponible por rubro, aportantes y lo que quedó sin respaldo.",
    menu: 1,
    oficial: false,
    parametros: [],
    etiquetaMenu: "menu_resumen",
  },
  {
    id: "rubro",
    descripcion: "Tope, usado, disponible y compras de un rubro.",
    menu: 2,
    oficial: false,
    parametros: ["rubro"],
    etiquetaMenu: "menu_rubro",
  },
  {
    id: "contratos_sismo",
    descripcion:
      "Totales de los contratos del sismo en los registros públicos de SECOP y participación por modalidad.",
    menu: 3,
    oficial: false,
    parametros: [],
    etiquetaMenu: "menu_contratos_sismo",
  },
  {
    id: "municipio",
    descripcion:
      "Contratos, valor y pagos de un municipio en los registros públicos de SECOP.",
    menu: 4,
    oficial: false,
    parametros: ["municipio"],
    etiquetaMenu: "menu_municipio",
  },
  {
    id: "proveedor",
    descripcion: "Busca por nombre entre los proveedores registrados.",
    menu: 5,
    oficial: false,
    parametros: ["consulta"],
    etiquetaMenu: "menu_proveedor",
  },
  {
    id: "metrica",
    descripcion:
      "La meta del reto: porcentaje del gasto con proveedor validado, rubro aprobado, factura y recibido, con sus límites.",
    menu: 6,
    oficial: false,
    parametros: [],
    etiquetaMenu: "menu_metrica",
  },
  {
    id: "fuera_de_alcance",
    descripcion: "La pregunta no corresponde a ninguna opción.",
    menu: null,
    oficial: false,
    parametros: [],
    etiquetaMenu: null,
  },
  {
    id: "mis_pendientes",
    descripcion: "Lo que el rol de quien escribe debe atender en la Mesa.",
    menu: 7,
    oficial: true,
    parametros: [],
    etiquetaMenu: "menu_mis_pendientes",
  },
  {
    id: "alertas",
    descripcion: "Alertas abiertas por código de regla y cantidad.",
    menu: 8,
    oficial: true,
    parametros: [],
    etiquetaMenu: "menu_alertas",
  },
  {
    id: "rubro_estado",
    descripcion:
      "Estado del dinero de un rubro: apartado, contratado, pagado, disponible y sin respaldo.",
    menu: 9,
    oficial: true,
    parametros: ["rubro"],
    etiquetaMenu: "menu_rubro_estado",
  },
];

export function definicionesParaRol(rol: unknown): Definicion[] {
  return DEFINICIONES.filter((d) => !d.oficial || esRolOficial(rol));
}

/** Las claves que el servidor ofrece hoy para cada parámetro con clave. */
export interface ClavesServidor {
  rubros: Array<{ clave: string; etiqueta: string }>;
  municipios: Array<{ clave: string; etiqueta: string }>;
}

function parametro(p: Parametro, claves: ClavesServidor): ParametroCatalogo {
  if (p === "consulta") {
    return { nombre: p, tipo: "consulta", maxLargo: CONSULTA_MAX };
  }
  return {
    nombre: p,
    tipo: "clave",
    valores: p === "rubro" ? claves.rubros : claves.municipios,
  };
}

export function armarCatalogo(
  rol: RolWa,
  claves: ClavesServidor,
  disponibles?: ReadonlySet<Intencion>,
): Catalogo {
  const intenciones = definicionesParaRol(rol)
    .filter((d) => !disponibles || disponibles.has(d.id))
    .map((d) => ({
      id: d.id,
      descripcion: d.descripcion,
      menu: d.menu,
      parametros: d.parametros.map((p) => parametro(p, claves)),
    }));
  const version = createHash("sha256")
    .update(JSON.stringify({ rol, intenciones }))
    .digest("hex")
    .slice(0, 16);
  return { version, intenciones };
}

const esquemaPlan = z
  .object({
    intencion: z.string().max(40),
    parametros: z.record(z.string(), z.string().max(10_000)),
  })
  .strict();

export type PlanValido =
  | {
      intencion: Exclude<
        Intencion,
        "proveedor" | "rubro" | "municipio" | "rubro_estado"
      >;
    }
  | { intencion: "rubro" | "rubro_estado"; rubro: string }
  | { intencion: "municipio"; municipio: string }
  | { intencion: "proveedor"; consulta: string };

/**
 * El plan validado contra el catálogo del rol, o null. Null se responde con
 * la ayuda: intención desconocida o no permitida, parámetros de más o de
 * menos, una clave fuera del catálogo o una consulta fuera de largo.
 */
export function validarPlan(
  plan: unknown,
  catalogo: Catalogo,
): PlanValido | null {
  const leido = esquemaPlan.safeParse(plan);
  if (!leido.success) return null;
  const { intencion, parametros } = leido.data;
  const definicion = catalogo.intenciones.find((i) => i.id === intencion);
  if (!definicion) return null;
  const nombres = Object.keys(parametros).sort();
  const esperados = definicion.parametros.map((p) => p.nombre).sort();
  if (JSON.stringify(nombres) !== JSON.stringify(esperados)) return null;
  const valores: Record<string, string> = {};
  for (const p of definicion.parametros) {
    const valor = parametros[p.nombre];
    if (p.tipo === "clave") {
      if (!p.valores.some((v) => v.clave === valor)) return null;
      valores[p.nombre] = valor;
    } else {
      const limpio = valor.trim();
      if (limpio.length < CONSULTA_MIN || limpio.length > p.maxLargo) {
        return null;
      }
      valores[p.nombre] = limpio;
    }
  }
  return { intencion: definicion.id, ...valores } as PlanValido;
}
