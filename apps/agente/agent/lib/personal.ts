import { createHash } from "node:crypto";
import { z } from "zod";
import { agendaGuardada, type Compromiso } from "./compromisos";
import type { AuthActualMinima } from "./permisos-sesion";
import {
  type Aprendizaje,
  comandoPersonal,
  iniciarAprendizaje,
  observar,
  resumirAprendizaje,
} from "./reflexion";
import { espacioOperativoConfigurado, resolverRolWhatsApp } from "./whatsapp";

const consumoPersonal = z.strictObject({
  dia: z.iso.date(),
  turnos: z.int().min(0).max(10),
  finalizado: z.int().min(1).max(10).optional(),
});
export interface Espacio {
  version: 1;
  modo: "reactivo" | "delegado" | "iniciativa";
  archivos: Record<string, string>;
  aprendizaje: Aprendizaje;
  compromisos: Compromiso[];
  consumo?: z.infer<typeof consumoPersonal>;
}
type Entorno = Record<string, string | undefined>;
type Auth = AuthActualMinima | null | undefined;
export interface Almacen {
  leer(ruta: string): Promise<{ contenido: string; etag: string } | null>;
  escribir(ruta: string, contenido: string, etag?: string): Promise<void>;
}
function credenciales() {
  const storeId = process.env.EVE_MEMORY_BLOB_STORE_ID;
  return storeId
    ? { storeId }
    : { token: process.env.EVE_MEMORY_BLOB_READ_WRITE_TOKEN };
}
const privado: Almacen = {
  async leer(ruta) {
    const { get } = await import("@vercel/blob");
    const r = await get(ruta, {
      ...credenciales(),
      access: "private",
      useCache: false,
    });
    if (!r) return null;
    if (r.statusCode !== 200 || !r.blob.etag || r.blob.size > 262144)
      throw Error("Espacio ilegible");
    return {
      contenido: await new Response(r.stream).text(),
      etag: r.blob.etag,
    };
  },
  async escribir(ruta, contenido, etag) {
    const { put } = await import("@vercel/blob");
    await put(ruta, contenido, {
      ...credenciales(),
      access: "private",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: !!etag,
      ...(etag ? { ifMatch: etag } : {}),
    });
  },
};
export function rutaPersonal(auth: Auth, env: Entorno) {
  const a = auth?.attributes;
  const id = auth?.principalId;
  const workspace = espacioOperativoConfigurado(env);
  if (
    !workspace ||
    !id ||
    !/^[a-f0-9]{64}$/.test(id) ||
    auth?.principalType !== "user" ||
    auth.authenticator !== "kapso-whatsapp" ||
    a?.channel !== "whatsapp" ||
    a.recipientHash !== id ||
    a.workspaceId !== workspace ||
    a.waScope !== "funcionario" ||
    a.waRol === "publico" ||
    resolverRolWhatsApp(id, env).rol !== a.waRol
  )
    throw Error("Sin permiso para el espacio personal");
  return (
    "mesa/v1/" +
    createHash("sha256")
      .update(JSON.stringify([workspace, id, a.waRol]))
      .digest("hex") +
    ".json"
  );
}
export interface ServiciosPersonales {
  env?: Entorno;
  almacen?: Almacen;
}
export async function conEspacio<T>(
  auth: Auth,
  fn: (e: Espacio) => Promise<T>,
  servicios: ServiciosPersonales = {},
): Promise<T> {
  const { env = process.env, almacen = privado } = servicios;
  const ruta = rutaPersonal(auth, env);
  const actual = await almacen.leer(ruta);
  const e: Espacio = actual
    ? JSON.parse(actual.contenido)
    : {
        version: 1,
        modo: "reactivo",
        archivos: {},
        aprendizaje: iniciarAprendizaje(),
        compromisos: [],
      };
  if (
    e.version !== 1 ||
    !["reactivo", "delegado", "iniciativa"].includes(e.modo) ||
    (e.consumo !== undefined &&
      !consumoPersonal.safeParse(e.consumo).success) ||
    !agendaGuardada.safeParse(e.compromisos).success
  )
    throw Error("Versión del espacio inválida");
  const anterior = JSON.stringify(e);
  const resultado = await fn(e);
  rutaPersonal(auth, env);
  const contenido = JSON.stringify(e);
  if (contenido !== anterior) {
    if (Buffer.byteLength(contenido) > 262144) throw Error("Espacio lleno");
    await almacen.escribir(ruta, contenido, actual?.etag);
  }
  return resultado;
}

export async function recibirPersonal(
  auth: Auth,
  texto: string,
  turno: string,
  ahora: number,
  servicios: ServiciosPersonales = {},
) {
  try {
    return await conEspacio(
      auth,
      async (e) => {
        const respuesta = comandoPersonal(e, texto);
        if (respuesta !== null) {
          if (e.modo === "reactivo") e.compromisos = [];
          return { respuesta, contexto: "" };
        }
        if (e.modo === "iniciativa")
          observar(e.aprendizaje, texto, turno, ahora);
        const sugerencia =
          e.modo === "iniciativa"
            ? resumirAprendizaje(e.aprendizaje, ahora)
            : "";
        return {
          respuesta: null,
          contexto: `Modo personal: ${e.modo}. ${sugerencia}`,
        };
      },
      servicios,
    );
  } catch {
    console.warn("agente.espacio.no_disponible");
    return {
      respuesta: /^\/mesa(?:\s|$)/i.test(texto.trim())
        ? "No pude consultar o cambiar sus preferencias. Inténtelo de nuevo."
        : null,
      contexto: "",
    };
  }
}
