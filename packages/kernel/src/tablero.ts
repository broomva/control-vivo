import {
  estadoCupo,
  type Perfil,
  type Tablero,
  type TableroRubro,
} from "@control-vivo/ontology";
import { conInstantanea, type Tx } from "./db";
import { totalesFacturados } from "./lecturas/facturado";

/** El cuadre por rubro, recalculado desde el total vigente en cada lectura. */
export async function leerTablero(
  workspaceId: string,
): Promise<Tablero | undefined> {
  // Una sola instantánea: el cuadre por rubro y lo facturado son del mismo momento.
  return conInstantanea((tx) => leerTableroEn(tx, workspaceId));
}

/** El tablero dentro de la transacción (e instantánea) de quien llama. */
export async function leerTableroEn(
  tx: Tx,
  workspaceId: string,
): Promise<Tablero | undefined> {
  {
    const ws = await tx.query<{
      id: string;
      nombre: string;
      perfil: Perfil;
      total_comprometido_cop: string;
    }>(
      "select id, nombre, perfil, total_comprometido_cop from workspaces where id = $1",
      [workspaceId],
    );
    const workspace = ws.rows[0];
    if (!workspace) {
      return undefined;
    }
    const total = BigInt(workspace.total_comprometido_cop);
    const filas = await tx.query<{
      id: string;
      codigo: string;
      nombre: string;
      frente: string;
      es_reserva: boolean;
      tope_bps: number;
      apartada_cop: string;
      contratada_cop: string;
      pagada_cop: string;
    }>(
      `select id, codigo, nombre, frente, es_reserva, tope_bps,
              apartada_cop, contratada_cop, pagada_cop
         from rubros where workspace_id = $1 order by es_reserva, urgencia, codigo`,
      [workspaceId],
    );
    const rubros: TableroRubro[] = filas.rows.map((fila) => {
      const estado = estadoCupo(total, {
        topeBps: fila.tope_bps,
        apartadaCop: BigInt(fila.apartada_cop),
        contratadaCop: BigInt(fila.contratada_cop),
        pagadaCop: BigInt(fila.pagada_cop),
      });
      return {
        rubroId: fila.id,
        codigo: fila.codigo,
        nombre: fila.nombre,
        frente: fila.frente,
        esReserva: fila.es_reserva,
        topeBps: fila.tope_bps,
        topeCop: estado.topeCop.toString(),
        apartadaCop: fila.apartada_cop,
        contratadaCop: fila.contratada_cop,
        pagadaCop: fila.pagada_cop,
        disponibleCop: estado.disponibleCop.toString(),
        sinRespaldoCop: estado.sinRespaldoCop.toString(),
        congelado: estado.congelado,
      };
    });
    const facturado = await totalesFacturados(tx, workspaceId);
    const alertas = await tx.query<{ total: string }>(
      "select count(*)::text as total from alertas where workspace_id = $1 and estado = 'abierta'",
      [workspaceId],
    );
    return {
      workspaceId: workspace.id,
      nombre: workspace.nombre,
      perfil: workspace.perfil,
      totalComprometidoCop: total.toString(),
      rubros,
      facturadoCop: facturado.facturadoCop.toString(),
      facturadoEnRevisionCop: facturado.enRevisionCop.toString(),
      alertasAbiertas: Number(alertas.rows[0].total),
      actualizadoEn: new Date().toISOString(),
    };
  }
}
