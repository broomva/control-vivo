import { z } from "zod";
import { definirAccion } from "./contrato";
import { asignacionCrear } from "./presupuesto";

const { municipio, concepto, cantidad, unidad } = asignacionCrear.entrada.shape;
const texto = /[a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/;

/** Validación de formato hasta integrar el catálogo DIVIPOLA. */
export function esMunicipioValido(codigo: string): boolean {
  return typeof codigo === "string" && /^\d{5}$/.test(codigo);
}

export const necesidadRegistrar = definirAccion({
  id: "necesidad.registrar",
  titulo: "Registrar necesidad",
  descripcion:
    "Indique el municipio, el bien y la cantidad requerida. Omita datos personales.",
  pieza: 4,
  roles: ["coordinador", "ordenador"],
  // El ejecutor conserva el payload original en la espina. Rechazar campos adicionales.
  entrada: z.strictObject({
    municipioCodigo: z
      .string()
      .refine(esMunicipioValido, "Código DIVIPOLA inválido"),
    municipio: municipio.max(120).regex(texto),
    concepto: concepto.max(300).regex(texto),
    cantidad: cantidad.unwrap(),
    unidad: unidad.unwrap().max(60).regex(texto),
    prioridad: z.int().min(1).max(32767),
  }),
});
