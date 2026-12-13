import * as kernel from "@control-vivo/kernel";
import { partePublica } from "@control-vivo/ontology";
import { leerAlertas } from "@/lib/lecturas";

// Toda parte sale de aquí por `partePublica` (ontología): el nombre llega ya
// anonimizado, por omisión, salvo una declaración explícita de persona
// jurídica. Los identificadores internos se conservan para asociar alertas.
export function proveedorMesa({
  proveedorId,
  razonSocial,
  verificacion,
}: {
  proveedorId: string;
  razonSocial: string;
  verificacion: unknown;
}) {
  const parte = partePublica({
    clase: "proveedor",
    id: proveedorId,
    nombre: razonSocial,
    verificacion,
  });
  return { proveedorId, natural: !parte.publica, nombre: parte.nombre };
}

/** Un aportante: con nombre solo si su tipo persistido es de persona jurídica. */
export function actorMesa({
  actorId,
  nombre,
  tipo,
}: {
  actorId: string;
  nombre: string;
  tipo: unknown;
}) {
  const parte = partePublica({ clase: "aportante", id: actorId, nombre, tipo });
  return { actorId, nombre: parte.nombre };
}

export async function leerDetalle(id: string, territorio = false) {
  const [
    entidades,
    aportes,
    compras,
    empresas,
    documentos,
    avisos,
    necesidades,
  ] = await Promise.all([
    kernel.listarActores(id),
    kernel.listarCompromisos(id),
    kernel.listarAsignaciones(id),
    kernel.listarProveedores(id),
    kernel.listarFacturas(id),
    leerAlertas(id, { soloAbiertas: false }),
    territorio ? kernel.coberturaPorMunicipio(id) : undefined,
  ]);
  const actores = entidades.map(actorMesa);
  const proveedores = empresas.map(proveedorMesa);
  const compromisos = aportes
    .filter((c) => c.estado === "vigente")
    .map(({ actorId, montoCop }) => ({ actorId, montoCop }));
  const asignaciones = compras
    .filter((a) => a.estado !== "anulada")
    .map(
      ({
        asignacionId,
        actorId,
        rubroId,
        proveedorId,
        concepto,
        municipio,
        montoCop,
        pagadoCop,
      }) => ({
        asignacionId,
        actorId,
        rubroId,
        proveedorId,
        concepto,
        municipio,
        montoCop,
        pagadoCop,
      }),
    );
  const facturas = documentos.map(
    ({ asignacionId, facturaId, numero, montoCop }) => ({
      asignacionId,
      facturaId,
      numero,
      montoCop,
    }),
  );
  const alertas = avisos.filas.map(
    ({ id, codigo, nivel, datos, actionId, creadoEn, estado }) => {
      const factura = facturas.find(
        (f) => f.facturaId === (datos.facturaId ?? datos.facturaPreviaId),
      );
      const compra = compras.find(
        (a) => a.asignacionId === (datos.asignacionId ?? factura?.asignacionId),
      );
      const texto = (valor: unknown) =>
        typeof valor === "string" ? valor : undefined;
      return {
        id,
        codigo,
        nivel,
        actionId,
        creadoEn,
        estado,
        municipio: compra?.municipio ?? texto(datos.municipio),
        rubroId: compra?.rubroId ?? texto(datos.rubroId),
        asignacionId: compra?.asignacionId,
        proveedorId: compra?.proveedorId ?? texto(datos.proveedorId),
        facturaId: factura?.facturaId,
      };
    },
  );
  return {
    actores,
    proveedores,
    compromisos,
    asignaciones,
    facturas,
    alertas,
    // Los actores anidados en la cobertura salen con el mismo nombre ya
    // anonimizado que la lista principal, nunca con el nombre crudo.
    necesidades: necesidades?.necesidades.map((n) => ({
      ...n,
      actores: n.actores.map((a) => ({
        ...a,
        nombre:
          actores.find((x) => x.actorId === a.actorId)?.nombre ??
          partePublica({
            clase: "aportante",
            id: a.actorId,
            nombre: a.nombre,
            tipo: undefined,
          }).nombre,
      })),
    })),
  };
}
export type Detalle = Awaited<ReturnType<typeof leerDetalle>>;
