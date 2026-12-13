import { type ContratoSecop, conFactura, conPago } from "@/lib/atlas/sismo";
import { avanceBps, sumarCop } from "@/lib/formato";

// La base del embudo es el valor firmado. Una etapa sin reporte no vale cero.
export function embudo(contratos: ContratoSecop[]) {
  const firmado = sumarCop(...contratos.map((c) => c.valorCop));
  const facturas = contratos.filter(conFactura);
  const pagos = contratos.filter(conPago);
  const etapas = [
    { nombre: "Firmado", valor: firmado, cantidad: contratos.length },
    {
      nombre: "Facturado",
      valor: sumarCop(...facturas.map((c) => c.facturadoCop)),
      cantidad: facturas.length,
    },
    {
      nombre: "Pagado",
      valor: sumarCop(...pagos.map((c) => c.pagadoCop)),
      cantidad: pagos.length,
    },
  ];
  return etapas.map(({ nombre, valor, cantidad }) => ({
    nombre,
    cantidad,
    valor: cantidad ? valor : null,
    porcentaje: cantidad && firmado !== "0" ? avanceBps(valor, firmado) : null,
  }));
}
