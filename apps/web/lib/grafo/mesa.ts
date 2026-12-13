import type { listarPagos, listarRecibidos } from "@control-vivo/kernel";
import type { Tablero } from "@control-vivo/ontology";
import type { Detalle } from "@/lib/atlas/datos";
import { sumarCop } from "@/lib/formato";
import type { Caso } from "./modelo";

export type Lecturas = {
  detalle: Detalle;
  tablero: Tablero | undefined;
  pagos: Awaited<ReturnType<typeof listarPagos>>;
  recibidos: Awaited<ReturnType<typeof listarRecibidos>>;
};

// El servidor asocia por id. El navegador no necesita NIT, códigos de rubro,
// receptor, evidencia, referencias de factura ni el contenido de las alertas.
export function casosMesa({
  detalle: d,
  tablero,
  pagos,
  recibidos,
}: Lecturas): Caso[] {
  if (!tablero) return [];
  const actores = new Map(d.actores.map((a) => [a.actorId, a.nombre]));
  const proveedores = new Map(
    d.proveedores.map((p) => [p.proveedorId, p.nombre]),
  );
  const rubros = new Map(tablero.rubros.map((r) => [r.rubroId, r.nombre]));
  const facturas = Map.groupBy(d.facturas, (f) => f.asignacionId);
  const pagados = Map.groupBy(pagos, (p) => p.asignacionId);
  const entregas = Map.groupBy(recibidos, (r) => r.asignacionId);
  return d.asignaciones.map((a): Caso => {
    const id = a.asignacionId;
    const movimientos = pagados.get(id) ?? [];
    const senales: Caso["senales"] = [];
    for (const aviso of d.alertas) {
      const tipo =
        aviso.asignacionId === id
          ? "contrato"
          : !aviso.asignacionId && aviso.proveedorId === a.proveedorId
            ? "proveedor"
            : null;
      if (tipo)
        senales.push({
          tipo,
          texto: `Alerta de la Mesa · ${aviso.estado} · ${aviso.creadoEn.slice(0, 10)}`,
          url: "/mesa/alertas",
        });
    }
    return {
      id,
      origen: "Mesa",
      entidad: tablero.nombre,
      proveedor: proveedores.get(a.proveedorId) ?? "",
      municipio: a.municipio,
      rubro: rubros.get(a.rubroId),
      concepto: a.concepto,
      valor: a.montoCop,
      fuentes: [
        {
          nombre: actores.get(a.actorId) || "Sin nombre publicado",
          valor: a.montoCop,
        },
      ],
      facturas: (facturas.get(id) ?? []).map((f) => ({ valor: f.montoCop })),
      entregas: (entregas.get(id) ?? []).map(
        (e) =>
          `${e.creadoEn.slice(0, 10)} · ${e.cantidadRecibida} de ${e.cantidadEsperada} unidades`,
      ),
      pagos: movimientos.map((p) => ({
        fecha: p.creadoEn.slice(0, 10),
        valor: p.montoCop,
      })),
      pagado: sumarCop(...movimientos.map((p) => p.montoCop)),
      senales,
    };
  });
}
