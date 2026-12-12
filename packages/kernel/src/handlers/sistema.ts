import { sistemaPing } from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";

registrarHandler(sistemaPing, async (contexto, entrada) => ({
  decision: "permitido",
  alertas: [],
  datos: {
    nota: entrada.nota,
    workspace: contexto.workspace.nombre,
    totalComprometidoCop: contexto.workspace.totalComprometidoCop.toString(),
  },
}));
