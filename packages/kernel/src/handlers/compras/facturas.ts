import {
  type Alerta,
  alertaActividadProveedor,
  bloqueoPorEstadoProveedor,
  cufeValido,
  facturaParecida,
  facturaRegistrar,
  facturaResolver,
} from "@control-vivo/ontology";
import { registrarHandler } from "../../ejecutor";
import { alertaNoDisponible, bloquear, registrar } from "./resultado";

function duplicada() {
  return bloquear(
    "FACTURA_DUPLICADA",
    "Ya existe una factura con este emisor, número y tipo o con el mismo CUFE.",
  );
}

registrarHandler(
  facturaRegistrar,
  async ({ tx, workspace, verificar }, entrada) => {
    const { asignacionId, nitEmisor, numero, tipo, cufe, montoCop, fecha } =
      entrada;
    const {
      rows: [asignacion],
    } = await tx.query<{
      nit: string;
      juridica: boolean;
      actividad_ciiu: string;
      estado_proveedor: string;
      en_lista_restrictiva: boolean;
      proveedor_id: string;
      codigo: string;
      monto_cop: string;
    }>(
      `select p.nit, p.verificacion->>'tipoPersona' = 'juridica' as juridica, p.actividad_ciiu, r.codigo, a.monto_cop,
              p.estado as estado_proveedor, p.en_lista_restrictiva, p.id as proveedor_id
       from asignaciones a
       join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
       join rubros r on r.id = a.rubro_id and r.workspace_id = a.workspace_id
      where a.workspace_id = $1 and a.id = $2 and a.estado = 'contratada'
      for update of a`,
      [workspace.id, asignacionId],
    );
    if (!asignacion)
      return bloquear(
        "ASIGNACION_NO_CONTRATADA",
        "La asignación no está contratada.",
      );
    const bloqueoProveedor = bloqueoPorEstadoProveedor(
      asignacion.estado_proveedor,
      asignacion.en_lista_restrictiva,
    );
    if (bloqueoProveedor?.codigo === "PROVEEDOR_LISTA_RESTRICTIVA")
      return bloquear(bloqueoProveedor.codigo, bloqueoProveedor.mensaje, {
        asignacionId,
        proveedorId: asignacion.proveedor_id,
      });
    if (asignacion.nit !== nitEmisor)
      return bloquear(
        "EMISOR_NO_COINCIDE",
        "El NIT del emisor no corresponde al proveedor contratado.",
      );
    if (!cufeValido(cufe))
      return bloquear(
        "CUFE_INVALIDO",
        "El CUFE debe tener 96 caracteres hexadecimales.",
      );

    // Nueva instantánea después de obtener el bloqueo de la asignación.
    const {
      rows: [previa],
    } = await tx.query<{ duplicada: boolean; facturado: string }>(
      `select exists (
       select 1 from facturas where workspace_id = $1
         and ((nit_emisor = $2 and numero_normalizado = $3
               and tipo_factura_normalizado(tipo) = $4) or lower(cufe) = lower($5))
     ) as duplicada, coalesce(sum(monto_cop),0) as facturado
       from facturas where workspace_id = $1 and asignacion_id = $6 and estado <> 'rechazada'`,
      [workspace.id, nitEmisor, numero, tipo, cufe, asignacionId],
    );
    if (previa.duplicada) return duplicada();

    const facturado = BigInt(previa.facturado) + BigInt(montoCop);
    const diferencia = facturado - BigInt(asignacion.monto_cop);
    if (diferencia > 0n)
      return bloquear(
        "FACTURADO_SUPERA_ASIGNADO",
        "El total facturado supera el monto de la asignación.",
        {
          asignacionId,
          facturadoCop: facturado.toString(),
          asignadoCop: asignacion.monto_cop,
          diferenciaCop: diferencia.toString(),
        },
      );

    // Basta comparar la factura más cercana en fecha del mismo emisor e importe.
    const {
      rows: [cercana],
    } = await tx.query<{
      id: string;
      nitEmisor: string;
      numero: string;
      montoCop: string;
      fecha: string;
    }>(
      `select id, nit_emisor as "nitEmisor", numero, monto_cop as "montoCop", fecha::text
       from facturas where workspace_id = $1 and nit_emisor = $2 and monto_cop = $3
        and estado <> 'rechazada' and numero_normalizado <> $4
      order by abs(fecha - $5::date), id limit 1`,
      [workspace.id, nitEmisor, montoCop, numero, fecha],
    );
    const alertas: Alerta[] = [];
    const dian = await verificar({
      fuente: "dian",
      nit: nitEmisor,
      cufe,
      personaJuridica: asignacion.juridica === true,
    });
    const verificacionDian = dian.datos.formatoDian ?? {
      simulada: false,
      valida:
        dian.estado === "encontrado" &&
        dian.datos.emisorCoincide === true &&
        BigInt(dian.datos.totalCop ?? "-1") === BigInt(montoCop),
      estado: dian.estado,
      verificadoEn: dian.solicitadoEn,
      hash: dian.hash,
    };
    if (dian.estado === "encontrado" && !verificacionDian.valida)
      return bloquear(
        "FACTURA_NO_COINCIDE_DIAN",
        "El emisor o el monto de la factura no coincide con la DIAN.",
        { verificacionDian },
      );
    if (dian.estado === "no_encontrado")
      alertas.push({
        nivel: "revision",
        codigo: "FACTURA_NO_ENCONTRADA_DIAN",
        mensaje: "El CUFE no figura en la DIAN.",
      });
    if (dian.estado === "no_disponible")
      alertas.push(alertaNoDisponible("DIAN"));
    if (cercana && facturaParecida(entrada, cercana)) {
      alertas.push({
        nivel: "revision",
        codigo: "FACTURA_PARECIDA",
        mensaje:
          "Hay otra factura del mismo emisor por igual valor con hasta siete días de diferencia.",
        datos: { facturaPreviaId: cercana.id },
      });
    }
    const actividad = alertaActividadProveedor(
      asignacion.actividad_ciiu,
      asignacion.codigo,
    );
    if (actividad) alertas.push(actividad);
    if (bloqueoProveedor) {
      alertas.push({
        nivel: "revision",
        codigo: bloqueoProveedor.codigo,
        mensaje:
          asignacion.estado_proveedor === "nuevo_en_revision"
            ? "La factura queda en revisión porque el proveedor sigue en revisión."
            : `La factura queda en revisión por el estado del proveedor: ${asignacion.estado_proveedor}.`,
        datos: {
          proveedorId: asignacion.proveedor_id,
          estadoProveedor: asignacion.estado_proveedor,
        },
      });
    }
    const estado = alertas.length ? "en_revision" : "registrada";
    // ON CONFLICT cubre ambas claves únicas sin abortar la transacción.
    const {
      rows: [factura],
    } = await tx.query<{ id: string }>(
      `insert into facturas (workspace_id, asignacion_id, nit_emisor, numero, tipo, cufe, monto_cop, fecha, verificacion_dian, estado)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning id`,
      [
        workspace.id,
        asignacionId,
        nitEmisor,
        numero,
        tipo,
        cufe,
        montoCop,
        fecha,
        verificacionDian,
        estado,
      ],
    );
    if (!factura) return duplicada();
    for (const alerta of alertas)
      alerta.datos = { ...alerta.datos, facturaId: factura.id };
    return registrar(
      { facturaId: factura.id, estado, verificacionDian },
      alertas,
    );
  },
);

registrarHandler(
  facturaResolver,
  async ({ tx, workspace }, { facturaId, decision, motivo }) => {
    const {
      rows: [factura],
    } = await tx.query<{
      proveedor_id: string | null;
      estado_proveedor: string | null;
      en_lista_restrictiva: boolean | null;
    }>(
      `select a.proveedor_id, p.estado as estado_proveedor, p.en_lista_restrictiva from facturas f
         left join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
         left join proveedores p on p.id = a.proveedor_id and p.workspace_id = a.workspace_id
        where f.workspace_id = $1 and f.id = $2 and f.estado = 'en_revision' for update of f`,
      [workspace.id, facturaId],
    );
    if (!factura)
      return bloquear(
        "FACTURA_NO_EN_REVISION",
        "La factura no está pendiente de revisión.",
      );
    if (decision === "liberar") {
      const alerta = bloqueoPorEstadoProveedor(
        factura.estado_proveedor,
        factura.en_lista_restrictiva,
      );
      if (alerta)
        return bloquear(alerta.codigo, alerta.mensaje, {
          facturaId,
          proveedorId: factura.proveedor_id,
        });
    }
    const estado = decision === "liberar" ? "registrada" : "rechazada";
    await tx.query(
      "update facturas set estado=$3 where workspace_id=$1 and id=$2",
      [workspace.id, facturaId, estado],
    );
    return registrar({ facturaId, estado, motivo });
  },
);
