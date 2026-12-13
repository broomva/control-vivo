/**
 * Filtro de ruido operativo y traducción de códigos de regla a etiquetas
 * humanas en español para las herramientas de alertas del agente.
 *
 * Excluye siempre `AGENTE_MENSAJE` y `AGENTE_NOTA` (trazas del propio agente)
 * y nunca devuelve códigos técnicos en MAYÚSCULAS al modelo ni al usuario.
 */
import type { SnapshotAlertas } from "./simulacion";

export const CODIGOS_RUIDO_AGENTE = new Set<string>([
  "AGENTE_MENSAJE",
  "AGENTE_NOTA",
]);

/** Tope máximo admitido por `GET /api/lecturas/alertas`. */
export const LIMITE_LECTURA_ALERTAS = 200;

export const ETIQUETA_REGLA_GENERICA = "Regla operativa registrada";

const ETIQUETAS_REGLA: Readonly<Record<string, string>> = {
  // Presupuesto, cupo y topes
  ACTOR_DUPLICADO: "Aportante duplicado con el mismo documento",
  ACTOR_NO_ENCONTRADO: "Aportante no registrado en el espacio",
  COMPROMISO_NO_VIGENTE: "Compromiso presupuestal no vigente",
  TOTAL_FUERA_DE_RANGO: "Total comprometido fuera del rango admitido",
  RUBRO_DUPLICADO: "Rubro duplicado en el espacio",
  RUBRO_NO_ENCONTRADO: "Rubro no encontrado en el espacio",
  REPARTO_INVALIDO: "Reparto de porcentajes entre rubros inválido",
  TRASLADO_INVALIDO: "Traslado de porcentaje entre rubros inválido",
  PISO_PROTEGIDO: "Tope por debajo del piso protegido del rubro",
  TOPE_BAJO_LO_USADO: "Tope inferior al monto ya asignado en el rubro",
  CUPO_EXCEDIDO: "Monto superior al cupo disponible del rubro",
  RUBRO_CONGELADO: "Rubro congelado sobre su tope (no admite gasto nuevo)",
  RUBRO_SOBRE_TOPE: "Rubro sobre su tope tras ajuste del presupuesto",
  RUBRO_DESCONGELADO: "Rubro descongelado al recuperar respaldo",
  ASIGNADO_SUPERA_TOPE: "Monto asignado superior al tope del rubro",
  SALDO_RUBRO_NO_COINCIDE: "Saldo del rubro distinto a la suma de sus compras",
  // Compras
  ASIGNACION_A_RESERVA: "Intento de asignación directa sobre la reserva",
  ASIGNACION_NO_APARTADA: "Compra no pendiente de aprobación",
  ASIGNACION_NO_VIGENTE: "Compra no vigente",
  ASIGNACION_NO_CONTRATADA: "Compra aún no contratada",
  ASIGNACION_CON_PAGOS: "Compra con pagos ya registrados",
  MONTO_NO_CUADRA: "Cantidad por precio unitario no coincide con el monto",
  SEGREGACION_DE_FUNCIONES:
    "Segregación de funciones (misma persona en dos etapas de la compra)",
  // Precios de referencia
  PRECIO_SOBRE_REFERENCIA: "Precio unitario superior a la referencia",
  SOBRECOSTO:
    "Precio unitario por encima del umbral de sobrecosto frente a la mediana",
  PRECIO_SIN_COMPARAR: "Precio unitario sin referencia para comparar",
  // Facturas
  FACTURA_DUPLICADA:
    "Factura duplicada (mismo emisor, número y tipo, o mismo CUFE)",
  EMISOR_NO_COINCIDE: "Emisor de la factura distinto al proveedor contratado",
  CUFE_INVALIDO: "Formato de CUFE no válido",
  FACTURADO_SUPERA_ASIGNADO: "Total facturado superior al monto de la compra",
  FACTURA_NO_COINCIDE_DIAN:
    "Emisor o monto de la factura no coincide con la consulta simulada DIAN",
  FACTURA_NO_ENCONTRADA_DIAN: "CUFE no encontrado en la consulta simulada DIAN",
  FACTURA_PARECIDA:
    "Factura similar del mismo emisor por igual valor en menos de siete días",
  FACTURA_NO_EN_REVISION: "Factura no pendiente de revisión",
  // Entregas y pagos
  FACTURA_NO_LIBERADA: "Factura aún en revisión o no habilitada para pago",
  SIN_RECIBIDO: "Falta el registro de entrega (recibido)",
  SIN_SALDO_PAGABLE: "Sin saldo pagable según las entregas registradas",
  PAGO_SUPERA_ASIGNADO: "Giro superior al saldo pendiente de la compra",
  PAGO_SUPERA_CONTRATADO: "Giro superior al saldo contratado del rubro",
  ENTREGA_PARCIAL: "Entrega parcial menor a la cantidad esperada",
  CANTIDAD_ESPERADA_NO_COINCIDE:
    "Cantidad esperada distinta a la registrada en la compra",
  RECIBIDO_SUPERA_ESPERADO: "Suma de entregas superior a la cantidad esperada",
  // Proveedores
  PROVEEDOR_DUPLICADO: "Proveedor duplicado con el mismo documento",
  PROVEEDOR_NO_EN_REVISION: "Proveedor no pendiente de revisión",
  PROVEEDOR_ACTIVIDAD_AJENA:
    "Actividad registrada del proveedor ajena al rubro",
  PROVEEDOR_EN_REVISION: "Proveedor pendiente de revisión",
  PROVEEDOR_SIN_PRECALIFICAR: "Proveedor sin precalificación",
  PROVEEDOR_NO_HABILITADO: "Proveedor no habilitado para esta operación",
  PROVEEDOR_LISTA_RESTRICTIVA:
    "Proveedor señalado en lista restrictiva (control simulado)",
  PROVEEDOR_CON_ANTECEDENTES:
    "Proveedor con antecedentes o sanciones reportadas en fuentes consultadas",
  PROVEEDOR_SOBRE_MAXIMO: "Suma asignada al proveedor superior a su máximo",
  NIT_INVALIDO: "Número de identificación tributaria o dígito inválido",
  EMPRESA_RECIENTE: "Empresa constituida hace menos de doce meses",
  SIN_EXPERIENCIA: "Proveedor sin contratos previos reportados",
  SIN_BENEFICIARIOS_FINALES:
    "Proveedor sin declaración de beneficiarios finales",
  CAPACIDAD_FINANCIERA:
    "Monto superior a la última cifra financiera reportada del proveedor",
  VERIFICACION_NO_DISPONIBLE:
    "Verificación externa no disponible en este momento",
  // Necesidades
  NECESIDAD_DUPLICADA: "Necesidad ya reportada para ese municipio y unidad",
  MUNICIPIO_NO_CORRESPONDE: "Municipio no validado contra DIVIPOLA",
};

export function traducirCodigoAlerta(codigo: string): string {
  const clave = codigo.trim().toUpperCase();
  return ETIQUETAS_REGLA[clave] ?? ETIQUETA_REGLA_GENERICA;
}

export interface AlertaOperativaLimpia {
  id: string;
  nivel: string;
  regla: string;
  mensaje: string;
  creadoEn: string;
}

export interface SnapshotAlertasLimpias {
  totalAlertasOperativas: number;
  devueltas: number;
  /** Alias de `devueltas` respaldado por la guarda numérica de salida. */
  mostrados: number;
  truncado: boolean;
  resumenPorReglaParcial: boolean;
  notaConteo: string;
  resumenPorReglaDeLasDevueltas: Array<{ regla: string; cantidad: number }>;
  alertas: AlertaOperativaLimpia[];
  ultimaNotaAgente: SnapshotAlertas["ultimaNotaAgente"];
}

/**
 * Excluye `AGENTE_MENSAJE` y `AGENTE_NOTA` del listado de alertas como red de
 * seguridad, preserva el conteo real del servidor (`total`, `devueltas`,
 * `truncado`) y traduce cada código técnico en MAYÚSCULAS a su etiqueta
 * legible en español.
 */
export function limpiarAlertasParaConversacion(
  snapshot: SnapshotAlertas,
): SnapshotAlertasLimpias {
  const operativas = snapshot.alertas.filter(
    (a) => !CODIGOS_RUIDO_AGENTE.has(a.codigo.trim().toUpperCase()),
  );
  const descartadasEnCliente = snapshot.alertas.length - operativas.length;

  const conteo = new Map<string, number>();
  const alertas: AlertaOperativaLimpia[] = operativas.map((a) => {
    const regla = traducirCodigoAlerta(a.codigo);
    conteo.set(regla, (conteo.get(regla) ?? 0) + 1);
    return {
      id: a.id,
      nivel: a.nivel,
      regla,
      mensaje: a.mensaje,
      creadoEn: a.creadoEn,
    };
  });

  const devueltas = alertas.length;
  const totalAlertasOperativas =
    typeof snapshot.total === "number" &&
    Number.isFinite(snapshot.total) &&
    snapshot.total >= 0
      ? Math.max(devueltas, Math.trunc(snapshot.total) - descartadasEnCliente)
      : devueltas;
  const truncado =
    Boolean(snapshot.truncado) || totalAlertasOperativas > devueltas;

  const resumenPorReglaDeLasDevueltas = [...conteo.entries()]
    .map(([regla, cantidad]) => ({ regla, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.regla.localeCompare(b.regla));

  const notaDefinicion =
    "totalAlertasOperativas cuenta las alertas operativas abiertas (excluye las trazas internas del agente); alertasAbiertas del tablero cuenta todas las alertas abiertas, incluidas las trazas internas del agente, por lo que puede ser mayor.";
  const notaConteo = truncado
    ? `${notaDefinicion} Listado truncado: resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas más recientes devueltas de ${totalAlertasOperativas}.`
    : `${notaDefinicion} Listado completo: resumenPorReglaDeLasDevueltas cubre todas las ${devueltas} alertas operativas abiertas.`;

  return {
    totalAlertasOperativas,
    devueltas,
    mostrados: devueltas,
    truncado,
    resumenPorReglaParcial: truncado,
    notaConteo,
    resumenPorReglaDeLasDevueltas,
    alertas,
    ultimaNotaAgente: snapshot.ultimaNotaAgente,
  };
}
