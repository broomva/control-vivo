import { expect, test } from "bun:test";
import { adiciones } from "./adiciones";
import { limitarSondeo } from "./sondear-croma";

const evento = {
  id_contrato: "A",
  identificador: "evt-a",
  tipo: "Adicion en el valor",
  fecharegistro: "2026-09-02",
};
const version = {
  id_contrato: "A",
  identificador_modificacion: "evt-a",
  estado_modificacion: "Cancelado",
  valor_modificacion: "9007199254740993.7",
  dias_extendidos: "5.00",
};

test("separa el valor registrado del incremento y evita sumar plazos acumulados", () => {
  const datos = adiciones(
    ["B", "A"],
    [
      { id_contrato: "A", dias_adicionados: "7" },
      { id_contrato: "B", dias_adicionados: "0" },
    ],
    [
      evento,
      {
        ...evento,
        identificador: "evt-b",
        tipo: "Modificacion General",
        fecharegistro: "2026-09-01",
      },
    ],
    [version],
    "2026-10-01",
  );
  const [a, b] = datos.contratos;
  expect(a).toMatchObject({
    id: "A",
    adicionesEnValor: 1,
    valorAdicionadoCop: null,
    diasAdicionados: 7,
  });
  expect(a.cambios[0].version).toBeNull();
  expect(a.cambios[1].version).toMatchObject({
    estado: "Cancelado",
    valorModificacionCop: "9007199254740994",
    diasExtendidos: 5,
  });
  expect(b).toMatchObject({ id: "B", cambios: [], diasAdicionados: 0 });
});

test("no atribuye a otro contrato una versión ni oculta faltantes o duplicados", () => {
  const plazos = [{ id_contrato: "A" }];
  expect(() => adiciones(["A"], [], [], [], "")).toThrow("Plazos");
  expect(() =>
    adiciones(["A"], plazos, [evento], [{ ...version, id_contrato: "B" }], ""),
  ).toThrow("Modificación");
  expect(() => adiciones(["A"], plazos, [evento, evento], [], "")).toThrow(
    "Modificación",
  );
});

test("el sondeo cuenta fallas y solo devuelve estado y conteo, sin divulgar respuestas", async () => {
  let envios = 0;
  const cliente = limitarSondeo(async () => {
    envios++;
    if (envios === 1) return new Response("no disponible", { status: 400 });
    return Response.json({
      data: { total: 1, results: [{ contenido: "ejemplo" }] },
    });
  });
  expect(await cliente.consultar("ejemplo", {})).toEqual({ estado: 400 });
  for (let n = 1; n < 80; n++)
    expect(await cliente.consultar("ejemplo", {})).toEqual({
      estado: 200,
      total: 1,
      encontrado: undefined,
    });
  await expect(cliente.consultar("ejemplo", {})).rejects.toThrow("Límite");
  expect(envios).toBe(80);
});
