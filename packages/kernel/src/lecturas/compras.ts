import {
  type Alerta,
  alertaActividadProveedor,
  estadoCupo,
  type verificarFacturaDianSimulada,
} from "@control-vivo/ontology";
import { conLectura, type Tx } from "../db";

/** Reutiliza la transacción de asignacion.crear, incluida su vista de los cambios pendientes. */
export async function verificarActividadProveedor(
  ctx: { tx: Tx; workspace: { id: string } },
  proveedorId: string,
  rubroId: string,
): Promise<Alerta | null> {
  const {
    rows: [fila],
  } = await ctx.tx.query<{ actividad_ciiu: string; codigo: string }>(
    `select p.actividad_ciiu, r.codigo
       from proveedores p join rubros r on r.workspace_id = p.workspace_id
      where p.workspace_id = $1 and p.id = $2 and r.id = $3`,
    [ctx.workspace.id, proveedorId, rubroId],
  );
  return fila
    ? alertaActividadProveedor(fila.actividad_ciiu, fila.codigo)
    : null;
}

export function listarProveedores(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      proveedorId: string;
      nit: string;
      razonSocial: string;
      fechaConstitucion: string;
      actividadCiiu: string;
      estado: "precalificado" | "nuevo_en_revision" | "rechazado";
      montoMaximoCop: string;
      enListaRestrictiva: boolean;
      verificacion: Record<string, unknown>;
      inscritoEn: string;
    }>(
      `select id as "proveedorId", nit, razon_social as "razonSocial", fecha_constitucion::text as "fechaConstitucion",
              actividad_ciiu as "actividadCiiu", estado, monto_maximo_cop as "montoMaximoCop",
              en_lista_restrictiva as "enListaRestrictiva", verificacion, inscrito_en::text as "inscritoEn"
         from proveedores where workspace_id = $1 order by inscrito_en desc, id`,
      [workspaceId],
    );
    return rows;
  });
}

export function listarFacturas(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      facturaId: string;
      asignacionId: string;
      nitEmisor: string;
      numero: string;
      tipo: string;
      cufe: string;
      montoCop: string;
      fecha: string;
      verificacionDian:
        | ReturnType<typeof verificarFacturaDianSimulada>
        | {
            simulada: false;
            valida: boolean;
            estado: string;
            verificadoEn: string;
            hash: string | null;
          };
      estado: "registrada" | "en_revision" | "pagada" | "rechazada";
      creadoEn: string;
    }>(
      `select id as "facturaId", asignacion_id as "asignacionId", nit_emisor as "nitEmisor", numero, tipo, cufe,
              monto_cop as "montoCop", fecha::text, verificacion_dian as "verificacionDian", estado, creado_en::text as "creadoEn"
         from facturas where workspace_id = $1 order by creado_en desc, id`,
      [workspaceId],
    );
    return rows;
  });
}

export function listarRecibidos(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      recibidoId: string;
      asignacionId: string;
      cantidadEsperada: string;
      cantidadRecibida: string;
      receptor: string;
      canal: "web" | "whatsapp";
      evidencia: Record<string, unknown>;
      creadoEn: string;
    }>(
      `select id as "recibidoId", asignacion_id as "asignacionId", cantidad_esperada as "cantidadEsperada",
              cantidad_recibida as "cantidadRecibida", receptor, canal, evidencia, creado_en::text as "creadoEn"
         from recibidos where workspace_id = $1 order by creado_en desc, id`,
      [workspaceId],
    );
    return rows;
  });
}

export function listarPagos(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      pagoId: string;
      facturaId: string;
      asignacionId: string;
      montoCop: string;
      retenidoCop: string;
      creadoEn: string;
    }>(
      `select id as "pagoId", factura_id as "facturaId", asignacion_id as "asignacionId",
              monto_cop as "montoCop", retenido_cop as "retenidoCop", creado_en::text as "creadoEn"
         from pagos where workspace_id = $1 order by creado_en desc, id`,
      [workspaceId],
    );
    return rows;
  });
}

export interface Descuadre {
  codigo:
    | "FACTURADO_SUPERA_ASIGNADO"
    | "ASIGNADO_SUPERA_TOPE"
    | "SALDO_RUBRO_NO_COINCIDE";
  rubroId: string;
  asignacionId: string | null;
  facturadoCop: string;
  asignadoCop: string;
  saldoRubroCop?: string;
  topeCop: string;
  diferenciaCop: string;
}

/** Una sola consulta para que los saldos y el presupuesto sean de la misma instantánea. */
export function verificarCuadre(workspaceId: string): Promise<Descuadre[]> {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      rubro_id: string;
      total_comprometido_cop: string;
      tope_bps: number;
      apartada_cop: string;
      contratada_cop: string;
      pagada_cop: string;
      asignacion_id: string | null;
      asignado: string | null;
      facturado: string | null;
    }>(
      `with por_asignacion as (
         select a.rubro_id, a.id as asignacion_id,
                case when a.estado = 'anulada' then 0 else a.monto_cop end as asignado,
                coalesce(sum(f.monto_cop),0) as facturado
           from asignaciones a
           left join facturas f on f.workspace_id = a.workspace_id and f.asignacion_id = a.id and f.estado <> 'rechazada'
          where a.workspace_id = $1 group by a.id
       )
       select r.id as rubro_id, w.total_comprometido_cop, r.tope_bps, r.apartada_cop, r.contratada_cop, r.pagada_cop,
              a.asignacion_id, a.asignado, a.facturado
         from rubros r join workspaces w on w.id = r.workspace_id
         left join (
           select * from por_asignacion where facturado > asignado
           union all
           select rubro_id, null, sum(asignado), sum(facturado) from por_asignacion group by rubro_id
         ) a on a.rubro_id = r.id
        where r.workspace_id = $1 order by r.codigo, a.asignacion_id`,
      [workspaceId],
    );
    const fallas: Descuadre[] = [];
    for (const fila of rows) {
      const cupo = estadoCupo(BigInt(fila.total_comprometido_cop), {
        topeBps: fila.tope_bps,
        apartadaCop: BigInt(fila.apartada_cop),
        contratadaCop: BigInt(fila.contratada_cop),
        pagadaCop: BigInt(fila.pagada_cop),
      });
      const facturado = BigInt(fila.facturado ?? 0);
      const asignado = BigInt(fila.asignado ?? 0);
      const datos = {
        rubroId: fila.rubro_id,
        asignacionId: fila.asignacion_id,
        facturadoCop: facturado.toString(),
        asignadoCop: asignado.toString(),
        topeCop: cupo.topeCop.toString(),
      };
      if (facturado > asignado)
        fallas.push({
          ...datos,
          codigo: "FACTURADO_SUPERA_ASIGNADO",
          diferenciaCop: (facturado - asignado).toString(),
        });
      if (fila.asignacion_id) continue;
      // Un saldo desactualizado no debe ocultar un exceso en ninguna de las dos fuentes.
      if (asignado !== cupo.usadoCop) {
        const diferencia = asignado - cupo.usadoCop;
        fallas.push({
          ...datos,
          codigo: "SALDO_RUBRO_NO_COINCIDE",
          saldoRubroCop: cupo.usadoCop.toString(),
          diferenciaCop: (diferencia < 0n
            ? -diferencia
            : diferencia
          ).toString(),
        });
      }
      const comprometido = asignado > cupo.usadoCop ? asignado : cupo.usadoCop;
      if (comprometido > cupo.topeCop) {
        fallas.push({
          ...datos,
          codigo: "ASIGNADO_SUPERA_TOPE",
          asignadoCop: comprometido.toString(),
          diferenciaCop: (comprometido - cupo.topeCop).toString(),
        });
      }
    }
    return fallas;
  });
}

export function listarFacturasSecop(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      secopFacturaId: string;
      contratoId: string;
      asignacionId: string | null;
      claveSecop: string;
      sinCufe: boolean;
      estadoSecop: string;
      pagoConfirmado: boolean | null;
      montoCop: string;
      valorContratoCop: string;
      fechaFactura: string | null;
      fechaFirma: string;
      fechaFin: string | null;
      secuencia: number;
      verificacion: Record<string, unknown>;
      estado: "registrada" | "en_revision";
      creadoEn: string;
    }>(
      `select id as "secopFacturaId", contrato_id as "contratoId", asignacion_id as "asignacionId",
              clave_secop as "claveSecop", sin_cufe as "sinCufe", estado_secop as "estadoSecop",
              pago_confirmado as "pagoConfirmado", monto_cop::text as "montoCop",
              valor_contrato_cop::text as "valorContratoCop", fecha_factura::text as "fechaFactura",
              fecha_firma::text as "fechaFirma", fecha_fin::text as "fechaFin",
              secuencia, verificacion, estado, creado_en::text as "creadoEn"
         from secop_facturas where workspace_id = $1
        order by contrato_id, secuencia, id`,
      [workspaceId],
    );
    return rows;
  });
}

export function listarPagosSecop(workspaceId: string) {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{
      secopPagoId: string;
      contratoId: string;
      asignacionId: string | null;
      clavePago: string;
      estadoSecop: string;
      montoCop: string;
      fechaReal: string | null;
      secuencia: number;
      estado: "registrado" | "en_revision";
      creadoEn: string;
    }>(
      `select id as "secopPagoId", contrato_id as "contratoId", asignacion_id as "asignacionId",
              clave_pago as "clavePago", estado_secop as "estadoSecop", monto_cop::text as "montoCop",
              fecha_real::text as "fechaReal", secuencia, estado, creado_en::text as "creadoEn"
         from secop_pagos where workspace_id = $1
        order by contrato_id, secuencia, id`,
      [workspaceId],
    );
    return rows;
  });
}
