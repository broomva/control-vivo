import {
  bloqueoPorEstadoProveedor,
  bloqueoPorListaRestrictiva,
  pagableDeFactura,
  pagoGirar,
  recibidoRegistrar,
} from "@control-vivo/ontology";
import { registrarHandler } from "../../ejecutor";
import { bloquear, registrar } from "./resultado";

registrarHandler(recibidoRegistrar, async (ctx, entrada) => {
  const { tx, workspace, usuario } = ctx;
  const {
    asignacionId,
    cantidadEsperada,
    cantidadRecibida,
    receptor,
    canal,
    evidencia,
  } = entrada;
  const {
    rows: [asignacion],
  } = await tx.query<{
    en_lista_restrictiva: boolean | null;
    cantidad: string | null;
    solicitada_por: string;
    aprobada_por: string | null;
  }>(
    `select a.cantidad, a.solicitada_por, a.aprobada_por, p.en_lista_restrictiva
       from asignaciones a left join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
      where a.workspace_id = $1 and a.id = $2 and a.estado = 'contratada' for update of a`,
    [workspace.id, asignacionId],
  );
  if (!asignacion)
    return bloquear(
      "ASIGNACION_NO_CONTRATADA",
      "La asignación no está contratada.",
    );
  const lista = bloqueoPorListaRestrictiva(asignacion.en_lista_restrictiva);
  if (lista) return bloquear(lista.codigo, lista.mensaje, { asignacionId });
  if (
    usuario.id === asignacion.solicitada_por ||
    usuario.id === asignacion.aprobada_por
  )
    return bloquear(
      "SEGREGACION_DE_FUNCIONES",
      "Quien solicitó o aprobó la asignación no puede registrar el recibido.",
    );
  // La cantidad contratada, o en su defecto el primer recibido, fija el denominador.
  const {
    rows: [entrega],
  } = await tx.query<{
    coincide: boolean;
    excede: boolean;
    parcial: boolean;
    acumulada: string;
  }>(
    `select coalesce($5::numeric, max(cantidad_esperada), $3::numeric) = $3::numeric as coincide,
            coalesce(sum(cantidad_recibida),0) + $4::numeric > $3::numeric as excede,
            coalesce(sum(cantidad_recibida),0) + $4::numeric < $3::numeric as parcial,
            coalesce(sum(cantidad_recibida),0) + $4::numeric as acumulada
       from recibidos where workspace_id = $1 and asignacion_id = $2`,
    [
      workspace.id,
      asignacionId,
      cantidadEsperada,
      cantidadRecibida,
      asignacion.cantidad,
    ],
  );
  if (!entrega.coincide)
    return bloquear(
      "CANTIDAD_ESPERADA_NO_COINCIDE",
      "La cantidad esperada debe ser la misma para toda la asignación.",
    );
  if (entrega.excede)
    return bloquear(
      "RECIBIDO_SUPERA_ESPERADO",
      "La suma de las entregas supera la cantidad esperada.",
    );
  const {
    rows: [recibido],
  } = await tx.query<{ id: string }>(
    `insert into recibidos (workspace_id, asignacion_id, cantidad_esperada, cantidad_recibida, receptor, canal, evidencia)
     values ($1,$2,$3,$4,$5,$6,$7) returning id`,
    [
      workspace.id,
      asignacionId,
      cantidadEsperada,
      cantidadRecibida,
      receptor,
      canal,
      evidencia,
    ],
  );
  const datos = {
    recibidoId: recibido.id,
    asignacionId,
    cantidadAcumulada: entrega.acumulada,
    cantidadEsperada,
  };
  return registrar(
    datos,
    entrega.parcial
      ? [
          {
            nivel: "aviso",
            codigo: "ENTREGA_PARCIAL",
            mensaje:
              "La entrega es parcial. Se retiene la proporción pendiente.",
            datos,
          },
        ]
      : [],
  );
});

registrarHandler(
  pagoGirar,
  async ({ tx, workspace, usuario }, { facturaId }) => {
    const {
      rows: [factura],
    } = await tx.query<{
      monto_cop: string;
      asignado_cop: string;
      pagado_cop: string;
      contratada_cop: string;
      asignacion_id: string;
      rubro_id: string;
      solicitada_por: string;
      estado_asignacion: string;
      proveedor_id: string;
      estado_proveedor: string | null;
      en_lista_restrictiva: boolean | null;
    }>(
      `select f.monto_cop, f.asignacion_id, a.rubro_id, a.solicitada_por, a.estado as estado_asignacion,
              a.monto_cop as asignado_cop, a.pagado_cop, r.contratada_cop, a.proveedor_id, p.estado as estado_proveedor, p.en_lista_restrictiva
       from facturas f
       join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
       join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
       left join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
      where f.workspace_id = $1 and f.id = $2 and f.estado = 'registrada'
      for update of f, a, r`,
      [workspace.id, facturaId],
    );
    if (!factura)
      return bloquear(
        "FACTURA_NO_LIBERADA",
        "Solo se pueden pagar facturas registradas y sin revisión pendiente.",
      );
    if (factura.estado_asignacion !== "contratada")
      return bloquear(
        "ASIGNACION_NO_CONTRATADA",
        "La asignación no está contratada.",
      );
    const alerta = bloqueoPorEstadoProveedor(
      factura.estado_proveedor,
      factura.en_lista_restrictiva,
    );
    if (alerta)
      return bloquear(alerta.codigo, alerta.mensaje, {
        facturaId,
        asignacionId: factura.asignacion_id,
        proveedorId: factura.proveedor_id,
      });

    if (factura.solicitada_por === usuario.id)
      return bloquear(
        "SEGREGACION_DE_FUNCIONES",
        "Quien solicitó la asignación no puede girar el pago.",
      );

    // numeric(18,3) a milésimas enteras antes de multiplicar por pesos.
    const {
      rows: [saldo],
    } = await tx.query<{
      esperada: string | null;
      recibida: string;
      pagado: string;
    }>(
      `select (max(cantidad_esperada) * 1000)::bigint as esperada,
            (sum(cantidad_recibida) * 1000)::bigint as recibida,
            (select coalesce(sum(monto_cop),0) from pagos where workspace_id = $1 and factura_id = $3) as pagado
       from recibidos where workspace_id = $1 and asignacion_id = $2`,
      [workspace.id, factura.asignacion_id, facturaId],
    );
    if (!saldo.esperada)
      return bloquear(
        "SIN_RECIBIDO",
        "Falta la constancia de recibido de la asignación.",
      );
    const monto = BigInt(factura.monto_cop);
    const acumulado = pagableDeFactura(
      monto,
      BigInt(saldo.recibida),
      BigInt(saldo.esperada),
    );
    const giro = acumulado - BigInt(saldo.pagado);
    const retenido = monto - acumulado;
    if (giro <= 0n)
      return bloquear(
        "SIN_SALDO_PAGABLE",
        "No hay un nuevo saldo por pagar con las entregas registradas.",
      );
    if (retenido < 0n)
      return bloquear(
        "RECIBIDO_SUPERA_ESPERADO",
        "La suma de las entregas supera la cantidad esperada.",
      );

    const montoCop = giro.toString();
    const disponible =
      BigInt(factura.asignado_cop) - BigInt(factura.pagado_cop);
    if (giro > disponible)
      return bloquear(
        "PAGO_SUPERA_ASIGNADO",
        "El giro supera el saldo pendiente de la asignación.",
        { facturaId, montoCop, disponibleCop: disponible.toString() },
      );
    if (giro > BigInt(factura.contratada_cop))
      return bloquear(
        "PAGO_SUPERA_CONTRATADO",
        "El giro supera el saldo contratado del rubro.",
        { facturaId, montoCop, disponibleCop: factura.contratada_cop },
      );
    const retenidoCop = retenido.toString();
    const {
      rows: [pago],
    } = await tx.query<{ id: string }>(
      `insert into pagos (workspace_id, factura_id, asignacion_id, monto_cop, retenido_cop)
     values ($1,$2,$3,$4,$5) returning id`,
      [workspace.id, facturaId, factura.asignacion_id, montoCop, retenidoCop],
    );
    await tx.query(
      `update asignaciones set pagado_cop = pagado_cop + $3,
            estado = case when pagado_cop + $3 = monto_cop then 'pagada' else estado end
      where workspace_id = $1 and id = $2`,
      [workspace.id, factura.asignacion_id, montoCop],
    );
    await tx.query(
      `update rubros set contratada_cop = contratada_cop - $3, pagada_cop = pagada_cop + $3
      where workspace_id = $1 and id = $2`,
      [workspace.id, factura.rubro_id, montoCop],
    );
    if (retenido === 0n) {
      await tx.query(
        "update facturas set estado = 'pagada' where workspace_id = $1 and id = $2",
        [workspace.id, facturaId],
      );
    }
    return registrar({
      pagoId: pago.id,
      facturaId,
      asignacionId: factura.asignacion_id,
      montoCop,
      retenidoCop,
    });
  },
);
