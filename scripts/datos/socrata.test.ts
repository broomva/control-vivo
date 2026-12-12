import { describe, expect, test } from "bun:test";
import {
  consultarConteo,
  consultarPaginado,
  consultarPorLista,
  type FetchLike,
} from "./socrata";

function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("socrata · verificación de paginación offline", () => {
  test("completa paginación multipágina cuando count(*) y claves únicas coinciden", async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("$select") === "count(*) as total") {
        return respuestaJson([{ total: "3" }]);
      }
      const offset = Number(url.searchParams.get("$offset") ?? "0");
      if (offset === 0) {
        return respuestaJson([{ id_contrato: "C-1" }, { id_contrato: "C-2" }]);
      }
      if (offset === 2) {
        return respuestaJson([{ id_contrato: "C-3" }]);
      }
      return respuestaJson([]);
    };

    const filas = await consultarPaginado<{ id_contrato: string }>(
      {
        datasetId: "jbjy-vk9h",
        select: ["id_contrato"],
        order: "id_contrato",
        tamanoPagina: 2,
        claveUnica: "id_contrato",
      },
      { fetchImpl: mockFetch, esperaBaseMs: 0 },
    );
    expect(filas.map((f) => f.id_contrato)).toEqual(["C-1", "C-2", "C-3"]);
  });

  test("falla si una página corta trunca silenciosamente los resultados frente a count(*)", async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("$select") === "count(*) as total") {
        return respuestaJson([{ total: "5" }]);
      }
      return respuestaJson([{ id_contrato: "C-1" }, { id_contrato: "C-2" }]);
    };

    await expect(
      consultarPaginado(
        {
          datasetId: "jbjy-vk9h",
          select: ["id_contrato"],
          order: "id_contrato",
          tamanoPagina: 3,
        },
        { fetchImpl: mockFetch, esperaBaseMs: 0 },
      ),
    ).rejects.toThrow(/Paginación truncada/);
  });

  test("falla si una página intermedia llega vacía cuando aún faltan filas", async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("$select") === "count(*) as total") {
        return respuestaJson([{ total: "4" }]);
      }
      const offset = Number(url.searchParams.get("$offset") ?? "0");
      if (offset === 0) {
        return respuestaJson([{ id_contrato: "C-1" }, { id_contrato: "C-2" }]);
      }
      return respuestaJson([]);
    };

    await expect(
      consultarPaginado(
        {
          datasetId: "jbjy-vk9h",
          select: ["id_contrato"],
          order: "id_contrato",
          tamanoPagina: 2,
        },
        { fetchImpl: mockFetch, esperaBaseMs: 0 },
      ),
    ).rejects.toThrow(/página vacía/);
  });

  test("falla si hay id_contrato duplicados entre páginas", async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("$select") === "count(*) as total") {
        return respuestaJson([{ total: "3" }]);
      }
      const offset = Number(url.searchParams.get("$offset") ?? "0");
      if (offset === 0) {
        return respuestaJson([{ id_contrato: "C-1" }, { id_contrato: "C-2" }]);
      }
      return respuestaJson([{ id_contrato: "C-2" }]);
    };

    await expect(
      consultarPaginado(
        {
          datasetId: "jbjy-vk9h",
          select: ["id_contrato"],
          order: "id_contrato",
          tamanoPagina: 2,
          claveUnica: "id_contrato",
        },
        { fetchImpl: mockFetch, esperaBaseMs: 0 },
      ),
    ).rejects.toThrow(/duplicada/);
  });

  test("consultarPorLista falla si un lote RUES devuelve vacío pese a count(*) > 0 (nunca fabrica SIN_REGISTRO_ABIERTO)", async () => {
    const mockFetch: FetchLike = async (input) => {
      const url = new URL(String(input));
      if (url.searchParams.get("$select") === "count(*) as total") {
        return respuestaJson([{ total: "2" }]);
      }
      return respuestaJson([]);
    };

    await expect(
      consultarPorLista(
        "c82u-588k",
        "numero_identificacion",
        ["900000010", "800000020"],
        ["numero_identificacion"],
        "numero_identificacion",
        { fetchImpl: mockFetch, esperaBaseMs: 0 },
      ),
    ).rejects.toThrow(/Paginación truncada/);
  });

  test("consultarConteo rechaza respuestas mal formadas", async () => {
    const mockFetch: FetchLike = async () =>
      respuestaJson([{ total: "no-es-numero" }]);
    await expect(
      consultarConteo("jbjy-vk9h", undefined, {
        fetchImpl: mockFetch,
        esperaBaseMs: 0,
      }),
    ).rejects.toThrow(/count\(\*\)/);
  });
});
