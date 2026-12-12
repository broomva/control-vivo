import { Client } from "pg";
import { esquema } from "../db";
import type { Fuente } from "./puerto";

/** Se consume antes del POST. Un rollback del negocio no devuelve el crédito al patrocinador. */
export async function reservarCredito(fuente: Fuente): Promise<boolean> {
  // Conexión corta e independiente: no espera otro cliente del pool de acciones
  // mientras su transacción mantiene bloqueado el workspace.
  const cliente = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 2000,
  });
  try {
    await cliente.connect();
    await cliente.query("begin");
    await cliente.query("set local statement_timeout = '2s'");
    const tabla = `"${esquema()}".cupos_croma`;
    const reserva = await cliente.query(
      `update ${tabla} set usado_en=clock_timestamp()
       where fuente=$1 and numero=(
         select numero from ${tabla} where fuente=$1
           and (usado_en is null or usado_en <= clock_timestamp() - interval '24 hours')
         order by numero limit 1 for update skip locked
       ) returning numero`,
      [fuente],
    );
    await cliente.query("commit");
    return reserva.rowCount === 1;
  } finally {
    await cliente.end();
  }
}
