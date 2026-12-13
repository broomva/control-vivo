import {
  type Decision,
  formatearCop,
  MAXIMO_ORDINARIO_COP,
  type NivelAlerta,
} from "@control-vivo/ontology";
import { nombrePublicoRubro } from "./rubros";
import {
  type CodigoSenalProveedor,
  type ContratoInstantanea,
  semanaIso,
} from "./transformar";

export type Contrato = Pick<
  ContratoInstantanea,
  | "id"
  | "firmadoEn"
  | "proveedor"
  | "valorCop"
  | "unspsc"
  | "tipoContrato"
  | "objeto"
> & {
  entidad: Pick<ContratoInstantanea["entidad"], "nit" | "nombre" | "municipio">;
};

type Motivo =
  | "PERSONA_NATURAL"
  | "MONTO_CERO"
  | "REGISTRO_INCOMPLETO"
  | "SIN_MAPEO";

export type Evaluacion = {
  id: string;
  rubro: string;
  senalesRegistro: CodigoSenalProveedor[];
  alertas: string[];
} & (
  | { decision: Decision }
  | { decision: "no_evaluado"; motivo: Motivo; valorCop: string }
);

const GRUPO = {
  permitido: "permitidos",
  revision: "revision",
  bloqueado: "bloqueados",
  no_evaluado: "noEvaluados",
} as const;

// Solo se clasifican alertas de asignación. La inscripción simulada exige
// beneficiarios que la instantánea no publica, aun con matrícula y CIIU.
export function origen(codigo: string) {
  return codigo === "PROVEEDOR_EN_REVISION" || codigo === "PRECIO_SIN_COMPARAR"
    ? "dato_no_publico"
    : "regla";
}

function contador() {
  return { n: 0, valorCop: "0" };
}

function sumar(grupo: ReturnType<typeof contador>, valor: bigint) {
  grupo.n++;
  grupo.valorCop = (BigInt(grupo.valorCop) + valor).toString();
}

export interface ResumenFacturacionSecop {
  facturas: number;
  facturasSinCufe: number;
  facturasConValor: number;
  facturadoCop: string;
  contratosConFactura: number;
  pagos: number;
  pagosPagados: number;
  pagadoCop: string;
  pagosPlaneados: number;
  planeadoCop: string;
  pagosPendientesRegistro: number;
  pagosRechazados: number;
  contratosConPago: number;
  alertas: number;
  porAlerta: { codigo: string; nivel: NivelAlerta; n: number }[];
}

export function resumir(
  filas: { contrato: Contrato; evaluacion: Evaluacion }[],
  corteDatos: string,
  motorCommit: string,
  rubrosHuella: string,
  facturacionSecop?: ResumenFacturacionSecop,
) {
  const porMotivo = {
    PERSONA_NATURAL: contador(),
    SIN_MAPEO: contador(),
    REGISTRO_INCOMPLETO: contador(),
    MONTO_CERO: contador(),
  } satisfies Record<Motivo, ReturnType<typeof contador>>;
  const totales = {
    contratos: filas.length,
    valorCop: "0",
    permitidos: contador(),
    revision: {
      ...contador(),
      soloPorDatoNoPublico: contador(),
      porRegla: contador(),
    },
    bloqueados: contador(),
    noEvaluados: { ...contador(), porMotivo },
  };
  const entidades = new Map<
    string,
    {
      nit: string;
      nombre: string;
      n: number;
      valorCop: string;
      revision: number;
      bloqueados: number;
    }
  >();
  const semanas = new Map<
    string,
    {
      semana: string;
      permitidos: number;
      revision: number;
      bloqueados: number;
      noEvaluados: number;
    }
  >();
  const alertas = new Map<
    string,
    {
      codigo: string;
      origen: ReturnType<typeof origen>;
      n: number;
      valorCop: string;
    }
  >();
  let total = 0n;
  for (const { contrato, evaluacion } of filas) {
    const valor = BigInt(contrato.valorCop);
    total += valor;
    const grupo = GRUPO[evaluacion.decision];
    sumar(totales[grupo], valor);
    if (evaluacion.decision === "no_evaluado")
      sumar(porMotivo[evaluacion.motivo], valor);
    if (grupo === "revision") {
      const soloDatos =
        evaluacion.alertas.length > 0 &&
        evaluacion.alertas.every(
          (codigo) => origen(codigo) === "dato_no_publico",
        );
      sumar(
        soloDatos
          ? totales.revision.soloPorDatoNoPublico
          : totales.revision.porRegla,
        valor,
      );
    }
    for (const codigo of new Set(evaluacion.alertas)) {
      const alerta = alertas.get(codigo) ?? {
        codigo,
        origen: origen(codigo),
        ...contador(),
      };
      sumar(alerta, valor);
      alertas.set(codigo, alerta);
    }
    // Varias secretarías comparten el NIT de su municipio.
    const { nit, nombre } = contrato.entidad;
    const clave = JSON.stringify([nit, nombre]);
    const entidad = entidades.get(clave) ?? {
      nit,
      nombre,
      ...contador(),
      revision: 0,
      bloqueados: 0,
    };
    sumar(entidad, valor);
    if (grupo === "revision" || grupo === "bloqueados") entidad[grupo]++;
    entidades.set(clave, entidad);

    const { semana } = semanaIso(contrato.firmadoEn);
    const periodo = semanas.get(semana) ?? {
      semana,
      permitidos: 0,
      revision: 0,
      bloqueados: 0,
      noEvaluados: 0,
    };
    periodo[grupo]++;
    semanas.set(semana, periodo);
  }
  totales.valorCop = total.toString();
  const sobreMaximo = alertas.get("PROVEEDOR_SOBRE_MAXIMO") ?? contador();
  return {
    corteDatos,
    motorCommit,
    rubrosHuella,
    totales,
    porAlerta: [...alertas.values()],
    porEntidad: [...entidades.values()],
    porSemana: [...semanas.values()],
    ...(facturacionSecop ? { facturacionSecop } : {}),
    contratos: filas.map((f) => ({
      ...f.evaluacion,
      rubro: nombrePublicoRubro(f.evaluacion.rubro),
    })),
    limites: [
      "El archivo refleja el motor en motorCommit. Se regenera con bun run datos:reproducir y no se actualiza automáticamente con cada cambio del motor.",
      "La base de los topes es el valor total contratado en el corte, incluidos los contratos que no se pudieron evaluar. Los porcentajes por rubro son valores de simulación.",
      `El máximo acumulado por proveedor de ${formatearCop(MAXIMO_ORDINARIO_COP)} COP es un parámetro de simulación. Su aplicación bloqueó ${sobreMaximo.n} ${sobreMaximo.n === 1 ? "contrato" : "contratos"} por ${formatearCop(BigInt(sobreMaximo.valorCop))} COP.`,
      "El rubro es una aproximación por prefijo UNSPSC o tipo de contrato. PROVEEDOR_ACTIVIDAD_AJENA compara el CIIU del proveedor con las actividades asociadas a ese rubro.",
      "Precio de referencia no evaluable. Los contratos no desglosan cantidades ni precios unitarios.",
      "Validación de personas naturales no evaluable. La regla requiere datos de registro empresarial.",
      "La fuente pública omite representantes y beneficiarios finales. La experiencia solo incluye contratos anteriores de esta instantánea. La inscripción simulada queda en revisión por falta de beneficiarios publicados. Por eso ningún contrato puede resultar permitido en esta reproducción.",
      "El motor usa now() para la antigüedad y la oportunidad de la inscripción. No se reproduce la fecha de cada decisión. La fecha de matrícula aproxima la de constitución.",
      "Las señales de SECOP y RUES se muestran aparte. La acción no recibe la fecha de inscripción en SECOP, el estado de matrícula ni el año de renovación.",
      `El motor evaluó ${totales.contratos - totales.noEvaluados.n} de ${totales.contratos} contratos y dejó ${totales.noEvaluados.n} sin evaluar (${porMotivo.PERSONA_NATURAL.n} por tratarse de personas naturales, ${porMotivo.SIN_MAPEO.n} por falta de un rubro compatible, ${porMotivo.REGISTRO_INCOMPLETO.n} por datos de registro incompletos y ${porMotivo.MONTO_CERO.n} por valor cero).`,
      ...(facturacionSecop
        ? [
            `Las ${facturacionSecop.facturas} facturas (${facturacionSecop.contratosConFactura} contratos) y ${facturacionSecop.pagos} filas de pagos (${facturacionSecop.pagosPagados} pagadas con fecha real, ${facturacionSecop.pagosPlaneados} planeadas, ${facturacionSecop.pagosPendientesRegistro} pendientes de registro y ${facturacionSecop.pagosRechazados} rechazadas, en ${facturacionSecop.contratosConPago} contratos) de SECOP II pasaron por el ejecutor con clave determinística marcada como sin_cufe (sin inventar CUFE). El corte no publica fecha de fin del contrato y omite alertas por fila cuando el contrato tiene filas sin fecha, en cero o sin asociación única fecha-monto.`,
          ]
        : []),
    ],
  };
}
