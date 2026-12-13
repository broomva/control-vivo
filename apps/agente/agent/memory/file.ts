import {
  defineMemory,
  type MemoryProvider,
  type MemoryScopeContext,
} from "eve/memory";
import { fileMemory } from "eve/memory/file";
import { byPrincipal } from "eve/memory/scope";
import { validarEntradaMemoria } from "../lib/memoria-privacidad";

/**
 * Resuelve el ámbito aislado de memoria durable por persona, alcance y rol en
 * WhatsApp: `[workspaceId, waScope, waRol, byPrincipal(ctx)]`, o `null` para
 * cualquier sesión sin autenticación WhatsApp (`kapso-whatsapp`).
 *
 * Incluir alcance y rol garantiza que si un teléfono se retira de
 * `CONTROL_VIVO_WA_FUNCIONARIOS`, jamás herede su memoria previa de funcionario.
 */
export function resolverAlcanceMemoriaWhatsApp(
  ctx: MemoryScopeContext,
): readonly string[] | null {
  const actual = ctx.session.auth.current;
  if (
    !actual ||
    actual.authenticator !== "kapso-whatsapp" ||
    actual.attributes?.channel !== "whatsapp"
  ) {
    return null;
  }
  const workspaceId = actual.attributes?.workspaceId;
  if (typeof workspaceId !== "string" || workspaceId.trim() === "") {
    return null;
  }
  const waScope = actual.attributes?.waScope;
  const waRol = actual.attributes?.waRol;
  if (
    (waScope !== "publico" && waScope !== "funcionario") ||
    typeof waRol !== "string" ||
    waRol.trim() === ""
  ) {
    return null;
  }
  const principal = byPrincipal(ctx);
  if (!principal) {
    return null;
  }
  return [workspaceId.trim(), waScope, waRol.trim().toLowerCase(), principal];
}

function extraerTextoDeEntradaMemoria(input: unknown): string {
  if (typeof input === "string") return input;
  if (!input || typeof input !== "object") return "";
  const obj = input as Record<string, unknown>;
  const partes: string[] = [];
  for (const val of Object.values(obj)) {
    if (typeof val === "string") partes.push(val);
    else if (val !== null && val !== undefined)
      partes.push(JSON.stringify(val));
  }
  return partes.join(" ");
}

/**
 * Envuelve un `MemoryProvider` (como `fileMemory()`) validando en código cada
 * escritura en `save_memory` para rechazar teléfonos, números de documento,
 * tokens/credenciales y códigos internos de rubro antes de persistir en Blob.
 */
export function conGuardaPrivacidadMemoria(
  base: MemoryProvider,
): MemoryProvider {
  return {
    recall: base.recall,
    ...(base.capture ? { capture: base.capture } : {}),
    ...(base.tools
      ? {
          tools: async (ctx) => {
            const set = await base.tools?.(ctx);
            if (!set) return null;
            const envuelto: Record<string, (typeof set)[string]> = {};
            for (const [nombre, herramienta] of Object.entries(set)) {
              if (!nombre.includes("save") || !herramienta?.execute) {
                envuelto[nombre] = herramienta;
                continue;
              }
              const ejecutarOriginal = herramienta.execute;
              envuelto[nombre] = {
                ...herramienta,
                execute: async (input: unknown, toolCtx: unknown) => {
                  const texto = extraerTextoDeEntradaMemoria(input);
                  const validacion = validarEntradaMemoria(texto);
                  if (!validacion.ok) {
                    return {
                      ok: false,
                      rechazado: true,
                      motivos: validacion.motivos,
                      mensaje:
                        "Entrada rechazada por la guarda de privacidad de memoria: no se permite guardar teléfonos, documentos (NIT/cédula), credenciales/tokens ni códigos internos de rubro.",
                    };
                  }
                  return (
                    ejecutarOriginal as (
                      a: unknown,
                      b: unknown,
                    ) => Promise<unknown>
                  )(input, toolCtx);
                },
              };
            }
            return envuelto;
          },
        }
      : {}),
  };
}

export default defineMemory({
  description:
    "Memoria durable por persona en WhatsApp. Guarde únicamente hechos estables y útiles para futuras conversaciones: cómo prefiere que la llamen, municipio o temas de interés, contexto de su rol y preguntas abiertas. NUNCA guarde números telefónicos, números de documento (NIT o cédula), credenciales/tokens ni códigos internos de rubro (como AGU-01).",
  provider: conGuardaPrivacidadMemoria(fileMemory()),
  scope: resolverAlcanceMemoriaWhatsApp,
});
