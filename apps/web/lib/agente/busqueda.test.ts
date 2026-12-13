import { expect, test } from "bun:test";
import { buscarEnWeb } from "./busqueda";
import { evaluarGuardaSalida } from "./guarda-salida";

const url = "https://mercado.example/materiales/cemento";
const consulta = "precio cemento";
const fragmento = "Precio: 25 euros";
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
  expect(resultado).toEqual({ resultados: [{ titulo: "Mercado", url }] });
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
  expect(guarda("$28.600").ok).toBe(false);
  expect(guarda("mafia").violaciones.map((v) => v.codigo)).toContain(
    "PALABRA_ACUSATORIA",
  );
});

test("la búsqueda del turno autoriza el enlace y no respalda cifras", () => {
  const evaluar = (texto: string, internos: unknown[] = []) =>
    evaluarGuardaSalida({
      texto,
      resultadosHerramientas: [...evidencia, ...internos],
      urlBase: "https://control.example",
    });
  expect(
    evaluar("Precio en dólares: «25»").violaciones.map((v) => v.codigo),
  ).toContain("NUMERO_NO_RESPALDADO");
  expect(evaluar("2026-12-13").ok).toBe(false);
  expect(evaluar(url).ok).toBe(true);
  expect(evaluar("25 contratos", [{ totalContratos: 25 }]).ok).toBe(true);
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

test.each([
  "https://www.dane.gov.co/index.php/estadisticas-por-tema/precios-y-costos",
  "https://www.homecenter.com.co/homecenter-co/product/12345/cemento-gris-50kg",
  "https://www.eltiempo.com/economia/sectores/precio-del-cemento-en-colombia",
  "https://www.mercadolibre.com.co/cemento-gris-argos-50-kg/p/MCO123456",
])("la autorización de %s solo cubre la URL exacta", (fuente) => {
  const evaluar = (texto: string, autorizada: boolean) =>
    evaluarGuardaSalida({
      texto,
      urlBase: "https://control.example",
      resultadosHerramientas: autorizada
        ? [
            {
              herramienta: "buscar_en_la_web",
              salida: { resultados: [{ titulo: "Fuente", url: fuente }] },
            },
          ]
        : [],
    }).violaciones.map((v) => v.codigo);
  expect(evaluar(fuente, false)).toContain("ENLACE_NO_AUTORIZADO");
  expect(evaluar(fuente, true)).not.toContain("ENLACE_NO_AUTORIZADO");
  expect(evaluar(`AGU-01\n${fuente}`, true)).toContain("CODIGO_RUBRO_INTERNO");
  expect(evaluar(`Bearer ${crypto.randomUUID()}\n${fuente}`, true)).toContain(
    "SECRETO_O_CREDENCIAL",
  );
});

test("descarta fuentes con parámetros o fragmentos antes de autorizar su URL", async () => {
  const privadas = [`${url}?api_key=${crypto.randomUUID()}`, `${url}#AGU-01`];
  for (const fuente of privadas) {
    const guarda = evaluarGuardaSalida({
      texto: fuente,
      urlBase: "https://control.example",
      resultadosHerramientas: [
        {
          herramienta: "buscar_en_la_web",
          salida: { resultados: [{ titulo: "Fuente", url: fuente }] },
        },
      ],
    });
    expect(guarda.violaciones.map((v) => v.codigo)).toContain(
      "ENLACE_NO_AUTORIZADO",
    );
  }
  const resultado = await buscarEnWeb(
    { consulta },
    crypto.randomUUID(),
    async () =>
      Response.json({
        success: true,
        data: {
          web: [...privadas, url].map((url) => ({ url, title: "Fuente" })),
        },
      }),
  );
  expect(resultado.resultados).toEqual([{ titulo: "Fuente", url }]);
});

test("admite puntuación de cierre solo en citas de la URL exacta", () => {
  const evaluar = (texto: string) =>
    evaluarGuardaSalida({
      texto,
      resultadosHerramientas: evidencia,
      urlBase: "https://control.example",
    }).ok;
  for (const cita of [
    `${url}.`,
    `${url},`,
    `${url})`,
    `(${url}).`,
    `${url}?`,
    `${url}!`,
    `${url};`,
    `${url}:`,
    `“${url}”`,
    `«${url}»?!`,
    `"${url}"`,
    `‘${url}’`,
  ])
    expect(evaluar(cita)).toBe(true);
  for (const cita of [`${url}/otra.`, `${url}?a=1,`, `${url}#AGU-01)`])
    expect(evaluar(cita)).toBe(false);
});

test.each([
  [
    `sk_live_${crypto.randomUUID().replaceAll("-", "")}`,
    "SECRETO_O_CREDENCIAL",
  ],
  ["AGU-01", "CODIGO_RUBRO_INTERNO"],
] as const)("la URL autorizada conserva la guarda de %#", (segmento, codigo) => {
  const fuente = `https://example.com/p/${segmento}`;
  const evaluacion = evaluarGuardaSalida({
    texto: `Mira ${fuente}`,
    urlBase: "https://control.example",
    resultadosHerramientas: [
      {
        herramienta: "buscar_en_la_web",
        salida: { resultados: [{ titulo: "Fuente", url: fuente }] },
      },
    ],
  });
  const codigos = evaluacion.violaciones.map((v) => v.codigo);
  expect(codigos).not.toContain("ENLACE_NO_AUTORIZADO");
  expect(codigos).toContain(codigo);
});
