import type { AlertaMaterial } from "./proactivo";
import type { RolWhatsApp } from "./whatsapp";

// Responsabilidad operativa según las acciones de compras y presupuesto.
// Los intereses solo restringen el alcance, nunca otorgan permisos.
const temas = {
  cupo: [
    "CUPO_EXCEDIDO",
    "RUBRO_CONGELADO",
    "RUBRO_SOBRE_TOPE",
    "ASIGNADO_SUPERA_TOPE",
    "TOPE_BAJO_LO_USADO",
    "SALDO_RUBRO_NO_COINCIDE",
  ],
  compra: [
    "SEGREGACION_DE_FUNCIONES",
    "PROVEEDOR_SIN_PRECALIFICAR",
    "PROVEEDOR_SOBRE_MAXIMO",
    "CAPACIDAD_FINANCIERA",
    "SOBREPRECIO",
    "SOBRECOSTO",
    "PRECIO_SOBRE_REFERENCIA",
    "PROVEEDOR_LISTA_RESTRICTIVA",
    "PROVEEDOR_CON_ANTECEDENTES",
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "PROVEEDOR_NO_HABILITADO",
    "PROVEEDOR_EN_REVISION",
    "PROVEEDOR_ATIPICO",
  ],
  factura: [
    "DIFERENCIA_ENTRE_FUENTES",
    "FACTURA_DUPLICADA",
    "FACTURA_PARECIDA",
    "FACTURA_NO_COINCIDE_DIAN",
    "FACTURA_NO_ENCONTRADA_DIAN",
    "FACTURA_FUERA_DE_VIGENCIA",
    "FACTURADO_SUPERA_ASIGNADO",
    "EMISOR_NO_COINCIDE",
    "CUFE_INVALIDO",
  ],
  entrega: [
    "SIN_RECIBIDO",
    "ENTREGA_PARCIAL",
    "RECIBIDO_SUPERA_ESPERADO",
    "CANTIDAD_ESPERADA_NO_COINCIDE",
  ],
  pago: [
    "SIN_SALDO_PAGABLE",
    "PAGO_DUPLICADO",
    "PAGO_SUPERA_ASIGNADO",
    "PAGO_SUPERA_CONTRATADO",
    "PAGO_SIN_FACTURA",
    "PAGADO_SUPERA_FACTURADO",
    "FACTURA_NO_LIBERADA",
  ],
};
type Tema = keyof typeof temas;
const competencias: Record<RolWhatsApp, Tema[]> = {
  publico: [],
  coordinador: ["cupo", "compra", "factura", "pago"],
  ordenador: ["compra", "factura", "cupo"],
  aprobador: ["factura", "pago", "compra"],
  receptor: ["entrega"],
  auditor: ["cupo", "compra", "factura", "entrega", "pago"],
};
export function temasPermitidos(
  hash: string,
  rol: RolWhatsApp,
  config?: string,
) {
  let intereses: unknown;
  if (config !== undefined) {
    try {
      const filtros = JSON.parse(config);
      if (!filtros || typeof filtros !== "object" || Array.isArray(filtros))
        return [];
      const claves = Object.keys(filtros).filter(
        (k) => k.toLowerCase() === hash,
      );
      if (claves.length !== 1) return [];
      intereses = filtros[claves[0]];
      if (
        !Array.isArray(intereses) ||
        !intereses.every(
          (t) => typeof t === "string" && Object.hasOwn(temas, t),
        )
      )
        return [];
    } catch {
      return [];
    }
  }
  return competencias[rol].filter(
    (t) => !Array.isArray(intereses) || intereses.includes(t),
  );
}
export function decidirAvisos(
  materiales: readonly AlertaMaterial[],
  hash: string,
  rol: RolWhatsApp,
  config?: string,
) {
  const permitidos = temasPermitidos(hash, rol, config);
  return materiales.filter(
    ({ alerta }) =>
      alerta.estado !== "resuelta" &&
      permitidos.some((t) => temas[t].includes(alerta.codigo)),
  );
}

export function temaDeAlerta(codigo: string): Tema | undefined {
  return (Object.keys(temas) as Tema[]).find((t) => temas[t].includes(codigo));
}
