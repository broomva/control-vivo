import { agenteVerificar } from "@control-vivo/ontology";
import { registrarHandler } from "../ejecutor";
import {
  proveedoresVerificables,
  publicarComprobante,
} from "../verificaciones/agente";
import { bloquear, registrar } from "./compras/resultado";

registrarHandler(
  agenteVerificar,
  async ({ tx, workspace, verificar }, { proveedorId, fuente }) => {
    const [p] = await proveedoresVerificables(tx, workspace.id, proveedorId);
    if (!p)
      return bloquear(
        "PROVEEDOR_NO_HABILITADO",
        "Se requiere una persona jurídica inscrita en el espacio.",
      );
    let cufe: string | undefined;
    if (fuente === "dian") {
      const { rows } = await tx.query<{ cufe: string }>(
        `
      select lower(f.cufe) as cufe from facturas f
      join asignaciones a on a.workspace_id=f.workspace_id and a.id=f.asignacion_id
      where f.workspace_id=$1 and a.proveedor_id=$2 and f.nit_emisor=$3 and f.cufe ~ '^[a-fA-F0-9]{96}$'
      order by f.creado_en desc,f.id limit 1`,
        [workspace.id, p.id, p.nit],
      );
      cufe = rows[0]?.cufe;
      if (!cufe)
        return bloquear(
          "VERIFICACION_NO_DISPONIBLE",
          "No hay una factura con CUFE verificable para el proveedor.",
        );
    }
    const recibo = await verificar({
      fuente,
      nit: p.nit,
      personaJuridica: true,
      cufe,
    });
    return registrar({
      proveedorId: p.id,
      comprobante: publicarComprobante(recibo),
    });
  },
);
