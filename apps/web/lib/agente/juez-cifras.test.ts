import { describe, expect, test } from "bun:test";
import { evaluarGuardaSalida } from "./guarda-salida";
import {
  CRITERIOS_RELACION,
  cifrasConContexto,
  construirEstado,
  crearJuezCifras,
  decidir,
  evidenciaParaJuez,
  LIMITE_EVIDENCIA_JUEZ,
  MAX_CIFRAS,
  type RelacionCifra,
  UMBRAL_CONFIANZA,
} from "./juez-cifras";

const URL_BASE = "https://control-vivo.example";

// Forma del resumen real: la fecha del sismo solo aparece en textos.
const RESUMEN = [
  {
    seccion: "resumen",
    filtro: "Contratos firmados desde el sismo del 10 de agosto de 2026",
    totalContratos: 979,
    advertencias: ["El corte cubre contratos desde el 10 de agosto de 2026."],
  },
];
// Borrador que la guarda rechazó en producción el 13 de diciembre (422).
const BORRADOR_SISMO =
  "Desde el sismo del 10 de agosto se firmaron 979 contratos.";

type Enviado = {
  model?: string;
  state: unknown;
  questions: Record<string, unknown>;
};

/** `fetch` falso con la forma documentada de POST /v1/systemone. */
function apiFalsa(
  respuesta: (enviado: Enviado) => Record<string, [RelacionCifra, number]>,
  estado = 200,
) {
  const enviados: Enviado[] = [];
  const urls: string[] = [];
  const cabeceras: Record<string, string>[] = [];
  const fetch = (async (url: string, init?: RequestInit) => {
    urls.push(url);
    cabeceras.push(init?.headers as Record<string, string>);
    const enviado = JSON.parse(String(init?.body)) as Enviado;
    enviados.push(enviado);
    const answers = Object.fromEntries(
      Object.entries(respuesta(enviado)).map(([id, [eleccion, confianza]]) => [
        id,
        {
          type: "choice",
          choice: eleccion,
          confidence: confianza,
          probabilities: {
            respalda: 0,
            contradice: 0,
            no_dice: 0,
            [eleccion]: Math.min(Math.max(confianza, 0), 1),
          },
        },
      ]),
    );
    return new Response(
      JSON.stringify({
        model: enviado.model ?? "jev-latest",
        answers,
        usage: { input_tokens: 10, output_tokens: 2 },
      }),
      { status: estado, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof globalThis.fetch;
  return { fetch, enviados, urls, cabeceras };
}

const todas = (relacion: RelacionCifra, confianza: number) => (e: Enviado) =>
  Object.fromEntries(
    Object.keys(e.questions).map((id) => [
      id,
      [relacion, confianza] as [RelacionCifra, number],
    ]),
  );

const entrada = { texto: BORRADOR_SISMO, resultadosHerramientas: RESUMEN };

describe("guarda de cifras con la compuerta Jev", () => {
  test("el caso de producción solo falla por NUMERO_NO_RESPALDADO", () => {
    const guarda = evaluarGuardaSalida({
      texto: BORRADOR_SISMO,
      resultadosHerramientas: RESUMEN,
      urlBase: URL_BASE,
    });
    expect(guarda.ok).toBe(false);
    expect(guarda.violaciones.map((v) => v.codigo)).toEqual([
      "NUMERO_NO_RESPALDADO",
    ]);
  });

  test("con las cifras aprobadas por la compuerta, el mismo borrador pasa", () => {
    const guarda = evaluarGuardaSalida({
      texto: BORRADOR_SISMO,
      resultadosHerramientas: RESUMEN,
      urlBase: URL_BASE,
      cifrasAprobadasPorJuez: true,
    });
    expect(guarda.ok).toBe(true);
  });

  test("la aprobación no levanta las demás reglas", () => {
    for (const texto of [
      "Llame al +57 300 123 45 67 para más detalles.",
      "Ese contratista es corrupto.",
      "Revise https://evil.site/x para más datos.",
    ]) {
      const guarda = evaluarGuardaSalida({
        texto,
        resultadosHerramientas: RESUMEN,
        urlBase: URL_BASE,
        cifrasAprobadasPorJuez: true,
      });
      expect(guarda.ok).toBe(false);
      expect(
        guarda.violaciones.some((v) => v.codigo !== "NUMERO_NO_RESPALDADO"),
      ).toBe(true);
    }
  });
});

describe("crearJuezCifras sobre la API de TypeSafe", () => {
  test("envía una pregunta Choice por cifra, en una sola solicitud", async () => {
    const api = apiFalsa(todas("respalda", 0.97));
    const juez = crearJuezCifras({
      claveApi: " k\n",
      modelo: "jev-1.14.0",
      fetch: api.fetch,
    });
    const veredicto = await juez({
      texto:
        "Resumen del corte.\n1. Se firmaron 979 contratos.\n2. Desde el 10 de agosto.",
      resultadosHerramientas: RESUMEN,
    });
    expect(veredicto).toEqual({
      respaldado: true,
      cifrasRevisadas: 2,
      cifrasSinRespaldo: 0,
      motivo: "modelo",
    });
    expect(api.enviados).toHaveLength(1);
    expect(api.urls).toEqual(["https://api.typesafe.ai/v1/systemone"]);
    expect(api.cabeceras[0]?.authorization).toBe("Bearer k");
    const [enviado] = api.enviados;
    expect(enviado?.model).toBe("jev-1.14.0");
    expect(Object.keys(enviado?.questions ?? {})).toEqual([
      "cifra_0",
      "cifra_1",
    ]);
    expect(enviado?.questions.cifra_0).toMatchObject({
      type: "choice",
      criteria: CRITERIOS_RELACION,
    });
    expect(JSON.stringify(enviado?.questions.cifra_0)).toContain(
      "Se firmaron ⟦979⟧ contratos.",
    );
    expect(JSON.stringify(enviado?.questions.cifra_1)).toContain(
      "Desde el ⟦10⟧ de agosto.",
    );
  });

  test("una cifra que no sale `respalda`, o con confianza baja, detiene el borrador", async () => {
    for (const [relacion, confianza] of [
      ["no_dice", 0.95],
      ["contradice", 0.99],
      ["respalda", UMBRAL_CONFIANZA - 0.01],
    ] as const) {
      const api = apiFalsa(todas(relacion, confianza));
      const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
      expect(await juez(entrada)).toMatchObject({
        respaldado: false,
        cifrasRevisadas: 2,
        cifrasSinRespaldo: 2,
        motivo: "modelo",
      });
    }
  });

  test("falla cerrado sin clave, sin cifras, con demasiadas cifras, con evidencia extensa o con error de la API", async () => {
    const api = apiFalsa(todas("respalda", 0.99));
    expect(
      await crearJuezCifras({ claveApi: undefined, fetch: api.fetch })(entrada),
    ).toMatchObject({
      respaldado: false,
      motivo: "sin_clave",
    });
    expect(
      await crearJuezCifras({ claveApi: "  \n", fetch: api.fetch })(entrada),
    ).toMatchObject({ respaldado: false, motivo: "sin_clave" });
    const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
    expect(
      await juez({
        texto: "Sin cifras aquí.",
        resultadosHerramientas: RESUMEN,
      }),
    ).toMatchObject({
      respaldado: false,
      motivo: "sin_cifras",
    });
    const muchas = `Valores: ${Array.from({ length: MAX_CIFRAS + 1 }, (_, i) => i + 1).join(", ")}.`;
    expect(
      await juez({ texto: muchas, resultadosHerramientas: RESUMEN }),
    ).toMatchObject({
      respaldado: false,
      cifrasRevisadas: 0,
      motivo: "demasiadas_cifras",
    });
    // Un recorte dejaría `"totalContratos":979` de un 9790: nunca se recorta.
    const extensa = [
      {
        filtro: "contratos del corte ".repeat(LIMITE_EVIDENCIA_JUEZ / 10),
        totalContratos: 9790,
      },
    ];
    expect(
      await juez({
        texto: "Se firmaron 979 contratos.",
        resultadosHerramientas: extensa,
      }),
    ).toMatchObject({
      respaldado: false,
      cifrasRevisadas: 0,
      motivo: "evidencia_extensa",
    });
    expect(api.enviados).toHaveLength(0);

    const caida = apiFalsa(todas("respalda", 0.99), 401);
    expect(
      await crearJuezCifras({ claveApi: "k", fetch: caida.fetch })(entrada),
    ).toMatchObject({ respaldado: false, motivo: "error" });
    const red = crearJuezCifras({
      claveApi: "k",
      fetch: (async () => {
        throw new Error("red");
      }) as unknown as typeof globalThis.fetch,
    });
    expect(await red(entrada)).toMatchObject({
      respaldado: false,
      motivo: "error",
    });
  });

  test("una confianza fuera de [0, 1] falla cerrado aunque diga `respalda`", async () => {
    for (const confianza of [1.2, -0.1, Number.POSITIVE_INFINITY]) {
      const api = apiFalsa(todas("respalda", confianza));
      const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
      expect(await juez(entrada)).toMatchObject({
        respaldado: false,
        motivo: "error",
      });
    }
  });

  test("una respuesta sin la pregunta esperada o fuera del esquema falla cerrado", async () => {
    const vacia = apiFalsa(() => ({}));
    expect(
      await crearJuezCifras({ claveApi: "k", fetch: vacia.fetch })(entrada),
    ).toMatchObject({ respaldado: false, motivo: "error" });
    const fuera = apiFalsa((e) =>
      Object.fromEntries(
        Object.keys(e.questions).map((id) => [
          id,
          ["quizas" as RelacionCifra, 0.99] as [RelacionCifra, number],
        ]),
      ),
    );
    expect(
      await crearJuezCifras({ claveApi: "k", fetch: fuera.fetch })(entrada),
    ).toMatchObject({ respaldado: false, motivo: "error" });
  });
});

describe("piezas de la compuerta", () => {
  test("cada cifra lleva su fragmento, sin depender de cortar frases", () => {
    expect(
      cifrasConContexto(
        "Se firmaron 8. $ 12 millones quedaron pendientes.",
      ).map((c) => c.fragmento),
    ).toEqual([
      "Se firmaron ⟦8⟧. $ 12 millones quedaron pendientes.",
      "Se firmaron 8. $ ⟦12⟧ millones quedaron pendientes.",
    ]);
    const fecha = cifrasConContexto(
      "Desde el 10 de ago. de 2026 se firmaron 979 contratos.",
    );
    expect(fecha.map((c) => c.cifra)).toEqual(["10", "2026", "979"]);
    expect(fecha[2]?.fragmento).toBe(
      "Desde el 10 de ago. de 2026 se firmaron ⟦979⟧ contratos.",
    );
    expect(
      cifrasConContexto(
        "Hola.\n1. Van 979 contratos.\n2. Por $ 3.046.774.881 COP.",
      ).map((c) => c.cifra),
    ).toEqual(["979", "3.046.774.881"]);
    // Dígitos de ancho completo e invisibles se leen como los lee la guarda.
    expect(
      cifrasConContexto(
        "Se firmaron 979 contratos con ９９ proveedores y 4\u200B2 entidades.",
      ).map((c) => c.cifra),
    ).toEqual(["979", "99", "42"]);
  });

  test("decidir exige todas `respalda` sobre el umbral y al menos una respuesta", () => {
    expect(decidir([])).toEqual({ respaldado: false, cifrasSinRespaldo: 0 });
    expect(
      decidir([
        { choice: "respalda", confidence: 0.9 },
        { choice: "respalda", confidence: Number.NaN },
      ]).respaldado,
    ).toBe(false);
  });

  test("la evidencia quita NIT, teléfonos, tokens y códigos a cualquier profundidad", () => {
    expect(
      evidenciaParaJuez([
        {
          nitProveedor: "900123456",
          telefono: "3001234567",
          contratos: [{ valorCop: "5000", documentoProveedor: "1012345678" }],
          token: "abc",
          totalContratos: 2,
        },
      ]),
    ).toEqual([{ contratos: [{ valorCop: "5000" }], totalContratos: 2 }]);
    const estado = construirEstado("t", [
      { nit: "900123456", totalContratos: 3 },
    ]);
    expect(JSON.stringify(estado)).not.toContain("900123456");
  });

  test("los textos de la evidencia pierden documentos, teléfonos y secretos", async () => {
    const api = apiFalsa(todas("respalda", 0.99));
    const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
    await juez({
      texto: "Se firmaron 979 contratos.",
      resultadosHerramientas: [
        {
          filtro: "Contratos del proveedor con NIT 900.123.456-7",
          advertencias: [
            "Contacto +57 300 123 45 67",
            "contraseña: girasol",
            3001234567,
          ],
          totalContratos: 979,
        },
      ],
    });
    const enviado = JSON.stringify(api.enviados[0]?.state);
    for (const privado of [
      "900.123.456",
      "300 123 45 67",
      "girasol",
      "3001234567",
    ]) {
      expect(enviado).not.toContain(privado);
    }
    expect(enviado).toContain("[reservado]");
    expect(enviado).toContain('"totalContratos":979');
  });

  test("una clave privada o un valor que JSON no serializa fallan cerrado sin enviar", async () => {
    const api = apiFalsa(todas("respalda", 0.99));
    const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
    expect(
      await juez({
        texto: "Se firmaron 979 contratos.",
        resultadosHerramientas: [
          { "+57 300 123 45 67": { totalContratos: 979 } },
        ],
      }),
    ).toMatchObject({ respaldado: false, motivo: "dato_privado" });
    expect(
      await juez({
        texto: "Se firmaron 979 contratos.",
        resultadosHerramientas: [{ totalContratos: 979n }],
      }),
    ).toMatchObject({ respaldado: false, motivo: "error" });
    expect(api.enviados).toHaveLength(0);
  });

  test("si el cuerpo aún lleva un documento o teléfono, falla cerrado sin enviar", async () => {
    const api = apiFalsa(todas("respalda", 0.99));
    const juez = crearJuezCifras({ claveApi: "k", fetch: api.fetch });
    expect(
      await juez({
        texto: "Llame al 3001234567; hay 979 contratos.",
        resultadosHerramientas: RESUMEN,
      }),
    ).toMatchObject({
      respaldado: false,
      cifrasRevisadas: 0,
      motivo: "dato_privado",
    });
    expect(api.enviados).toHaveLength(0);
  });

  test("las marcas ⟦ ⟧ del borrador no se confunden con la de la compuerta", () => {
    expect(cifrasConContexto("Hubo ⟦12⟧ y 979 contratos.")[1]?.fragmento).toBe(
      "Hubo 12 y ⟦979⟧ contratos.",
    );
    // Dos cifras marcadas no se funden en «12,979».
    expect(
      cifrasConContexto("Contratos por municipio: ⟦12⟧,⟦979⟧.").map(
        (c) => c.cifra,
      ),
    ).toEqual(["12", "979"]);
  });

  test("los valores públicos salen intactos; un valor privado se reserva completo", () => {
    expect(
      evidenciaParaJuez([
        {
          filtro: "Valor total: 10⁹ COP",
          advertencias: ["NIT 900.123.456-7 del proveedor"],
          totalContratos: 979,
        },
      ]),
    ).toEqual([
      {
        filtro: "Valor total: 10⁹ COP",
        advertencias: ["[reservado]"],
        totalContratos: 979,
      },
    ]);
  });
});
