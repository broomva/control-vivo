import { agenteNota, CODIGO_ALERTA_NOTA_AGENTE } from "@control-vivo/ontology";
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
