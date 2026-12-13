import { describe, expect, test } from "bun:test";
import { evaluarGuardaSalida } from "./guarda-salida";
import {
  construirSolicitudJuez,
  crearJuezCifras,
  evidenciaSinCamposExcluidos,
  leerVeredicto,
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

function respuestaApi(input: unknown, ok = true): typeof fetch {
  return (async () =>
    new Response(
      JSON.stringify({
        content: [{ type: "tool_use", name: "veredicto_cifras", input }],
      }),
      { status: ok ? 200 : 500 },
    )) as unknown as typeof fetch;
}

describe("guarda de cifras con juez", () => {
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

  test("con las cifras aprobadas por el juez, el mismo borrador pasa", () => {
    const guarda = evaluarGuardaSalida({
      texto: BORRADOR_SISMO,
      resultadosHerramientas: RESUMEN,
      urlBase: URL_BASE,
      cifrasAprobadasPorJuez: true,
    });
    expect(guarda.ok).toBe(true);
  });

  test("la aprobación del juez no levanta las demás reglas", () => {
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

describe("crearJuezCifras", () => {
  const entrada = { texto: BORRADOR_SISMO, resultadosHerramientas: RESUMEN };

  test("sin clave falla cerrado sin llamar a la API", async () => {
    let llamadas = 0;
    const juez = crearJuezCifras({
      claveApi: undefined,
      fetch: (async () => {
        llamadas++;
        return new Response("{}");
      }) as unknown as typeof fetch,
    });
    expect(await juez(entrada)).toMatchObject({
      respaldado: false,
      motivo: "sin_clave",
    });
    expect(llamadas).toBe(0);
  });

  test("error HTTP, excepción o respuesta inválida fallan cerrado", async () => {
    const casos: [typeof fetch, string][] = [
      [
        respuestaApi({ respaldado: true, cifrasSinRespaldo: [] }, false),
        "error",
      ],
      [
        (async () => {
          throw new Error("red");
        }) as unknown as typeof fetch,
        "error",
      ],
      [respuestaApi({ respaldado: "sí" }), "respuesta_invalida"],
    ];
    for (const [fetchFalso, motivo] of casos) {
      const juez = crearJuezCifras({ claveApi: "k", fetch: fetchFalso });
      expect(await juez(entrada)).toMatchObject({ respaldado: false, motivo });
    }
  });

  test("aprueba solo con respaldado true y sin cifras listadas", async () => {
    const aprueba = crearJuezCifras({
      claveApi: "k",
      fetch: respuestaApi({ respaldado: true, cifrasSinRespaldo: [] }),
    });
    expect(await aprueba(entrada)).toMatchObject({
      respaldado: true,
      motivo: "modelo",
    });
    const contradictorio = crearJuezCifras({
      claveApi: "k",
      fetch: respuestaApi({ respaldado: true, cifrasSinRespaldo: ["979"] }),
    });
    expect((await contradictorio(entrada)).respaldado).toBe(false);
  });

  test("leerVeredicto exige el uso de la herramienta", () => {
    expect(leerVeredicto({ content: [{ type: "text", text: "sí" }] })).toBe(
      null,
    );
    expect(leerVeredicto(null)).toBe(null);
  });
});

describe("evidencia enviada al juez", () => {
  test("quita NIT, teléfonos, tokens y códigos a cualquier profundidad", () => {
    const limpia = evidenciaSinCamposExcluidos([
      {
        nitProveedor: "900123456",
        telefono: "3001234567",
        contratos: [{ valorCop: "5000", documentoProveedor: "1012345678" }],
        token: "abc",
        totalContratos: 2,
      },
    ]);
    expect(limpia).toEqual([
      { contratos: [{ valorCop: "5000" }], totalContratos: 2 },
    ]);
  });

  test("la solicitud usa el modelo dado, temperatura 0 y herramienta forzada", () => {
    const solicitud = construirSolicitudJuez("claude-haiku-5-5", "t", [
      { nit: "900123456", totalContratos: 3 },
    ]);
    expect(solicitud.model).toBe("claude-haiku-5-5");
    expect(solicitud.temperature).toBe(0);
    expect(solicitud.tool_choice).toEqual({
      type: "tool",
      name: "veredicto_cifras",
    });
    const contenido = solicitud.messages[0]?.content ?? "";
    expect(contenido).not.toContain("900123456");
    expect(contenido).toContain("totalContratos");
  });
});
