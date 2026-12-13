import { esProveedorJuridicoVerificado } from "@control-vivo/ontology";
import { huellaCorte } from "@/components/mesa/corte";
import { explicacionDeAlerta } from "@/lib/atlas/reproduccion";
import { conFactura, conPago, type Sismo } from "@/lib/atlas/sismo";
import facturas from "@/public/datos/sismo/facturas.json";

const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const porContrato = Map.groupBy(facturas.registros, (f) => f.id);
const alertasPorCorte = new WeakMap<
  Sismo,
  Map<string, { clave: string; codigo: string; hecho: string }[]>
>();
const tamano = 20;
const nombreProveedor = (p: Sismo["contratos"][number]["proveedor"]) =>
  esProveedorJuridicoVerificado(p) ? p.nombre : null;

function alertasDeCorte(datos: Sismo) {
  const previas = alertasPorCorte.get(datos);
  if (previas) return previas;
  const motor = datos.reproduccion;
  const mapa = new Map(
    motor?.contratos.map((e) => [
      e.id,
      e.alertas.map((codigo, indice) => ({
        clave: `${codigo}-${indice}`,
        codigo,
        hecho: `En la simulación: ${explicacionDeAlerta(codigo, motor)}`,
      })),
    ]),
  );
  alertasPorCorte.set(datos, mapa);
  return mapa;
}

export function paginaContratos(
  datos: Sismo,
  consulta: string,
  desde: number,
  huellaAnterior?: string,
) {
  const { meta, contratos } = datos;
  const huella = huellaCorte(datos);
  const reiniciada = desde > 0 && huellaAnterior !== huella;
  const inicio = reiniciada ? 0 : desde;
  const clave = normalizar(consulta);
  const resultados = clave
    ? contratos.filter((c) =>
        normalizar(
          [
            nombreProveedor(c.proveedor),
            c.entidad.nombre,
            c.entidad.municipio,
            c.id,
          ].join(" "),
        ).includes(clave),
      )
    : contratos;
  const alertas = alertasDeCorte(datos);
  return {
    huella,
    reiniciada,
    total: resultados.length,
    filas: resultados.slice(inicio, inicio + tamano).map((c) => ({
      id: c.id,
      url: c.url,
      entidad: c.entidad.nombre || "Sin nombre publicado",
      municipio: c.entidad.municipio,
      proveedor: nombreProveedor(c.proveedor) || null,
      firmadoEn: c.firmadoEn,
      valor: c.valorCop,
      facturado: conFactura(c) ? c.facturadoCop : null,
      pagado: conPago(c) ? c.pagadoCop : null,
      alertas: alertas.get(c.id),
      facturas:
        facturas.fuente.corteDatos === meta.corteDatos
          ? porContrato.get(c.id)
          : undefined,
    })),
  };
}
