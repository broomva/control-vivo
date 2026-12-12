import {
  HALLAZGOS_PROVEEDOR,
  proveedorInscribir,
  proveedorResolver,
  verificarProveedorSimulado,
} from "@control-vivo/ontology";
import { registrarHandler } from "../../ejecutor";
import { bloquear, registrar } from "./resultado";

registrarHandler(proveedorInscribir, async ({ tx, workspace }, entrada) => {
  const {
    rows: [fechas],
  } = await tx.query<{ creacion: string; hoy: string }>(
    `select (creado_en at time zone 'America/Bogota')::date::text as creacion,
            (now() at time zone 'America/Bogota')::date::text as hoy
       from workspaces where id = $1`,
    [workspace.id],
  );
  const resultado = verificarProveedorSimulado(
    { ...entrada, fechaCreacionWorkspace: fechas.creacion },
    fechas.hoy,
  );
  const verificacion = {
    ...resultado,
    montoMaximoCop: resultado.montoMaximoCop.toString(),
    representanteLegal: entrada.representanteLegal,
    beneficiariosFinales: entrada.beneficiariosFinales,
    contratosPrevios: entrada.contratosPrevios,
  };
  if (resultado.estado === "rechazado") {
    const codigo = resultado.enListaRestrictiva
      ? "PROVEEDOR_LISTA_RESTRICTIVA"
      : "NIT_INVALIDO";
    return bloquear(codigo, HALLAZGOS_PROVEEDOR[codigo], {
      simulada: true,
      enListaRestrictiva: resultado.enListaRestrictiva,
    });
  }
  const {
    rows: [proveedor],
  } = await tx.query<{ id: string }>(
    `insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu,
                              estado, monto_maximo_cop, verificacion)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (workspace_id,nit) do nothing returning id`,
    [
      workspace.id,
      entrada.nit,
      entrada.razonSocial,
      entrada.fechaConstitucion,
      entrada.actividadCiiu,
      resultado.estado,
      verificacion.montoMaximoCop,
      verificacion,
    ],
  );
  if (!proveedor)
    return bloquear(
      "PROVEEDOR_DUPLICADO",
      "Ya hay un proveedor inscrito con este NIT.",
    );
  return registrar(
    {
      proveedorId: proveedor.id,
      estado: resultado.estado,
      montoMaximoCop: verificacion.montoMaximoCop,
      verificacion,
    },
    resultado.hallazgos.map((codigo) => ({
      nivel: "revision",
      codigo,
      mensaje: HALLAZGOS_PROVEEDOR[codigo],
      datos: { proveedorId: proveedor.id, simulada: true },
    })),
  );
});

registrarHandler(
  proveedorResolver,
  async ({ tx, workspace }, { proveedorId, decision, motivo }) => {
    const estado = decision === "precalificar" ? "precalificado" : "rechazado";
    const cambio = await tx.query(
      `update proveedores set estado = $3
      where workspace_id = $1 and id = $2 and estado = 'nuevo_en_revision'`,
      [workspace.id, proveedorId, estado],
    );
    if (!cambio.rowCount)
      return bloquear(
        "PROVEEDOR_NO_EN_REVISION",
        "El proveedor no está pendiente de revisión.",
      );
    return registrar({ proveedorId, estado, motivo });
  },
);
