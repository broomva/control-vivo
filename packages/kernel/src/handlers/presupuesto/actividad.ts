import type { Alerta } from "@control-vivo/ontology";

// Al integrar compras, usar alertaActividadProveedor de la ontología.
// Afinidades orientativas por prefijo CIIU. La reserva no tiene actividad propia.
const AFINIDADES = new Map<string, string[]>([
  ["AGUA", ["36", "37", "1104", "422"]],
  ["ALIMENTACION", ["01", "10", "11", "463", "4711", "472", "56"]],
  ["SALUD", ["21", "325", "4645", "4773", "86"]],
  ["AYUDA_NO_ALIMENTARIA", ["13", "14", "31", "464", "475"]],
  ["ALOJAMIENTO", ["41", "55", "68"]],
  ["ESCOMBROS", ["38", "39", "43"]],
  ["VIAS", ["42", "43", "49", "50", "51"]],
  ["SERVICIOS", ["35", "36", "37", "38", "42", "61"]],
  ["EDUCACION", ["18", "4761", "58", "85"]],
  ["LOGISTICA", ["49", "50", "51", "52", "53"]],
]);

function actividadAfinARubro(
  ciiu: string,
  rubroCodigo: string,
): boolean | "no determinable" {
  const prefijos = AFINIDADES.get(rubroCodigo);
  return prefijos
    ? prefijos.some((prefijo) => ciiu.startsWith(prefijo))
    : "no determinable";
}

export function alertaActividadProveedor(
  actividadCiiu: string,
  rubroCodigo: string,
): Alerta | null {
  if (actividadAfinARubro(actividadCiiu, rubroCodigo) !== false) return null;
  return {
    nivel: "revision",
    codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
    mensaje: "La actividad del proveedor no corresponde al rubro.",
    datos: { actividadCiiu, rubroCodigo },
  };
}
