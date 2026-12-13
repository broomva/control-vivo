import {
  agenteMensaje,
  agenteNota,
  CODIGO_ALERTA_MENSAJE_AGENTE,
  CODIGO_ALERTA_NOTA_AGENTE,
} from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";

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

  // Idempotencia adicional por idProveedor dentro del bloqueo FOR UPDATE del
  // workspace: si ya existe un registro confirmado para el mismo canal,
  // dirección e idProveedor, no se duplica la alerta en el feed.
  const existente = await contexto.tx.query<{ id: string }>(
    `select id
       from spine_events
      where workspace_id = $1
        and action_id = 'agente.mensaje'
        and decision <> 'bloqueado'
        and payload->>'canal' = $2
        and payload->>'direccion' = $3
        and payload->>'idProveedor' = $4
      limit 1`,
    [
      contexto.workspace.id,
      entrada.canal,
      entrada.direccion,
      entrada.idProveedor,
    ],
  );

  if (existente.rows.length > 0) {
    return {
      decision: "permitido",
      alertas: [],
      datos: {
        repetidoPorProveedor: true,
        eventoPrevioId: existente.rows[0].id,
        canal: entrada.canal,
        direccion: entrada.direccion,
        rol: entrada.rol,
        destinatarioHash,
        idProveedor: entrada.idProveedor,
        estadoEntrega: entrada.estadoEntrega,
      },
    };
  }

  return {
    decision: "permitido",
    alertas: [
      {
        nivel: "aviso",
        codigo: CODIGO_ALERTA_MENSAJE_AGENTE,
        mensaje: entrada.resumen,
        datos: {
          tipo: "mensaje",
          canal: entrada.canal,
          direccion: entrada.direccion,
          rol: entrada.rol,
          destinatarioHash,
          enlaces: entrada.enlaces,
          idProveedor: entrada.idProveedor,
          estadoEntrega: entrada.estadoEntrega,
        },
      },
    ],
    datos: {
      repetidoPorProveedor: false,
      canal: entrada.canal,
      direccion: entrada.direccion,
      rol: entrada.rol,
      destinatarioHash,
      resumen: entrada.resumen,
      enlaces: entrada.enlaces,
      idProveedor: entrada.idProveedor,
      estadoEntrega: entrada.estadoEntrega,
      workspace: contexto.workspace.nombre,
    },
  };
});
