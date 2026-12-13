import type { AlertaPriorizada } from "@control-vivo/kernel";
import type { ContratoSecop } from "@/lib/atlas/sismo";
import type { AlertaFila } from "@/lib/lecturas";
import { AlertasInteractivas, type OrdenAlertasMesa } from "./alertas-vista";

export function AlertasPorOrigen({
  alertas,
  expedientes,
  contratos,
  priorizadas,
  ordenInicial = "origen",
}: {
  alertas: AlertaFila[];
  expedientes: Map<string, string>;
  contratos: ContratoSecop[];
  priorizadas?: AlertaPriorizada[];
  ordenInicial?: OrdenAlertasMesa;
}) {
  return (
    <AlertasInteractivas
      alertas={alertas}
      priorizadasIniciales={priorizadas}
      expedientesPorAlerta={Object.fromEntries(expedientes)}
      contratos={contratos}
      ordenInicial={ordenInicial}
    />
  );
}
