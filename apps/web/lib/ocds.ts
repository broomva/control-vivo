import { createHash } from "node:crypto";
import { copATexto, copDesdeTexto } from "@control-vivo/ontology";
import type { ContratoSecop, Sismo } from "@/lib/atlas/sismo";

export const ESQUEMA_NIT = "CO-NIT";
export const PREFIJO_HASH_PARTE = "CO-HASH";
const ESPACIO_HASH = "control-vivo:ocds:parte:v1";

/**
 * Extrae dígitos ASCII de un NIT de organización. Devuelve null cuando el valor
 * falta o no corresponde a un número válido (entre 5 y 15 dígitos sin cero inicial).
 */
export function normalizarNitPublico(valor: string | undefined): string | null {
  if (!valor) return null;
  const digitos = valor.replace(/[\s.-]+/g, "");
  return /^[1-9]\d{4,14}$/.test(digitos) ? digitos : null;
}

/**
 * Identificador determinista derivado de SHA-256 (16 caracteres hexadecimales)
 * para partes sin NIT público verificable y para toda persona natural.
 * Nunca incluye números de documento de personas naturales.
 */
export function idParteOcdsHash(
  rol: "buyer" | "supplier",
  clase: string,
  clave: string,
): string {
  const resumen = createHash("sha256")
    .update(`${ESPACIO_HASH}|${rol}|${clase}|${clave.trim()}`)
    .digest("hex")
    .slice(0, 16);
  return `${PREFIJO_HASH_PARTE}-${resumen}`;
}

export interface IdentificadorOcds {
  scheme: string;
  id: string;
}

export interface ParteOcds {
  id: string;
  name?: string;
  identifier?: IdentificadorOcds;
  roles: Array<"buyer" | "supplier">;
}

export interface ReferenciaParteOcds {
  id: string;
  name?: string;
}

export function parteEntidadOcds(contrato: ContratoSecop): {
  referencia: ReferenciaParteOcds;
  identificador?: IdentificadorOcds;
} {
  const { entidad } = contrato;
  const nit =
    entidad.nitDisponible === false ? null : normalizarNitPublico(entidad.nit);
  if (nit) {
    return {
      referencia: { id: `${ESQUEMA_NIT}-${nit}`, name: entidad.nombre },
      identificador: { scheme: ESQUEMA_NIT, id: nit },
    };
  }
  const clave = `${entidad.divipola}|${entidad.nombre.trim().toUpperCase()}`;
  return {
    referencia: {
      id: idParteOcdsHash("buyer", "entidad", clave),
      name: entidad.nombre,
    },
  };
}

export function parteProveedorOcds(contrato: ContratoSecop): {
  referencia: ReferenciaParteOcds;
  identificador?: IdentificadorOcds;
} {
  const { proveedor } = contrato;
  const name = proveedor.nombre ?? undefined;
  if (proveedor.tipo === "juridica") {
    const nit = normalizarNitPublico(proveedor.id);
    if (nit) {
      return {
        referencia: { id: `${ESQUEMA_NIT}-${nit}`, name },
        identificador: { scheme: ESQUEMA_NIT, id: nit },
      };
    }
  }
  const clave =
    proveedor.id.trim() ||
    (proveedor.nombre
      ? `nombre:${proveedor.nombre.trim().toUpperCase()}`
      : "") ||
    `contrato:${contrato.id}`;
  return {
    referencia: {
      id: idParteOcdsHash("supplier", proveedor.tipo, clave),
      name,
    },
  };
}

function combinarPartes(
  comprador: {
    referencia: ReferenciaParteOcds;
    identificador?: IdentificadorOcds;
  },
  proveedor: {
    referencia: ReferenciaParteOcds;
    identificador?: IdentificadorOcds;
  },
): ParteOcds[] {
  if (comprador.referencia.id === proveedor.referencia.id) {
    const identificador = comprador.identificador ?? proveedor.identificador;
    return [
      {
        ...comprador.referencia,
        ...(identificador ? { identifier: identificador } : {}),
        roles: ["buyer", "supplier"],
      },
    ];
  }
  return [
    {
      ...comprador.referencia,
      ...(comprador.identificador
        ? { identifier: comprador.identificador }
        : {}),
      roles: ["buyer"],
    },
    {
      ...proveedor.referencia,
      ...(proveedor.identificador
        ? { identifier: proveedor.identificador }
        : {}),
      roles: ["supplier"],
    },
  ];
}

/**
 * Construye un paquete OCDS 1.1 a partir del corte público de SECOP II.
 * Las organizaciones con NIT público reciben `CO-NIT-<nit>` y las personas
 * naturales o registros sin NIT verificado reciben un hash determinista `CO-HASH-<hex>`.
 */
export type CorteOcdsSecop = {
  meta: Pick<Sismo["meta"], "extraidoEn">;
  contratos: ContratoSecop[];
};

export function construirPaqueteOcdsSecop(datos: CorteOcdsSecop, uri: string) {
  const publishedDate = datos.meta.extraidoEn;
  const json = JSON as JSON & { rawJSON(texto: string): unknown };
  const releases = datos.contratos.map((c) => {
    const ocid = `ocds-provisional-${c.id}`;
    const comprador = parteEntidadOcds(c);
    const proveedor = parteProveedorOcds(c);
    const value = {
      amount: json.rawJSON(copATexto(copDesdeTexto(c.valorCop))),
      currency: "COP",
    };
    return {
      ocid,
      id: `${ocid}/${publishedDate}`,
      date: publishedDate,
      tag: ["award", "contract"],
      initiationType: "tender",
      language: "es",
      parties: combinarPartes(comprador, proveedor),
      buyer: comprador.referencia,
      awards: [{ id: c.id, suppliers: [proveedor.referencia], value }],
      contracts: [
        {
          id: c.id,
          awardID: c.id,
          description: c.objeto ?? undefined,
          value,
          dateSigned: `${c.firmadoEn}T00:00:00-05:00`,
        },
      ],
    };
  });
  return {
    uri,
    version: "1.1",
    publisher: { name: "Control Vivo" },
    publishedDate,
    releases,
  };
}
