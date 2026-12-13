import { conLectura, conTransaccion } from "../db";
import type { MarcasAguaSecop } from "./socrata";

export type OrigenSincronizacion = "cron" | "manual";
export type EstadoSincronizacion =
  | "en_curso"
  | "completada"
  | "parcial"
  | "error";

export interface ReciboSincronizacionSecop {
  id: string;
  workspaceId: string;
  origen: OrigenSincronizacion;
  estado: EstadoSincronizacion;
  iniciadoEn: string;
  terminadoEn: string | null;
  marcaAguaAnterior: string | null;
  marcaAguaNueva: string | null;
  marcasAgua: MarcasAguaSecop;
  filasVistas: number;
  filasNuevas: number;
  filasCambiadas: number;
  alertasProducidas: number;
  eventosNuevos: number;
  topeAlcanzado: boolean;
  error: string | null;
}

export interface MetadatosContratoConocido {
  valorCop: string;
  fechaFirma: string | null;
  fechaFin: string | null;
  asignacionId: string | null;
}

export interface RegistroEstadoSecop {
  huella: string;
  metadatos: Record<string, unknown>;
}

export interface EstadoSincronizacionWorkspace {
  marcasAgua: MarcasAguaSecop;
  marcaAguaAnterior: string | null;
  contratosConocidos: string[];
  contratosPendientesHistorial: string[];
  contratosMeta: Map<string, MetadatosContratoConocido>;
  huellas: Map<string, RegistroEstadoSecop>;
  actoresPorNit: Map<string, string>;
  proveedoresPorNit: Map<string, string>;
}

interface FilaRecibo {
  id: string;
  workspace_id: string;
  origen: OrigenSincronizacion;
  estado: EstadoSincronizacion;
  iniciado_en: Date;
  terminado_en: Date | null;
  marca_agua_anterior: Date | null;
  marca_agua_nueva: Date | null;
  marcas_agua: Partial<MarcasAguaSecop> | null;
  filas_vistas: number;
  filas_nuevas: number;
  filas_cambiadas: number;
  alertas_producidas: number;
  eventos_nuevos: number;
  tope_alcanzado: boolean;
  error: string | null;
}

function mapearRecibo(fila: FilaRecibo): ReciboSincronizacionSecop {
  return {
    id: fila.id,
    workspaceId: fila.workspace_id,
    origen: fila.origen,
    estado: fila.estado,
    iniciadoEn: fila.iniciado_en.toISOString(),
    terminadoEn: fila.terminado_en ? fila.terminado_en.toISOString() : null,
    marcaAguaAnterior: fila.marca_agua_anterior
      ? fila.marca_agua_anterior.toISOString()
      : null,
    marcaAguaNueva: fila.marca_agua_nueva
      ? fila.marca_agua_nueva.toISOString()
      : null,
    marcasAgua: {
      contratos: fila.marcas_agua?.contratos ?? null,
      facturas: fila.marcas_agua?.facturas ?? null,
      pagos: fila.marcas_agua?.pagos ?? null,
    },
    filasVistas: fila.filas_vistas,
    filasNuevas: fila.filas_nuevas,
    filasCambiadas: fila.filas_cambiadas,
    alertasProducidas: fila.alertas_producidas,
    eventosNuevos: fila.eventos_nuevos,
    topeAlcanzado: fila.tope_alcanzado,
    error: fila.error,
  };
}

/**
 * Lee el último recibo completado de sincronización de SECOP II para un
 * espacio concreto. Devuelve `null` si no se indica un espacio.
 */
export async function leerUltimaSincronizacionSecop(
  workspaceId: string | null | undefined,
): Promise<ReciboSincronizacionSecop | null> {
  const limpio = workspaceId?.trim();
  if (!limpio) return null;
  return conLectura(async (tx) => {
    const consulta = await tx.query<FilaRecibo>(
      `select id, workspace_id, origen, estado, iniciado_en, terminado_en,
              marca_agua_anterior, marca_agua_nueva, marcas_agua,
              filas_vistas, filas_nuevas, filas_cambiadas,
              alertas_producidas, eventos_nuevos, tope_alcanzado, error
         from secop_sincronizaciones
        where workspace_id = $1 and estado = 'completada'
        order by terminado_en desc nulls last, iniciado_en desc
        limit 1`,
      [limpio],
    );
    const fila = consulta.rows[0];
    return fila ? mapearRecibo(fila) : null;
  });
}

export async function leerEstadoSincronizacionWorkspace(
  workspaceId: string,
): Promise<EstadoSincronizacionWorkspace> {
  return conLectura(async (tx) => {
    const ws = await tx.query<{ id: string }>(
      "select id from workspaces where id = $1",
      [workspaceId],
    );
    if (ws.rows.length === 0) {
      throw new Error(`El espacio ${workspaceId} no existe.`);
    }

    const ultima = await tx.query<FilaRecibo>(
      `select id, workspace_id, origen, estado, iniciado_en, terminado_en,
              marca_agua_anterior, marca_agua_nueva, marcas_agua,
              filas_vistas, filas_nuevas, filas_cambiadas,
              alertas_producidas, eventos_nuevos, tope_alcanzado, error
         from secop_sincronizaciones
        where workspace_id = $1 and estado in ('completada', 'parcial')
        order by terminado_en desc nulls last, iniciado_en desc
        limit 1`,
      [workspaceId],
    );
    const cobertura = await tx.query<{
      contrato_id: string;
      valor_cop: string;
    }>(
      `select contrato_id, valor_cop::text as valor_cop
         from reproduccion_contratos
        where workspace_id = $1`,
      [workspaceId],
    );
    const estados = await tx.query<{
      conjunto: "contratos" | "facturas" | "pagos";
      secop_id: string;
      contrato_id: string;
      huella: string;
      metadatos: Record<string, unknown>;
    }>(
      `select conjunto, secop_id, contrato_id, huella, metadatos
         from secop_registros_estado
        where workspace_id = $1`,
      [workspaceId],
    );
    const llavesAsignacion = await tx.query<{
      contrato_id: string;
      asignacion_id: string;
    }>(
      `select substring(key from 'reproduccion:v1:asignacion:(.+)$') as contrato_id,
              resultado->'datos'->>'asignacionId' as asignacion_id
         from idempotency_keys
        where workspace_id = $1
          and key like 'reproduccion:v1:asignacion:%'
          and resultado->'datos'->>'asignacionId' is not null`,
      [workspaceId],
    );
    const fechasFacturas = await tx.query<{
      contrato_id: string;
      fecha_firma: string;
    }>(
      `select contrato_id, min(fecha_firma)::text as fecha_firma
         from secop_facturas
        where workspace_id = $1
        group by contrato_id`,
      [workspaceId],
    );
    const actores = await tx.query<{ id: string; nit: string }>(
      "select id, nit from actores where workspace_id = $1",
      [workspaceId],
    );
    const proveedores = await tx.query<{ id: string; nit: string }>(
      "select id, nit from proveedores where workspace_id = $1",
      [workspaceId],
    );

    const ultimoRecibo = ultima.rows[0] ? mapearRecibo(ultima.rows[0]) : null;
    const marcasAgua: MarcasAguaSecop = ultimoRecibo
      ? {
          contratos:
            ultimoRecibo.marcasAgua.contratos ?? ultimoRecibo.marcaAguaNueva,
          facturas:
            ultimoRecibo.marcasAgua.facturas ?? ultimoRecibo.marcaAguaNueva,
          pagos: ultimoRecibo.marcasAgua.pagos ?? ultimoRecibo.marcaAguaNueva,
        }
      : { contratos: null, facturas: null, pagos: null };

    const asignacionesPorContrato = new Map(
      llavesAsignacion.rows.map((r) => [r.contrato_id, r.asignacion_id]),
    );
    const fechaFirmaPorContrato = new Map(
      fechasFacturas.rows.map((r) => [r.contrato_id, r.fecha_firma]),
    );

    const contratosMeta = new Map<string, MetadatosContratoConocido>();
    for (const fila of cobertura.rows) {
      contratosMeta.set(fila.contrato_id, {
        valorCop: fila.valor_cop,
        fechaFirma: fechaFirmaPorContrato.get(fila.contrato_id) ?? null,
        fechaFin: null,
        asignacionId: asignacionesPorContrato.get(fila.contrato_id) ?? null,
      });
    }

    const huellas = new Map<string, RegistroEstadoSecop>();
    const contratosPendientesSet = new Set<string>();
    for (const e of estados.rows) {
      huellas.set(`${e.conjunto}:${e.secop_id}`, {
        huella: e.huella,
        metadatos: e.metadatos ?? {},
      });
      if (e.conjunto === "contratos") {
        if (e.metadatos?.historialCompleto === false) {
          contratosPendientesSet.add(e.contrato_id);
        }
        const previo = contratosMeta.get(e.contrato_id);
        const meta = e.metadatos ?? {};
        contratosMeta.set(e.contrato_id, {
          valorCop:
            typeof meta.valorCop === "string"
              ? meta.valorCop
              : (previo?.valorCop ?? "0"),
          fechaFirma:
            typeof meta.fechaFirma === "string"
              ? meta.fechaFirma
              : (previo?.fechaFirma ?? null),
          fechaFin:
            typeof meta.fechaFin === "string"
              ? meta.fechaFin
              : (previo?.fechaFin ?? null),
          asignacionId:
            typeof meta.asignacionId === "string"
              ? meta.asignacionId
              : (previo?.asignacionId ?? null),
        });
      }
    }

    const actoresPorNit = new Map(actores.rows.map((a) => [a.nit, a.id]));
    const proveedoresPorNit = new Map<string, string>();
    for (const p of proveedores.rows) {
      proveedoresPorNit.set(p.nit, p.id);
      const base = p.nit.replace(/\D/g, "").slice(0, 9);
      if (base.length === 9 && !proveedoresPorNit.has(base)) {
        proveedoresPorNit.set(base, p.id);
      }
    }

    return {
      marcasAgua,
      marcaAguaAnterior: ultimoRecibo?.marcaAguaNueva ?? null,
      contratosConocidos: [...contratosMeta.keys()].sort(),
      contratosPendientesHistorial: [...contratosPendientesSet].sort(),
      contratosMeta,
      huellas,
      actoresPorNit,
      proveedoresPorNit,
    };
  });
}

export async function iniciarReciboSincronizacion(
  workspaceId: string,
  origen: OrigenSincronizacion,
  marcaAguaAnterior: string | null,
): Promise<{ id: string; iniciadoEn: string }> {
  return conTransaccion(async (tx) => {
    const r = await tx.query<{ id: string; iniciado_en: Date }>(
      `insert into secop_sincronizaciones
         (workspace_id, origen, estado, marca_agua_anterior)
       values ($1, $2, 'en_curso', $3::timestamptz)
       returning id, iniciado_en`,
      [workspaceId, origen, marcaAguaAnterior],
    );
    return {
      confirmar: true,
      valor: {
        id: r.rows[0].id,
        iniciadoEn: r.rows[0].iniciado_en.toISOString(),
      },
    };
  });
}

export async function cerrarReciboSincronizacion(
  reciboId: string,
  datos: {
    estado: "completada" | "parcial";
    marcaAguaNueva: string | null;
    marcasAgua: MarcasAguaSecop;
    filasVistas: number;
    filasNuevas: number;
    filasCambiadas: number;
    alertasProducidas: number;
    eventosNuevos: number;
    topeAlcanzado: boolean;
    detalle: Record<string, unknown>;
  },
): Promise<ReciboSincronizacionSecop> {
  return conTransaccion(async (tx) => {
    const r = await tx.query<FilaRecibo>(
      `update secop_sincronizaciones
          set estado = $2,
              terminado_en = now(),
              marca_agua_nueva = $3::timestamptz,
              marcas_agua = $4::jsonb,
              filas_vistas = $5,
              filas_nuevas = $6,
              filas_cambiadas = $7,
              alertas_producidas = $8,
              eventos_nuevos = $9,
              tope_alcanzado = $10,
              detalle = $11::jsonb,
              error = null
        where id = $1
        returning id, workspace_id, origen, estado, iniciado_en, terminado_en,
                  marca_agua_anterior, marca_agua_nueva, marcas_agua,
                  filas_vistas, filas_nuevas, filas_cambiadas,
                  alertas_producidas, eventos_nuevos, tope_alcanzado, error`,
      [
        reciboId,
        datos.estado,
        datos.marcaAguaNueva,
        JSON.stringify(datos.marcasAgua),
        datos.filasVistas,
        datos.filasNuevas,
        datos.filasCambiadas,
        datos.alertasProducidas,
        datos.eventosNuevos,
        datos.topeAlcanzado,
        JSON.stringify(datos.detalle),
      ],
    );
    return { confirmar: true, valor: mapearRecibo(r.rows[0]) };
  });
}

export async function marcarHistorialCompletoContratos(
  workspaceId: string,
  contratosIds: readonly string[],
): Promise<void> {
  if (contratosIds.length === 0) return;
  await conTransaccion(async (tx) => {
    await tx.query(
      `update secop_registros_estado
          set metadatos = coalesce(metadatos, '{}'::jsonb) || '{"historialCompleto": true}'::jsonb,
              ultima_vez_en = now()
        where workspace_id = $1
          and conjunto = 'contratos'
          and secop_id = any($2::text[])`,
      [workspaceId, contratosIds],
    );
    return { confirmar: true, valor: undefined };
  });
}

export async function registrarErrorSincronizacion(
  reciboId: string,
  mensaje: string,
): Promise<void> {
  await conTransaccion(async (tx) => {
    await tx.query(
      `update secop_sincronizaciones
          set estado = 'error',
              terminado_en = now(),
              error = $2
        where id = $1`,
      [reciboId, mensaje.slice(0, 1000)],
    );
    return { confirmar: true, valor: undefined };
  });
}

export async function guardarEstadoRegistroSecop(entrada: {
  workspaceId: string;
  conjunto: "contratos" | "facturas" | "pagos";
  secopId: string;
  contratoId: string;
  huella: string;
  actualizadoSecopEn: string | null;
  metadatos?: Record<string, unknown>;
}): Promise<void> {
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into secop_registros_estado
         (workspace_id, conjunto, secop_id, contrato_id, huella,
          actualizado_secop_en, metadatos)
       values ($1, $2, $3, $4, $5, $6::timestamptz, $7::jsonb)
       on conflict (workspace_id, conjunto, secop_id) do update set
         contrato_id = excluded.contrato_id,
         huella = excluded.huella,
         actualizado_secop_en = excluded.actualizado_secop_en,
         metadatos = excluded.metadatos,
         ultima_vez_en = now()`,
      [
        entrada.workspaceId,
        entrada.conjunto,
        entrada.secopId,
        entrada.contratoId,
        entrada.huella,
        entrada.actualizadoSecopEn,
        JSON.stringify(entrada.metadatos ?? {}),
      ],
    );
    return { confirmar: true, valor: undefined };
  });
}
