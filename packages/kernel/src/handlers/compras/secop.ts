import {
  copDesdeTexto,
  evaluarFacturaSecop,
  evaluarPagoSecop,
  facturaSecop,
  pagoSecop,
} from "@control-vivo/ontology";
import { registrarHandler } from "../../ejecutor";
import { bloquear } from "./resultado";

registrarHandler(
  facturaSecop,
  async (
    { tx, workspace },
    {
      contratoId,
      asignacionId = null,
      claveSecop,
      sinCufe,
      estadoSecop,
      pagoConfirmado,
      montoCop,
      valorContratoCop,
      fechaFactura,
      fechaInicioContrato,
      fechaFinContrato = null,
      claseNumero = null,
      facturadoClasesDistintasContratoCop = null,
      secuencia,
    },
  ) => {
    if (asignacionId) {
      const asignacion = await tx.query<{ id: string }>(
        "select id from asignaciones where workspace_id = $1 and id = $2",
        [workspace.id, asignacionId],
      );
      if (asignacion.rows.length === 0) {
        return bloquear(
          "ASIGNACION_NO_VIGENTE",
          "La asignación indicada no pertenece a este espacio.",
          { contratoId, asignacionId },
        );
      }
    }

    const existe = await tx.query<{ id: string }>(
      "select id from secop_facturas where workspace_id = $1 and clave_secop = $2",
      [workspace.id, claveSecop],
    );
    if (existe.rows.length > 0) {
      return bloquear(
        "FACTURA_DUPLICADA",
        `La factura de SECOP II sin CUFE (${claveSecop}) ya fue registrada en este espacio.`,
        {
          origen: "secop_sin_cufe",
          sinCufe: true,
          claveSecop,
          contratoId,
        },
      );
    }

    const monto = copDesdeTexto(montoCop);
    const valorContrato = copDesdeTexto(valorContratoCop);

    const {
      rows: [previa],
    } = await tx.query<{
      facturado_clases: string;
      facturado_otras_clases: string;
      clase_max_previo: string | null;
      clase_ya_registrada: boolean;
      duplicado: boolean;
    }>(
      `select coalesce((
                select sum(max_monto) from (
                  select max(monto_cop) as max_monto
                    from secop_facturas
                   where workspace_id = $1
                     and contrato_id = $2
                     and clase_numero is not null
                   group by clase_numero
                ) t
              ), 0)::text as facturado_clases,
              coalesce((
                select sum(max_monto) from (
                  select max(monto_cop) as max_monto
                    from secop_facturas
                   where workspace_id = $1
                     and contrato_id = $2
                     and clase_numero is not null
                     and ($5::int is null or clase_numero <> $5::int)
                   group by clase_numero
                ) t2
              ), 0)::text as facturado_otras_clases,
              (
                select max(monto_cop)::text
                  from secop_facturas
                 where workspace_id = $1
                   and contrato_id = $2
                   and $5::int is not null
                   and clase_numero = $5::int
              ) as clase_max_previo,
              exists(
                select 1 from secop_facturas
                 where workspace_id = $1
                   and contrato_id = $2
                   and $5::int is not null
                   and clase_numero = $5::int
              ) as clase_ya_registrada,
              exists(
                select 1 from secop_facturas
                 where workspace_id = $1
                   and contrato_id = $2
                   and monto_cop > 0
                   and monto_cop = $3::bigint
                   and fecha_factura is not null
                   and fecha_factura = $4::date
              ) as duplicado`,
      [workspace.id, contratoId, montoCop, fechaFactura, claseNumero],
    );

    const alertas = evaluarFacturaSecop({
      claveSecop,
      contratoId,
      montoCop: monto,
      facturadoClasesPrevioCop: BigInt(previa.facturado_clases),
      valorContratoCop: valorContrato,
      claseNumero,
      claseYaRegistrada: previa.clase_ya_registrada,
      facturadoOtrasClasesCop: BigInt(previa.facturado_otras_clases),
      claseMaxPrevioCop:
        previa.clase_max_previo !== null
          ? BigInt(previa.clase_max_previo)
          : null,
      facturadoClasesDistintasContratoCop:
        facturadoClasesDistintasContratoCop !== null
          ? copDesdeTexto(facturadoClasesDistintasContratoCop)
          : null,
      fechaFactura,
      fechaInicioContrato,
      fechaFinContrato,
      duplicadoMismaFechaMonto: previa.duplicado,
    });

    const estado = alertas.length > 0 ? "en_revision" : "registrada";
    const verificacion = {
      origen: "secop_ii",
      sinCufe,
      claveSecop,
      estadoSecop,
      pagoConfirmado,
      claseNumero,
      facturadoClasesDistintasContratoCop,
      nota: "Factura reportada en SECOP II sin CUFE ni número; identidad determinística.",
    };

    const {
      rows: [insertada],
    } = await tx.query<{ id: string }>(
      `insert into secop_facturas
         (workspace_id, contrato_id, asignacion_id, clave_secop, sin_cufe, estado_secop, pago_confirmado,
          monto_cop, valor_contrato_cop, fecha_factura, fecha_firma, fecha_fin, clase_numero, secuencia, verificacion, estado)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11::date, $12::date, $13, $14, $15::jsonb, $16)
       returning id`,
      [
        workspace.id,
        contratoId,
        asignacionId,
        claveSecop,
        sinCufe,
        estadoSecop,
        pagoConfirmado,
        montoCop,
        valorContratoCop,
        fechaFactura,
        fechaInicioContrato,
        fechaFinContrato,
        claseNumero,
        secuencia,
        JSON.stringify(verificacion),
        estado,
      ],
    );

    return {
      decision: alertas.length > 0 ? "revision" : "permitido",
      alertas,
      datos: {
        secopFacturaId: insertada.id,
        contratoId,
        asignacionId,
        claveSecop,
        sinCufe: true,
        estado,
        montoCop,
      },
    };
  },
);

registrarHandler(
  pagoSecop,
  async (
    { tx, workspace },
    {
      contratoId,
      asignacionId = null,
      clavePago,
      estadoSecop,
      montoCop,
      fechaReal,
      fechaMinimaFacturaContrato = null,
      facturadoClasesDistintasContratoCop = null,
      secuencia,
    },
  ) => {
    if (asignacionId) {
      const asignacion = await tx.query<{ id: string }>(
        "select id from asignaciones where workspace_id = $1 and id = $2",
        [workspace.id, asignacionId],
      );
      if (asignacion.rows.length === 0) {
        return bloquear(
          "ASIGNACION_NO_VIGENTE",
          "La asignación indicada no pertenece a este espacio.",
          { contratoId, asignacionId },
        );
      }
    }

    const existe = await tx.query<{ id: string }>(
      "select id from secop_pagos where workspace_id = $1 and clave_pago = $2",
      [workspace.id, clavePago],
    );
    if (existe.rows.length > 0) {
      return bloquear(
        "PAGO_DUPLICADO",
        `El pago de SECOP II (${clavePago}) ya fue registrado en este espacio.`,
        {
          origen: "secop_sin_cufe",
          sinCufe: true,
          clavePago,
          contratoId,
        },
      );
    }

    const {
      rows: [resumenFacturas],
    } = await tx.query<{
      tiene_positiva: boolean;
      todas_con_fecha: boolean;
      facturado_hasta_fecha: string;
      tiene_hasta_fecha: boolean;
      facturado_total: string;
      facturado_clases_contrato: string | null;
    }>(
      `select exists(
                select 1 from secop_facturas
                 where workspace_id = $1 and contrato_id = $2 and monto_cop > 0
              ) as tiene_positiva,
              not exists(
                select 1 from secop_facturas
                 where workspace_id = $1 and contrato_id = $2 and monto_cop > 0 and fecha_factura is null
              ) as todas_con_fecha,
              (
                coalesce((
                  select sum(max_m) from (
                    select max(monto_cop) as max_m
                      from secop_facturas
                     where workspace_id = $1 and contrato_id = $2
                       and monto_cop > 0 and clase_numero is not null
                       and $3::date is not null and fecha_factura is not null and fecha_factura <= $3::date
                     group by clase_numero
                  ) t1
                ), 0) +
                coalesce((
                  select sum(monto_cop) from secop_facturas
                   where workspace_id = $1 and contrato_id = $2
                     and monto_cop > 0 and clase_numero is null
                     and $3::date is not null and fecha_factura is not null and fecha_factura <= $3::date
                ), 0)
              )::text as facturado_hasta_fecha,
              exists(
                select 1 from secop_facturas
                 where workspace_id = $1 and contrato_id = $2
                   and monto_cop > 0 and $3::date is not null
                   and fecha_factura is not null and fecha_factura <= $3::date
              ) as tiene_hasta_fecha,
              (
                coalesce((
                  select sum(max_m) from (
                    select max(monto_cop) as max_m
                      from secop_facturas
                     where workspace_id = $1 and contrato_id = $2
                       and monto_cop > 0 and clase_numero is not null
                     group by clase_numero
                  ) t2
                ), 0) +
                coalesce((
                  select sum(monto_cop) from secop_facturas
                   where workspace_id = $1 and contrato_id = $2
                     and monto_cop > 0 and clase_numero is null
                ), 0)
              )::text as facturado_total,
              (
                select max((verificacion->>'facturadoClasesDistintasContratoCop')::bigint)
                  from secop_facturas
                 where workspace_id = $1 and contrato_id = $2
                   and verificacion ? 'facturadoClasesDistintasContratoCop'
                   and nullif(verificacion->>'facturadoClasesDistintasContratoCop', '') is not null
                   and (verificacion->>'facturadoClasesDistintasContratoCop')::bigint > 0
              )::text as facturado_clases_contrato`,
      [workspace.id, contratoId, fechaReal],
    );

    const {
      rows: [resumenPagos],
    } = await tx.query<{
      pagado_total: string;
      pagado_hasta_fecha: string;
    }>(
      `select coalesce(sum(monto_cop) filter (where lower(estado_secop) = 'pagado' and fecha_real is not null), 0)::text as pagado_total,
              coalesce(sum(monto_cop) filter (where lower(estado_secop) = 'pagado' and fecha_real is not null and $3::date is not null and fecha_real <= $3::date), 0)::text as pagado_hasta_fecha
         from secop_pagos
        where workspace_id = $1 and contrato_id = $2`,
      [workspace.id, contratoId, fechaReal],
    );

    const alertas = evaluarPagoSecop({
      clavePago,
      contratoId,
      montoCop: copDesdeTexto(montoCop),
      estadoSecop,
      fechaReal,
      tieneFacturaPositiva: resumenFacturas.tiene_positiva,
      todasFacturasConFecha: resumenFacturas.todas_con_fecha,
      fechaMinimaFacturaContrato,
      facturadoHastaFechaCop: BigInt(resumenFacturas.facturado_hasta_fecha),
      tieneFacturaHastaFecha: resumenFacturas.tiene_hasta_fecha,
      facturadoTotalContratoCop: BigInt(resumenFacturas.facturado_total),
      facturadoClasesDistintasContratoCop:
        facturadoClasesDistintasContratoCop !== null
          ? copDesdeTexto(facturadoClasesDistintasContratoCop)
          : resumenFacturas.facturado_clases_contrato !== null
            ? BigInt(resumenFacturas.facturado_clases_contrato)
            : null,
      pagadoPrevioHastaFechaCop: BigInt(resumenPagos.pagado_hasta_fecha),
      pagadoPrevioTotalCop: BigInt(resumenPagos.pagado_total),
    });

    const estado = alertas.length > 0 ? "en_revision" : "registrado";
    const {
      rows: [insertado],
    } = await tx.query<{ id: string }>(
      `insert into secop_pagos
         (workspace_id, contrato_id, asignacion_id, clave_pago, estado_secop, monto_cop, fecha_real, secuencia, estado)
       values ($1, $2, $3, $4, $5, $6, $7::date, $8, $9)
       returning id`,
      [
        workspace.id,
        contratoId,
        asignacionId,
        clavePago,
        estadoSecop,
        montoCop,
        fechaReal,
        secuencia,
        estado,
      ],
    );

    return {
      decision: alertas.length > 0 ? "revision" : "permitido",
      alertas,
      datos: {
        secopPagoId: insertado.id,
        contratoId,
        asignacionId,
        clavePago,
        estado,
        montoCop,
      },
    };
  },
);
