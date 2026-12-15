import { createHmac, timingSafeEqual } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
import { prechequearRondaAntesDelModelo } from "../lib/limites";
import { ejecutarAvisosProactivos } from "../lib/proactivo";
import { espacioOperativoConfigurado } from "../lib/whatsapp";

export function verificarCambio(
  req: Request,
  env: Record<string, string | undefined> = process.env,
  ahora = Date.now(),
) {
  const workspace = espacioOperativoConfigurado(env);
  const clave = env.CONTROL_VIVO_AGENTE_TOKEN;
  const fecha = req.headers.get("x-mesa-fecha");
  const firma = req.headers.get("x-mesa-firma");
  if (
    !workspace ||
    !clave ||
    clave.length < 32 ||
    !fecha ||
    !/^\d{13}$/.test(fecha) ||
    Math.abs(ahora - Number(fecha)) > 60000 ||
    !firma ||
    !/^[a-f0-9]{64}$/.test(firma)
  )
    return false;
  const esperada = createHmac("sha256", clave)
    .update(`mesa:v1:${workspace}:${fecha}`)
    .digest();
  return timingSafeEqual(esperada, Buffer.from(firma, "hex"));
}
export default defineChannel({
  routes: [
    POST("/eve/v1/mesa/cambio", async (req, { waitUntil }) => {
      if (!verificarCambio(req)) return new Response(null, { status: 401 });
      waitUntil(
        (async () => {
          const pre = await prechequearRondaAntesDelModelo();
          if (!pre.continuar || pre.alertas.truncado) {
            console.warn("mesa.evento.lectura_incompleta");
            return;
          }
          await ejecutarAvisosProactivos({
            alertasNuevas: pre.alertas.alertas,
            corteMs: pre.inicioLecturaMs,
          });
        })(),
      );
      return new Response(null, { status: 202 });
    }),
  ],
});
