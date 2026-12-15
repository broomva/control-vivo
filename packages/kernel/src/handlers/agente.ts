import {
  agenteMensaje,
  agenteNota,
  CODIGO_ALERTA_MENSAJE_AGENTE,
  CODIGO_ALERTA_NOTA_AGENTE,
  type EstadoMensajeAgente,
  type IntencionMensajeAgente,
  type TipoEnlaceAgente,
} from "@control-vivo/ontology";
import type { Tx } from "../db";
import { registrarHandler } from "../ejecutor";

/** Límites durables por remitente en ventana deslizante de 10 minutos. */
const LIMITE_VENTANA_PUBLICO = 6;
const LIMITE_VENTANA_FUNCIONARIO = 20;
const ARRENDAMIENTO_POR_DEFECTO_MS = 90_000;
const LIMITE_MODELO_DIARIO_POR_DEFECTO = 200;
const LIMITE_MODELO_USUARIO_DIARIO_POR_DEFECTO = 25;
const TOLERANCIA_FUTURO_MS = 5 * 60 * 1000;

const ESTADOS_TERMINALES = new Set<EstadoMensajeAgente>([
  "respondido",
  "entrega_incierta",
  "rechazado_limite",
  "fallido",
]);

/**
 * Matriz única de transiciones permitidas para la máquina de estados durable
 * de `agente_mensajes` (M4):
 * - `recibido` → `en_proceso` (reclamo con arrendamiento)
 * - `en_proceso` → `enviando` (intención de envío + cuerpo renderizado grabados
 *    en PostgreSQL ANTES de llamar al proveedor)
 * - `enviando` → `respondido` | `entrega_incierta` | `fallido`
 * - `recibido` | `en_proceso` → `fallido` | `rechazado_limite`
 * - Los estados terminales (`respondido`, `entrega_incierta`, `fallido`,
 *   `rechazado_limite`) nunca son origen.
 */
const TRANSICIONES_DESDE: Record<
  Exclude<EstadoMensajeAgente, "recibido">,
  readonly EstadoMensajeAgente[]
> = {
  en_proceso: ["recibido", "en_proceso"],
  enviando: ["en_proceso"],
  respondido: ["enviando"],
  entrega_incierta: ["enviando"],
  fallido: ["recibido", "en_proceso", "enviando"],
  rechazado_limite: ["recibido", "en_proceso"],
};

interface ParEnlaceAudit {
  kind: TipoEnlaceAgente;
  key: string | null;
}

interface FilaTransicion {
  id: string;
  estado: EstadoMensajeAgente;
  reclamado_por: string | null;
  arrendamiento_hasta: Date | string | null;
  envio_iniciado_en: Date | string | null;
  intentos: number;
}

function limiteCuotaParaRol(rol: string): number {
  return rol === "publico"
    ? LIMITE_VENTANA_PUBLICO
    : LIMITE_VENTANA_FUNCIONARIO;
}

function limiteModeloDiario(): number {
  const crudo = Number.parseInt(
    process.env.CONTROL_VIVO_WA_LIMITE_MODELO_DIARIO ?? "",
    10,
  );
  if (Number.isFinite(crudo) && crudo >= 0) {
    return crudo;
  }
  return LIMITE_MODELO_DIARIO_POR_DEFECTO;
}

function limiteModeloUsuarioDiario(): number {
  const crudo = Number.parseInt(
    process.env.CONTROL_VIVO_WA_LIMITE_MODELO_USUARIO_DIARIO ?? "",
    10,
  );
  if (Number.isFinite(crudo) && crudo >= 0) {
    return crudo;
  }
  return LIMITE_MODELO_USUARIO_DIARIO_POR_DEFECTO;
}

function mensajeConstruidoAlerta(params: {
  canal: string;
  estadoEntrega: EstadoMensajeAgente;
  rol: string;
  intencion: IntencionMensajeAgente;
  longitudTexto: number;
  enlaces: number;
}): string {
  const base = `Mensaje ${params.canal} (${params.estadoEntrega}) · rol ${params.rol} · ${params.intencion} · ${params.longitudTexto} caracteres`;
  if (params.enlaces > 0) {
    return `${base} · ${params.enlaces} enlace(s).`;
  }
  return `${base}.`;
}

/**
 * Cierra en SQL CAS cualquier mensaje expirado del espacio de trabajo:
 * 1. Mensajes en `enviando` con arrendamiento vencido o marca > 24 h (caída tras
 *    grabar intención de envío: nunca se reenvía ciegamente ni pasa a `fallido`)
 *    → `entrega_incierta` (`arrendamiento_expirado`).
 * 2. Mensajes previos al envío (`recibido`, `en_proceso`) cuya marca del
 *    proveedor supera 24 h → `fallido` (`mensaje_antiguo`).
 */
async function cerrarMensajesExpirados(
  tx: Tx,
  workspaceId: string,
  canal: string,
): Promise<number> {
  const porEnvioExpirado = await tx.query<{ id: string }>(
    `update agente_mensajes
        set estado = 'entrega_incierta',
            intencion = 'arrendamiento_expirado',
            arrendamiento_hasta = null,
            actualizado_en = now()
      where workspace_id = $1
        and canal = $2
        and estado = 'enviando'
        and (
          (arrendamiento_hasta is not null and arrendamiento_hasta <= now())
          or marca_proveedor_en < now() - interval '24 hours'
        )
      returning id`,
    [workspaceId, canal],
  );

  const porAntiguedad = await tx.query<{ id: string }>(
    `update agente_mensajes
        set estado = 'fallido',
            intencion = 'mensaje_antiguo',
            arrendamiento_hasta = null,
            actualizado_en = now()
      where workspace_id = $1
        and canal = $2
        and estado in ('recibido', 'en_proceso')
        and marca_proveedor_en < now() - interval '24 hours'
      returning id`,
    [workspaceId, canal],
  );

  return porEnvioExpirado.rows.length + porAntiguedad.rows.length;
}

/**
 * Única función de transición de estado de `agente_mensajes`. Ejecuta
 * compare-and-set directamente en SQL (`where id = $1 and estado = any($allowed_from)`).
 * Si el UPDATE devuelve 0 filas, la transición queda rechazada.
 */
async function transicionarEstadoMensaje(
  tx: Tx,
  params: {
    mensajeId: string;
    workspaceId: string;
    destino: Exclude<EstadoMensajeAgente, "recibido">;
    intencion: IntencionMensajeAgente;
    longitudSalida?: number;
    hashRespuesta?: string | null;
    enlaces?: ParEnlaceAudit[];
    idSalidaProveedor?: string | null;
    tokenReclamo?: string | null;
    arrendamientoMs?: number;
    plantilla?: string | null;
    versionPlantilla?: string | null;
    parametros?: Record<string, string> | null;
    hechos?: string[] | Record<string, unknown> | null;
    trazaRespuesta?: Record<string, unknown> | null;
    cuerpoRenderizado?: string | null;
    usoModelo?: boolean;
  },
): Promise<FilaTransicion | null> {
  const origenesPermitidos = TRANSICIONES_DESDE[params.destino];

  if (params.destino === "en_proceso") {
    const ttlMs = params.arrendamientoMs ?? ARRENDAMIENTO_POR_DEFECTO_MS;
    const res = await tx.query<FilaTransicion>(
      `update agente_mensajes
          set estado = 'en_proceso',
              reclamado_por = $3,
              arrendamiento_hasta = now() + ($4::bigint * interval '1 millisecond'),
              intentos = intentos + 1,
              actualizado_en = now()
        where id = $1
          and workspace_id = $2
          and estado = any($5::text[])
          and (
            estado = 'recibido'
            or arrendamiento_hasta is null
            or arrendamiento_hasta <= now()
          )
        returning id, estado, reclamado_por, arrendamiento_hasta, envio_iniciado_en, intentos`,
      [
        params.mensajeId,
        params.workspaceId,
        params.tokenReclamo ?? null,
        String(ttlMs),
        [...origenesPermitidos],
      ],
    );
    return res.rows[0] ?? null;
  }

  if (params.destino === "enviando") {
    const ttlMs = params.arrendamientoMs ?? ARRENDAMIENTO_POR_DEFECTO_MS;
    const res = await tx.query<FilaTransicion>(
      `update agente_mensajes
          set estado = 'enviando',
              intencion = $3,
              longitud_salida = $4,
              hash_respuesta = coalesce($5, hash_respuesta),
              enlaces = $6::jsonb,
              plantilla = coalesce($7, plantilla),
              version_plantilla = coalesce($8, version_plantilla),
              parametros = coalesce($9::jsonb, parametros),
              hechos = coalesce($10::jsonb, hechos),
              traza_respuesta = coalesce($11::jsonb, traza_respuesta),
              cuerpo_renderizado = coalesce($12, cuerpo_renderizado),
              uso_modelo = uso_modelo or $13,
              envio_iniciado_en = now(),
              arrendamiento_hasta = now() + ($14::bigint * interval '1 millisecond'),
              actualizado_en = now()
        where id = $1
          and workspace_id = $2
          and estado = any($15::text[])
          and ($16::text is null or reclamado_por is null or reclamado_por = $16)
        returning id, estado, reclamado_por, arrendamiento_hasta, envio_iniciado_en, intentos`,
      [
        params.mensajeId,
        params.workspaceId,
        params.intencion,
        params.longitudSalida ?? 0,
        params.hashRespuesta ?? null,
        JSON.stringify(params.enlaces ?? []),
        params.plantilla ?? null,
        params.versionPlantilla ?? null,
        params.parametros ? JSON.stringify(params.parametros) : null,
        params.hechos ? JSON.stringify(params.hechos) : null,
        params.trazaRespuesta ? JSON.stringify(params.trazaRespuesta) : null,
        params.cuerpoRenderizado ?? null,
        params.usoModelo === true,
        String(ttlMs),
        [...origenesPermitidos],
        params.tokenReclamo ?? null,
      ],
    );
    return res.rows[0] ?? null;
  }

  const res = await tx.query<FilaTransicion>(
    `update agente_mensajes
        set estado = $3,
            intencion = $4,
            longitud_salida = coalesce(nullif($5, 0), longitud_salida, $5),
            hash_respuesta = coalesce($6, hash_respuesta),
            enlaces = case when jsonb_array_length($7::jsonb) > 0 then $7::jsonb else enlaces end,
            id_salida_proveedor = coalesce($8, id_salida_proveedor),
            arrendamiento_hasta = null,
            actualizado_en = now()
      where id = $1
        and workspace_id = $2
        and estado = any($9::text[])
        and ($10::text is null or reclamado_por is null or reclamado_por = $10)
      returning id, estado, reclamado_por, arrendamiento_hasta, envio_iniciado_en, intentos`,
    [
      params.mensajeId,
      params.workspaceId,
      params.destino,
      params.intencion,
      params.longitudSalida ?? 0,
      params.hashRespuesta ?? null,
      JSON.stringify(params.enlaces ?? []),
      params.idSalidaProveedor ?? null,
      [...origenesPermitidos],
      params.tokenReclamo ?? null,
    ],
  );
  return res.rows[0] ?? null;
}

registrarHandler(agenteNota, async (contexto, entrada) => ({
  decision: "permitido",
  alertas: [
    {
      nivel: "aviso",
      codigo: CODIGO_ALERTA_NOTA_AGENTE,
      mensaje: entrada.resumen,
      datos: {
        referencias: entrada.referencias,
      },
    },
  ],
  datos: {
    resumen: entrada.resumen,
    referencias: entrada.referencias,
    workspace: contexto.workspace.nombre,
    totalComprometidoCop: contexto.workspace.totalComprometidoCop.toString(),
  },
}));

registrarHandler(agenteMensaje, async (contexto, entrada) => {
  const destinatarioHash = entrada.destinatarioHash.toLowerCase();
  const hashRespuesta = entrada.hashRespuesta?.toLowerCase() ?? null;

  // Antes de evaluar cualquier admisión o transición, cierra en SQL CAS los
  // mensajes expirados (enviando con arrendamiento vencido o > 24 h).
  const expiradosCerrados = await cerrarMensajesExpirados(
    contexto.tx,
    contexto.workspace.id,
    entrada.canal,
  );

  // El ejecutor ya bloqueó la fila del workspace FOR UPDATE. El INSERT de admisión
  // reserva uso_modelo en esta misma transacción, incluso si falla el modelo.
  // Presupuesto diario durable de turnos de modelo por workspace (200/día) y por persona (25/día).
  const usoModeloRes = await contexto.tx.query<{
    usados_workspace: number;
    usados_usuario: number;
  }>(
    `select count(*)::int as usados_workspace,
            count(*) filter (where destinatario_hash = $3)::int as usados_usuario
       from agente_mensajes
      where workspace_id = $1
        and canal = $2
        and uso_modelo = true
        and creado_en >= now() - interval '24 hours'`,
    [contexto.workspace.id, entrada.canal, destinatarioHash],
  );
  const llamadasModeloHoy = usoModeloRes.rows[0]?.usados_workspace ?? 0;
  const llamadasModeloUsuarioHoy = usoModeloRes.rows[0]?.usados_usuario ?? 0;
  const topeModeloDiario = limiteModeloDiario();
  const topeModeloUsuarioDiario = limiteModeloUsuarioDiario();
  const presupuestoModeloDisponible =
    llamadasModeloHoy < topeModeloDiario &&
    llamadasModeloUsuarioHoy < topeModeloUsuarioDiario;

  // 1. Admisión inicial o verificación de redelivery (`estadoEntrega: "recibido"`).
  if (entrada.estadoEntrega === "recibido") {
    const existente = await contexto.tx.query<{
      id: string;
      estado: EstadoMensajeAgente;
      intencion: IntencionMensajeAgente;
      arrendamiento_vivo: boolean;
    }>(
      `select id,
              estado,
              intencion,
              (estado in ('en_proceso', 'enviando') and arrendamiento_hasta is not null and arrendamiento_hasta > now()) as arrendamiento_vivo
         from agente_mensajes
        where workspace_id = $1
          and canal = $2
          and id_proveedor = $3
        limit 1`,
      [contexto.workspace.id, entrada.canal, entrada.idProveedor],
    );

    if (existente.rows.length > 0) {
      const fila = existente.rows[0];
      const esTerminal = ESTADOS_TERMINALES.has(fila.estado);
      if (esTerminal || fila.arrendamiento_vivo) {
        return {
          decision: "permitido",
          alertas: [],
          datos: {
            duplicado: true,
            reclamable: false,
            permitidoPorCuota: false,
            debeEnviarAvisoLimite: false,
            presupuestoModeloDisponible: false,
            llamadasModeloHoy,
            topeModeloDiario,
            expiradosCerrados,
            mensajeId: fila.id,
            canal: entrada.canal,
            direccion: entrada.direccion,
            rol: entrada.rol,
            destinatarioHash,
            idProveedor: entrada.idProveedor,
            estadoEntrega: fila.estado,
            intencion: fila.intencion,
            longitudTexto: entrada.longitudTexto,
            enlaces: [],
          },
        };
      }

      // Fila en `recibido` o `en_proceso` con arrendamiento vencido (<24h, sin `enviando` previo): reclamable.
      return {
        decision: "permitido",
        alertas: [],
        datos: {
          duplicado: false,
          reclamable: true,
          permitidoPorCuota: true,
          debeEnviarAvisoLimite: false,
          presupuestoModeloDisponible: false,
          llamadasModeloHoy,
          topeModeloDiario,
          expiradosCerrados,
          mensajeId: fila.id,
          canal: entrada.canal,
          direccion: entrada.direccion,
          rol: entrada.rol,
          destinatarioHash,
          idProveedor: entrada.idProveedor,
          estadoEntrega: fila.estado,
          intencion: fila.intencion,
          longitudTexto: entrada.longitudTexto,
          enlaces: [],
        },
      };
    }

    const marcaProveedor =
      entrada.marcaProveedorMs !== undefined && entrada.marcaProveedorMs > 0
        ? new Date(entrada.marcaProveedorMs)
        : new Date();

    const ahoraMs = Date.now();
    const estaExpiradoPorAntiguedad =
      entrada.intencion === "mensaje_antiguo" ||
      ahoraMs - marcaProveedor.getTime() > 24 * 60 * 60 * 1000 ||
      marcaProveedor.getTime() > ahoraMs + TOLERANCIA_FUTURO_MS;

    if (estaExpiradoPorAntiguedad) {
      const insertadoAntiguo = await contexto.tx.query<{ id: string }>(
        `insert into agente_mensajes (
           workspace_id, canal, id_proveedor, destinatario_hash, rol,
           estado, intencion, longitud_entrada, enlaces,
           aviso_limite_enviado, marca_proveedor_en
         )
         values ($1, $2, $3, $4, $5, 'fallido', 'mensaje_antiguo', $6, '[]'::jsonb, false, $7)
         returning id`,
        [
          contexto.workspace.id,
          entrada.canal,
          entrada.idProveedor,
          destinatarioHash,
          entrada.rol,
          entrada.longitudTexto,
          marcaProveedor,
        ],
      );

      const mensajeAlerta = mensajeConstruidoAlerta({
        canal: entrada.canal,
        estadoEntrega: "fallido",
        rol: entrada.rol,
        intencion: "mensaje_antiguo",
        longitudTexto: entrada.longitudTexto,
        enlaces: 0,
      });

      return {
        decision: "permitido",
        alertas: [
          {
            nivel: "aviso",
            codigo: CODIGO_ALERTA_MENSAJE_AGENTE,
            mensaje: mensajeAlerta,
            datos: {
              tipo: "mensaje",
              canal: entrada.canal,
              direccion: entrada.direccion,
              rol: entrada.rol,
              destinatarioHash,
              idProveedor: entrada.idProveedor,
              estadoEntrega: "fallido",
              intencion: "mensaje_antiguo",
              longitudTexto: entrada.longitudTexto,
              enlaces: [],
            },
          },
        ],
        datos: {
          duplicado: false,
          reclamable: false,
          permitidoPorCuota: false,
          debeEnviarAvisoLimite: false,
          presupuestoModeloDisponible: false,
          llamadasModeloHoy,
          topeModeloDiario,
          expiradosCerrados,
          mensajeId: insertadoAntiguo.rows[0].id,
          canal: entrada.canal,
          direccion: entrada.direccion,
          rol: entrada.rol,
          destinatarioHash,
          idProveedor: entrada.idProveedor,
          estadoEntrega: "fallido",
          intencion: "mensaje_antiguo",
          longitudTexto: entrada.longitudTexto,
          enlaces: [],
        },
      };
    }

    const cuota = await contexto.tx.query<{
      usados: number;
      ya_aviso_limite: boolean | null;
    }>(
      `select count(*) filter (
                where estado <> 'rechazado_limite'
                  and intencion <> 'mensaje_antiguo'
              )::int as usados,
              bool_or(aviso_limite_enviado) as ya_aviso_limite
         from agente_mensajes
        where workspace_id = $1
          and canal = $2
          and destinatario_hash = $3
          and creado_en >= now() - interval '10 minutes'`,
      [contexto.workspace.id, entrada.canal, destinatarioHash],
    );

    const usados = cuota.rows[0]?.usados ?? 0;
    const yaAvisoLimite = cuota.rows[0]?.ya_aviso_limite === true;
    const limiteVentana = limiteCuotaParaRol(entrada.rol);
    // El bloqueo del workspace serializa la reserva incluso entre distintas instancias.
    const aviso =
      entrada.direccion === "saliente" &&
      entrada.idProveedor.startsWith("proactivo:");
    let permiteAviso = true;
    if (aviso) {
      const { rows } = await contexto.tx.query<{ n: number }>(
        `select count(*)::int as n from agente_mensajes
       where workspace_id=$1 and canal=$2 and destinatario_hash=$3
       and id_proveedor like 'proactivo:%' and estado <> 'rechazado_limite'
       and creado_en > now() - interval '1 hour'`,
        [contexto.workspace.id, entrada.canal, destinatarioHash],
      );
      permiteAviso = (rows[0]?.n ?? 0) < 3;
    }
    const permitidoPorCuota = usados < limiteVentana && permiteAviso;
    const reservarModelo =
      permitidoPorCuota &&
      entrada.direccion === "entrante" &&
      presupuestoModeloDisponible;
    const estadoEfectivo: EstadoMensajeAgente = permitidoPorCuota
      ? "recibido"
      : "rechazado_limite";
    const intencionEfectiva: IntencionMensajeAgente = permitidoPorCuota
      ? entrada.intencion
      : "limite_tasa";
    const debeEnviarAvisoLimite =
      entrada.direccion === "entrante" && !permitidoPorCuota && !yaAvisoLimite;

    const insertado = await contexto.tx.query<{ id: string }>(
      `insert into agente_mensajes (
         workspace_id, canal, id_proveedor, destinatario_hash, rol,
         estado, intencion, longitud_entrada, enlaces,
         aviso_limite_enviado, marca_proveedor_en, uso_modelo
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, '[]'::jsonb, $9, $10, $11)
       returning id`,
      [
        contexto.workspace.id,
        entrada.canal,
        entrada.idProveedor,
        destinatarioHash,
        entrada.rol,
        estadoEfectivo,
        intencionEfectiva,
        entrada.longitudTexto,
        debeEnviarAvisoLimite,
        marcaProveedor,
        reservarModelo,
      ],
    );

    const mensajeAlerta = mensajeConstruidoAlerta({
      canal: entrada.canal,
      estadoEntrega: estadoEfectivo,
      rol: entrada.rol,
      intencion: intencionEfectiva,
      longitudTexto: entrada.longitudTexto,
      enlaces: 0,
    });

    return {
      decision: "permitido",
      alertas: [
        {
          nivel: "aviso",
          codigo: CODIGO_ALERTA_MENSAJE_AGENTE,
          mensaje: mensajeAlerta,
          datos: {
            tipo: "mensaje",
            canal: entrada.canal,
            direccion: entrada.direccion,
            rol: entrada.rol,
            destinatarioHash,
            idProveedor: entrada.idProveedor,
            estadoEntrega: estadoEfectivo,
            intencion: intencionEfectiva,
            longitudTexto: entrada.longitudTexto,
            enlaces: [],
          },
        },
      ],
      datos: {
        duplicado: false,
        reclamable: permitidoPorCuota,
        permitidoPorCuota,
        debeEnviarAvisoLimite,
        presupuestoModeloDisponible: reservarModelo,
        llamadasModeloHoy,
        topeModeloDiario,
        llamadasModeloUsuarioHoy,
        topeModeloUsuarioDiario,
        expiradosCerrados,
        usadosEnVentana: usados + 1,
        limiteVentana,
        mensajeId: insertado.rows[0].id,
        canal: entrada.canal,
        direccion: entrada.direccion,
        rol: entrada.rol,
        destinatarioHash,
        idProveedor: entrada.idProveedor,
        estadoEntrega: estadoEfectivo,
        intencion: intencionEfectiva,
        longitudTexto: entrada.longitudTexto,
        enlaces: [],
      },
    };
  }

  // 2. Transición controlada por compare-and-set (`en_proceso`, `enviando`, `respondido`, `entrega_incierta`, `fallido`, `rechazado_limite`).
  const previo = await contexto.tx.query<{
    id: string;
    estado: EstadoMensajeAgente;
  }>(
    `select id, estado
       from agente_mensajes
      where workspace_id = $1
        and canal = $2
        and id_proveedor = $3
      limit 1`,
    [contexto.workspace.id, entrada.canal, entrada.idProveedor],
  );

  if (previo.rows.length === 0) {
    return {
      decision: "bloqueado",
      alertas: [
        {
          nivel: "bloqueo",
          codigo: "MENSAJE_NO_ENCONTRADO",
          mensaje: `No existe un registro previo recibido para idProveedor ${entrada.idProveedor}.`,
          datos: {
            canal: entrada.canal,
            idProveedor: entrada.idProveedor,
          },
        },
      ],
      datos: {
        canal: entrada.canal,
        idProveedor: entrada.idProveedor,
        estadoEntrega: entrada.estadoEntrega,
      },
    };
  }

  const filaPrevia = previo.rows[0];
  const actualizado = await transicionarEstadoMensaje(contexto.tx, {
    mensajeId: filaPrevia.id,
    workspaceId: contexto.workspace.id,
    destino: entrada.estadoEntrega,
    intencion: entrada.intencion,
    longitudSalida: entrada.longitudTexto,
    hashRespuesta,
    enlaces: entrada.enlaces,
    idSalidaProveedor: entrada.idSalidaProveedor ?? null,
    tokenReclamo: entrada.tokenReclamo ?? null,
    arrendamientoMs: entrada.arrendamientoMs,
    plantilla: entrada.plantilla ?? null,
    versionPlantilla: entrada.versionPlantilla ?? null,
    parametros: entrada.parametros ?? null,
    hechos: entrada.hechos ?? null,
    trazaRespuesta: entrada.trazaRespuesta ?? null,
    cuerpoRenderizado: entrada.cuerpoRenderizado ?? null,
    usoModelo: entrada.usoModelo,
  });

  if (!actualizado) {
    return {
      decision: "bloqueado",
      alertas: [
        {
          nivel: "bloqueo",
          codigo: "TRANSICION_NO_PERMITIDA",
          mensaje: `Transición rechazada para ${entrada.idProveedor}: de ${filaPrevia.estado} a ${entrada.estadoEntrega}.`,
          datos: {
            canal: entrada.canal,
            idProveedor: entrada.idProveedor,
            estadoActual: filaPrevia.estado,
            estadoSolicitado: entrada.estadoEntrega,
          },
        },
      ],
      datos: {
        reclamado: false,
        intencionEnvioRegistrada: false,
        expiradosCerrados,
        canal: entrada.canal,
        idProveedor: entrada.idProveedor,
        estadoActual: filaPrevia.estado,
        estadoEntrega: entrada.estadoEntrega,
      },
    };
  }

  const alertas =
    entrada.estadoEntrega === "en_proceso" ||
    entrada.estadoEntrega === "enviando"
      ? []
      : [
          {
            nivel: "aviso" as const,
            codigo: CODIGO_ALERTA_MENSAJE_AGENTE,
            mensaje: mensajeConstruidoAlerta({
              canal: entrada.canal,
              estadoEntrega: actualizado.estado,
              rol: entrada.rol,
              intencion: entrada.intencion,
              longitudTexto: entrada.longitudTexto,
              enlaces: entrada.enlaces.length,
            }),
            datos: {
              tipo: "mensaje",
              canal: entrada.canal,
              direccion: entrada.direccion,
              rol: entrada.rol,
              destinatarioHash,
              idProveedor: entrada.idProveedor,
              idSalidaProveedor: entrada.idSalidaProveedor ?? null,
              estadoEntrega: actualizado.estado,
              intencion: entrada.intencion,
              longitudTexto: entrada.longitudTexto,
              hashRespuesta,
              enlaces: entrada.enlaces,
            },
          },
        ];

  return {
    decision: "permitido",
    alertas,
    datos: {
      reclamado: entrada.estadoEntrega === "en_proceso",
      intencionEnvioRegistrada: entrada.estadoEntrega === "enviando",
      duplicado: false,
      expiradosCerrados,
      mensajeId: actualizado.id,
      intentos: actualizado.intentos,
      envioIniciadoEn: actualizado.envio_iniciado_en
        ? new Date(actualizado.envio_iniciado_en).toISOString()
        : null,
      canal: entrada.canal,
      direccion: entrada.direccion,
      rol: entrada.rol,
      destinatarioHash,
      idProveedor: entrada.idProveedor,
      idSalidaProveedor: entrada.idSalidaProveedor ?? null,
      estadoEntrega: actualizado.estado,
      intencion: entrada.intencion,
      longitudTexto: entrada.longitudTexto,
      hashRespuesta,
      enlaces: entrada.enlaces,
    },
  };
});
