import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type Caso, rastreable, red } from "@/lib/grafo/modelo";
import contratos from "@/public/datos/sismo/contratos.json";
import { GrafoSecop } from "./publico";

test("la búsqueda ciudadana se limita a expedientes de SECOP con enlaces en COP", async () => {
  const grafo = GrafoSecop();
  const { mesa, inicial, cargarPublicos, cantidad } = grafo.props;
  expect(mesa).toEqual([]);
  const casos: Caso[] = await cargarPublicos();
  expect(casos.length).toBe(cantidad);
  expect(casos.every((c) => c.origen.startsWith("SECOP"))).toBe(true);
  expect(JSON.stringify(casos)).not.toMatch(
    /"(nit|numero|receptor|evidencia|codigo|rubroId|facturaId|workspaceId)":/,
  );
  expect(rastreable(inicial)).toBe(true);
  expect(red(inicial).enlaces.find((e) => e.accion === "paga")?.valor).toBe(
    inicial.pagado,
  );
  const html = renderToStaticMarkup(grafo);
  expect(html).toContain("Seguir el dinero");
  expect(html).not.toContain("Ver mi fondo");
});

test("el grafo de Vista reserva nombres de personas y descripciones de texto libre", async () => {
  const { cargarPublicos } = GrafoSecop({ reservaPersonas: true }).props;
  const casos: Caso[] = await cargarPublicos();
  const porId = new Map(contratos.map((c) => [c.id, c]));
  for (const caso of casos) {
    const contrato = porId.get(caso.id);
    if (!contrato) throw Error("Falta el contrato del grafo");
    expect(caso.concepto).toBe(contrato.tipoContrato);
    expect(caso.senales).toEqual([]);
    if (contrato.proveedor.tipo !== "juridica") expect(caso.proveedor).toBe("");
  }
});
