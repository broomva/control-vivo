import { instantanea } from "@/lib/atlas/instantanea";
import { construirPaqueteOcdsSecop } from "@/lib/ocds";

export async function GET(request: Request) {
  const uri = new URL("/api/publico/ocds", request.url).href;
  const datos = await instantanea();
  const headers = { "Cache-Control": "no-store" };
  if (!datos?.contratos.length)
    return new Response(null, { status: 204, headers });
  return Response.json(construirPaqueteOcdsSecop(datos, uri), {
    headers: {
      ...headers,
      "Content-Disposition":
        'attachment; filename="control-vivo-secop-ocds.json"',
    },
  });
}
