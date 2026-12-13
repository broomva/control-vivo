import { leerLectura, type OpcionesHttp } from "./cliente";
import {
  type ContextoProgramado,
  claveOcurrenciaProgramada,
  crearEstadoInicial,
  type EstadoSesionAgente,
  type EvaluacionCambioRonda,
  ejecutarConfirmacion,
  ejecutarSimulacion,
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

async function prepararNota(
  cambio: EvaluacionCambioRonda,
  clave: string,
  referenciasPrevias: readonly string[],
  http: OpcionesHttp,
) {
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
  // La última nota persiste entre ejecuciones aunque Eve cierre cada sesión.
  const marca = error && `error-ronda:${error}`;
  if (
    !cambio.cambioDetectado &&
    !hayResultado &&
    (!marca || referenciasPrevias.includes(marca))
  )
    return null;
  if (marca) referencias.add(marca);
  for (const alerta of cambio.alertasNuevas)
    referencias.add(`alerta:${alerta.id}`);
  const resumen = [
    cambio.cambioDetectado ? "Cambios detectados." : "Sin cambios operativos.",
    `Alertas nuevas: ${cambio.alertasNuevas.length}. Rubros congelados: ${cambio.rubrosCongelados.length}. Verificaciones: ${detalles.length}.`,
    ...detalles,
    aviso,
  ]
    .filter(Boolean)
    .join(" ");
  return { resumen, referencias: [...referencias] };
}

// La ronda no delega el gasto, la selección ni la escritura al modelo.
export async function ejecutarRonda(
  schedule: ContextoProgramado,
  pre: {
    tablero: SnapshotTablero;
    alertas: SnapshotAlertas;
    cambio: EvaluacionCambioRonda;
  },
  http: OpcionesHttp = {},
) {
  const ahora = new Date();
  const payload = await prepararNota(
    pre.cambio,
    claveOcurrenciaProgramada(schedule, ahora),
    pre.alertas.ultimaNotaAgente?.referencias ?? [],
    http,
  );
  if (!payload) return "Ronda sin novedades para registrar.";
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
  return confirmacion.confirmado
    ? "Ronda registrada."
    : "No se pudo confirmar la nota de ronda.";
}
