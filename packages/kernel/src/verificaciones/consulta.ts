import type { Tx } from "../db";
import {
  type Consulta,
  noDisponible,
  type ResultadoExterno,
  type VerificadorExterno,
} from "./puerto";

export interface Comprobante extends ResultadoExterno {
  origen: VerificadorExterno["origen"];
  fuente: Consulta["fuente"];
  solicitadoEn: string;
  cache: boolean;
}

/** El ejecutor mantiene el bloqueo del workspace hasta guardar la evidencia. */
export function prepararConsulta(
  tx: Tx,
  workspaceId: string,
  puerto: VerificadorExterno,
  permiteRed: boolean,
) {
  let nueva: { consulta: Consulta; recibo: Comprobante } | undefined;
  let evidencia: Comprobante | undefined;
  return {
    async consultar(consulta: Consulta): Promise<Comprobante> {
      const { nit, fuente, cufe = "" } = consulta;
      const { origen } = puerto;
      const solicitadoEn = new Date().toISOString();
      if (origen === "croma" && consulta.personaJuridica) {
        const {
          rows: [previa],
        } = await tx.query<Comprobante>(
          `select fuente, origen, estado, datos, hash_respuesta as hash, solicitado_en as "solicitadoEn", true as cache
           from verificaciones_externas where workspace_id=$1 and nit=$2 and fuente=$3 and cufe=$4 and origen=$5
             and estado <> 'no_disponible' and solicitado_en > clock_timestamp() - interval '24 hours' order by solicitado_en desc limit 1`,
          [workspaceId, nit, fuente, cufe, origen],
        );
        if (previa) {
          evidencia = {
            ...previa,
            solicitadoEn: new Date(previa.solicitadoEn).toISOString(),
          };
          return evidencia;
        }
      }
      const permitido =
        origen === "simulado" || (permiteRed && consulta.personaJuridica);
      const resultado = permitido
        ? await puerto.consultar(consulta)
        : noDisponible(
            null,
            consulta.personaJuridica
              ? "CONSULTA_NO_AUTORIZADA"
              : "TIPO_PERSONA_NO_ADMITIDO",
          );
      evidencia = { ...resultado, fuente, origen, solicitadoEn, cache: false };
      if (permitido) nueva = { consulta, recibo: evidencia };
      return evidencia;
    },
    get evidencia() {
      return evidencia;
    },
    async guardar() {
      if (!nueva) return;
      const { consulta, recibo } = nueva;
      await tx.query(
        `insert into verificaciones_externas (workspace_id,nit,fuente,cufe,solicitado_en,origen,estado,datos,hash_respuesta)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          workspaceId,
          consulta.nit,
          consulta.fuente,
          consulta.cufe ?? "",
          recibo.solicitadoEn,
          recibo.origen,
          recibo.estado,
          recibo.datos,
          recibo.hash,
        ],
      );
    },
  };
}
