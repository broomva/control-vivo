import { agenteVerificar } from "@control-vivo/ontology";
import { defineDynamic, defineTool } from "eve/tools";
import {
  herramientaPermitidaParaAlcance,
  resolverAlcanceSesion,
} from "../lib/permisos-sesion";
import { verificarProveedor } from "../lib/verificaciones";

const herramienta = defineTool({
  description:
    "Verifica una persona jurídica por el id de leer_proveedores. Consulte primero la caché. Puede consumir un crédito y registra la consulta en la espina. DIAN requiere factura con CUFE inscrita y Contraloría no admite NIT.",
  inputSchema: agenteVerificar.entrada,
  async execute(input) {
    return verificarProveedor(input);
  },
});

export default defineDynamic(({ session }) =>
  herramientaPermitidaParaAlcance(
    "verificar_proveedor",
    resolverAlcanceSesion(session.auth.current, session.schedule),
    session.schedule?.definition === "ronda-control",
  )
    ? herramienta
    : null,
);
