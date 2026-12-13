import { leerPaqueteOcds } from "@control-vivo/kernel";
import { WORKSPACE_DEMO } from "@/lib/sesion";

export async function GET(request: Request) {
  const uri = new URL("/api/publico/ocds", request.url).href;
  const paquete = await leerPaqueteOcds(WORKSPACE_DEMO, uri);
  const headers = { "Cache-Control": "no-store" };
  if (!paquete) return new Response(null, { status: 204, headers });
  return Response.json(paquete, {
    headers: {
      ...headers,
      "Content-Disposition":
        'attachment; filename="control-vivo-demo-ocds.json"',
    },
  });
}
