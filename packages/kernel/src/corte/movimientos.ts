import "../handlers";
import {
  copDesdeTexto,
  digitoVerificacionNit,
  type ResultadoAccion,
} from "@control-vivo/ontology";
import type { Evaluacion } from "../../../../scripts/datos/reproducir-resumen";
import { PERFIL, rubroDe } from "../../../../scripts/datos/rubros";
import { esNitPersonaJuridica } from "../../../../scripts/datos/transformar";
import { conLectura, conTransaccion } from "../db";
import { ejecutar } from "../ejecutor";
import { simulado, type VerificadorExterno } from "../verificaciones/puerto";
import type { ContratoSecopVivo } from "./socrata";

export const PREFIJO_LLAVE = "reproduccion:v1:";

export type MotivoNoEvaluado = Extract<
  Evaluacion,
  { decision: "no_evaluado" }
>["motivo"];

function motivoCobertura(
  clave: "monto_cero" | "persona_natural" | "registro_incompleto" | "sin_mapeo",
): MotivoNoEvaluado {
  return clave.toUpperCase() as MotivoNoEvaluado;
}

export interface FilaCoberturaContrato {
  contratoId: string;
  rubro: string;
  decision: "permitido" | "revision" | "bloqueado" | "no_evaluado";
  motivo: MotivoNoEvaluado | null;
  alertas: string[];
  valorCop: string;
  facturasN: number;
  facturasCop: string;
  pagosN: number;
  pagosCop: string;
}

export async function ejecutarAccionReproduccion(opciones: {
  workspaceId: string;
  actionId: string;
  payload: unknown;
  paso: string;
  contratoId?: string;
  prefijo?: string;
  verificador?: VerificadorExterno;
}): Promise<ResultadoAccion> {
  const rol =
    opciones.actionId === "asignacion.crear" ? "ordenador" : "coordinador";
  const prefijo = opciones.prefijo ?? PREFIJO_LLAVE;
  const resultado = await ejecutar(
    {
      workspaceId: opciones.workspaceId,
      actionId: opciones.actionId,
      payload: opciones.payload,
      mode: "commit",
      usuario: { id: `reproduccion-${rol}`, rol },
      idempotencyKey: `${prefijo}${opciones.paso}`,
    },
    opciones.verificador ?? simulado,
  );
  if (
    resultado.error ||
    !resultado.eventoId ||
    (!resultado.ok &&
      opciones.actionId !== "asignacion.crear" &&
      opciones.actionId !== "proveedor.inscribir")
  ) {
    throw new Error(
      `${opciones.actionId} (${opciones.contratoId ?? "perfil"}): ${JSON.stringify(resultado.error ?? resultado.alertas)}`,
    );
  }
  return resultado;
}

function leerIdentificador(resultado: ResultadoAccion, campo: string): string {
  const valor = resultado.datos[campo];
  if (typeof valor !== "string" || !valor) {
    throw new Error(`${resultado.actionId} no devolvió ${campo}`);
  }
  return valor;
}

/**
 * Asegura que el workspace tenga los rubros del perfil Fondo Milagro.
 * Si el espacio ya tiene rubros (por ejemplo, tras `db:reproducir` o ajustes
 * del coordinador), reutiliza los existentes sin sobreescribir topes vigentes.
 */
export async function asegurarPerfilRubros(
  workspaceId: string,
  opciones: { prefijo?: string; verificador?: VerificadorExterno } = {},
): Promise<Map<string, string>> {
  const existentes = await conLectura(async (tx) => {
    const r = await tx.query<{ id: string; codigo: string }>(
      "select id, codigo from rubros where workspace_id = $1",
      [workspaceId],
    );
    return new Map(r.rows.map((f) => [f.codigo, f.id]));
  });
  if (existentes.size > 0) {
    return existentes;
  }

  const rubros = new Map<string, string>();
  const reparto: { rubroId: string; bps: number }[] = [];
  for (const [codigo, nombre, frente, urgencia, pisoBps, bps] of PERFIL) {
    const r = await ejecutarAccionReproduccion({
      workspaceId,
      actionId: "rubro.crear",
      payload: { codigo, nombre, frente, urgencia, pisoBps },
      paso: `rubro:${codigo}`,
      prefijo: opciones.prefijo,
      verificador: opciones.verificador,
    });
    const rubroId = leerIdentificador(r, "rubroId");
    rubros.set(codigo, rubroId);
    reparto.push({ rubroId, bps });
  }
  await ejecutarAccionReproduccion({
    workspaceId,
    actionId: "topes.definir",
    payload: {
      reparto,
      motivo: "Distribución inicial de la semilla Fondo Milagro",
    },
    paso: "topes",
    prefijo: opciones.prefijo,
    verificador: opciones.verificador,
  });
  return rubros;
}

/**
 * Guarda o actualiza filas de cobertura en `reproduccion_contratos`.
 * `db:reproducir` la llama con `actualizar: false`; la sincronización
 * incremental la llama con `actualizar: true`.
 */
export async function guardarCoberturaContratos(
  workspaceId: string,
  filas: readonly FilaCoberturaContrato[],
  opciones: { actualizar?: boolean } = {},
): Promise<number> {
  if (filas.length === 0) return 0;
  const actualizar = opciones.actualizar ?? false;
  return conTransaccion(async (tx) => {
    let afectadas = 0;
    const sql = actualizar
      ? `insert into reproduccion_contratos
           (workspace_id, contrato_id, rubro, decision, motivo, alertas,
            valor_cop, facturas_n, facturas_cop, pagos_n, pagos_cop)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (workspace_id, contrato_id) do update set
           rubro = excluded.rubro,
           decision = excluded.decision,
           motivo = excluded.motivo,
           alertas = excluded.alertas,
           valor_cop = excluded.valor_cop,
           facturas_n = excluded.facturas_n,
           facturas_cop = excluded.facturas_cop,
           pagos_n = excluded.pagos_n,
           pagos_cop = excluded.pagos_cop`
      : `insert into reproduccion_contratos
           (workspace_id, contrato_id, rubro, decision, motivo, alertas,
            valor_cop, facturas_n, facturas_cop, pagos_n, pagos_cop)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         on conflict (workspace_id, contrato_id) do nothing`;
    for (const f of filas) {
      const r = await tx.query(sql, [
        workspaceId,
        f.contratoId,
        f.rubro,
        f.decision,
        f.decision === "no_evaluado" ? f.motivo : null,
        f.alertas,
        f.valorCop,
        f.facturasN,
        f.facturasCop,
        f.pagosN,
        f.pagosCop,
      ]);
      afectadas += r.rowCount ?? 0;
    }
    return { confirmar: true, valor: afectadas };
  });
}

function nitProveedorConDv(contrato: ContratoSecopVivo): string | null {
  const tipo = contrato.tipoDocumentoProveedor.trim().toLowerCase();
  const digitos = contrato.documentoProveedor.replace(/\D/g, "");
  if (tipo !== "nit" || !esNitPersonaJuridica(digitos)) return null;
  const base = digitos.slice(0, 9);
  const dv = digitos[9] ?? digitoVerificacionNit(base);
  return `${base}-${dv}`;
}

function esPersonaNatural(contrato: ContratoSecopVivo): boolean {
  const tipo = contrato.tipoDocumentoProveedor.trim().toLowerCase();
  return (
    tipo.includes("cédula") ||
    tipo.includes("cedula") ||
    tipo === "cc" ||
    tipo === "ce" ||
    tipo === "ti" ||
    tipo === "pasaporte"
  );
}

export interface ResultadoMovimientoContrato {
  cobertura: FilaCoberturaContrato;
  asignacionId: string | null;
}

/**
 * Ejecuta los movimientos del kernel para un contrato de SECOP II usando el
 * mismo camino que `reproducir.ts`: `actor.registrar`, `presupuesto.comprometer`
 * y, cuando el proveedor ya está inscrito en el espacio y tiene rubro,
 * `asignacion.crear`.
 */
export async function ejecutarMovimientosContratoSecop(opciones: {
  workspaceId: string;
  contrato: ContratoSecopVivo;
  rubros: Map<string, string>;
  actoresPorNit: Map<string, string>;
  proveedoresPorNit: Map<string, string>;
  valorPrevioCop: string | null;
  prefijo?: string;
  verificador?: VerificadorExterno;
}): Promise<ResultadoMovimientoContrato> {
  const { workspaceId, contrato, rubros, actoresPorNit, proveedoresPorNit } =
    opciones;
  const nitEntidad = contrato.entidadNit || `sin-nit:${contrato.id}`;
  let actorId = actoresPorNit.get(nitEntidad);
  if (!actorId) {
    const r = await ejecutarAccionReproduccion({
      workspaceId,
      actionId: "actor.registrar",
      payload: {
        nombre: contrato.entidadNombre,
        nit: nitEntidad,
        tipo: "publico",
      },
      paso: `actor:${nitEntidad}`,
      contratoId: contrato.id,
      prefijo: opciones.prefijo,
      verificador: opciones.verificador,
    });
    actorId = leerIdentificador(r, "actorId");
    actoresPorNit.set(nitEntidad, actorId);
  }

  const monto = copDesdeTexto(contrato.valorCop);
  const previo =
    opciones.valorPrevioCop !== null
      ? copDesdeTexto(opciones.valorPrevioCop)
      : null;

  if (previo === null && monto > 0n) {
    await ejecutarAccionReproduccion({
      workspaceId,
      actionId: "presupuesto.comprometer",
      payload: {
        actorId,
        montoCop: contrato.valorCop,
        soporte: contrato.id,
      },
      paso: `aporte:${contrato.id}`,
      contratoId: contrato.id,
      prefijo: opciones.prefijo,
      verificador: opciones.verificador,
    });
  } else if (previo !== null && monto > previo) {
    const delta = monto - previo;
    await ejecutarAccionReproduccion({
      workspaceId,
      actionId: "presupuesto.comprometer",
      payload: {
        actorId,
        montoCop: delta.toString(),
        soporte: contrato.id,
      },
      paso: `aporte:${contrato.id}:v:${contrato.valorCop}`,
      contratoId: contrato.id,
      prefijo: opciones.prefijo,
      verificador: opciones.verificador,
    });
  }

  const rubro = rubroDe({
    unspsc: contrato.unspsc,
    tipoContrato: contrato.tipoContrato,
  });
  const nitConDv = nitProveedorConDv(contrato);
  const proveedorId = nitConDv
    ? (proveedoresPorNit.get(nitConDv) ??
      proveedoresPorNit.get(nitConDv.slice(0, 9)))
    : undefined;
  const rubroId = rubros.get(rubro);

  if (monto === 0n || !rubroId || !proveedorId) {
    const motivo =
      monto === 0n
        ? motivoCobertura("monto_cero")
        : esPersonaNatural(contrato)
          ? motivoCobertura("persona_natural")
          : !proveedorId
            ? motivoCobertura("registro_incompleto")
            : motivoCobertura("sin_mapeo");
    return {
      asignacionId: null,
      cobertura: {
        contratoId: contrato.id,
        rubro,
        decision: "no_evaluado",
        motivo,
        alertas: [],
        valorCop: contrato.valorCop,
        facturasN: 0,
        facturasCop: "0",
        pagosN: 0,
        pagosCop: "0",
      },
    };
  }

  const resultado = await ejecutarAccionReproduccion({
    workspaceId,
    actionId: "asignacion.crear",
    payload: {
      actorId,
      proveedorId,
      rubroId,
      concepto: contrato.objeto || contrato.id,
      municipio: contrato.municipio || "Sin municipio",
      montoCop: contrato.valorCop,
    },
    paso: `asignacion:${contrato.id}`,
    contratoId: contrato.id,
    prefijo: opciones.prefijo,
    verificador: opciones.verificador,
  });
  const asignacionId =
    resultado.decision !== "bloqueado" &&
    typeof resultado.datos.asignacionId === "string"
      ? resultado.datos.asignacionId
      : null;

  return {
    asignacionId,
    cobertura: {
      contratoId: contrato.id,
      rubro,
      decision: resultado.decision,
      motivo: null,
      alertas: resultado.alertas.map((a) => a.codigo),
      valorCop: contrato.valorCop,
      facturasN: 0,
      facturasCop: "0",
      pagosN: 0,
      pagosCop: "0",
    },
  };
}
