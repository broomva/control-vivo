/**
 * Filtro de ruido operativo y traducción de códigos de regla a etiquetas
 * humanas en español para las herramientas de alertas del agente.
 *
 * Excluye siempre `AGENTE_MENSAJE` y `AGENTE_NOTA` (trazas del propio agente)
 * y nunca devuelve códigos técnicos en MAYÚSCULAS al modelo ni al usuario.
 */
import type { SnapshotAlerta, SnapshotAlertas } from "./simulacion";

export const CODIGOS_RUIDO_AGENTE = new Set<string>([
  "AGENTE_MENSAJE",
  "AGENTE_NOTA",
]);

/** Tope máximo admitido por `GET /api/lecturas/alertas`. */
export const LIMITE_LECTURA_ALERTAS = 200;

export const ETIQUETA_REGLA_GENERICA = "Regla operativa registrada";

export const ETIQUETAS_REGLA: Readonly<Record<string, string>> = {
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
    "Otra factura por el mismo valor en fechas cercanas; conviene revisar si es la misma",
  FACTURA_NO_EN_REVISION: "Factura no pendiente de revisión",
  FACTURA_FUERA_DE_VIGENCIA:
    "Factura fechada fuera de la vigencia del contrato",
  DIFERENCIA_ENTRE_FUENTES:
    "Facturas de clases distintas reportadas en SECOP II superan el valor del contrato",
  // Entregas y pagos
  FACTURA_NO_LIBERADA: "Factura aún en revisión o no habilitada para pago",
  PAGO_SIN_FACTURA:
    "Pago sin factura positiva fechada en o antes de la fecha del pago en el mismo contrato",
  PAGADO_SUPERA_FACTURADO:
    "Lo pagado acumulado supera lo facturado fechado hasta ese día en el contrato",
  PAGO_DUPLICADO: "Ya existía un pago registrado con esa misma clave",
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
  AGENTE_NOTA: "Nota del agente registrada para revisión humana",
  AGENTE_MENSAJE: "Traza de mensaje del agente en canal externo",
  MENSAJE_NO_ENCONTRADO:
    "No había un mensaje previo recibido para esa transición",
  TRANSICION_NO_PERMITIDA:
    "Transición solicitada sobre el estado del mensaje no permitida",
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

export type NivelFiltroAlertas = "aviso" | "revision" | "bloqueo";

export interface OpcionesLimpiarAlertas {
  nivel?: NivelFiltroAlertas;
}

export interface SnapshotAlertasLimpias {
  /** Total exacto de alertas operativas, o `null` cuando el conteo del servidor no es confiable. */
  totalAlertasOperativas: number | null;
  /** Cota superior («hasta N») cuando la página está truncada y el servidor no aplicó la exclusión; `null` si el total es exacto. */
  cotaSuperiorAlertasOperativas: number | null;
  totalConfiable: boolean;
  devueltas: number;
  /** Alias de `devueltas` respaldado por la guarda numérica de salida. */
  mostrados: number;
  truncado: boolean;
  resumenPorReglaParcial: boolean;
  filtroNivel: NivelFiltroAlertas | null;
  nivelConfirmadoPorServidor: boolean;
  notaConteo: string;
  resumenPorReglaDeLasDevueltas: Array<{ regla: string; cantidad: number }>;
  alertas: AlertaOperativaLimpia[];
  ultimaNotaAgente: SnapshotAlertas["ultimaNotaAgente"];
}

export function esAlertaValida(valor: unknown): valor is SnapshotAlerta {
  if (typeof valor !== "object" || valor === null) {
    return false;
  }
  const fila = valor as Record<string, unknown>;
  if (
    typeof fila.id !== "string" ||
    typeof fila.codigo !== "string" ||
    typeof fila.nivel !== "string" ||
    typeof fila.mensaje !== "string" ||
    typeof fila.creadoEn !== "string"
  ) {
    return false;
  }
  if (fila.estado !== undefined && typeof fila.estado !== "string") {
    return false;
  }
  return true;
}

function exclusionAplicadaEnServidor(
  excluirCodigo: string | null | undefined,
): boolean {
  if (typeof excluirCodigo !== "string" || excluirCodigo.trim() === "") {
    return false;
  }
  const excluidos = new Set(
    excluirCodigo
      .split(",")
      .map((codigo) => codigo.trim().toUpperCase())
      .filter((codigo) => codigo.length > 0),
  );
  for (const codigo of CODIGOS_RUIDO_AGENTE) {
    if (!excluidos.has(codigo)) {
      return false;
    }
  }
  return true;
}

/**
 * Excluye `AGENTE_MENSAJE` y `AGENTE_NOTA` del listado de alertas como red de
 * seguridad, preserva el conteo real del servidor (`total`, `devueltas`,
 * `truncado`) cuando es confiable y traduce cada código técnico en MAYÚSCULAS
 * a su etiqueta legible en español.
 */
export function limpiarAlertasParaConversacion(
  snapshot: SnapshotAlertas,
  opciones: OpcionesLimpiarAlertas = {},
): SnapshotAlertasLimpias {
  const filtroNivel = opciones.nivel ?? null;
  const filasCrudas: readonly unknown[] = Array.isArray(snapshot.alertas)
    ? snapshot.alertas
    : [];
  const filasValidas = filasCrudas.filter(esAlertaValida);
  const filasMalformadas = filasCrudas.length - filasValidas.length;

  const sinTrazas = filasValidas.filter(
    (a) => !CODIGOS_RUIDO_AGENTE.has(a.codigo.trim().toUpperCase()),
  );
  const descartadasPorTraza = filasValidas.length - sinTrazas.length;
  const nivelInesperadoEnRespuesta =
    filtroNivel === null &&
    snapshot.nivel !== undefined &&
    snapshot.nivel !== null;
  const servidorConfirmoNivel =
    filtroNivel === null
      ? !nivelInesperadoEnRespuesta
      : typeof snapshot.nivel === "string" &&
        snapshot.nivel.trim().toLowerCase() === filtroNivel;
  const operativas =
    filtroNivel !== null
      ? sinTrazas.filter((a) => a.nivel.trim().toLowerCase() === filtroNivel)
      : sinTrazas;
  const descartadasPorNivel = sinTrazas.length - operativas.length;
  const descartadasEnCliente = descartadasPorTraza + descartadasPorNivel;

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
  const totalServidor =
    typeof snapshot.total === "number" &&
    Number.isSafeInteger(snapshot.total) &&
    snapshot.total >= 0
      ? snapshot.total
      : null;
  const totalServidorInvalido =
    snapshot.total !== undefined &&
    snapshot.total !== null &&
    totalServidor === null;
  const limiteEfectivo =
    typeof snapshot.limite === "number" &&
    Number.isSafeInteger(snapshot.limite) &&
    snapshot.limite > 0
      ? snapshot.limite
      : LIMITE_LECTURA_ALERTAS;
  const paginaLlenaSinConfirmacion =
    filasCrudas.length >= limiteEfectivo &&
    totalServidor === null &&
    snapshot.truncado !== false;
  const servidorTruncado =
    Boolean(snapshot.truncado) ||
    (totalServidor !== null && totalServidor > filasCrudas.length) ||
    paginaLlenaSinConfirmacion;
  const servidorExcluyoTrazas = exclusionAplicadaEnServidor(
    snapshot.excluirCodigo,
  );

  let totalAlertasOperativas: number | null;
  let cotaSuperiorAlertasOperativas: number | null = null;
  let totalConfiable = true;

  if (!servidorConfirmoNivel) {
    // Falla cerrado: si la respuesta omite o discrepa en la etiqueta de nivel
    // respecto a lo solicitado (o trae un nivel inesperado en consulta abierta),
    // no se entrega ni total exacto ni cota superior.
    totalAlertasOperativas = null;
    cotaSuperiorAlertasOperativas = null;
    totalConfiable = false;
  } else if (totalServidorInvalido) {
    // El servidor devolvió un total no entero seguro (p. ej. fraccionario o negativo).
    totalAlertasOperativas = null;
    totalConfiable = false;
  } else if (filasMalformadas > 0) {
    // Se descartaron filas con formato inválido: no es posible afirmar un total exacto.
    totalAlertasOperativas = null;
    totalConfiable = false;
    cotaSuperiorAlertasOperativas =
      totalServidor !== null
        ? Math.max(devueltas, totalServidor - descartadasEnCliente)
        : null;
  } else if (
    servidorTruncado &&
    (descartadasEnCliente > 0 || !servidorExcluyoTrazas)
  ) {
    // Si la página está truncada y el servidor no confirmó la exclusión de
    // trazas o filtramos filas en cliente, las filas no devueltas pueden no
    // cumplir el filtro y el total no es confiable.
    totalAlertasOperativas = null;
    totalConfiable = false;
    cotaSuperiorAlertasOperativas =
      totalServidor !== null
        ? Math.max(devueltas, totalServidor - descartadasEnCliente)
        : null;
  } else if (servidorTruncado && totalServidor === null) {
    totalAlertasOperativas = null;
    totalConfiable = false;
  } else if (servidorTruncado && totalServidor !== null) {
    totalAlertasOperativas = Math.max(devueltas, totalServidor);
  } else {
    totalAlertasOperativas =
      totalServidor !== null
        ? Math.max(devueltas, totalServidor - descartadasEnCliente)
        : devueltas;
  }

  const truncado =
    servidorTruncado ||
    (totalAlertasOperativas !== null && totalAlertasOperativas > devueltas);
  const resumenPorReglaParcial =
    truncado || filasMalformadas > 0 || !servidorConfirmoNivel;

  const resumenPorReglaDeLasDevueltas = [...conteo.entries()]
    .map(([regla, cantidad]) => ({ regla, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.regla.localeCompare(b.regla));

  const alcance = filtroNivel
    ? `alertas abiertas de nivel ${filtroNivel}`
    : "alertas operativas abiertas";
  const notaDefinicion = filtroNivel
    ? `Filtro aplicado: ${alcance} (excluye las trazas internas del agente). Este conteo filtrado por nivel no es comparable con alertasAbiertas del tablero, que cuenta todas las alertas abiertas sin filtro de nivel e incluye las trazas internas del agente.`
    : "totalAlertasOperativas cuenta las alertas operativas abiertas (excluye las trazas internas del agente); alertasAbiertas del tablero cuenta todas las alertas abiertas, incluidas las trazas internas del agente, por lo que puede ser mayor.";

  let notaEstado: string;
  if (!totalConfiable && !servidorConfirmoNivel) {
    notaEstado = nivelInesperadoEnRespuesta
      ? `Conteo total no confiable: no se pudo confirmar el conteo de todas las alertas abiertas porque la respuesta vino filtrada por nivel; no hay total ni cota superior disponibles y resumenPorReglaDeLasDevueltas es parcial (${devueltas} alertas devueltas).`
      : `Conteo total no confiable: no se pudo confirmar el conteo para el nivel ${filtroNivel} porque el servidor no confirmó ese filtro en la respuesta; no hay total ni cota superior disponibles y resumenPorReglaDeLasDevueltas es parcial (${devueltas} alertas devueltas).`;
  } else if (!totalConfiable && totalServidorInvalido) {
    notaEstado = `Conteo total no confiable: el servidor devolvió un total inválido (no entero seguro); resumenPorReglaDeLasDevueltas cubre solo las ${devueltas} alertas devueltas.`;
  } else if (!totalConfiable && filasMalformadas > 0) {
    const detalleCota =
      cotaSuperiorAlertasOperativas !== null
        ? `No hay total operativo exacto (cota superior: hasta ${cotaSuperiorAlertasOperativas} ${alcance})`
        : "No hay total operativo exacto disponible";
    notaEstado = `Conteo total no confiable: se descartaron ${filasMalformadas} filas con formato inválido en la respuesta. ${detalleCota}; resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas válidas devueltas.`;
  } else if (!totalConfiable && descartadasPorNivel > 0) {
    const detalleCota =
      cotaSuperiorAlertasOperativas !== null
        ? `No hay total operativo exacto (cota superior: hasta ${cotaSuperiorAlertasOperativas} ${alcance})`
        : "No hay total operativo exacto disponible";
    notaEstado = `Conteo total no confiable: llegaron filas de otro nivel en una página truncada (se filtraron en cliente), por lo que las filas no devueltas pueden incluir otros niveles. ${detalleCota}; resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas devueltas.`;
  } else if (!totalConfiable && descartadasPorTraza > 0) {
    const detalleCota =
      cotaSuperiorAlertasOperativas !== null
        ? `No hay total operativo exacto (cota superior: hasta ${cotaSuperiorAlertasOperativas} ${alcance})`
        : "No hay total operativo exacto disponible";
    notaEstado = `Conteo total no confiable: llegaron trazas internas del agente en una página truncada (el servidor no aplicó el filtro de exclusión), por lo que las filas no devueltas pueden contener más trazas. ${detalleCota}; resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas devueltas.`;
  } else if (!totalConfiable && !servidorExcluyoTrazas) {
    const detalleCota =
      cotaSuperiorAlertasOperativas !== null
        ? `No hay total operativo exacto (cota superior: hasta ${cotaSuperiorAlertasOperativas} ${alcance})`
        : "No hay total operativo exacto disponible";
    notaEstado = `Conteo total no confiable: la respuesta truncada no confirmó la exclusión de trazas internas del agente en el servidor, por lo que las filas no devueltas pueden contener trazas internas. ${detalleCota}; resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas devueltas.`;
  } else if (!totalConfiable) {
    notaEstado = `Conteo total no confiable: el listado está truncado y el servidor no informó el total. resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} alertas devueltas.`;
  } else if (truncado) {
    notaEstado = `Listado truncado: resumenPorReglaDeLasDevueltas es parcial y cubre solo las ${devueltas} ${alcance} más recientes devueltas de ${totalAlertasOperativas}.`;
  } else {
    notaEstado = `Listado completo: resumenPorReglaDeLasDevueltas cubre todas las ${devueltas} ${alcance}.`;
  }

  return {
    totalAlertasOperativas,
    cotaSuperiorAlertasOperativas,
    totalConfiable,
    devueltas,
    mostrados: devueltas,
    truncado,
    resumenPorReglaParcial,
    filtroNivel,
    nivelConfirmadoPorServidor: servidorConfirmoNivel,
    notaConteo: `${notaDefinicion} ${notaEstado}`,
    resumenPorReglaDeLasDevueltas,
    alertas,
    ultimaNotaAgente: snapshot.ultimaNotaAgente,
  };
}
