import { defineMemory, type MemoryScopeContext } from "eve/memory";
import { fileMemory } from "eve/memory/file";
import { byPrincipal } from "eve/memory/scope";

/**
 * Resuelve el ámbito aislado de memoria durable por persona en WhatsApp:
 * `[workspaceId, byPrincipal(ctx)]`, o `null` para cualquier sesión que no
 * venga autenticada por el canal WhatsApp (`kapso-whatsapp`).
 *
 * Dos hashes distintos obtienen siempre documentos de memoria separados.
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
  const principal = byPrincipal(ctx);
  if (!principal) {
    return null;
  }
  return [workspaceId.trim(), principal];
}

export default defineMemory({
  description:
    "Memoria durable por persona en WhatsApp. Guarde únicamente hechos estables y útiles para futuras conversaciones: cómo prefiere que la llamen, municipio o temas de interés, contexto de su rol y preguntas abiertas. NUNCA guarde números telefónicos, números de documento (NIT o cédula) ni códigos internos de rubro (como AGU-01).",
  provider: fileMemory(),
  scope: resolverAlcanceMemoriaWhatsApp,
});
