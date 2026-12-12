import { z } from "zod";
import { BPS_TOTAL } from "../cupo";
import { TIPOS_ACTOR } from "../tablero";
import { definirAccion, identificador, montoCop } from "./contrato";

const texto = z.string().trim().min(1);
// PostgreSQL devuelve los UUID en minúsculas al comparar el reparto en memoria.
const idRubro = identificador.toLowerCase();
const porcentaje = z.int().min(0).max(BPS_TOTAL);
const montoPositivo = montoCop.refine(
  (valor) => /[1-9]/.test(valor),
  "El monto debe ser positivo",
);
// numeric(18, 3). Conservar el decimal como texto hasta multiplicar en milésimas.
const cantidad = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(
    z
      .string()
      .regex(/^\d{1,15}(\.\d{1,3})?$/)
      .refine((valor) => /[1-9]/.test(valor), "La cantidad debe ser positiva"),
  );

export const actorRegistrar = definirAccion({
  id: "actor.registrar",
  titulo: "Registrar actor",
  descripcion: "Registra una entidad que participa en la emergencia.",
  pieza: 1,
  roles: ["coordinador"],
  entrada: z.object({ nombre: texto, tipo: z.enum(TIPOS_ACTOR), nit: texto }),
});

export const presupuestoComprometer = definirAccion({
  id: "presupuesto.comprometer",
  titulo: "Comprometer presupuesto",
  descripcion: "Suma el aporte de un actor y recalcula el cupo de cada rubro.",
  pieza: 1,
  roles: ["coordinador", "ordenador"],
  entrada: z.object({
    actorId: identificador,
    montoCop: montoPositivo,
    soporte: texto,
  }),
});

export const presupuestoRetirar = definirAccion({
  id: "presupuesto.retirar",
  titulo: "Retirar compromiso",
  descripcion:
    "Descuenta el aporte y muestra los rubros que quedan sin respaldo.",
  pieza: 1,
  roles: ["coordinador"],
  entrada: z.object({ compromisoId: identificador, motivo: texto }),
});

export const rubroCrear = definirAccion({
  id: "rubro.crear",
  titulo: "Crear rubro",
  descripcion: "Crea un rubro sin cupo hasta que se le asigne un porcentaje.",
  pieza: 2,
  roles: ["coordinador"],
  entrada: z.object({
    codigo: texto,
    nombre: texto,
    frente: texto,
    urgencia: z.int32().positive(),
    pisoBps: porcentaje,
  }),
});

export const topesDefinir = definirAccion({
  id: "topes.definir",
  titulo: "Definir topes",
  descripcion:
    "Distribuye todo el presupuesto entre los rubros y protege sus pisos.",
  pieza: 2,
  roles: ["coordinador"],
  entrada: z.object({
    reparto: z.array(z.object({ rubroId: idRubro, bps: porcentaje })),
    motivo: texto,
  }),
});

export const topesReasignar = definirAccion({
  id: "topes.reasignar",
  titulo: "Reasignar porcentaje",
  descripcion:
    "Traslada puntos básicos de un rubro a otro sin afectar lo ya asignado.",
  pieza: 2,
  roles: ["coordinador", "aprobador"],
  entrada: z.object({
    desdeRubroId: idRubro,
    haciaRubroId: idRubro,
    bps: porcentaje.positive(),
    motivo: texto,
  }),
});

export const asignacionCrear = definirAccion({
  id: "asignacion.crear",
  titulo: "Apartar cupo",
  descripcion:
    "Valida el cupo vigente y el límite del proveedor antes de apartar recursos.",
  pieza: 4,
  roles: ["ordenador"],
  entrada: z.object({
    rubroId: idRubro,
    actorId: identificador,
    proveedorId: identificador,
    concepto: texto,
    municipio: texto,
    montoCop: montoPositivo,
    cantidad: cantidad.optional(),
    unidad: texto.optional(),
    // Un precio unitario cero para un monto positivo nunca es cierto.
    precioUnitarioCop: montoPositivo.optional(),
  }),
});

export const asignacionAprobar = definirAccion({
  id: "asignacion.aprobar",
  titulo: "Aprobar asignación",
  descripcion:
    "Pasa el monto apartado a contratado con la aprobación de otra persona.",
  pieza: 4,
  roles: ["aprobador"],
  entrada: z.object({ asignacionId: identificador }),
});

export const asignacionAnular = definirAccion({
  id: "asignacion.anular",
  titulo: "Anular asignación",
  descripcion: "Libera el cupo de una asignación sin pagos.",
  pieza: 4,
  roles: ["ordenador", "aprobador", "coordinador"],
  entrada: z.object({ asignacionId: identificador, motivo: texto }),
});

export const ACCIONES_PRESUPUESTO = [
  actorRegistrar,
  presupuestoComprometer,
  presupuestoRetirar,
  rubroCrear,
  topesDefinir,
  topesReasignar,
  asignacionCrear,
  asignacionAprobar,
  asignacionAnular,
];
