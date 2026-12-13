import {
  agenteMensaje,
  agenteNota,
  CODIGO_ALERTA_MENSAJE_AGENTE,
  CODIGO_ALERTA_NOTA_AGENTE,
  type EstadoMensajeAgente,
  type IntencionMensajeAgente,
} from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";

/** Límites durables por remitente en ventana deslizante de 10 minutos. */
const LIMITE_VENTANA_PUBLICO = 6;
const LIMITE_VENTANA_FUNCIONARIO = 20;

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

  // 1. Admisión inicial de un mensaje entrante (`estadoEntrega: "recibido"`).
  //    La tabla `agente_mensajes` (única por workspace_id + canal + id_proveedor)
  //    resuelve deduplicación, cuota por ventana deslizante y aviso único de
  //    límite dentro del bloqueo FOR UPDATE del workspace.
  if (entrada.estadoEntrega === "recibido") {
    const existente = await contexto.tx.query<{
      id: string;
      estado: EstadoMensajeAgente;
      intencion: IntencionMensajeAgente;
    }>(
      `select id, estado, intencion
         from agente_mensajes
        where workspace_id = $1
          and canal = $2
          and id_proveedor = $3
        limit 1`,
      [contexto.workspace.id, entrada.canal, entrada.idProveedor],
    );

    if (existente.rows.length > 0) {
      const fila = existente.rows[0];
      return {
        decision: "permitido",
        alertas: [],
        datos: {
          duplicado: true,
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
    const marcaProveedor =
      entrada.marcaProveedorMs !== undefined && entrada.marcaProveedorMs > 0
        ? new Date(entrada.marcaProveedorMs)
        : new Date();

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

  // 2. Transición a estado terminal (`respondido`, `fallido`, `rechazado_limite`).
  const previo = await contexto.tx.query<{
    id: string;
    estado: EstadoMensajeAgente;
    id_salida_proveedor: string | null;
  }>(
    `select id, estado, id_salida_proveedor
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
  const yaEnMismoEstadoFinal =
    (filaPrevia.estado === "respondido" || filaPrevia.estado === "fallido") &&
    filaPrevia.estado === entrada.estadoEntrega;

  if (yaEnMismoEstadoFinal) {
    return {
      decision: "permitido",
      alertas: [],
      datos: {
        duplicado: true,
        mensajeId: filaPrevia.id,
        canal: entrada.canal,
        direccion: entrada.direccion,
        rol: entrada.rol,
        destinatarioHash,
        idProveedor: entrada.idProveedor,
        idSalidaProveedor: filaPrevia.id_salida_proveedor,
        estadoEntrega: filaPrevia.estado,
        intencion: entrada.intencion,
        longitudTexto: entrada.longitudTexto,
        enlaces: entrada.enlaces,
      },
    };
  }

  await contexto.tx.query(
    `update agente_mensajes
        set estado = $1,
            intencion = $2,
            longitud_salida = $3,
            enlaces = $4::jsonb,
            id_salida_proveedor = coalesce($5, id_salida_proveedor),
            actualizado_en = now()
      where id = $6`,
    [
      entrada.estadoEntrega,
      entrada.intencion,
      entrada.longitudTexto,
      JSON.stringify(entrada.enlaces),
      entrada.idSalidaProveedor ?? null,
      filaPrevia.id,
    ],
  );

  const mensajeAlerta = mensajeConstruidoAlerta({
    canal: entrada.canal,
    estadoEntrega: entrada.estadoEntrega,
    rol: entrada.rol,
    intencion: entrada.intencion,
    longitudTexto: entrada.longitudTexto,
    enlaces: entrada.enlaces.length,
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
          idSalidaProveedor: entrada.idSalidaProveedor ?? null,
          estadoEntrega: entrada.estadoEntrega,
          intencion: entrada.intencion,
          longitudTexto: entrada.longitudTexto,
          enlaces: entrada.enlaces,
        },
      },
    ],
    datos: {
      duplicado: false,
      mensajeId: filaPrevia.id,
      canal: entrada.canal,
      direccion: entrada.direccion,
      rol: entrada.rol,
      destinatarioHash,
      idProveedor: entrada.idProveedor,
      idSalidaProveedor: entrada.idSalidaProveedor ?? null,
      estadoEntrega: entrada.estadoEntrega,
      intencion: entrada.intencion,
      longitudTexto: entrada.longitudTexto,
      enlaces: entrada.enlaces,
    },
  };
});
