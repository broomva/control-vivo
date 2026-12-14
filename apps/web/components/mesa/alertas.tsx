import type { AlertaPriorizada } from "@control-vivo/kernel";
import { type ContratoSecop, enlacePublico } from "@/lib/atlas/sismo";
import { datosParaCaso } from "@/lib/casos-control";
import { formatearCop } from "@/lib/formato";
import type { AlertaFila } from "@/lib/lecturas";
import { textoSinDocumentos } from "@/lib/rutas-control";
import { CONDICIONES, codigoConocido } from "@/lib/vista";
import {
  AlertasInteractivas,
  type OrdenAlertasMesa,
  type SolicitudDeMesaProps,
} from "./alertas-vista";
import { MOTIVOS_REPRODUCCION } from "./motivos-reproduccion";

/** Cifras que la Mesa muestra en una alerta; el caso las conserva todas. */
export const MONTOS_MESA = {
  montoCop: "Monto",
  facturadoCop: "Total facturado",
  asignadoCop: "Monto asignado",
  diferenciaCop: "Diferencia",
  disponibleCop: "Saldo disponible",
  faltanteCop: "Faltante",
  sinRespaldoCop: "Sin respaldo",
  precioUnitarioCop: "Precio unitario",
  montoMaximoCop: "Monto máximo",
  topeCop: "Tope",
  usadoCop: "Monto utilizado",
};

const senalamiento =
  /(?<!\p{L})(?:corrupt[oa]s?|(?:hay|hubo|actos? de|denunci[óo])\s+corrupción|corrupción\s+(?:de(?:l| la| los| las)?\s+)(?:proveedor\p{L}*|contratistas?|empresas?|funcionari[oa]s?|servidor\p{L}*)|irregular\p{L}*|sospechos\p{L}*|fraud\p{L}*|delit\p{L}*|delincuen\p{L}*|rob[oó]|malvers\p{L}*|soborn\p{L}*)(?!\p{L})/iu;

function mensajeParaSolicitud(mensaje: string) {
  return mensaje
    .split(/(?<=[.!?])\s+|[;\n]+/u)
    .flatMap((frase) => {
      if (!senalamiento.test(frase)) return [frase];
      // Solo se separan cláusulas cuando hay un señalamiento. Así una nota
      // neutral conserva también su puntuación y sus conectores.
      return frase
        .split(/,?\s+(?:pero|sin embargo|aunque)\b\s*,?\s*|,\s+(?:y\s+)?/iu)
        .map((clausula) => clausula.trim())
        .filter((clausula) => clausula && !senalamiento.test(clausula))
        .map((clausula) =>
          /[.!?]$/u.test(clausula) ? clausula : `${clausula}.`,
        );
    })
    .join(" ")
    .trim();
}

export function solicitudDeMesa(
  alerta: Pick<AlertaFila, "mensaje" | "codigo"> & {
    datos?: Record<string, unknown>;
  },
  contrato: ContratoSecop | undefined,
  reproduccion: boolean,
): SolicitudDeMesaProps {
  const codigo = codigoConocido(alerta.codigo) ?? "";
  const condicion = CONDICIONES[codigo];
  const motivo = reproduccion ? MOTIVOS_REPRODUCCION.get(codigo) : undefined;
  const mensaje = motivo ?? mensajeParaSolicitud(alerta.mensaje);
  const hechos = [
    textoSinDocumentos(mensaje, contrato),
    !motivo && condicion ? `Condición de la regla: ${condicion}.` : "",
  ].filter(Boolean);
  const datos = alerta.datos ?? {};
  for (const [clave, etiqueta] of Object.entries(MONTOS_MESA)) {
    const valor = datos[clave];
    if (
      (typeof valor === "string" && /^-?\d+$/.test(valor)) ||
      (typeof valor === "number" && Number.isSafeInteger(valor))
    ) {
      hechos.push(`${etiqueta}: ${formatearCop(String(valor))}.`);
    }
  }
  if (contrato)
    hechos.push(
      `Contrato ${contrato.id}. Valor del contrato: ${formatearCop(contrato.valorCop)}.`,
    );
  return {
    codigo: codigo || alerta.codigo,
    datos: datosParaCaso(datos),
    reproduccion,
    hecho: `${reproduccion ? "En la simulación" : "Registro de la Mesa"}: ${hechos.join(" ") || "se registró una alerta para revisión."}`,
    contrato: contrato && {
      id: contrato.id,
      entidad: contrato.entidad.nombre,
      url: enlacePublico(contrato.url),
    },
  };
}

export function AlertasPorOrigen({
  alertas,
  expedientes,
  contratos,
  priorizadas,
  ordenInicial = "origen",
}: {
  alertas: AlertaFila[];
  expedientes: Map<string, string>;
  contratos: ContratoSecop[];
  priorizadas?: AlertaPriorizada[];
  ordenInicial?: OrdenAlertasMesa;
}) {
  const porId = new Map(contratos.map((c) => [c.id, c]));
  const solicitudesPorAlerta: Record<string, SolicitudDeMesaProps> = {};
  for (const alerta of alertas) {
    const contratoId = expedientes.get(alerta.id);
    solicitudesPorAlerta[alerta.id] = solicitudDeMesa(
      alerta,
      contratoId ? porId.get(contratoId) : undefined,
      contratoId !== undefined,
    );
  }
  for (const priorizada of priorizadas ?? []) {
    if (!solicitudesPorAlerta[priorizada.id]) {
      const contratoId = expedientes.get(priorizada.id);
      solicitudesPorAlerta[priorizada.id] = solicitudDeMesa(
        priorizada,
        contratoId ? porId.get(contratoId) : undefined,
        contratoId !== undefined,
      );
    }
  }

  return (
    <AlertasInteractivas
      alertas={alertas}
      priorizadasIniciales={priorizadas}
      expedientesPorAlerta={Object.fromEntries(expedientes)}
      solicitudesPorAlerta={solicitudesPorAlerta}
      contratos={contratos}
      ordenInicial={ordenInicial}
    />
  );
}
