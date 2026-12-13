import { expect, test } from "bun:test";
import {
  asignarIdsOpacosProveedores,
  sanearContratos,
} from "./sanear-ids-proveedores";

test("asignarIdsOpacosProveedores es determinista por primer contrato e independiente del orden de entrada", () => {
  const entradasA = [
    { contratoId: "CO1.PCCNTR.200", clave: "secop-900001" },
    { contratoId: "CO1.PCCNTR.100", clave: "secop-900002" },
    { contratoId: "CO1.PCCNTR.300", clave: "secop-900002" },
  ];
  const entradasB = [...entradasA].reverse();
  const mapaA = asignarIdsOpacosProveedores(entradasA);
  const mapaB = asignarIdsOpacosProveedores(entradasB);
  expect([...mapaA.entries()]).toEqual([...mapaB.entries()]);
  expect(mapaA.get("secop-900002")).toBe("persona-1");
  expect(mapaA.get("secop-900001")).toBe("persona-2");
});

test("sanearContratos conserva personas jurídicas y sustituye códigos no verificados manteniendo agrupación", () => {
  const entrada = [
    {
      id: "CO1.PCCNTR.002",
      proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
    },
    {
      id: "CO1.PCCNTR.001",
      proveedor: { tipo: "otro", id: "secop-7000002", nombre: "JUNTA" },
    },
    {
      id: "CO1.PCCNTR.003",
      proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
    },
    {
      id: "CO1.PCCNTR.004",
      proveedor: {
        tipo: "juridica",
        id: "900123456",
        nombre: "EMPRESA S.A.S.",
      },
    },
  ];
  const { contratos, reemplazados, proveedoresUnicos } =
    sanearContratos(entrada);
  expect(reemplazados).toBe(3);
  expect(proveedoresUnicos).toBe(2);
  expect(contratos[1].proveedor.id).toBe("persona-1");
  expect(contratos[0].proveedor.id).toBe("persona-2");
  expect(contratos[2].proveedor.id).toBe("persona-2");
  expect(contratos[3].proveedor.id).toBe("900123456");
  expect(JSON.stringify(contratos)).not.toMatch(/secop-\d+/i);
});
