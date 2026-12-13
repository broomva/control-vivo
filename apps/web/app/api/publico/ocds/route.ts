import { leerPaqueteOcds } from "@control-vivo/kernel";
import { WORKSPACE_DEMO } from "@/lib/sesion";

export async function GET(request: Request) {
  const uri = new URL("/api/publico/ocds", request.url).href;
  const paquete = await leerPaqueteOcds(WORKSPACE_DEMO, uri);
  if (!paquete) return new Response(null, { status: 204 });
  return Response.json(paquete, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition":
        'attachment; filename="control-vivo-demo-ocds.json"',
    },
  });
}
