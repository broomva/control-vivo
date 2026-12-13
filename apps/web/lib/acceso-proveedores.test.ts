import { expect, test } from "bun:test";
import {
  enviarCodigo,
  googleConfigurado,
  nuevoCiudadano,
} from "./acceso-proveedores";
import { AVISO_WHATSAPP, normalizarTelefono } from "./acceso-telefono";
import { WORKSPACE_CIUDADANO } from "./workspace";

test("ignora rol y espacio solicitados", () =>
  expect(nuevoCiudadano({ rol: "auditor", workspaceId: "otro" }).data).toEqual({
    rol: "ciudadano",
    workspaceId: WORKSPACE_CIUDADANO,
  }));
test("normaliza teléfonos nacionales e internacionales", () => {
  expect(normalizarTelefono("300 123 4567")).toBe("+573001234567");
  expect(normalizarTelefono("+1 (202) 555-0123")).toBe("+12025550123");
  expect(normalizarTelefono("hola")).toBeNull();
});
test("Google requiere las dos credenciales y un correo verificado", () => {
  expect(googleConfigurado({ GOOGLE_CLIENT_ID: "test" })).toBeUndefined();
  expect(googleConfigurado({ GOOGLE_CLIENT_SECRET: "test" })).toBeUndefined();
  expect(() =>
    googleConfigurado({
      GOOGLE_CLIENT_ID: "test",
      GOOGLE_CLIENT_SECRET: "test",
    })?.mapProfileToUser({ email_verified: false }),
  ).toThrow();
});
const datos = { phoneNumber: "+573001234567", code: "123456" };
const env = { KAPSO_API_KEY: "test", KAPSO_PHONE_NUMBER_ID: "test" };
for (const plantilla of ["", "ingreso"]) {
  test(plantilla ? "envía la plantilla" : "envía el texto", async () => {
    await enviarCodigo(
      datos,
      { ...env, CONTROL_VIVO_WA_PLANTILLA_CODIGO: plantilla },
      Object.assign(
        async (_url: RequestInfo | URL, init?: RequestInit) => {
          const mensaje = JSON.parse(String(init?.body));
          expect(mensaje.to).toBe(datos.phoneNumber.slice(1));
          if (plantilla) {
            expect(mensaje.template.components[1]).toEqual({
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: datos.code }],
            });
            expect(mensaje.template.name).toBe(plantilla);
            expect(mensaje.template.components[0].parameters[0].text).toBe(
              datos.code,
            );
          } else
            expect(mensaje.text.body).toBe(
              "Tu código de Control Vivo es 123456. Vence en 5 minutos.",
            );
          return new Response();
        },
        { preconnect: fetch.preconnect },
      ),
    );
  });
}
test("ventana cerrada pide escribir ENTRAR", async () => {
  await expect(
    enviarCodigo(
      datos,
      env,
      Object.assign(async () => new Response(null, { status: 400 }), {
        preconnect: fetch.preconnect,
      }),
    ),
  ).rejects.toThrow(AVISO_WHATSAPP);
});

for (const estado of [503, 0]) {
  test(`el fallo temporal ${estado} permite reintentar sin abrir WhatsApp`, async () => {
    const enviar = Object.assign(
      async () => {
        if (!estado) throw new Error("sin conexión");
        return new Response(null, { status: estado });
      },
      { preconnect: fetch.preconnect },
    );
    await expect(enviarCodigo(datos, env, enviar)).rejects.toThrow(
      "No pudimos enviar el código, intenta de nuevo",
    );
  });
}
