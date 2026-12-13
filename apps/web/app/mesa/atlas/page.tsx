import {
  leerTablero,
  listarPagos,
  listarRecibidos,
} from "@control-vivo/kernel";
import type { Metadata } from "next";
import { Emergencia } from "@/components/atlas/emergencia";
import { Espina } from "@/components/atlas/espina";
import { Flujo } from "@/components/atlas/flujo";
import { Fondo } from "@/components/atlas/fondo";
import { Ontologia } from "@/components/atlas/ontologia";
import { Vistas } from "@/components/atlas/vistas";
import { GrafoActores } from "@/components/grafo";
import { Refrescar } from "@/components/refrescar";
import { leerDetalle } from "@/lib/atlas/datos";
import { contratos } from "@/lib/atlas/grafo";
import { leerAlertas, leerEspina, leerResumenPublico } from "@/lib/lecturas";
import { sesionMesa } from "@/lib/mesa";

export const metadata: Metadata = {
  title: "Atlas operativo · Mesa de Control · Control Vivo",
};

export default async function AtlasMesa({
  searchParams,
}: PageProps<"/mesa/atlas">) {
  const { workspaceId: id } = await sesionMesa();
  const { vista: clave, entidad } = await searchParams;
  const vista =
    clave === "ontologia" || clave === "espina" || clave === "cobertura"
      ? clave
      : "fondo";
  const tablero = await leerTablero(id);
  const fuente = vista !== "fondo" && tablero && (
    <Refrescar leidoEn={tablero.actualizadoEn} />
  );
  if (vista === "espina") {
    const [cadena, avisos] = await Promise.all([
      leerEspina(id),
      leerAlertas(id, { soloAbiertas: false }),
    ]);
    return (
      <Vistas vista={vista} fuente={fuente}>
        <Espina
          cadena={cadena}
          avisos={avisos.filas.map(({ actionId, creadoEn, codigo }) => ({
            actionId,
            creadoEn,
            codigo,
          }))}
        />
      </Vistas>
    );
  }
  const detalle = await leerDetalle(id, vista === "cobertura");
  if (vista === "cobertura")
    return (
      <Vistas vista={vista} fuente={fuente}>
        <Emergencia detalle={detalle} />
      </Vistas>
    );
  if (vista === "ontologia") {
    const [pagos, recibidos] = await Promise.all([
      listarPagos(id),
      listarRecibidos(id),
    ]);
    return (
      <Vistas vista={vista} fuente={fuente}>
        <GrafoActores
          workspaceId={id}
          lecturas={{ tablero, detalle, pagos, recibidos }}
          entidad={typeof entidad === "string" ? entidad : ""}
        />
        <details className="controles">
          <summary>
            Explorar los tipos de objeto y las acciones del sistema
          </summary>
          <Ontologia
            acciones={contratos()}
            detalle={detalle}
            pagos={pagos.map(({ pagoId, facturaId, montoCop }) => ({
              pagoId,
              facturaId,
              montoCop,
            }))}
          />
        </details>
      </Vistas>
    );
  }
  const [resumen, recibidos] = await Promise.all([
    leerResumenPublico(id),
    listarRecibidos(id),
  ]);
  return (
    <Vistas vista="fondo" fuente={null}>
      <Fondo conReproduccion={resumen.conReproduccion} />
      {tablero && tablero.totalComprometidoCop !== "0" && (
        <details className="controles">
          <summary>Explorar cupos y bloqueos de la Mesa</summary>
          <p className="nota">
            {tablero.rubros.length} topes por rubro ·{" "}
            {detalle.proveedores.length} proveedores · {detalle.facturas.length}{" "}
            facturas · {recibidos.length} recibidos · RUES y DIAN simulados
          </p>
          <Flujo tablero={tablero} detalle={detalle} resumen={resumen} />
        </details>
      )}
    </Vistas>
  );
}
