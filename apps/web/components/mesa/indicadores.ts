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

import type { PaginaPublica } from "@control-vivo/kernel";
import {
  CODIGO_ALERTA_MENSAJE_AGENTE,
  CODIGO_ALERTA_NOTA_AGENTE,
  partePublica,
} from "@control-vivo/ontology";
import { usadoDe } from "@/components/tablero";
import { formatearCop } from "@/lib/formato";

export function corto(cop: string) {
  const pesos = BigInt(cop);
  if (pesos < 1000000n) return formatearCop(cop);
  const miles = pesos >= 1000000000n;
  const decimas = pesos / (miles ? 100000000n : 100000n);
  return `${formatearCop(String(decimas / 10n))},${decimas % 10n} ${miles ? "mil M" : "M"}`;
}

export function nombreVisible(nombre: string) {
  return partePublica({
    clase: "proveedor",
    id: "",
    nombre,
    verificacion: undefined,
  }).nombre;
}

export function operacion({
  tablero,
  vista,
}: Pick<PaginaPublica, "tablero" | "vista">) {
  const enRevision = vista.compras.reduce(
    (n, c) => n + c.facturas.filter((f) => f.estado === "en_revision").length,
    0,
  );
  const porAprobar = vista.compras.filter((c) => !c.aprobada).length;
  const usado = sumarCop(...tablero.rubros.map(usadoDe));
  const topes = sumarCop(...tablero.rubros.map((r) => r.topeCop));
  const activa =
    tablero.totalComprometidoCop !== "0" ||
    usado !== "0" ||
    tablero.alertasAbiertas > 0 ||
    enRevision > 0 ||
    porAprobar > 0;
  return { activa, enRevision, porAprobar, usado, topes };
}

// Una alerta de mensajería puede documentar una transición, no un mensaje único.
// El panel recibe únicamente agregados de avisos abiertos de la lectura del kernel.
export function actividad(
  alertas: Pick<
    PaginaPublica["vista"]["alertas"][number],
    "codigo" | "accion" | "fecha"
  >[],
) {
  const horas = new Map<string, number>();
  let notas = 0,
    avisos = 0;
  for (const { codigo, accion, fecha } of alertas) {
    if (codigo === CODIGO_ALERTA_NOTA_AGENTE && accion === "agente.nota")
      notas++;
    else if (
      codigo === CODIGO_ALERTA_MENSAJE_AGENTE &&
      accion === "agente.mensaje"
    )
      avisos++;
    else continue;
    const hora = fecha.slice(0, 13);
    horas.set(hora, (horas.get(hora) ?? 0) + 1);
  }
  return {
    notas,
    avisos,
    horas: [...horas].sort(([a], [b]) => a.localeCompare(b)),
  };
}
