import { createHash } from "node:crypto";
import {
  copATexto,
  copDesdeTexto,
  esPersonaJuridica,
  nombrePublicable,
} from "@control-vivo/ontology";
import type { ContratoSecop, Sismo } from "@/lib/atlas/sismo";

export const ESQUEMA_NIT = "CO-NIT";
export const PREFIJO_ENTIDAD_OPACA = "CO-ENT";
export const PREFIJO_PARTE_CONTRATO = "CO-PARTE";
export const ETIQUETA_PERSONA_NATURAL = "Persona natural";
export const ETIQUETA_NOMBRE_RESERVADO = "Nombre reservado";
const ESPACIO_ENTIDAD_OPACA = "control-vivo:ocds:entidad:v1";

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
  if (/^[\d.\s-]+$/.test(limpio) && /\d/.test(limpio)) return true;
  return /^(?:cc|ce|ti|rc|pa|pas|pasaporte|ppt|pep|nit|nuip|rut|dni|doc)[\s.:/-]*\d[\d.\s-]*$/i.test(
    limpio,
  );
}

function esIdContratoSecop(valor: string): boolean {
  return /^CO\d+\.[A-Z]+\.\d+$/i.test(valor.trim());
}

function esTipoDocumentoNit(valor: unknown): boolean {
  return valor == null || valor === "NIT";
}

function esClasificacionJuridica(valor: unknown): boolean {
  return valor === undefined || valor === "juridica_verificada";
}

function elegirMarcador<T>(
  valores: readonly unknown[],
  esValido: (valor: unknown) => boolean,
): T | undefined {
  let valido: unknown;
  for (const valor of valores) {
    if (valor === undefined) continue;
    if (!esValido(valor)) return valor as T;
    valido = valor;
  }
  return valido as T | undefined;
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

export type ProveedorOcdsEntrada = ContratoSecop["proveedor"] & {
  tipoDocumento?: string | null;
  verificacion?: unknown;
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

function esProveedorJuridicoVerificado(
  proveedor: ProveedorOcdsEntrada,
  nitsVerificados: ReadonlySet<string>,
): boolean {
  const nit = normalizarNitPublico(proveedor.id);
  const enRegistroVerificado = nit !== null && nitsVerificados.has(nit);
  if (proveedor.verificacion != null) {
    if (
      typeof proveedor.verificacion !== "object" ||
      Array.isArray(proveedor.verificacion)
    ) {
      return false;
    }
    const proto = Object.getPrototypeOf(proveedor.verificacion);
    if (proto !== Object.prototype && proto !== null) {
      return false;
    }
  }
  const extra =
    (proveedor.verificacion as Record<string, unknown> | null | undefined) ??
    {};
  const tipoDocumento = elegirMarcador(
    [
      proveedor.tipoDocumento,
      extra.tipoDocumento,
      extra.tipo_documento,
      extra.document_type,
    ],
    esTipoDocumentoNit,
  );
  const clasificacion = elegirMarcador(
    [proveedor.clasificacion, extra.clasificacion],
    esClasificacionJuridica,
  );
  const evidencia: Record<string, unknown> = {
    ...extra,
    tipoPersona:
      extra.tipoPersona !== undefined && extra.tipoPersona !== "juridica"
        ? extra.tipoPersona
        : proveedor.tipo,
    tipo:
      extra.tipo !== undefined && extra.tipo !== "juridica"
        ? extra.tipo
        : proveedor.tipo,
    ...(clasificacion !== undefined ? { clasificacion } : {}),
    ...(tipoDocumento !== undefined ? { tipoDocumento } : {}),
    esPersonaJuridica:
      "esPersonaJuridica" in extra &&
      extra.esPersonaJuridica !== undefined &&
      extra.esPersonaJuridica !== true
        ? extra.esPersonaJuridica
        : enRegistroVerificado,
  };
  return esPersonaJuridica({
    clase: "proveedor",
    id: proveedor.id,
    nombre: proveedor.nombre ?? "",
    verificacion: evidencia,
  });
}

export function parteProveedorOcds(
  contrato: ContratoOcdsEntrada,
  nitsVerificados: ReadonlySet<string>,
): {
  referencia: ReferenciaParteOcds;
  identificador?: IdentificadorOcds;
} {
  const { proveedor } = contrato;
  const esJuridica = esProveedorJuridicoVerificado(proveedor, nitsVerificados);
  const name = filtrarNombrePublico(
    "proveedor",
    proveedor.id,
    proveedor.nombre,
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
 * proveedores verificados como persona jurídica (`esPersonaJuridica` + RUES).
 * Para todo proveedor no verificado usa siempre el identificador por contrato
 * `CO-PARTE-<contrato>` (nunca el código de proveedor de SECOP ni un documento),
 * filtra nombres con `nombrePublicable` y rechaza entradas numéricas o con
 * forma de documento.
 */
export function construirPaqueteOcdsSecop(datos: CorteOcdsSecop, uri: string) {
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
    const proveedor = parteProveedorOcds(c, nitsVerificados);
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
