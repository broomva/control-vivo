import { agenteNota } from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";

registrarHandler(agenteNota, async (contexto, entrada) => ({
  decision: "permitido",
  alertas: [],
  datos: {
    origen: entrada.origen,
    resumen: entrada.resumen,
    alertasRevisadas: entrada.alertasRevisadas,
    ...(entrada.referencia ? { referencia: entrada.referencia } : {}),
    workspace: contexto.workspace.nombre,
    totalComprometidoCop: contexto.workspace.totalComprometidoCop.toString(),
  },
}));
