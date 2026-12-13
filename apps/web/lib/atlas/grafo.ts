import { ACCIONES } from "@control-vivo/ontology";
import { z } from "zod";
import { formatearCop } from "@/lib/formato";
import { camposDesdeEsquema, etiquetaDe } from "@/lib/formulario";
import type { Detalle } from "./datos";

// Los contratos no declaran una tabla de destinos. El espacio de nombres
// identifica el objeto y los campos de referencia dan los extremos de lectura.
function objeto(raiz: string) {
  switch (raiz) {
    case "presupuesto":
      return "compromiso";
    case "topes":
      return "rubro";
    case "sistema":
      return "evento";
    default:
      return raiz;
  }
}
export function contratos() {
  return ACCIONES.map(({ id, titulo, descripcion, entrada, roles }) => {
    const campos = camposDesdeEsquema(
      z.toJSONSchema(entrada, { io: "input", unrepresentable: "any" }),
    );
    const destino = objeto(id.split(".")[0]);
    const referencias = campos
      .filter((c) => c.fuente)
      .map((c) =>
        c.nombre.replace(/Id$/, "").replace(/^(desde|hacia)Rubro$/, "rubro"),
      );
    const origenes = [...new Set(referencias.filter((r) => r !== destino))];
    if (!origenes.length)
      origenes.push(destino === "evento" ? "sistema" : destino);
    return { id, titulo, descripcion, roles, campos, origenes, destino };
  });
}

export type Contrato = ReturnType<typeof contratos>[number];
export interface Nodo {
  id: string;
  nombre: string;
  detalle: string;
  alerta?: boolean;
}
export interface Arista {
  id: string;
  origen: string;
  destino: string;
}
export interface Grafo {
  nodos: Nodo[];
  aristas: Arista[];
}
export function grafoTipos(acciones: Contrato[]): Grafo {
  const aristas = acciones.flatMap((a) =>
    a.origenes.map((origen) => ({
      id: a.id,
      origen,
      destino: origen === a.destino ? "evento" : a.destino,
    })),
  );
  // El ejecutor registra la decisión y las alertas junto con el evento.
  aristas.push({ id: "alertas", origen: "evento", destino: "alerta" });
  const nodos = [...new Set(aristas.flatMap((a) => [a.origen, a.destino]))].map(
    (id) => ({
      id,
      nombre: id === "asignacion" ? "Asignación" : etiquetaDe(id),
      detalle: id,
      alerta: id === "alerta",
    }),
  );
  return { nodos, aristas };
}

export function grafoInstancias(
  datos: Detalle,
  pagos: { pagoId: string; facturaId: string; montoCop: string }[],
  asignacion: string,
): Grafo {
  const nodos: Nodo[] = [];
  const aristas: Arista[] = [];
  const unir = (origen: string, destino: string) =>
    aristas.push({ id: origen + destino, origen, destino });
  const compra = datos.asignaciones.find((a) => a.asignacionId === asignacion);
  if (!compra) return { nodos, aristas };
  const { actorId, proveedorId } = compra;
  nodos.push(
    {
      id: actorId,
      nombre: "Actor",
      detalle:
        datos.actores.find((a) => a.actorId === actorId)?.nombre ?? "Actor",
    },
    {
      id: asignacion,
      nombre: "Asignación",
      detalle: `${compra.concepto} · ${formatearCop(compra.montoCop)}`,
    },
    {
      id: proveedorId,
      nombre: "Proveedor",
      detalle:
        datos.proveedores.find((p) => p.proveedorId === proveedorId)?.nombre ??
        "Proveedor",
    },
  );
  unir(actorId, asignacion);
  unir(asignacion, proveedorId);
  for (const f of datos.facturas.filter((f) => f.asignacionId === asignacion)) {
    nodos.push({
      id: f.facturaId,
      nombre: "Factura",
      detalle: `${f.numero} · ${formatearCop(f.montoCop)}`,
    });
    unir(proveedorId, f.facturaId);
    for (const p of pagos.filter((p) => p.facturaId === f.facturaId)) {
      nodos.push({
        id: p.pagoId,
        nombre: "Pago",
        detalle: formatearCop(p.montoCop),
      });
      unir(f.facturaId, p.pagoId);
    }
  }
  for (const a of datos.alertas.filter(
    (a) =>
      a.asignacionId === asignacion ||
      (!a.asignacionId && a.proveedorId === proveedorId),
  )) {
    nodos.push({
      id: a.id,
      nombre: "Alerta",
      detalle: `${a.codigo} · ${a.estado}`,
      alerta: true,
    });
    unir(a.facturaId ?? a.asignacionId ?? proveedorId, a.id);
  }
  return { nodos, aristas };
}
