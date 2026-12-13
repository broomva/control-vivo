import { createHash } from "node:crypto";
import { claveFacturaSinCufe, clavePagoSecop } from "@control-vivo/ontology";
import { FECHA_SISMO } from "../../../../scripts/datos/transformar";
import { conLectura, conTransaccion } from "../db";
import { simulado, type VerificadorExterno } from "../verificaciones/puerto";
import {
  asegurarPerfilRubros,
  ejecutarAccionReproduccion,
  ejecutarMovimientosContratoSecop,
  guardarCoberturaContratos,
  PREFIJO_LLAVE,
} from "./movimientos";
import {
  cerrarReciboSincronizacion,
  guardarEstadoRegistroSecop,
  iniciarReciboSincronizacion,
  leerEstadoSincronizacionWorkspace,
  marcarHistorialCompletoContratos,
  type OrigenSincronizacion,
  type ReciboSincronizacionSecop,
  registrarErrorSincronizacion,
} from "./recibos";
import {
  type ContratoSecopVivo,
  type FacturaSecopViva,
  type MarcasAguaSecop,
  type OpcionesConsultaSecop,
  obtenerCorteIncrementalSecop,
  type PagoSecopVivo,
  type ResultadoConsultaSecop,
} from "./socrata";

export interface OpcionesSincronizacionSecop {
  workspaceId: string;
  origen?: OrigenSincronizacion;
  desde?: string | null;
  tamanoPagina?: number;
  topeFilas?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
  consultar?: (
    opciones: OpcionesConsultaSecop,
  ) => Promise<ResultadoConsultaSecop>;
  verificador?: VerificadorExterno;
}

function sha256(partes: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify(partes)).digest("hex");
}

function huellaContrato(c: ContratoSecopVivo): string {
  return sha256([
    c.id,
    c.firmadoEn,
    c.finEn,
    c.entidadNit,
    c.tipoDocumentoProveedor,
    c.documentoProveedor,
    c.proveedorNombre,
    c.tipoContrato,
    c.unspsc,
    c.valorCop,
  ]);
}

function huellaFactura(f: FacturaSecopViva): string {
  return sha256([
    f.secopId,
    f.contratoId,
    f.fechaFactura,
    f.estado,
    f.valorTotalCop,
    f.pagoConfirmado,
  ]);
}

function huellaPago(p: PagoSecopVivo): string {
  return sha256([
    p.secopId,
    p.contratoId,
    p.estado,
    p.valorAPagarCop,
    p.fechaReal,
  ]);
}

function mayorMarca(
  valores: readonly (string | null | undefined)[],
): string | null {
  let max: string | null = null;
  for (const v of valores) {
    if (!v) continue;
    if (!max || new Date(v).getTime() > new Date(max).getTime()) {
      max = v;
    }
  }
  return max;
}

async function contarActividad(
  workspaceId: string,
): Promise<{ eventos: number; alertas: number }> {
  return conLectura(async (tx) => {
    const r = await tx.query<{ eventos: string; alertas: string }>(
      `select (select count(*) from spine_events where workspace_id = $1)::text as eventos,
              (select count(*) from alertas where workspace_id = $1)::text as alertas`,
      [workspaceId],
    );
    return {
      eventos: Number(r.rows[0].eventos),
      alertas: Number(r.rows[0].alertas),
    };
  });
}

async function buscarFacturaExistente(
  workspaceId: string,
  contratoId: string,
  fechaFactura: string | null,
  montoCop: string,
): Promise<{ maxSecuencia: number; estadoUltima: string | null }> {
  return conLectura(async (tx) => {
    const r = await tx.query<{
      secuencia: number;
      estado_secop: string;
    }>(
      `select secuencia, estado_secop
         from secop_facturas
        where workspace_id = $1
          and contrato_id = $2
          and monto_cop = $3::bigint
          and (
            ($4::date is null and fecha_factura is null)
            or fecha_factura = $4::date
          )
        order by secuencia desc
        limit 1`,
      [workspaceId, contratoId, montoCop, fechaFactura],
    );
    if (r.rows.length === 0) {
      return { maxSecuencia: 0, estadoUltima: null };
    }
    return {
      maxSecuencia: r.rows[0].secuencia,
      estadoUltima: r.rows[0].estado_secop,
    };
  });
}

async function buscarPagoExistente(
  workspaceId: string,
  contratoId: string,
  fechaReal: string | null,
  montoCop: string,
): Promise<{ maxSecuencia: number; estadoUltimo: string | null }> {
  return conLectura(async (tx) => {
    const r = await tx.query<{
      secuencia: number;
      estado_secop: string;
    }>(
      `select secuencia, estado_secop
         from secop_pagos
        where workspace_id = $1
          and contrato_id = $2
          and monto_cop = $3::bigint
          and (
            ($4::date is null and fecha_real is null)
            or fecha_real = $4::date
          )
        order by secuencia desc
        limit 1`,
      [workspaceId, contratoId, montoCop, fechaReal],
    );
    if (r.rows.length === 0) {
      return { maxSecuencia: 0, estadoUltimo: null };
    }
    return {
      maxSecuencia: r.rows[0].secuencia,
      estadoUltimo: r.rows[0].estado_secop,
    };
  });
}

async function fechaMinimaFactura(
  workspaceId: string,
  contratoId: string,
): Promise<string | null> {
  return conLectura(async (tx) => {
    const r = await tx.query<{ minima: string | null }>(
      `select min(fecha_factura)::text as minima
         from secop_facturas
        where workspace_id = $1
          and contrato_id = $2
          and monto_cop > 0
          and fecha_factura is not null`,
      [workspaceId, contratoId],
    );
    return r.rows[0]?.minima ?? null;
  });
}

async function actualizarTotalesCobertura(
  workspaceId: string,
  contratosIds: readonly string[],
): Promise<void> {
  if (contratosIds.length === 0) return;
  await conTransaccion(async (tx) => {
    for (const contratoId of contratosIds) {
      await tx.query(
        `update reproduccion_contratos rc
            set facturas_n = coalesce((
                  select count(*)::int from secop_facturas sf
                   where sf.workspace_id = rc.workspace_id
                     and sf.contrato_id = rc.contrato_id
                ), 0),
                facturas_cop = coalesce((
                  select sum(sf.monto_cop) from secop_facturas sf
                   where sf.workspace_id = rc.workspace_id
                     and sf.contrato_id = rc.contrato_id
                ), 0),
                pagos_n = coalesce((
                  select count(*)::int from secop_pagos sp
                   where sp.workspace_id = rc.workspace_id
                     and sp.contrato_id = rc.contrato_id
                ), 0),
                pagos_cop = coalesce((
                  select sum(sp.monto_cop) from secop_pagos sp
                   where sp.workspace_id = rc.workspace_id
                     and sp.contrato_id = rc.contrato_id
                ), 0)
          where rc.workspace_id = $1 and rc.contrato_id = $2`,
        [workspaceId, contratoId],
      );
    }
    return { confirmar: true, valor: undefined };
  });
}

/**
 * Sincroniza contratos, facturas y pagos incrementales desde SECOP II hacia un
 * espacio operativo del kernel. Reutiliza el mismo camino del ejecutor que
 * `reproducir.ts`, es idempotente y guarda marca de agua y recibo de corrida.
 */
export async function sincronizarCorteSecop(
  opciones: OpcionesSincronizacionSecop,
): Promise<ReciboSincronizacionSecop> {
  const { workspaceId } = opciones;
  const origen = opciones.origen ?? "manual";
  const verificador = opciones.verificador ?? simulado;
  const consultar = opciones.consultar ?? obtenerCorteIncrementalSecop;

  const estado = await leerEstadoSincronizacionWorkspace(workspaceId);
  const reciboInicial = await iniciarReciboSincronizacion(
    workspaceId,
    origen,
    estado.marcaAguaAnterior,
  );

  try {
    const marcasEntrada: MarcasAguaSecop =
      opciones.desde !== undefined
        ? {
            contratos: opciones.desde,
            facturas: opciones.desde,
            pagos: opciones.desde,
          }
        : estado.marcasAgua;

    const lote = await consultar({
      marcasAgua: marcasEntrada,
      contratosConocidos: estado.contratosConocidos,
      contratosPendientesHistorial: estado.contratosPendientesHistorial,
      tamanoPagina: opciones.tamanoPagina,
      topeFilas: opciones.topeFilas,
      baseUrl: opciones.baseUrl,
      fetchImpl: opciones.fetchImpl,
      env: opciones.env,
    });

    const truncado = lote.truncado ?? {
      contratos: lote.topeAlcanzado,
      facturas: lote.topeAlcanzado,
      pagos: lote.topeAlcanzado,
    };
    const historialCompleto = !truncado.facturas && !truncado.pagos;
    const antes = await contarActividad(workspaceId);
    const filasVistas =
      lote.contratos.length + lote.facturas.length + lote.pagos.length;
    let filasNuevas = 0;
    let filasCambiadas = 0;
    const contratosTocados = new Set<string>();

    // 1. Contratos
    if (lote.contratos.length > 0) {
      const rubros = await asegurarPerfilRubros(workspaceId, {
        prefijo: PREFIJO_LLAVE,
        verificador,
      });
      const ordenados = [...lote.contratos].sort((a, b) => {
        const x = `${a.firmadoEn ?? ""}${a.id}`;
        const y = `${b.firmadoEn ?? ""}${b.id}`;
        return x < y ? -1 : x > y ? 1 : 0;
      });
      const coberturas = [];
      for (const c of ordenados) {
        const huella = huellaContrato(c);
        const previoEstado = estado.huellas.get(`contratos:${c.id}`);
        if (previoEstado?.huella === huella) {
          continue;
        }
        const metaPrevio = estado.contratosMeta.get(c.id);
        const esNuevo = !previoEstado && !metaPrevio;
        if (esNuevo) {
          filasNuevas++;
        } else {
          filasCambiadas++;
        }

        const mov = await ejecutarMovimientosContratoSecop({
          workspaceId,
          contrato: c,
          rubros,
          actoresPorNit: estado.actoresPorNit,
          proveedoresPorNit: estado.proveedoresPorNit,
          valorPrevioCop: metaPrevio?.valorCop ?? null,
          prefijo: PREFIJO_LLAVE,
          verificador,
        });
        coberturas.push(mov.cobertura);
        estado.contratosMeta.set(c.id, {
          valorCop: c.valorCop,
          fechaFirma: c.firmadoEn ?? metaPrevio?.fechaFirma ?? null,
          fechaFin: c.finEn ?? metaPrevio?.fechaFin ?? null,
          asignacionId: mov.asignacionId ?? metaPrevio?.asignacionId ?? null,
        });
        await guardarEstadoRegistroSecop({
          workspaceId,
          conjunto: "contratos",
          secopId: c.id,
          contratoId: c.id,
          huella,
          actualizadoSecopEn: c.actualizadoEn,
          metadatos: {
            valorCop: c.valorCop,
            fechaFirma: c.firmadoEn,
            fechaFin: c.finEn,
            asignacionId: mov.asignacionId ?? metaPrevio?.asignacionId ?? null,
            historialCompleto:
              previoEstado?.metadatos?.historialCompleto === true
                ? true
                : historialCompleto,
          },
        });
        contratosTocados.add(c.id);
      }
      await guardarCoberturaContratos(workspaceId, coberturas, {
        actualizar: true,
      });
    }

    // 2. Facturas
    for (const f of lote.facturas) {
      const huella = huellaFactura(f);
      const previoEstado = estado.huellas.get(`facturas:${f.secopId}`);
      if (previoEstado?.huella === huella) {
        continue;
      }
      const metaContrato = estado.contratosMeta.get(f.contratoId);
      if (!metaContrato) {
        continue;
      }
      const esCambio = Boolean(previoEstado);
      const existente = await buscarFacturaExistente(
        workspaceId,
        f.contratoId,
        f.fechaFactura,
        f.valorTotalCop,
      );
      const secuencia =
        esCambio && existente.maxSecuencia > 0
          ? existente.maxSecuencia + 1
          : !esCambio &&
              existente.maxSecuencia > 0 &&
              existente.estadoUltima !== f.estado
            ? existente.maxSecuencia + 1
            : existente.maxSecuencia > 0
              ? existente.maxSecuencia
              : 1;
      const claveSecop = claveFacturaSinCufe({
        contratoId: f.contratoId,
        fecha: f.fechaFactura,
        montoCop: f.valorTotalCop,
        secuencia,
      });

      const r = await ejecutarAccionReproduccion({
        workspaceId,
        actionId: "factura.secop",
        payload: {
          contratoId: f.contratoId,
          asignacionId: metaContrato.asignacionId,
          claveSecop,
          sinCufe: true,
          estadoSecop: f.estado,
          pagoConfirmado: f.pagoConfirmado,
          montoCop: f.valorTotalCop,
          valorContratoCop: metaContrato.valorCop,
          fechaFactura: f.fechaFactura,
          fechaInicioContrato: metaContrato.fechaFirma ?? FECHA_SISMO,
          fechaFinContrato: metaContrato.fechaFin,
          claseNumero: null,
          facturadoClasesDistintasContratoCop: null,
          secuencia,
        },
        paso: `factura:${claveSecop}`,
        contratoId: f.contratoId,
        prefijo: PREFIJO_LLAVE,
        verificador,
      });
      if (!r.repetido) {
        if (esCambio) {
          filasCambiadas++;
        } else {
          filasNuevas++;
        }
      }
      await guardarEstadoRegistroSecop({
        workspaceId,
        conjunto: "facturas",
        secopId: f.secopId,
        contratoId: f.contratoId,
        huella,
        actualizadoSecopEn: f.actualizadoEn,
        metadatos: { claveSecop, secuencia },
      });
      contratosTocados.add(f.contratoId);
    }

    // 3. Pagos
    for (const p of lote.pagos) {
      const huella = huellaPago(p);
      const previoEstado = estado.huellas.get(`pagos:${p.secopId}`);
      if (previoEstado?.huella === huella) {
        continue;
      }
      const metaContrato = estado.contratosMeta.get(p.contratoId);
      if (!metaContrato) {
        continue;
      }
      const esCambio = Boolean(previoEstado);
      const existente = await buscarPagoExistente(
        workspaceId,
        p.contratoId,
        p.fechaReal,
        p.valorAPagarCop,
      );
      const secuencia =
        esCambio && existente.maxSecuencia > 0
          ? existente.maxSecuencia + 1
          : !esCambio &&
              existente.maxSecuencia > 0 &&
              existente.estadoUltimo !== p.estado
            ? existente.maxSecuencia + 1
            : existente.maxSecuencia > 0
              ? existente.maxSecuencia
              : 1;
      const clavePago = clavePagoSecop({
        contratoId: p.contratoId,
        fecha: p.fechaReal,
        montoCop: p.valorAPagarCop,
        secuencia,
      });
      const fechaMinimaFacturaContrato = await fechaMinimaFactura(
        workspaceId,
        p.contratoId,
      );

      const r = await ejecutarAccionReproduccion({
        workspaceId,
        actionId: "pago.secop",
        payload: {
          contratoId: p.contratoId,
          asignacionId: metaContrato.asignacionId,
          clavePago,
          estadoSecop: p.estado,
          montoCop: p.valorAPagarCop,
          fechaReal: p.fechaReal,
          fechaMinimaFacturaContrato,
          facturadoClasesDistintasContratoCop: null,
          secuencia,
        },
        paso: `pago:${clavePago}`,
        contratoId: p.contratoId,
        prefijo: PREFIJO_LLAVE,
        verificador,
      });
      if (!r.repetido) {
        if (esCambio) {
          filasCambiadas++;
        } else {
          filasNuevas++;
        }
      }
      await guardarEstadoRegistroSecop({
        workspaceId,
        conjunto: "pagos",
        secopId: p.secopId,
        contratoId: p.contratoId,
        huella,
        actualizadoSecopEn: p.actualizadoEn,
        metadatos: { clavePago, secuencia },
      });
      contratosTocados.add(p.contratoId);
    }

    await actualizarTotalesCobertura(workspaceId, [...contratosTocados]);
    if (historialCompleto && estado.contratosPendientesHistorial.length > 0) {
      await marcarHistorialCompletoContratos(
        workspaceId,
        estado.contratosPendientesHistorial,
      );
    }

    const despues = await contarActividad(workspaceId);
    const marcasAguaSeguras: MarcasAguaSecop = {
      contratos: truncado.contratos
        ? marcasEntrada.contratos
        : lote.marcasAguaNuevas.contratos,
      facturas: truncado.facturas
        ? marcasEntrada.facturas
        : lote.marcasAguaNuevas.facturas,
      pagos: truncado.pagos ? marcasEntrada.pagos : lote.marcasAguaNuevas.pagos,
    };
    const estadoFinal = lote.topeAlcanzado ? "parcial" : "completada";
    const marcaAguaNueva = lote.topeAlcanzado
      ? estado.marcaAguaAnterior
      : mayorMarca([
          estado.marcaAguaAnterior,
          marcasAguaSeguras.contratos,
          marcasAguaSeguras.facturas,
          marcasAguaSeguras.pagos,
        ]);

    return await cerrarReciboSincronizacion(reciboInicial.id, {
      estado: estadoFinal,
      marcaAguaNueva,
      marcasAgua: marcasAguaSeguras,
      filasVistas,
      filasNuevas,
      filasCambiadas,
      alertasProducidas: Math.max(0, despues.alertas - antes.alertas),
      eventosNuevos: Math.max(0, despues.eventos - antes.eventos),
      topeAlcanzado: lote.topeAlcanzado,
      detalle: {
        contratosVistos: lote.contratos.length,
        facturasVistas: lote.facturas.length,
        pagosVistos: lote.pagos.length,
        paginasConsultadas: lote.paginasConsultadas,
        truncado,
      },
    });
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    await registrarErrorSincronizacion(reciboInicial.id, mensaje);
    throw error;
  }
}
