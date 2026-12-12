import * as kernel from "@control-vivo/kernel";
import { leerAlertas } from "@/lib/lecturas";

interface Necesidad {
  municipio: string;
  concepto: string;
  unidad: string;
  cantidadNecesaria: string;
  cantidadCubierta: string;
  actores: { nombre: string }[];
}

export async function leerDetalle(id: string, territorio = false) {
  const cobertura:
    | undefined
    | ((id: string) => Promise<{ necesidades: Necesidad[] }>) = Reflect.get(
    kernel,
    "coberturaPorMunicipio",
  );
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
    territorio && cobertura ? cobertura(id) : undefined,
  ]);
  const actores = entidades.map(({ actorId, nombre }) => ({ actorId, nombre }));
  const proveedores = empresas.map(({ proveedorId, razonSocial }) => ({
    proveedorId,
    nombre: razonSocial,
  }));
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
    necesidades: necesidades?.necesidades,
  };
}
export type Detalle = Awaited<ReturnType<typeof leerDetalle>>;
