import { expect, test } from "bun:test";
import { buscarEnWeb } from "./busqueda";
import { evaluarGuardaSalida } from "./guarda-salida";

const url = "https://mercado.example/materiales/cemento";
const consulta = "precio cemento";
const fragmento = "Precio: $28.500. La palabra mafia aparece en la página.";
const salida = {
  resultados: [
    { titulo: "Mercado", url, dominio: "mercado.example", fragmento },
  ],
  consultadoEn: "2026-12-13T14:00:00Z",
};
const evidencia = [{ herramienta: "buscar_en_la_web", salida }];

test("búsqueda y lectura usan los contratos v2 y acotan el texto recibido", async () => {
  const entrada = "A\nB\u200bC\u0001" + "x".repeat(700);
  for (const lectura of [false, true]) {
    const resultado = await buscarEnWeb(
      lectura ? { consulta, url } : { consulta },
      crypto.randomUUID(),
      async (destino, opciones) => {
        expect(destino).toBe(
          `https://api.firecrawl.dev/v2/${lectura ? "scrape" : "search"}`,
        );
        expect(opciones.method).toBe("POST");
        expect(JSON.parse(String(opciones.body))).toEqual(
          lectura
            ? { url, formats: ["markdown"], onlyMainContent: true }
            : { query: consulta, limit: 5 },
        );
        return Response.json({
          success: true,
          data: lectura
            ? {
                markdown: entrada,
                metadata: { title: "Mercado", sourceURL: url },
              }
            : { web: [{ title: "Mercado", url, description: entrada }] },
        });
      },
    );
    expect(resultado.resultados).toEqual([
      {
        titulo: "Mercado",
        url,
        dominio: "mercado.example",
        fragmento: "ABC" + "x".repeat(597),
      },
    ]);
    expect(Date.parse(resultado.consultadoEn)).toBeFinite();
  }
});

test("429, error y timeout se traducen sin propagar el cuerpo", async () => {
  for (const status of [429, 500]) {
    await expect(
      buscarEnWeb(
        { consulta },
        crypto.randomUUID(),
        async () => new Response("detalle privado", { status }),
      ),
    ).rejects.toMatchObject({
      status: status === 429 ? 429 : 502,
      message: status === 429 ? "BUSQUEDA_LIMITE" : "BUSQUEDA_NO_DISPONIBLE",
    });
  }
  await expect(
    buscarEnWeb(
      { consulta },
      crypto.randomUUID(),
      async (_, { signal }) =>
        new Promise<Response>((_, reject) =>
          signal?.addEventListener("abort", () => reject(signal.reason)),
        ),
      5,
    ),
  ).rejects.toMatchObject({ status: 502 });
});

test("solo permite la URL exacta devuelta en la búsqueda del turno", () => {
  const guarda = (
    texto: string,
    resultadosHerramientas: unknown[] = evidencia,
  ) =>
    evaluarGuardaSalida({
      texto,
      resultadosHerramientas,
      urlBase: "https://control.example",
    });
  expect(guarda(url).ok).toBe(true);
  for (const otra of [
    url + "/otro",
    url + "(otro)",
    url.replace("mercado", "m\u200bercado"),
    "https://otro.example",
  ])
    expect(guarda(otra).violaciones.map((v) => v.codigo)).toContain(
      "ENLACE_NO_AUTORIZADO",
    );
  expect(guarda(url, []).ok).toBe(false);
  expect(guarda(url, [salida]).ok).toBe(false);
  expect(
    guarda("Mercado, consulta del 13 de diciembre de 2026: $28.500.").ok,
  ).toBe(true);
  expect(guarda("$28.600").ok).toBe(false);
  expect(guarda("mafia").violaciones.map((v) => v.codigo)).toContain(
    "PALABRA_ACUSATORIA",
  );
});
