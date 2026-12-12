import * as kernel from "@control-vivo/kernel";
import { leerAlertas } from "@/lib/lecturas";

// Mismo criterio conservador de identificación que la lectura del fondo.
// Los identificadores internos se conservan para asociar alertas a su compra.
export function proveedorMesa({
  nit,
  proveedorId,
  razonSocial,
}: {
  nit: string;
  proveedorId: string;
  razonSocial: string;
}) {
  const natural = !kernel.esPersonaJuridica(nit);
  return {
    proveedorId,
    natural,
    nombre: natural ? "Personas naturales" : razonSocial,
  };
}
export function actorMesa({
  actorId,
  nombre,
  nit,
}: {
  actorId: string;
  nombre: string;
  nit: string;
}) {
  return {
    actorId,
    nombre: kernel.esPersonaJuridica(nit) ? nombre : "Personas naturales",
  };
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
  const nombres = new Map(actores.map((a) => [a.actorId, a.nombre]));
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
    necesidades: necesidades?.necesidades.map((n) => ({
      ...n,
      actores: n.actores.map((a) => ({
        ...a,
        nombre: nombres.get(a.actorId) ?? "Actor",
      })),
    })),
  };
}
export type Detalle = Awaited<ReturnType<typeof leerDetalle>>;
