import { leerLectura, type OpcionesHttp } from "./cliente";
import type { retomar } from "./iniciativa";
import {
  type AlertaRondaDatos,
  ejecutarAvisosProactivos,
  extraerMontoAlertaCop,
  extraerReferenciaContratoSegura,
  formatearCopEntero,
  type LecturaPendientesRonda,
  sanearTextoSinSensibles,
} from "./proactivo";
import {
  CODIGOS_EXCLUIDOS_RONDA,
  type ContextoProgramado,
  claveOcurrenciaProgramada,
  crearEstadoInicial,
  type EstadoSesionAgente,
  type EvaluacionCambioRonda,
  ejecutarConfirmacion,
  ejecutarSimulacion,
  MAX_RESUMEN_NOTA_PROGRAMADA,
  type SnapshotAlertas,
  type SnapshotTablero,
} from "./simulacion";
import { type ReciboProveedor, verificarProveedor } from "./verificaciones";

const fuentes = ["rues", "secop_sanciones", "procuraduria"] as const;
type Fuente = (typeof fuentes)[number];
interface LecturaRonda {
  activo: boolean;
  candidatos: { proveedorId: string; alertaId: string | null }[];
  cupos: Partial<Record<Fuente, number>>;
}

interface LecturaAlertasResueltas {
  estado?: string;
  total?: number;
  alertas?: AlertaRondaDatos[];
}

interface SnapshotAlertasConTotal extends SnapshotAlertas {
  total?: number;
}

export interface MayorMontoRonda {
  montoCop: string;
  referencia: string | null;
}

export interface DatosResumenNotaRonda {
  hayCambio: boolean;
  alertasAbiertas: number;
  contratosRevisados: number;
  desdeIso: string | null;
  alertasNuevas: readonly AlertaRondaDatos[];
  alertasResueltas: number;
  facturasNuevas: number;
  pagosNuevos: number;
  mayorMonto: MayorMontoRonda | null;
  rubrosCongelados: number;
  detallesVerificacion: readonly string[];
  aviso?: string;
}

function resultado(c: ReciboProveedor) {
  if (c.origen !== "croma") return "simulado";
  if (c.estado === "no_disponible") return "sin respuesta";
  if (c.estado === "no_encontrado") return "sin registro";
  if (c.sanciones !== undefined) return `${c.sanciones} sanciones`;
  if (c.antecedentes !== undefined)
    return c.antecedentes ? "con registros" : "sin registros";
  if (c.matriculaActiva !== undefined)
    return c.matriculaActiva ? "matrícula activa" : "matrícula no activa";
  return "consultado";
}

function formatearHoraBogota(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const partes = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(ms));
  const hh = partes.find((p) => p.type === "hour")?.value;
  const mm = partes.find((p) => p.type === "minute")?.value;
  if (!hh || !mm) return null;
  return `${hh === "24" ? "00" : hh}:${mm}`;
}

function contarAlertasPorCodigo(
  alertas: readonly AlertaRondaDatos[],
): Array<[string, number]> {
  const mapa = new Map<string, number>();
  for (const alerta of alertas) {
    mapa.set(alerta.codigo, (mapa.get(alerta.codigo) ?? 0) + 1);
  }
  return [...mapa.entries()].sort((a, b) =>
    b[1] !== a[1] ? b[1] - a[1] : a[0].localeCompare(b[0]),
  );
}

function formatearResumenCodigos(
  conteos: ReadonlyArray<[string, number]>,
  maxLargo: number,
): string {
  if (conteos.length === 0) return "";
  const partes: string[] = [];
  for (let i = 0; i < conteos.length; i += 1) {
    const [codigo, n] = conteos[i];
    const item = `${codigo}: ${n}`;
    const restantes = conteos.length - (i + 1);
    const sufijo = restantes > 0 ? `, +${restantes}` : "";
    const candidato = [...partes, item].join(", ");
    if (candidato.length + sufijo.length <= maxLargo) {
      partes.push(item);
    } else {
      const omitidos = conteos.length - partes.length;
      if (partes.length > 0 && omitidos > 0) {
        partes.push(`+${omitidos}`);
      }
      break;
    }
  }
  return partes.join(", ");
}

function unirConPresupuesto(
  segmentos: readonly string[],
  limite: number,
): string {
  let salida = "";
  for (const seg of segmentos) {
    const limpio = seg.trim();
    if (!limpio) continue;
    const candidato = salida ? `${salida} ${limpio}` : limpio;
    if (candidato.length <= limite) {
      salida = candidato;
    }
  }
  if (!salida && segmentos.length > 0) {
    const primero = segmentos[0].trim();
    return primero.length > limite
      ? `${primero.slice(0, Math.max(0, limite - 3))}...`
      : primero;
  }
  return salida;
}

/**
 * Construye el texto de la nota operativa de la ronda con datos reales,
 * respetando siempre el presupuesto de 500 caracteres y sin guiones largos.
 */
export function construirResumenNotaRonda(
  entrada: DatosResumenNotaRonda,
): string {
  if (!entrada.hayCambio) {
    const alertasTxt =
      entrada.alertasAbiertas === 1
        ? "1 alerta abierta"
        : `${entrada.alertasAbiertas} alertas abiertas`;
    const contratosTxt =
      entrada.contratosRevisados === 1
        ? "1 contrato"
        : `${entrada.contratosRevisados} contratos`;
    const hora = formatearHoraBogota(entrada.desdeIso);
    const base = `Revisé ${alertasTxt} y ${contratosTxt}; sin novedades${hora ? ` desde las ${hora}` : ""}.`;
    const extras: string[] = [];
    if (entrada.detallesVerificacion.length > 0) {
      extras.push(`Verificaciones: ${entrada.detallesVerificacion.length}.`);
      extras.push(...entrada.detallesVerificacion);
    }
    if (entrada.aviso) extras.push(entrada.aviso);
    return unirConPresupuesto([base, ...extras], MAX_RESUMEN_NOTA_PROGRAMADA);
  }

  const segmentosFijos: string[] = [
    `Resueltas: ${entrada.alertasResueltas}.`,
    `Facturas nuevas: ${entrada.facturasNuevas}. Pagos nuevos: ${entrada.pagosNuevos}.`,
  ];
  if (entrada.mayorMonto) {
    const refLimpia = entrada.mayorMonto.referencia
      ? sanearTextoSinSensibles(entrada.mayorMonto.referencia)
      : "";
    segmentosFijos.push(
      `Mayor monto: ${formatearCopEntero(entrada.mayorMonto.montoCop)}${refLimpia ? ` (${refLimpia})` : ""}.`,
    );
  }

  const largoFijos = segmentosFijos.reduce((acc, s) => acc + s.length + 1, 0);
  const presupuestoCodigos = Math.max(
    40,
    MAX_RESUMEN_NOTA_PROGRAMADA - largoFijos - 40,
  );
  const conteos = contarAlertasPorCodigo(entrada.alertasNuevas);
  const codigosTexto = formatearResumenCodigos(conteos, presupuestoCodigos);
  const encabezadoAlertas =
    entrada.alertasNuevas.length > 0 && codigosTexto
      ? `Alertas nuevas: ${entrada.alertasNuevas.length} (${codigosTexto}).`
      : `Alertas nuevas: ${entrada.alertasNuevas.length}.`;

  const segmentosOpcionales: string[] = [];
  if (entrada.rubrosCongelados > 0) {
    segmentosOpcionales.push(`Rubros congelados: ${entrada.rubrosCongelados}.`);
  }
  if (entrada.detallesVerificacion.length > 0) {
    segmentosOpcionales.push(
      `Verificaciones: ${entrada.detallesVerificacion.length}.`,
    );
    segmentosOpcionales.push(...entrada.detallesVerificacion);
  }
  if (entrada.aviso) {
    segmentosOpcionales.push(entrada.aviso);
  }

  return unirConPresupuesto(
    [encabezadoAlertas, ...segmentosFijos, ...segmentosOpcionales],
    MAX_RESUMEN_NOTA_PROGRAMADA,
  );
}

function extraerResueltasPrevias(
  referenciasPrevias: readonly string[],
): number | null {
  for (const ref of referenciasPrevias) {
    const m = /^resueltas:(\d+)$/.exec(ref.trim());
    if (m) return Number(m[1]);
  }
  return null;
}

function esPosteriorACursor(
  iso: string | undefined,
  cursorMs: number,
): boolean {
  if (Number.isNaN(cursorMs)) return true;
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && ms > cursorMs;
}

function calcularMayorMonto(
  alertasNuevas: readonly AlertaRondaDatos[],
  pendientes: LecturaPendientesRonda | null,
  cursorMs: number,
): MayorMontoRonda | null {
  let mejorMonto: bigint | null = null;
  let mejorRef: string | null = null;

  const considerar = (monto: bigint | null, ref: string | null) => {
    if (monto === null || monto <= 0n) return;
    if (mejorMonto === null || monto > mejorMonto) {
      mejorMonto = monto;
      mejorRef = ref;
    }
  };

  for (const alerta of alertasNuevas) {
    considerar(
      extraerMontoAlertaCop(alerta, pendientes),
      extraerReferenciaContratoSegura(alerta, pendientes),
    );
  }

  if (pendientes?.facturasPendientes) {
    for (const fac of pendientes.facturasPendientes) {
      if (!esPosteriorACursor(fac.creadoEn, cursorMs)) continue;
      if (fac.montoCop && /^\d{1,18}$/.test(fac.montoCop)) {
        const ref =
          fac.numero?.trim() ||
          fac.asignacionConcepto?.trim() ||
          fac.asignacionId?.trim() ||
          null;
        considerar(BigInt(fac.montoCop), ref);
      }
    }
  }

  if (pendientes?.asignacionesAbiertas) {
    for (const asig of pendientes.asignacionesAbiertas) {
      if (!esPosteriorACursor(asig.creadoEn, cursorMs)) continue;
      if (asig.montoCop && /^\d{1,18}$/.test(asig.montoCop)) {
        const ref = asig.concepto?.trim() || asig.id?.trim() || null;
        considerar(BigInt(asig.montoCop), ref);
      }
    }
  }

  return mejorMonto !== null
    ? { montoCop: String(mejorMonto), referencia: mejorRef }
    : null;
}

async function recolectarLecturasAdicionales(
  pre: {
    tablero: SnapshotTablero;
    alertas: SnapshotAlertasConTotal;
    cambio: EvaluacionCambioRonda;
  },
  referenciasPrevias: readonly string[],
  http: OpcionesHttp,
) {
  const [respPendientes, respResueltas] = await Promise.all([
    leerLectura<LecturaPendientesRonda>(
      "/api/lecturas/pendientes",
      undefined,
      http,
    ),
    leerLectura<LecturaAlertasResueltas>(
      "/api/lecturas/alertas",
      {
        estado: "resuelta",
        excluirCodigo: CODIGOS_EXCLUIDOS_RONDA.join(","),
        limite: 100,
      },
      http,
    ),
  ]);

  const pendientes =
    respPendientes.ok && respPendientes.datos ? respPendientes.datos : null;
  const cursorMs = pre.cambio.cursorAnterior
    ? Date.parse(pre.cambio.cursorAnterior)
    : Number.NaN;

  // Alertas resueltas desde la ronda anterior (solo si la lectura confirmó estado === "resuelta").
  let totalResueltasActual: number | null = null;
  let alertasResueltas = 0;
  if (
    respResueltas.ok &&
    respResueltas.datos &&
    respResueltas.datos.estado === "resuelta"
  ) {
    const listaResueltas = Array.isArray(respResueltas.datos.alertas)
      ? respResueltas.datos.alertas
      : [];
    totalResueltasActual =
      typeof respResueltas.datos.total === "number"
        ? respResueltas.datos.total
        : listaResueltas.length;
    const prevResueltas = extraerResueltasPrevias(referenciasPrevias);
    if (prevResueltas !== null) {
      alertasResueltas = Math.max(0, totalResueltasActual - prevResueltas);
    } else if (!Number.isNaN(cursorMs)) {
      alertasResueltas = listaResueltas.filter((a) =>
        esPosteriorACursor(a.creadoEn, cursorMs),
      ).length;
    }
  }

  const alertasNuevas = pre.cambio.alertasNuevas as AlertaRondaDatos[];

  const idsFacturasNuevas = new Set<string>();
  if (pendientes?.facturasPendientes) {
    for (const fac of pendientes.facturasPendientes) {
      if (esPosteriorACursor(fac.creadoEn, cursorMs)) {
        idsFacturasNuevas.add(fac.id);
      }
    }
  }
  for (const alerta of alertasNuevas) {
    const facId =
      typeof alerta.datos?.facturaId === "string"
        ? alerta.datos.facturaId
        : null;
    if (alerta.actionId === "factura.registrar" || facId) {
      idsFacturasNuevas.add(facId ?? alerta.id);
    }
  }

  const idsPagosNuevos = new Set<string>();
  for (const alerta of alertasNuevas) {
    const pagoId =
      typeof alerta.datos?.pagoId === "string" ? alerta.datos.pagoId : null;
    if (alerta.actionId === "pago.girar" || pagoId) {
      idsPagosNuevos.add(pagoId ?? alerta.id);
    }
  }

  const alertasAbiertas =
    typeof pre.alertas.total === "number"
      ? pre.alertas.total
      : pre.alertas.alertas.length > 0
        ? pre.alertas.alertas.length
        : typeof pre.tablero.alertasAbiertas === "number"
          ? pre.tablero.alertasAbiertas
          : 0;

  const contratosRevisados =
    typeof pendientes?.totales?.asignacionesAbiertas === "number"
      ? pendientes.totales.asignacionesAbiertas
      : (pendientes?.asignacionesAbiertas?.length ?? 0);

  const mayorMonto = calcularMayorMonto(alertasNuevas, pendientes, cursorMs);

  return {
    pendientes,
    totalResueltasActual,
    alertasResueltas,
    facturasNuevas: idsFacturasNuevas.size,
    pagosNuevos: idsPagosNuevos.size,
    alertasAbiertas,
    contratosRevisados,
    mayorMonto,
  };
}

async function prepararNota(
  pre: {
    tablero: SnapshotTablero;
    alertas: SnapshotAlertasConTotal;
    cambio: EvaluacionCambioRonda;
  },
  clave: string,
  referenciasPrevias: readonly string[],
  http: OpcionesHttp,
) {
  const { cambio } = pre;
  const contexto = await recolectarLecturasAdicionales(
    pre,
    referenciasPrevias,
    http,
  );

  const valor = (
    http.env ?? process.env
  ).CONTROL_VIVO_RONDA_MAX_VERIFICACIONES?.trim();
  // Hasta cinco comprobantes completos en los 500 caracteres de la nota.
  const k = valor && /^\d+$/.test(valor) ? Math.min(5, Number(valor)) : 2;
  const referencias = new Set<string>();
  const detalles: string[] = [];
  let aviso = "";
  let error: "seleccion" | "consulta" | "cuota" | undefined;
  let hayResultado = false;
  if (k > 0) {
    const respuesta = await leerLectura<LecturaRonda>(
      "/api/agente/ronda",
      undefined,
      http,
    );
    const datos = respuesta.datos;
    if (!respuesta.ok || !datos) {
      error = "seleccion";
      aviso = "Selección no disponible.";
    } else if (!datos.activo) aviso = "Croma inactivo.";
    else {
      const { cupos } = datos;
      for (const candidato of datos.candidatos.slice(0, k)) {
        // Reserva por fuente para las consultas de funcionarios.
        const fuente = [...fuentes].sort(
          (a, b) => (cupos[b] ?? 0) - (cupos[a] ?? 0),
        )[0];
        const disponibles = cupos[fuente] ?? 0;
        if (disponibles <= 5) {
          aviso = "Cuota baja.";
          break;
        }
        const r = await verificarProveedor(
          { proveedorId: candidato.proveedorId, fuente },
          http,
          `${clave}-consulta-${detalles.length}`,
        );
        const recibo = r.datos?.datos?.comprobante;
        const id = r.datos?.datos?.proveedorId;
        if (!r.ok || !recibo || !id) {
          error = "consulta";
          aviso = "Consulta no disponible.";
          break;
        }
        referencias.add(`proveedor:${id}`);
        if (id === candidato.proveedorId && candidato.alertaId)
          referencias.add(`alerta:${candidato.alertaId}`);
        const nombre = {
          rues: "RUES",
          secop_sanciones: "SECOP",
          procuraduria: "Procuraduría",
          dian: "DIAN",
          contraloria: "Contraloría",
        }[recibo.fuente];
        detalles.push(
          `${nombre} ${recibo.solicitadoEn.slice(0, 10)}: ${resultado(recibo)}.`,
        );
        if (recibo.estado === "no_disponible") error = "consulta";
        else hayResultado = true;
        if (!recibo.cache) cupos[fuente] = disponibles - 1;
        if (
          recibo.motivo?.startsWith("CUOTA_") ||
          recibo.motivo === "HTTP_429"
        ) {
          error = "cuota";
          aviso = "Cuota limitada.";
          break;
        }
      }
    }
  }

  const hayCambio =
    cambio.cambioDetectado ||
    contexto.alertasResueltas > 0 ||
    contexto.facturasNuevas > 0 ||
    contexto.pagosNuevos > 0;

  // La última nota persiste entre ejecuciones aunque Eve cierre cada sesión.
  const marca = error && `error-ronda:${error}`;
  if (
    !hayCambio &&
    !hayResultado &&
    (!marca || referenciasPrevias.includes(marca))
  ) {
    return { payload: null, pendientes: contexto.pendientes };
  }
  if (marca) referencias.add(marca);
  if (contexto.totalResueltasActual !== null) {
    referencias.add(`resueltas:${contexto.totalResueltasActual}`);
  }
  for (const alerta of cambio.alertasNuevas)
    referencias.add(`alerta:${alerta.id}`);

  const resumen = construirResumenNotaRonda({
    hayCambio,
    alertasAbiertas: contexto.alertasAbiertas,
    contratosRevisados: contexto.contratosRevisados,
    desdeIso:
      cambio.cursorAnterior ??
      pre.alertas.consultadoEn ??
      pre.tablero.actualizadoEn,
    alertasNuevas: cambio.alertasNuevas as AlertaRondaDatos[],
    alertasResueltas: contexto.alertasResueltas,
    facturasNuevas: contexto.facturasNuevas,
    pagosNuevos: contexto.pagosNuevos,
    mayorMonto: contexto.mayorMonto,
    rubrosCongelados: cambio.rubrosCongelados.length,
    detallesVerificacion: detalles,
    aviso,
  });

  return {
    payload: { resumen, referencias: [...referencias] },
    pendientes: contexto.pendientes,
  };
}

// La ronda no delega el gasto, la selección ni la escritura al modelo.
export async function ejecutarRonda(
  schedule: ContextoProgramado,
  pre: {
    inicioLecturaMs?: number;
    tablero: SnapshotTablero;
    alertas: SnapshotAlertas;
    cambio: EvaluacionCambioRonda;
  },
  http: OpcionesHttp = {},
  retomarPersonal?: typeof retomar,
) {
  const ahora = new Date(Date.now());

  const { payload, pendientes } = await prepararNota(
    pre,
    claveOcurrenciaProgramada(schedule, ahora),
    pre.alertas.ultimaNotaAgente?.referencias ?? [],
    http,
  );
  // Una fecha elegida por la persona puede vencer sin cambios institucionales.
  const revisar = () =>
    pre.alertas.truncado
      ? console.warn("mesa.ronda.lectura_incompleta")
      : ejecutarAvisosProactivos({
          alertasNuevas: pre.alertas.alertas as AlertaRondaDatos[],
          pendientes,
          env: http.env,
          http,
          corteMs: pre.inicioLecturaMs,
          ahoraMs: ahora.getTime(),
          retomarPersonal,
        });
  if (!payload) {
    await revisar();
    return "Ronda sin novedades para registrar.";
  }
  let estado: EstadoSesionAgente = {
    ...crearEstadoInicial(),
    ultimoTablero: pre.tablero,
    ultimasAlertas: pre.alertas,
  };
  const actualizarEstado = (
    fn: (e: EstadoSesionAgente) => EstadoSesionAgente,
  ) => {
    estado = fn(estado);
  };
  const opciones = {
    actionId: "agente.nota",
    schedule,
    ahora,
    actualizarEstado,
    http,
  };
  const sim = await ejecutarSimulacion({ ...opciones, estado, payload });
  if (!sim.listoParaConfirmar || !sim.llaveConfirmacion || !sim.payloadEfectivo)
    return "No se pudo simular la nota de ronda.";
  const confirmacion = await ejecutarConfirmacion({
    ...opciones,
    estado,
    payload: sim.payloadEfectivo,
    llaveConfirmacion: sim.llaveConfirmacion,
  });
  if (!confirmacion.confirmado) {
    return "No se pudo confirmar la nota de ronda.";
  }

  await revisar();
  return "Ronda registrada.";
}
