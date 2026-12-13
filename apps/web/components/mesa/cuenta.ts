import type { Rol } from "@control-vivo/ontology";
import type { Sesion } from "@/lib/sesion";
import { nombreVisible } from "./indicadores";

const etiquetas: Record<Rol, string> = {
  coordinador: "Coordinación de la emergencia",
  ordenador: "Ordenación del gasto",
  aprobador: "Aprobación de pagos",
  receptor: "Recepción en terreno",
  auditor: "Auditoría",
  service_agent: "Agente de servicio",
};

export async function identidadCuenta(
  sesion: Sesion,
  leerCuenta: () => Promise<{ id: string; email: string } | undefined>,
) {
  const { rol, id } = sesion.usuario;
  const etiqueta = etiquetas[rol];
  const nombre = nombreVisible(sesion.nombre).trim();
  const repetido = [rol, etiqueta, etiqueta.split(" ")[0]].some(
    (texto) => nombre.localeCompare(texto, "es", { sensitivity: "base" }) === 0,
  );
  if (nombre && !repetido) return { nombre, etiqueta };

  // Las sesiones técnicas no tienen cuenta de navegador.
  const cuenta =
    sesion.procedencia === "navegador" ? await leerCuenta() : undefined;
  return { nombre: cuenta?.id === id ? cuenta.email : "", etiqueta };
}
