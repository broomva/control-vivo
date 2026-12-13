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

const ESTADOS_TERMINALES = new Set<EstadoMensajeAgente>([
  "respondido",
  "rechazado_limite",
  "fallido",
]);

/**
 * Matriz única de transiciones permitidas para la máquina de estados durable
 * de `agente_mensajes`. Los estados terminales (`respondido`, `fallido`,
 * `rechazado_limite`) nunca aparecen como origen permitido de otra transición.
 */
const TRANSICIONES_DESDE: Record<
  Exclude<EstadoMensajeAgente, "recibido">,
  readonly EstadoMensajeAgente[]
> = {
  en_proceso: ["recibido", "en_proceso"],
  respondido: ["en_proceso"],
  fallido: ["recibido", "en_proceso"],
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
  intentos: number;
}

function limiteCuotaParaRol(rol: string): number {
  return rol === "publico"
    ? LIMITE_VENTANA_PUBLICO
    : LIMITE_VENTANA_FUNCIONARIO;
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
        returning id, estado, reclamado_por, arrendamiento_hasta, intentos`,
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

  const res = await tx.query<FilaTransicion>(
    `update agente_mensajes
        set estado = $3,
            intencion = $4,
            longitud_salida = $5,
            hash_respuesta = coalesce($6, hash_respuesta),
            enlaces = $7::jsonb,
            id_salida_proveedor = coalesce($8, id_salida_proveedor),
            arrendamiento_hasta = null,
            actualizado_en = now()
      where id = $1
        and workspace_id = $2
        and estado = any($9::text[])
        and ($10::text is null or reclamado_por is null or reclamado_por = $10)
      returning id, estado, reclamado_por, arrendamiento_hasta, intentos`,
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
              (estado = 'en_proceso' and arrendamiento_hasta is not null and arrendamiento_hasta > now()) as arrendamiento_vivo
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
      // Solo es duplicado si el registro ya es terminal o tiene un arrendamiento activo.
      if (esTerminal || fila.arrendamiento_vivo) {
        return {
          decision: "permitido",
          alertas: [],
          datos: {
            duplicado: true,
            reclamable: false,
            permitidoPorCuota: false,
            debeEnviarAvisoLimite: false,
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

      // Fila en `recibido` o con arrendamiento vencido: reclamable por el worker de reemplazo.
      return {
        decision: "permitido",
        alertas: [],
        datos: {
          duplicado: false,
          reclamable: true,
          permitidoPorCuota: true,
          debeEnviarAvisoLimite: false,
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

    // Mensaje antiguo (ej. fechado en 2020): se registra en estado terminal `fallido` y nunca se responde.
    if (entrada.intencion === "mensaje_antiguo") {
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
      `select count(*)::int as usados,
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
    const permitidoPorCuota = usados < limiteVentana;
    const estadoEfectivo: EstadoMensajeAgente = permitidoPorCuota
      ? "recibido"
      : "rechazado_limite";
    const intencionEfectiva: IntencionMensajeAgente = permitidoPorCuota
      ? entrada.intencion
      : "limite_tasa";
    const debeEnviarAvisoLimite = !permitidoPorCuota && !yaAvisoLimite;

    const insertado = await contexto.tx.query<{ id: string }>(
      `insert into agente_mensajes (
         workspace_id, canal, id_proveedor, destinatario_hash, rol,
         estado, intencion, longitud_entrada, enlaces,
         aviso_limite_enviado, marca_proveedor_en
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, '[]'::jsonb, $9, $10)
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

  // 2. Transición controlada por compare-and-set (`en_proceso`, `respondido`, `fallido`, `rechazado_limite`).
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
        canal: entrada.canal,
        idProveedor: entrada.idProveedor,
        estadoActual: filaPrevia.estado,
        estadoEntrega: entrada.estadoEntrega,
      },
    };
  }

  // El paso a `en_proceso` es una transición interna de arrendamiento: no genera alerta ruidosa.
  const alertas =
    entrada.estadoEntrega === "en_proceso"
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
      duplicado: false,
      mensajeId: actualizado.id,
      intentos: actualizado.intentos,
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
