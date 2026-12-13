import { instantanea } from "@/lib/atlas/instantanea";
import { construirPaqueteOcdsSecop } from "@/lib/ocds";

export async function GET(request: Request) {
  const uri = new URL("/api/publico/ocds", request.url);
  const reservaPersonas =
    new URL(request.url).searchParams.get("reserva") === "personas";
  if (reservaPersonas) uri.searchParams.set("reserva", "personas");
  const datos = await instantanea();
  const headers = { "Cache-Control": "no-store" };
  if (!datos?.contratos.length)
    return new Response(null, { status: 204, headers });
  return Response.json(
    construirPaqueteOcdsSecop(datos, uri.href, reservaPersonas),
    {
      headers: {
        ...headers,
        "Content-Disposition":
          'attachment; filename="control-vivo-secop-ocds.json"',
      },
    },
  );
}
