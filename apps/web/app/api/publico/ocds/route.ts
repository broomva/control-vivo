import { copATexto, copDesdeTexto } from "@control-vivo/ontology";
import { instantanea } from "@/lib/atlas/instantanea";

export async function GET(request: Request) {
  const uri = new URL("/api/publico/ocds", request.url).href;
  const datos = await instantanea();
  const headers = { "Cache-Control": "no-store" };
  if (!datos?.contratos.length)
    return new Response(null, { status: 204, headers });
  const publishedDate = datos.meta.extraidoEn;
  const releases = datos.contratos.map((c) => {
    const ocid = `ocds-provisional-${c.id}`;
    const buyer = { id: `comprador-${c.id}`, name: c.entidad.nombre };
    const supplier = {
      id: `proveedor-${c.id}`,
      name: c.proveedor.nombre ?? undefined,
    };
    const json = JSON as JSON & { rawJSON(texto: string): unknown };
    const value = {
      amount: json.rawJSON(copATexto(copDesdeTexto(c.valorCop))),
      currency: "COP",
    };
    return {
      ocid,
      id: `${ocid}/${publishedDate}`,
      date: publishedDate,
      tag: ["award", "contract"],
      initiationType: "tender",
      language: "es",
      parties: [
        { ...buyer, roles: ["buyer"] },
        { ...supplier, roles: ["supplier"] },
      ],
      buyer,
      awards: [{ id: c.id, suppliers: [supplier], value }],
      contracts: [
        {
          id: c.id,
          awardID: c.id,
          description: c.objeto ?? undefined,
          value,
          dateSigned: `${c.firmadoEn}T00:00:00-05:00`,
        },
      ],
    };
  });
  return Response.json(
    {
      uri,
      version: "1.1",
      publisher: { name: "Control Vivo" },
      publishedDate,
      releases,
    },
    {
      headers: {
        ...headers,
        "Content-Disposition":
          'attachment; filename="control-vivo-secop-ocds.json"',
      },
    },
  );
}
