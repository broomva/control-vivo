import { createHash, timingSafeEqual } from "node:crypto";
import {
  type OpcionesSincronizacionSecop,
  type ReciboSincronizacionSecop,
  sincronizarCorteSecop,
} from "@control-vivo/kernel";
import { NextResponse } from "next/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resumenSha256(valor: string): Buffer {
  return createHash("sha256").update(valor, "utf8").digest();
}

function bearerCoincide(cabecera: string | null, secreto: string): boolean {
  if (!cabecera) return false;
  const match = /^Bearer\s+(\S+)$/.exec(cabecera.trim());
  if (!match) return false;
  return timingSafeEqual(resumenSha256(match[1]), resumenSha256(secreto));
}

function errorJson(codigo: string, mensaje: string, status: number) {
  return NextResponse.json(
    { ok: false, error: { codigo, mensaje } },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export interface DependenciasCronCorte {
  entorno?: Record<string, string | undefined>;
  sincronizar?: (
    opciones: OpcionesSincronizacionSecop,
  ) => Promise<ReciboSincronizacionSecop>;
}

export function crearHandlerCronCorte(
  dependencias: DependenciasCronCorte = {},
) {
  const sincronizar = dependencias.sincronizar ?? sincronizarCorteSecop;

  return async function manejarCronCorte(solicitud: Request) {
    const entorno = dependencias.entorno ?? process.env;
    const secreto = entorno.CRON_SECRET?.trim();
    if (!secreto) {
      return errorJson(
        "CRON_NO_CONFIGURADO",
        "CRON_SECRET no está configurado.",
        503,
      );
    }

    if (!bearerCoincide(solicitud.headers.get("authorization"), secreto)) {
      return errorJson(
        "NO_AUTORIZADO",
        "Credencial de cron inválida o ausente.",
        401,
      );
    }

    const workspaceId = (
      entorno.CONTROL_VIVO_CORTE_WORKSPACE ??
      entorno.CONTROL_VIVO_AGENTE_WORKSPACE ??
      ""
    ).trim();
    if (!UUID.test(workspaceId)) {
      return errorJson(
        "WORKSPACE_NO_CONFIGURADO",
        "Configure CONTROL_VIVO_AGENTE_WORKSPACE o CONTROL_VIVO_CORTE_WORKSPACE con el UUID del espacio operativo.",
        503,
      );
    }

    try {
      const recibo = await sincronizar({
        workspaceId,
        origen: "cron",
        env: entorno,
      });
      const {
        estado,
        filasVistas,
        filasNuevas,
        filasCambiadas,
        topeAlcanzado,
      } = recibo;
      console.info("secop.corte", {
        estado,
        filasVistas,
        filasNuevas,
        filasCambiadas,
        topeAlcanzado,
      });
      return NextResponse.json(
        { ok: true, recibo },
        { status: 200, headers: { "cache-control": "no-store" } },
      );
    } catch (error) {
      const mensaje =
        error instanceof Error
          ? error.message
          : "No se pudo completar la sincronización con SECOP II.";
      return errorJson("SINCRONIZACION_FALLIDA", mensaje, 500);
    }
  };
}
