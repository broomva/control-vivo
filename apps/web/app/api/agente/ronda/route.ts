import {
  conLectura,
  leerRondaAgente,
  seleccionarVerificador,
} from "@control-vivo/kernel";
import { respuestaJson } from "../../lecturas/compartido";
import { exigirAgente } from "../compartido";

export async function GET(request: Request) {
  const acceso = await exigirAgente(request);
  if ("respuesta" in acceso) return acceso.respuesta;
  const lectura = await conLectura((tx) =>
    leerRondaAgente(tx, acceso.workspaceId),
  );
  return respuestaJson({
    ...lectura,
    activo: seleccionarVerificador().origen === "croma",
  });
}
