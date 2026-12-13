import type { EstadoMensajeAgente } from "@control-vivo/ontology";
import { conLectura } from "../db";

export type RolMensajeAgente =
  | "publico"
  | "coordinador"
  | "ordenador"
  | "aprobador"
  | "receptor"
  | "auditor";

export interface MensajeAgenteAdmitido {
  id: string;
  workspaceId: string;
  canal: "whatsapp";
  idProveedor: string;
  destinatarioHash: string;
  /** Valor exacto persistido en `agente_mensajes.rol`, sin mapear ni sustituir. */
  rol: string;
  estado: EstadoMensajeAgente;
  reclamadoPor: string | null;
  vigenteHasta: Date | null;
  admiteCorreccion: boolean;
}

/**
 * Lee una fila admitida de `agente_mensajes` para la ruta `POST /api/agente/envio`.
 * El rol y el destinatario salen exclusivamente de esta fila persistida tal como
 * están almacenados, nunca del cuerpo de la solicitud HTTP.
 */
export async function leerMensajeAgenteParaEnvio(
  workspaceId: string,
  canal: "whatsapp",
  idProveedor: string,
): Promise<MensajeAgenteAdmitido | null> {
  return conLectura(async (tx) => {
    const res = await tx.query<{
      id: string;
      workspace_id: string;
      canal: "whatsapp";
      id_proveedor: string;
      destinatario_hash: string;
      rol: string;
      estado: EstadoMensajeAgente;
      reclamado_por: string | null;
      vigente_hasta: Date | null;
      admite_correccion: boolean;
    }>(
      `select id,
              workspace_id,
              canal,
              id_proveedor,
              destinatario_hash,
              rol,
              estado,
              reclamado_por,
              case when arrendamiento_hasta is not null and marca_proveedor_en is not null
                   then least(arrendamiento_hasta, marca_proveedor_en + interval '24 hours') end as vigente_hasta,
              (uso_modelo and intentos = 1) as admite_correccion
         from agente_mensajes
        where workspace_id = $1
          and canal = $2
          and id_proveedor = $3
        limit 1`,
      [workspaceId, canal, idProveedor],
    );
    const fila = res.rows[0];
    if (!fila) {
      return null;
    }
    return {
      id: fila.id,
      workspaceId: fila.workspace_id,
      canal: fila.canal,
      idProveedor: fila.id_proveedor,
      destinatarioHash: fila.destinatario_hash,
      rol: fila.rol,
      estado: fila.estado,
      reclamadoPor: fila.reclamado_por,
      vigenteHasta: fila.vigente_hasta,
      admiteCorreccion: fila.admite_correccion,
    };
  });
}
