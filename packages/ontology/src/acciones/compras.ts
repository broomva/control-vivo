import { z } from "zod";
import {
  normalizarNumeroFactura,
  normalizarTipoFactura,
} from "../verificaciones";
import { definirAccion, identificador, montoCop } from "./contrato";

const texto = z.string().trim().min(1);
const fecha = z.iso.date().refine((valor) => !valor.startsWith("0000-"));
// numeric(18,3). El texto conserva las milésimas incluso para cantidades grandes.
const cantidad = z
  .union([z.string(), z.number().nonnegative().max(Number.MAX_SAFE_INTEGER)])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,15}(\.\d{1,3})?$/));

export const proveedorInscribir = definirAccion({
  id: "proveedor.inscribir",
  titulo: "Inscribir proveedor",
  descripcion:
    "Verifica el NIT, la antigüedad, los beneficiarios y la experiencia. Consulta RUES al confirmar la inscripción de una persona jurídica si Croma está habilitado.",
  pieza: 3,
  roles: ["ordenador", "coordinador", "service_agent"],
  entrada: z.object({
    nit: z.string().trim(),
    tipoPersona: z
      .enum(["natural", "juridica"])
      .optional()
      .describe(
        "Solo las personas jurídicas identificadas explícitamente se consultan en Croma.",
      ),
    razonSocial: texto,
    fechaConstitucion: fecha,
    actividadCiiu: z
      .string()
      .trim()
      .regex(/^\d{4}$/),
    representanteLegal: texto,
    beneficiariosFinales: z.array(texto),
    contratosPrevios: z.int().nonnegative(),
  }),
});

export const proveedorVerificar = definirAccion({
  id: "proveedor.verificar",
  titulo: "Verificar proveedor por fuente",
  descripcion:
    "Seleccione una sola fuente. Se reutiliza su resultado durante 24 horas.",
  pieza: 3,
  roles: ["ordenador", "coordinador", "aprobador"],
  entrada: z.object({
    proveedorId: identificador,
    fuente: z.enum(["rues", "procuraduria", "contraloria", "secop_sanciones"]),
  }),
});

export const proveedorResolver = definirAccion({
  id: "proveedor.resolver",
  titulo: "Resolver revisión del proveedor",
  descripcion:
    "Precalifica o rechaza al proveedor y deja constancia del motivo.",
  pieza: 3,
  roles: ["aprobador"],
  entrada: z.object({
    proveedorId: identificador,
    decision: z.enum(["precalificar", "rechazar"]),
    motivo: texto,
  }),
});

export const facturaRegistrar = definirAccion({
  id: "factura.registrar",
  titulo: "Registrar factura",
  descripcion:
    "Verifica el CUFE ante la DIAN cuando Croma está habilitado, el emisor, posibles duplicados y el saldo asignado.",
  pieza: 5,
  roles: ["ordenador", "service_agent"],
  entrada: z.object({
    asignacionId: identificador,
    nitEmisor: z.string().trim(),
    numero: z
      .string()
      .transform(normalizarNumeroFactura)
      .pipe(z.string().min(1)),
    tipo: z
      .string()
      .transform(normalizarTipoFactura)
      .pipe(z.string().min(1))
      .default("venta"),
    cufe: z.string().trim().toLowerCase(),
    montoCop: montoCop.refine(
      (valor) => /[1-9]/.test(valor),
      "El monto debe ser positivo",
    ),
    fecha,
  }),
});

export const facturaResolver = definirAccion({
  id: "factura.resolver",
  titulo: "Resolver revisión de factura",
  descripcion: "Libera o rechaza una factura en revisión y registra el motivo.",
  pieza: 5,
  roles: ["aprobador"],
  entrada: z.object({
    facturaId: identificador,
    decision: z.enum(["liberar", "rechazar"]),
    motivo: texto,
  }),
});

export const recibidoRegistrar = definirAccion({
  id: "recibido.registrar",
  titulo: "Registrar recibido",
  descripcion:
    "Registra la cantidad de esta entrega frente al total esperado de la asignación.",
  pieza: 5,
  roles: ["receptor", "service_agent"],
  entrada: z.object({
    asignacionId: identificador,
    cantidadEsperada: cantidad.refine((valor) => /[1-9]/.test(valor)),
    cantidadRecibida: cantidad,
    receptor: texto,
    canal: z.enum(["web", "whatsapp"]),
    evidencia: z.record(z.string(), z.unknown()),
  }),
});

export const pagoGirar = definirAccion({
  id: "pago.girar",
  titulo: "Girar pago",
  descripcion:
    "Paga la proporción recibida de una factura liberada y descuenta los giros anteriores.",
  pieza: 6,
  roles: ["aprobador"],
  entrada: z.object({ facturaId: identificador }),
});

export const ACCIONES_COMPRAS = [
  proveedorInscribir,
  proveedorVerificar,
  proveedorResolver,
  facturaRegistrar,
  facturaResolver,
  recibidoRegistrar,
  pagoGirar,
];
