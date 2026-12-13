import type { PaginaPublica } from "@control-vivo/kernel";
import {
  CODIGO_ALERTA_MENSAJE_AGENTE,
  CODIGO_ALERTA_NOTA_AGENTE,
  partePublica,
} from "@control-vivo/ontology";
import { usadoDe } from "@/components/tablero";
import { type ContratoSecop, conFactura, conPago } from "@/lib/atlas/sismo";
import { avanceBps, formatearCop, sumarCop } from "@/lib/formato";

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

// Una entidad puede compartir NIT con otras dependencias. Usamos la misma
// pareja de campos que la agrupación porEntidad de la reproducción.
export function compradores(contratos: ContratoSecop[]) {
  return [
    ...Map.groupBy(contratos, (c) =>
      JSON.stringify([c.entidad.nit, c.entidad.nombre]),
    ),
  ].map(([, grupo]) => ({
    nit: grupo[0].entidad.nit,
    nombre: grupo[0].entidad.nombre,
    valorCop: sumarCop(...grupo.map((c) => c.valorCop)),
  }));
}

export type Lectura = {
  tablero: PaginaPublica["tablero"];
  vista: {
    compras: {
      aprobada: boolean;
      facturas: Pick<
        PaginaPublica["vista"]["compras"][number]["facturas"][number],
        "estado"
      >[];
    }[];
    alertas: Pick<
      PaginaPublica["vista"]["alertas"][number],
      "codigo" | "accion" | "fecha"
    >[];
  };
};
export function operacion({ tablero, vista }: Lectura) {
  const enRevision = vista.compras.reduce(
    (n, c) => n + c.facturas.filter((f) => f.estado === "en_revision").length,
    0,
  );
  const porAprobar = vista.compras.filter((c) => !c.aprobada).length;
  const usado = sumarCop(...tablero.rubros.map(usadoDe));
  const topes = sumarCop(...tablero.rubros.map((r) => r.topeCop));
  const conFondo = tablero.totalComprometidoCop !== "0" || usado !== "0";
  const activa =
    conFondo || tablero.alertasAbiertas > 0 || enRevision > 0 || porAprobar > 0;
  return { activa, conFondo, enRevision, porAprobar, usado, topes };
}

// Una alerta de mensajería puede documentar una transición, no un mensaje único.
// El panel recibe únicamente agregados de avisos abiertos de la lectura del kernel.
export function actividad(alertas: Lectura["vista"]["alertas"]) {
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
