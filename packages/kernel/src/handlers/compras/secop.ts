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
      secuencia,
    },
  ) => {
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
    } = await tx.query<{ facturado: string; duplicado: boolean }>(
      `select coalesce(sum(monto_cop), 0)::text as facturado,
              exists(
                select 1 from secop_facturas
                 where workspace_id = $1
                   and contrato_id = $2
                   and monto_cop > 0
                   and monto_cop = $3::bigint
                   and fecha_factura is not null
                   and fecha_factura = $4::date
              ) as duplicado
         from secop_facturas
        where workspace_id = $1 and contrato_id = $2`,
      [workspace.id, contratoId, montoCop, fechaFactura],
    );

    const alertas = evaluarFacturaSecop({
      claveSecop,
      contratoId,
      montoCop: monto,
      facturadoPrevioCop: BigInt(previa.facturado),
      valorContratoCop: valorContrato,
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
      nota: "Factura reportada en SECOP II sin CUFE ni número; identidad determinística.",
    };

    const {
      rows: [insertada],
    } = await tx.query<{ id: string }>(
      `insert into secop_facturas
         (workspace_id, contrato_id, asignacion_id, clave_secop, sin_cufe, estado_secop, pago_confirmado,
          monto_cop, valor_contrato_cop, fecha_factura, fecha_firma, fecha_fin, secuencia, verificacion, estado)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11::date, $12::date, $13, $14::jsonb, $15)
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
      secuencia,
    },
  ) => {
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
    } = await tx.query<{ facturado: string; tiene_positiva: boolean }>(
      `select coalesce(sum(monto_cop), 0)::text as facturado,
              exists(
                select 1 from secop_facturas
                 where workspace_id = $1 and contrato_id = $2 and monto_cop > 0
              ) as tiene_positiva
         from secop_facturas
        where workspace_id = $1 and contrato_id = $2`,
      [workspace.id, contratoId],
    );

    const {
      rows: [resumenPagos],
    } = await tx.query<{ pagado_activo: string }>(
      `select coalesce(sum(monto_cop) filter (where lower(estado_secop) <> 'rechazado'), 0)::text as pagado_activo
         from secop_pagos
        where workspace_id = $1 and contrato_id = $2`,
      [workspace.id, contratoId],
    );

    const alertas = evaluarPagoSecop({
      clavePago,
      contratoId,
      montoCop: copDesdeTexto(montoCop),
      estadoSecop,
      fechaReal,
      facturadoTotalCop: BigInt(resumenFacturas.facturado),
      pagadoPrevioActivoCop: BigInt(resumenPagos.pagado_activo),
      tieneFacturaPositiva: resumenFacturas.tiene_positiva,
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
