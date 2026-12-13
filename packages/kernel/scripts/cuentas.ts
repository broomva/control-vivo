/**
 * Aprovisiona el espacio operativo y las cuentas por rol de la Mesa.
 *
 *   bun run db:cuentas -- --claves /ruta/claves.txt \
 *     --coordinador=<correo> --ordenador=<correo> --aprobador=<correo> \
 *     --receptor=<correo> --auditor=<correo> --evaluador=<correo>
 *
 * Los correos también pueden venir del entorno (CONTROL_VIVO_CUENTA_<ROL>,
 * por ejemplo CONTROL_VIVO_CUENTA_COORDINADOR). Un rol sin correo se omite y
 * se dice cuál. No se inventa ningún correo ni ningún nombre de persona: cada
 * cuenta se rotula por su rol.
 *
 * Es idempotente. El espacio se busca por su nombre y se crea una sola vez;
 * una cuenta se busca por su correo. Solo las cuentas nuevas reciben una
 * clave generada; una cuenta que ya existe conserva la suya, salvo con
 * `--rotar`. Las claves se escriben ÚNICAMENTE en el archivo de `--claves`,
 * con permisos 600 (usuario solo), y nunca se imprimen. La salida trae el
 * espacio, los correos y los roles.
 *
 * El evaluador es un rol de solo lectura para el jurado: en la base lleva el
 * rol `auditor` de la ontología, que solo lee, y se distingue por su rótulo.
 *
 * Códigos de salida: 0 completo; 1 error; 2 uso incorrecto.
 */
import { randomBytes, randomUUID, scrypt } from "node:crypto";
import { appendFileSync, chmodSync, closeSync, openSync } from "node:fs";
import type { Rol } from "@control-vivo/ontology";
import { cerrarPool, conTransaccion } from "../src/db";

export const NOMBRE_ESPACIO = "Sismo 2026 · contratos reales";
export const PERFIL_ESPACIO = "fondo_milagro";

export const ROLES_CUENTA = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
  "evaluador",
] as const;
export type RolCuenta = (typeof ROLES_CUENTA)[number];

interface Rotulo {
  /** Rol que se guarda en la base: el de la ontología. */
  rol: Rol;
  nombre: string;
}

/** Rótulos por rol, sin nombres de personas. */
export const ROTULOS: Record<RolCuenta, Rotulo> = {
  coordinador: { rol: "coordinador", nombre: "Coordinación de la emergencia" },
  ordenador: { rol: "ordenador", nombre: "Ordenación del gasto" },
  aprobador: { rol: "aprobador", nombre: "Aprobación de pagos" },
  receptor: { rol: "receptor", nombre: "Recepción en terreno" },
  auditor: { rol: "auditor", nombre: "Auditoría" },
  evaluador: { rol: "auditor", nombre: "Evaluación (solo lectura)" },
};

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Hash de la clave con la misma forma que usa Better Auth (scrypt). */
export function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(16).toString("hex");
  return new Promise((resolver, rechazar) => {
    scrypt(
      clave.normalize("NFKC"),
      sal,
      64,
      { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 },
      (error, derivada) =>
        error
          ? rechazar(error)
          : resolver(`${sal}:${derivada.toString("hex")}`),
    );
  });
}

export function generarClave(): string {
  return randomBytes(24).toString("base64url");
}

export interface OpcionesCuentas {
  correos: Partial<Record<RolCuenta, string>>;
  /** Archivo donde se escriben las claves nuevas. */
  archivoClaves: string;
  /** Espacio existente; por defecto se busca o se crea el espacio operativo. */
  workspaceId?: string;
  rotar?: boolean;
}

export interface CuentaAprovisionada {
  rol: RolCuenta;
  correo: string;
  estado: "creada" | "existente" | "rotada";
}

export interface ResultadoCuentas {
  workspaceId: string;
  espacioCreado: boolean;
  cuentas: CuentaAprovisionada[];
  omitidos: RolCuenta[];
}

export function correosDeEntorno(
  entorno: Record<string, string | undefined>,
  argumentos: readonly string[],
): Partial<Record<RolCuenta, string>> {
  const correos: Partial<Record<RolCuenta, string>> = {};
  for (const rol of ROLES_CUENTA) {
    const delEntorno = entorno[`CONTROL_VIVO_CUENTA_${rol.toUpperCase()}`];
    if (delEntorno?.trim()) correos[rol] = delEntorno.trim().toLowerCase();
  }
  for (const argumento of argumentos) {
    const par = /^--(\w+)=(.+)$/.exec(argumento);
    if (par && (ROLES_CUENTA as readonly string[]).includes(par[1])) {
      correos[par[1] as RolCuenta] = par[2].trim().toLowerCase();
    }
  }
  return correos;
}

export async function aprovisionarCuentas(
  opciones: OpcionesCuentas,
): Promise<ResultadoCuentas> {
  const pedidas = ROLES_CUENTA.filter((rol) => opciones.correos[rol]);
  const omitidos = ROLES_CUENTA.filter((rol) => !opciones.correos[rol]);
  for (const rol of pedidas) {
    const correo = opciones.correos[rol] as string;
    if (!CORREO.test(correo)) {
      throw new Error(`El correo del rol ${rol} no es válido.`);
    }
  }
  const distintos = new Set(pedidas.map((rol) => opciones.correos[rol]));
  if (distintos.size !== pedidas.length) {
    throw new Error("Dos roles no pueden compartir el mismo correo.");
  }
  if (pedidas.length === 0) {
    throw new Error("No se dio el correo de ningún rol.");
  }

  // Las claves se preparan antes de abrir la transacción: el hash es CPU.
  const nuevas = new Map<RolCuenta, { clave: string; hash: string }>();
  for (const rol of pedidas) {
    const clave = generarClave();
    nuevas.set(rol, { clave, hash: await hashClave(clave) });
  }

  const resultado = await conTransaccion(async (tx) => {
    let workspaceId = opciones.workspaceId;
    let espacioCreado = false;
    if (workspaceId) {
      const existe = await tx.query("select 1 from workspaces where id = $1", [
        workspaceId,
      ]);
      if (!existe.rowCount) {
        throw new Error(`El espacio ${workspaceId} no existe.`);
      }
    } else {
      const fila = await tx.query<{ id: string }>(
        "select id from workspaces where nombre = $1 order by creado_en limit 1",
        [NOMBRE_ESPACIO],
      );
      if (fila.rows[0]) {
        workspaceId = fila.rows[0].id;
      } else {
        const creado = await tx.query<{ id: string }>(
          "insert into workspaces (nombre, perfil) values ($1, $2) returning id",
          [NOMBRE_ESPACIO, PERFIL_ESPACIO],
        );
        workspaceId = creado.rows[0].id;
        espacioCreado = true;
      }
    }

    const cuentas: CuentaAprovisionada[] = [];
    const escribir: { rol: RolCuenta; correo: string; clave: string }[] = [];
    for (const rol of pedidas) {
      const correo = opciones.correos[rol] as string;
      const { nombre, rol: rolBase } = ROTULOS[rol];
      const previa = await tx.query<{ id: string }>(
        "select id from auth_user where email = $1",
        [correo],
      );
      const { clave, hash } = nuevas.get(rol) as {
        clave: string;
        hash: string;
      };
      let usuarioId = previa.rows[0]?.id;
      let estado: CuentaAprovisionada["estado"] = "existente";
      if (usuarioId) {
        await tx.query(
          `update auth_user
              set name = $2, rol = $3, "workspaceId" = $4, "emailVerified" = true,
                  "updatedAt" = now()
            where id = $1`,
          [usuarioId, nombre, rolBase, workspaceId],
        );
      } else {
        usuarioId = randomUUID();
        await tx.query(
          `insert into auth_user (id, name, email, "emailVerified", rol, "workspaceId")
           values ($1, $2, $3, true, $4, $5)`,
          [usuarioId, nombre, correo, rolBase, workspaceId],
        );
        estado = "creada";
      }
      const credencial = await tx.query(
        `select id from auth_account
          where "userId" = $1 and "providerId" = 'credential'`,
        [usuarioId],
      );
      if (!credencial.rowCount) {
        await tx.query(
          `insert into auth_account (id, "accountId", "providerId", "userId", password, "updatedAt")
           values ($1, $2, 'credential', $2, $3, now())`,
          [randomUUID(), usuarioId, hash],
        );
        escribir.push({ rol, correo, clave });
        estado = "creada";
      } else if (opciones.rotar) {
        await tx.query(
          `update auth_account set password = $2, "updatedAt" = now()
            where "userId" = $1 and "providerId" = 'credential'`,
          [usuarioId, hash],
        );
        // Las sesiones abiertas con la clave anterior dejan de valer.
        await tx.query(`delete from auth_session where "userId" = $1`, [
          usuarioId,
        ]);
        escribir.push({ rol, correo, clave });
        estado = "rotada";
      }
      cuentas.push({ rol, correo, estado });
    }
    return {
      confirmar: true,
      valor: {
        workspaceId: workspaceId as string,
        espacioCreado,
        cuentas,
        escribir,
      },
    };
  });

  // El archivo se escribe después de confirmar. Si la escritura fallara, la
  // cuenta existe sin clave guardada: `--rotar` la reemite.
  if (resultado.escribir.length) {
    closeSync(openSync(opciones.archivoClaves, "a", 0o600));
    chmodSync(opciones.archivoClaves, 0o600);
    appendFileSync(
      opciones.archivoClaves,
      resultado.escribir
        .map((c) => `${c.rol}\t${c.correo}\t${c.clave}\n`)
        .join(""),
    );
  }
  return {
    workspaceId: resultado.workspaceId,
    espacioCreado: resultado.espacioCreado,
    cuentas: resultado.cuentas,
    omitidos,
  };
}

function valorDe(argumentos: readonly string[], nombre: string) {
  const i = argumentos.indexOf(`--${nombre}`);
  if (i >= 0) return argumentos[i + 1];
  return argumentos
    .find((a) => a.startsWith(`--${nombre}=`))
    ?.slice(nombre.length + 3);
}

/** Lo que hace `bun run db:cuentas`. Devuelve el código de salida. */
export async function principal(
  argumentos: readonly string[],
  entorno: Record<string, string | undefined>,
  imprimir: (linea: string) => void,
): Promise<number> {
  const archivoClaves = valorDe(argumentos, "claves");
  if (!archivoClaves) {
    imprimir(
      "Falta --claves <archivo>: ahí se escriben las claves nuevas. No se imprimen.",
    );
    return 2;
  }
  const resultado = await aprovisionarCuentas({
    correos: correosDeEntorno(entorno, argumentos),
    archivoClaves,
    workspaceId: valorDe(argumentos, "workspace"),
    rotar: argumentos.includes("--rotar"),
  });
  imprimir(
    `Espacio ${resultado.workspaceId} (${resultado.espacioCreado ? "creado" : "ya existía"}).`,
  );
  for (const cuenta of resultado.cuentas) {
    imprimir(`${cuenta.rol}\t${cuenta.correo}\t${cuenta.estado}`);
  }
  for (const rol of resultado.omitidos) {
    imprimir(`${rol}\tsin correo: omitido`);
  }
  if (resultado.cuentas.some((c) => c.estado !== "existente")) {
    imprimir(`Claves nuevas escritas en ${archivoClaves} (permisos 600).`);
  }
  return 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await principal(
      process.argv.slice(2),
      process.env,
      (linea) => console.log(linea),
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}
