import { createHash } from "node:crypto";
import { verificarFacturaDianSimulada } from "@control-vivo/ontology";
import { z } from "zod";

import { reservarCredito } from "./cuota";

export type Fuente =
  | "rues"
  | "dian"
  | "procuraduria"
  | "contraloria"
  | "secop_sanciones";
export interface Consulta {
  fuente: Fuente;
  nit: string;
  personaJuridica: boolean;
  cufe?: string;
}

export interface DatosExternos {
  motivo?:
    | "TIPO_PERSONA_NO_ADMITIDO"
    | "NIT_NO_ADMITIDO"
    | "CONSULTA_NO_AUTORIZADA"
    | "SOLICITUD_INVALIDA"
    | "CUOTA_AGOTADA"
    | "CUOTA_NO_DISPONIBLE"
    | "HTTP_429"
    | "HTTP_5XX"
    | "HTTP_4XX"
    | "HTTP_INESPERADO"
    | "TIEMPO_AGOTADO"
    | "ERROR_DE_RED"
    | "RESPUESTA_INVALIDA";
  formatoDian?: ReturnType<typeof verificarFacturaDianSimulada>;
  razonSocial?: string;
  fechaConstitucion?: string;
  actividadCiiu?: string;
  estadoRues?: string;
  anioRenovacion?: string | null;
  fechaCancelacion?: string | null;
  vinculados?: number;
  ingresosCop?: string | null;
  activosCop?: string | null;
  anioIngresos?: string | null;
  anioActivos?: string | null;
  emisorCoincide?: boolean;
  totalCop?: string;
  antecedentes?: boolean;
  sanciones?: number;
}

export interface ResultadoExterno {
  estado: "encontrado" | "no_encontrado" | "no_disponible" | "simulado";
  datos: DatosExternos;
  hash: string | null;
}
export interface VerificadorExterno {
  origen: "croma" | "simulado";
  consultar(consulta: Consulta): Promise<ResultadoExterno>;
}
const hashDe = (texto: string | Uint8Array) =>
  createHash("sha256").update(texto).digest("hex");
export function noDisponible(
  hash: string | null,
  motivo: NonNullable<DatosExternos["motivo"]>,
): ResultadoExterno {
  return { estado: "no_disponible", datos: { motivo }, hash };
}
export const simulado: VerificadorExterno = {
  origen: "simulado",
  async consultar({ fuente, cufe }) {
    const datos: DatosExternos = {};
    if (fuente === "dian")
      datos.formatoDian = verificarFacturaDianSimulada(cufe ?? "");

    return {
      estado: "simulado",
      datos,
      hash: hashDe(JSON.stringify({ fuente, estado: "simulado", datos })),
    };
  },
};

const rutas = {
  rues: "co/rues/entity-by-nit/v1",
  dian: "co/dian/electronic-document/v1",
  procuraduria: "co/procuraduria/disciplinary-records/v1",
  secop_sanciones: "co/secop/sanctions-search/v1",
} as const;

// El registro publica números JSON en pesos enteros. Recuperar el token original
// antes de comparar evita redondear los montos grandes al Number más cercano.
const camposMonetarios = new Set(["total_assets", "ordinary_revenue", "total"]);
function leerRespuesta(texto: string, fuente: Fuente): unknown {
  return JSON.parse(texto, (campo, valor, contexto?: { source?: string }) => {
    if (
      fuente === "secop_sanciones" ||
      !camposMonetarios.has(campo) ||
      typeof valor !== "number"
    )
      return valor;
    const literal = contexto?.source;
    if (literal && /^-?\d+(?:\.0+)?$/.test(literal))
      return BigInt(literal.split(".")[0]);
    return Number.isSafeInteger(valor) && !literal ? BigInt(valor) : valor;
  }).data;
}
const pesos = z.bigint().transform(String);
const anio = z
  .string()
  .regex(/^\d{4}$/)
  .nullable();
const rues = z.object({
  entity: z.object({
    nit: z.string(),
    name: z.string().trim().min(1),
    legal_organization: z.string().min(1),
    registration_status: z.string().min(1),
    registration_date: z.iso.date(),
    last_renewed_year: anio,
    primary_activity: z.object({ code: z.string().regex(/^\d{4}$/) }),
    cancellation_date: z.iso.date().nullable(),
  }),
  related_parties: z.array(z.unknown()).transform((v) => v.length),
  financials: z.array(
    z.object({
      year: anio,
      total_assets: pesos.nullable(),
      ordinary_revenue: pesos.nullable(),
    }),
  ),
});

function proyectar(
  consulta: Consulta,
  valor: unknown,
  hash: string,
): ResultadoExterno {
  const nit = consulta.nit.split("-")[0];
  const resultado = (datos: DatosExternos): ResultadoExterno => ({
    estado: "encontrado",
    datos,
    hash,
  });
  if (consulta.fuente === "secop_sanciones") {
    const { provider_document, total, as_of } = z
      .object({
        provider_document: z.string(),
        total: z.int().nonnegative(),
        as_of: z.string().nullable(),
      })
      .parse(valor);
    if (provider_document !== nit || !as_of)
      return noDisponible(hash, "RESPUESTA_INVALIDA");
    return resultado({ sanciones: total });
  }
  if (consulta.fuente === "dian") {
    const doc = z.object({ found: z.boolean(), cufe: z.string() }).parse(valor);
    if (doc.cufe.toLowerCase() !== consulta.cufe)
      return noDisponible(hash, "RESPUESTA_INVALIDA");
    if (!doc.found) return { estado: "no_encontrado", datos: {}, hash };
    const { issuer, total } = z
      .object({
        issuer: z.object({
          nit: z
            .string()
            .trim()
            .transform((nit) => nit.replace(/[.\s]/g, ""))
            .pipe(z.string().regex(/^\d+(?:-\d)?$/)),
        }),
        total: pesos,
      })
      .parse(valor);
    // Solo se conserva la comparación: el emisor devuelto podría ser una persona.
    return resultado({
      emisorCoincide: issuer.nit === nit || issuer.nit === consulta.nit,
      totalCop: total,
    });
  }
  const doc = z
    .object({ found: z.boolean(), document_number: z.string() })
    .parse(valor);
  if (doc.document_number !== nit)
    return noDisponible(hash, "RESPUESTA_INVALIDA");
  if (!doc.found) return { estado: "no_encontrado", datos: {}, hash };
  if (consulta.fuente === "procuraduria") {
    const p = z
      .object({ document_type: z.literal("NIT"), has_records: z.boolean() })
      .parse(valor);
    return resultado({ antecedentes: p.has_records });
  }
  const { entity, financials, related_parties } = rues.parse(valor);
  if (
    entity.nit !== nit ||
    /PERSONAS?\s+NATURAL(?:ES)?/i.test(entity.legal_organization)
  )
    return noDisponible(hash, "RESPUESTA_INVALIDA");
  const ingresos = financials.findLast((f) => f.ordinary_revenue !== null);
  const activos = financials.findLast((f) => f.total_assets !== null);
  return resultado({
    razonSocial: entity.name,
    fechaConstitucion: entity.registration_date,
    actividadCiiu: entity.primary_activity.code,
    estadoRues: entity.registration_status,
    fechaCancelacion: entity.cancellation_date,
    anioRenovacion: entity.last_renewed_year,
    vinculados: related_parties,
    ingresosCop: ingresos?.ordinary_revenue ?? null,
    activosCop: activos?.total_assets ?? null,
    anioIngresos: ingresos?.year ?? null,
    anioActivos: activos?.year ?? null,
  });
}

type Transporte = (url: string, init: RequestInit) => Promise<Response>;

export function crearCroma(
  clave: string,
  enviar: Transporte,
): VerificadorExterno {
  return {
    origen: "croma",
    async consultar(consulta) {
      const { fuente, personaJuridica, cufe } = consulta;
      const nit = consulta.nit.split("-")[0];
      // Contraloría no admite NIT en el catálogo publicado.
      if (
        !personaJuridica ||
        (fuente === "dian" && !/^[0-9a-f]{96}$/.test(cufe ?? "")) ||
        !/^\d{4,15}$/.test(nit)
      )
        return noDisponible(null, "SOLICITUD_INVALIDA");
      if (fuente === "contraloria")
        return noDisponible(null, "NIT_NO_ADMITIDO");
      const body =
        fuente === "secop_sanciones"
          ? { provider_document: nit, per_page: 1 }
          : fuente === "procuraduria"
            ? { document_number: nit, document_type: "NIT" }
            : fuente === "dian"
              ? { document_number: nit, cufe }
              : { document_number: nit };
      try {
        if (!(await reservarCredito(fuente)))
          return noDisponible(null, "CUOTA_AGOTADA");
      } catch {
        return noDisponible(null, "CUOTA_NO_DISPONIBLE");
      }
      const signal = AbortSignal.timeout(8_000);
      let respuesta: Response;
      let contenido: Uint8Array;
      try {
        respuesta = await enviar(`https://api.croma.run/${rutas[fuente]}`, {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal,
          headers: {
            Authorization: `Bearer ${clave}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });
        contenido = new Uint8Array(await respuesta.arrayBuffer());
      } catch (error) {
        const vencido =
          signal.aborted ||
          (error instanceof Error && error.name === "TimeoutError");
        return noDisponible(null, vencido ? "TIEMPO_AGOTADO" : "ERROR_DE_RED");
      }
      const hash = hashDe(contenido);
      if (respuesta.status === 429) return noDisponible(hash, "HTTP_429");
      if (respuesta.status >= 500) return noDisponible(hash, "HTTP_5XX");
      if (respuesta.status >= 400) return noDisponible(hash, "HTTP_4XX");
      if (respuesta.status !== 200)
        return noDisponible(hash, "HTTP_INESPERADO");
      try {
        return proyectar(
          consulta,
          leerRespuesta(new TextDecoder().decode(contenido), fuente),
          hash,
        );
      } catch {
        return noDisponible(hash, "RESPUESTA_INVALIDA");
      }
    },
  };
}

export function seleccionarVerificador(): VerificadorExterno {
  const clave = process.env.CROMA_API_KEY;
  if (
    !clave ||
    process.env.CONTROL_VIVO_VERIFICADOR === "simulado" ||
    process.env.NODE_ENV === "test" ||
    process.env.CI ||
    process.env.CONTROL_VIVO_SCHEMA?.startsWith("test_")
  )
    return simulado;
  return crearCroma(clave, fetch);
}
