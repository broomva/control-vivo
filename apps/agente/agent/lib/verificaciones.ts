import { randomUUID } from "node:crypto";
import { agenteVerificar } from "@control-vivo/ontology";
import type { z } from "zod";
import { invocarAccion, type OpcionesHttp } from "./cliente";

export type ConsultaProveedor = z.infer<typeof agenteVerificar.entrada>;
export interface ReciboProveedor {
  fuente: ConsultaProveedor["fuente"];
  origen: "croma" | "simulado";
  estado: "encontrado" | "no_encontrado" | "no_disponible" | "simulado";
  motivo?: string;
  solicitadoEn: string;
  cache: boolean;
  antecedentes?: boolean;
  sanciones?: number;
  matriculaActiva?: boolean;
}

export function verificarProveedor(
  payload: ConsultaProveedor,
  http?: OpcionesHttp,
  idempotencyKey: string = randomUUID(),
) {
  return invocarAccion<{
    datos: { proveedorId: string; comprobante?: ReciboProveedor };
  }>(
    {
      actionId: agenteVerificar.id,
      payload,
      mode: "commit",
      idempotencyKey,
    },
    http,
  );
}
