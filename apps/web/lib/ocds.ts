import { createHash } from "node:crypto";
import {
  contieneNumeroDocumento,
  copATexto,
  copDesdeTexto,
  ETIQUETA_NOMBRE_RESERVADO,
  ETIQUETA_PERSONA_NATURAL,
  esProveedorJuridicoVerificado,
  nombrePublicable,
  normalizarNitPublico,
} from "@control-vivo/ontology";
import type { ContratoSecop, Sismo } from "@/lib/atlas/sismo";

export { normalizarNitPublico };

export const ESQUEMA_NIT = "CO-NIT";
export const PREFIJO_ENTIDAD_OPACA = "CO-ENT";
export const PREFIJO_PARTE_CONTRATO = "CO-PARTE";
export { ETIQUETA_NOMBRE_RESERVADO, ETIQUETA_PERSONA_NATURAL };
const ESPACIO_ENTIDAD_OPACA = "control-vivo:ocds:entidad:v1";

/**
 * Reconoce el código prefijado heredado de SECOP II (`secop-<codigo>`). Se
 * valida como entrada aceptada pero nunca se publica ni se deriva un ID público
 * desde su sufijo.
 */
export function codigoSecopOpaco(valor: string | undefined): string | null {
  if (!valor) return null;
  const coincidencia = /^secop-([a-z0-9]+)$/i.exec(valor.trim());
  return coincidencia ? coincidencia[1].toLowerCase() : null;
}

/** Reconoce el ordinal opaco asignado por el generador (`persona-<n>`). */
export function esIdPersonaOpaco(valor: string | undefined): boolean {
  if (!valor) return false;
  return /^persona-[1-9]\d*$/i.test(valor.trim());
}

/**
 * Detecta valores numéricos o con forma de documento de identidad (cédula,
 * extranjería, tarjeta, pasaporte, PPT, NIT, RUT) que nunca deben derivar
 * un identificador público de una parte no verificada como persona jurídica.
 */
export function esIdentificadorDocumento(valor: string | undefined): boolean {
  if (!valor) return false;
  const limpio = valor.trim();
  if (!limpio) return false;
  return contieneNumeroDocumento(limpio);
}

function esIdContratoSecop(valor: string): boolean {
  return /^CO\d+\.[A-Z]+\.\d+$/i.test(valor.trim());
}

function filtrarNombrePublico(
  clase: "aportante" | "proveedor",
  id: string,
  nombre: string | null | undefined,
  respaldo: string,
): string | undefined {
  if (nombre == null) return undefined;
  const registro =
    clase === "aportante"
      ? { clase: "aportante" as const, id, nombre, tipo: "publico" }
      : { clase: "proveedor" as const, id, nombre, verificacion: null };
  return nombrePublicable(registro) ? nombre : respaldo;
}

/**
 * Identificador determinista para una entidad pública sin NIT disponible,
 * calculado únicamente sobre su código DIVIPOLA y nombre público.
 */
export function idEntidadOpacaOcds(divipola: string, nombre: string): string {
  const resumen = createHash("sha256")
    .update(
      `${ESPACIO_ENTIDAD_OPACA}|${divipola.trim()}|${nombre.trim().toUpperCase()}`,
    )
    .digest("hex")
    .slice(0, 16);
  return `${PREFIJO_ENTIDAD_OPACA}-${resumen}`;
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

export type ProveedorOcdsEntrada = Omit<
  ContratoSecop["proveedor"],
  "tipoDocumento"
> & {
  tipoDocumento?: string | null;
  verificacion?: unknown;
  [clave: string]: unknown;
};

export type ContratoOcdsEntrada = Omit<ContratoSecop, "proveedor"> & {
  proveedor: ProveedorOcdsEntrada;
};

export type CorteOcdsSecop = {
  meta: Pick<Sismo["meta"], "extraidoEn">;
  contratos: ContratoOcdsEntrada[];
  proveedores: ReadonlyArray<Pick<Sismo["proveedores"][number], "nit">>;
};

export function parteEntidadOcds(contrato: ContratoOcdsEntrada): {
  referencia: ReferenciaParteOcds;
  identificador?: IdentificadorOcds;
} {
  const { entidad } = contrato;
  const name = filtrarNombrePublico(
    "aportante",
    entidad.nit,
    entidad.nombre,
    ETIQUETA_NOMBRE_RESERVADO,
  );
  const nit =
    entidad.nitDisponible === false ? null : normalizarNitPublico(entidad.nit);
  if (nit) {
    return {
      referencia: { id: `${ESQUEMA_NIT}-${nit}`, name },
      identificador: { scheme: ESQUEMA_NIT, id: nit },
    };
  }
  return {
    referencia: {
      id: idEntidadOpacaOcds(entidad.divipola, entidad.nombre),
      name,
    },
  };
}

export function parteProveedorOcds(
  contrato: ContratoOcdsEntrada,
  nitsVerificados: ReadonlySet<string>,
  reservaPersonas = false,
): {
  referencia: ReferenciaParteOcds;
  identificador?: IdentificadorOcds;
} {
  const { proveedor } = contrato;
  const esJuridica = esProveedorJuridicoVerificado(proveedor, nitsVerificados);
  const name = filtrarNombrePublico(
    "proveedor",
    proveedor.id,
    reservaPersonas && !esJuridica ? null : proveedor.nombre,
    esJuridica ? ETIQUETA_NOMBRE_RESERVADO : ETIQUETA_PERSONA_NATURAL,
  );

  if (esJuridica) {
    const nit = normalizarNitPublico(proveedor.id);
    if (nit) {
      return {
        referencia: { id: `${ESQUEMA_NIT}-${nit}`, name },
        identificador: { scheme: ESQUEMA_NIT, id: nit },
      };
    }
  }

  const crudo = proveedor.id.trim();
  if (
    !crudo ||
    esIdPersonaOpaco(crudo) ||
    codigoSecopOpaco(crudo) ||
    esIdContratoSecop(crudo)
  ) {
    return {
      referencia: {
        id: `${PREFIJO_PARTE_CONTRATO}-${contrato.id}`,
        name,
      },
    };
  }

  if (esIdentificadorDocumento(crudo)) {
    throw new Error(
      "Exportación OCDS rechazada: proveedor no verificado con identificador numérico o con forma de documento.",
    );
  }

  throw new Error(
    "Exportación OCDS rechazada: identificador de proveedor no opaco ni reconocido.",
  );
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
 * Publica `CO-NIT-<nit>` únicamente para entidades con NIT público y
 * proveedores verificados como persona jurídica (`esProveedorJuridicoVerificado` + RUES).
 * Para todo proveedor no verificado usa siempre el identificador por contrato
 * `CO-PARTE-<contrato>` (nunca el código de proveedor de SECOP ni un documento),
 * filtra nombres con `nombrePublicable` y rechaza entradas numéricas o con
 * forma de documento.
 */
export function construirPaqueteOcdsSecop(
  datos: CorteOcdsSecop,
  uri: string,
  reservaPersonas = false,
) {
  const publishedDate = datos.meta.extraidoEn;
  const nitsVerificados = new Set<string>();
  for (const p of datos.proveedores) {
    const nit = normalizarNitPublico(p.nit);
    if (nit) nitsVerificados.add(nit);
  }
  const json = JSON as JSON & { rawJSON(texto: string): unknown };
  const releases = datos.contratos.map((c) => {
    const ocid = `ocds-provisional-${c.id}`;
    const comprador = parteEntidadOcds(c);
    const proveedor = parteProveedorOcds(c, nitsVerificados, reservaPersonas);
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
          description: reservaPersonas ? undefined : (c.objeto ?? undefined),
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
