import { APIError } from "better-auth/api";
import { AVISO_WHATSAPP, ERROR_ENVIO } from "./acceso-telefono";
import { WORKSPACE_CIUDADANO } from "./workspace";

export function nuevoCiudadano<T extends object>(usuario: T) {
  return {
    data: { ...usuario, rol: "ciudadano", workspaceId: WORKSPACE_CIUDADANO },
  };
}

export function googleConfigurado(
  env: Record<string, string | undefined> = process.env,
) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret
    ? {
        clientId,
        clientSecret,
        mapProfileToUser(profile: { email_verified: boolean }) {
          if (profile.email_verified !== true)
            throw new APIError("FORBIDDEN", {
              message: "Google debe verificar tu correo.",
            });
          return {};
        },
      }
    : undefined;
}

export async function enviarCodigo(
  { phoneNumber, code }: { phoneNumber: string; code: string },
  env: Record<string, string | undefined> = process.env,
  enviar = fetch,
) {
  const apiKey = env.KAPSO_API_KEY?.trim();
  const phoneNumberId = env.KAPSO_PHONE_NUMBER_ID?.trim();
  const plantilla = env.CONTROL_VIVO_WA_PLANTILLA_CODIGO?.trim();
  const fallo = new APIError("BAD_GATEWAY", {
    code: "ENVIO_TEMPORAL",
    message: ERROR_ENVIO,
  });
  if (!apiKey || !phoneNumberId) throw fallo;
  const contenido = plantilla
    ? {
        type: "template",
        template: {
          name: plantilla,
          language: { code: "es" },
          components: [
            { type: "body", parameters: [{ type: "text", text: code }] },
            {
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: code }],
            },
          ],
        },
      }
    : {
        type: "text",
        text: {
          body: `Tu código de Control Vivo es ${code}. Vence en 5 minutos.`,
        },
      };
  const base = (env.KAPSO_API_BASE_URL ?? "https://api.kapso.ai").replace(
    /\/+$/,
    "",
  );
  const respuesta = await enviar(
    `${base}/meta/whatsapp/v24.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: phoneNumber.slice(1),
        ...contenido,
      }),
      signal: AbortSignal.timeout(15000),
    },
  ).catch(() => null);
  if (!respuesta) throw fallo;
  if (!respuesta.ok) {
    console.warn(respuesta.status);
    if (respuesta.status >= 400 && respuesta.status < 500)
      throw new APIError("BAD_GATEWAY", {
        code: "ENVIO_WHATSAPP",
        message: AVISO_WHATSAPP,
      });
    throw fallo;
  }
}
