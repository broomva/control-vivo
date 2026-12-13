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

test("la búsqueda usa el contrato v2 y acota el texto recibido", async () => {
  const entrada = "A\nB\u200bC\u0001" + "x".repeat(700);

  const resultado = await buscarEnWeb(
    { consulta },
    crypto.randomUUID(),
    async (destino, opciones) => {
      expect(destino).toBe("https://api.firecrawl.dev/v2/search");
      expect(opciones.method).toBe("POST");
      expect(JSON.parse(String(opciones.body))).toEqual({
        query: consulta,
        limit: 5,
      });
      return Response.json({
        success: true,
        data: { web: [{ title: "Mercado", url, description: entrada }] },
      });
    },
  );
  expect(resultado.resultados).toEqual([
    {
      titulo: "Mercado",
      url,
      dominio: "mercado.example",
      fragmento: "A B C",
    },
  ]);
  expect(Date.parse(resultado.consultadoEn)).toBeFinite();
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
    guarda("Mercado, consulta del 13 de diciembre de 2026: «$28.500».").ok,
  ).toBe(true);
  expect(guarda("$28.600").ok).toBe(false);
  expect(guarda("mafia").violaciones.map((v) => v.codigo)).toContain(
    "PALABRA_ACUSATORIA",
  );
});

async function comprobarFragmento(texto: string) {
  const salida = await buscarEnWeb(
    { consulta },
    crypto.randomUUID(),
    async () =>
      Response.json({
        success: true,
        data: { web: [{ url, description: texto }] },
      }),
  );
  return (respuesta: string) =>
    evaluarGuardaSalida({
      texto: respuesta,
      resultadosHerramientas: [{ herramienta: "buscar_en_la_web", salida }],
      urlBase: "https://control.example",
    }).ok;
}
test.each([
  ["tarifa literal", "$28.500 por hora", "«$28.500 por hora»", true],
  ["denominador sustituido", "$28.500 por hora", "«$28.500 por día»", false],
  ["precio antes de prosa", "$28.500 y está disponible", "«$28.500»", true],
  ["cifra cortada al final", "$28.500", "«$28.50»", false],
  ["tarifa sin comillas", "Tarifa $28.500", "Tarifa $28.500", false],
  ["cifra cortada al inicio", "$28.500", "«500»", false],
  ["grupo de miles cortado", "USD 28 500", "«USD 28»", false],
  [
    "segunda coincidencia completa",
    "250 euros, luego 25 euros",
    "«25 euros»",
    true,
  ],
  [
    "normalización de la cita",
    "Precio: USD 1,200",
    "«ＰＲＥＣＩＯ: usd\u00a01,200»",
    true,
  ],
  ["otra unidad", "Precio: 25 euros", "«25 dólares»", false],
  ["cifra fuera de la cita", "25 euros", "«25 euros» y 25", false],
  ["salto saneado", "Precio: 25\n30 unidades", "«25 30 unidades»", true],
  ["número fusionado", "Precio: 25\n30 unidades", "«2530»", false],
  ["precio truncado", "x".repeat(595) + " $28.500", "«$28»", false],
  ["privacidad dentro de la cita", "mafia 25 euros", "«mafia 25 euros»", false],
] as const)("%s", async (_, fragmento, respuesta, permitido) => {
  expect((await comprobarFragmento(fragmento))(respuesta)).toBe(permitido);
});
test("ignora por completo las búsquedas malformadas", () => {
  const datos = {
    herramienta: "buscar_en_la_web",
    salida: { resultados: [{ url, fragmento: "35", total: 35 }] },
  };
  for (const texto of ["35", url])
    expect(
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas: [datos],
        urlBase: "https://control.example",
      }).ok,
    ).toBe(false);
});

test("cada JSDoc de privacidad describe la función que documenta", async () => {
  const fuente = await Bun.file(
    new URL("./guarda-salida.ts", import.meta.url),
  ).text();
  const nombres = [
    ...fuente.matchAll(
      /(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)\s*export function (contieneDatoPrivado|normalizarTextoGuarda)\(/g,
    ),
  ];
  const comentarios = new Map(nombres.map(([, doc, nombre]) => [nombre, doc]));
  expect(comentarios.get("normalizarTextoGuarda")).toContain("Normaliza NFKC");
  expect(comentarios.get("contieneDatoPrivado")).toMatch(
    /^\/\*\* [^\n]+ \*\/$/,
  );
});
