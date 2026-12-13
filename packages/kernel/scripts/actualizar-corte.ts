/**
 * Actualiza de forma incremental el corte de SECOP II (contratos, facturas y
 * pagos) en un espacio operativo usando el mismo ejecutor del kernel que
 * `db:reproducir`.
 *
 *   bun run db:actualizar-corte -- --workspace <uuid> [--desde <iso>] [--tope <n>] [--pagina <n>] [--hospedada]
 *
 * Por defecto exige PostgreSQL local; solo se permite destino remoto con
 * `--hospedada`. Nunca imprime secretos ni variables de entorno.
 */
import { validarDestino } from "../../../scripts/datos/reproducir";
import { sincronizarCorteSecop } from "../src/corte/ingestar";
import { cerrarPool } from "../src/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function valorDe(argumentos: readonly string[], nombre: string) {
  const i = argumentos.indexOf(`--${nombre}`);
  if (i >= 0) return argumentos[i + 1];
  return argumentos
    .find((a) => a.startsWith(`--${nombre}=`))
    ?.slice(nombre.length + 3);
}

function numeroOpcional(valor: string | undefined): number | undefined {
  if (!valor) return undefined;
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Valor numérico inválido: ${valor}`);
  }
  return Math.trunc(n);
}

export async function principal(
  argumentos: readonly string[] = process.argv.slice(2),
  entorno: Record<string, string | undefined> = process.env,
): Promise<number> {
  const workspaceId = (
    valorDe(argumentos, "workspace") ??
    entorno.CONTROL_VIVO_CORTE_WORKSPACE ??
    entorno.CONTROL_VIVO_AGENTE_WORKSPACE ??
    ""
  ).trim();
  if (!UUID.test(workspaceId)) {
    console.error(
      "Uso: bun run db:actualizar-corte -- --workspace <uuid> [--desde <iso>] [--tope <n>] [--pagina <n>] [--hospedada]",
    );
    return 2;
  }

  const hospedada = argumentos.includes("--hospedada");
  validarDestino(entorno.DATABASE_URL, hospedada);

  const desde = valorDe(argumentos, "desde");
  const topeFilas = numeroOpcional(valorDe(argumentos, "tope"));
  const tamanoPagina = numeroOpcional(valorDe(argumentos, "pagina"));

  const recibo = await sincronizarCorteSecop({
    workspaceId,
    origen: "manual",
    desde: desde ?? undefined,
    topeFilas,
    tamanoPagina,
    env: entorno,
  });

  console.log(
    JSON.stringify(
      {
        id: recibo.id,
        estado: recibo.estado,
        iniciadoEn: recibo.iniciadoEn,
        terminadoEn: recibo.terminadoEn,
        marcaAguaAnterior: recibo.marcaAguaAnterior,
        marcaAguaNueva: recibo.marcaAguaNueva,
        filasVistas: recibo.filasVistas,
        filasNuevas: recibo.filasNuevas,
        filasCambiadas: recibo.filasCambiadas,
        alertasProducidas: recibo.alertasProducidas,
        eventosNuevos: recibo.eventosNuevos,
        topeAlcanzado: recibo.topeAlcanzado,
      },
      null,
      2,
    ),
  );
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await principal();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}
