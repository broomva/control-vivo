import { huellaCorte } from "@/components/mesa/corte";
import { conFactura, conPago, type Sismo } from "@/lib/atlas/sismo";
import facturas from "@/public/datos/sismo/facturas.json";

const normalizar = (texto: string) =>
  texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const porContrato = Map.groupBy(facturas.registros, (f) => f.id);
const tamano = 20;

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
            c.proveedor.nombre,
            c.entidad.nombre,
            c.entidad.municipio,
            c.id,
          ].join(" "),
        ).includes(clave),
      )
    : contratos;
  return {
    huella,
    reiniciada,
    total: resultados.length,
    filas: resultados.slice(inicio, inicio + tamano).map((c) => ({
      id: c.id,
      url: c.url,
      entidad: c.entidad.nombre || "Sin nombre publicado",
      municipio: c.entidad.municipio,
      proveedor: c.proveedor.nombre || null,
      firmadoEn: c.firmadoEn,
      valor: c.valorCop,
      facturado: conFactura(c) ? c.facturadoCop : null,
      pagado: conPago(c) ? c.pagadoCop : null,
      objeto: c.objeto,
      facturas:
        facturas.fuente.corteDatos === meta.corteDatos
          ? porContrato.get(c.id)
          : undefined,
    })),
  };
}
