import { agenteVerificar } from "@control-vivo/ontology";
import { defineDynamic, defineTool } from "eve/tools";
import { leerLectura } from "../lib/cliente";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";

const herramienta = defineTool({
  description:
    "Lee verificaciones vigentes de Croma por id del proveedor inscrito, sin gastar créditos. Cada resultado indica fuente y fecha.",
  inputSchema: agenteVerificar.entrada.pick({ proveedorId: true }),
  async execute(input) {
    return leerLectura("/api/actions/agente.verificar", input);
  },
});

export default defineDynamic(({ session }) =>
  herramientaPermitidaParaAlcance(
    "leer_verificaciones",
    resolverAlcanceSesion(session.auth.current, session.schedule),
    session.schedule?.definition === "ronda-control",
  )
    ? herramienta
    : null,
);
