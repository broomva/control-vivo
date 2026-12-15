import { createHmac } from "node:crypto";
import { WORKSPACE_DEMO } from "./workspace";

// No sale ningún dato de la acción. La señal solo invita a releer el kernel.
export function senalDeMesa(
  workspace: string,
  env: Record<string, string | undefined> = process.env,
  ahora = Date.now(),
) {
  const url = env.CONTROL_VIVO_MESA_URL;
  const clave = env.CONTROL_VIVO_AGENTE_TOKEN;
  if (
    !url ||
    !URL.canParse(url) ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(url) ||
    !clave ||
    clave.length < 32 ||
    workspace === WORKSPACE_DEMO ||
    workspace !== env.CONTROL_VIVO_AGENTE_WORKSPACE?.trim().toLowerCase()
  )
    return null;
  const firma = createHmac("sha256", clave)
    .update(`mesa:v1:${workspace}:${ahora}`)
    .digest("hex");
  return new Request(`${url}/eve/v1/mesa/cambio`, {
    method: "POST",
    headers: { "x-mesa-fecha": String(ahora), "x-mesa-firma": firma },
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
}
