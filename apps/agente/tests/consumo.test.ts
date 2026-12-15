import { expect, test } from "bun:test";
import { consumoModelo, estadoPresupuesto } from "../agent/lib/consumo";

const hash = "a".repeat(64);
test("avisa al reservar el 80% y no suma otra reserva al agotar el cupo", () => {
  const datos = {
    duplicado: false,
    permitidoPorCuota: true,
    presupuestoModeloDisponible: true,
    llamadasModeloUsuarioHoy: 19,
    topeModeloUsuarioDiario: 25,
    llamadasModeloHoy: 40,
    topeModeloDiario: 200,
  };
  expect(estadoPresupuesto(hash, datos)?.persona).toEqual({
    usados: 20,
    tope: 25,
    estado: "aviso",
  });
  expect(
    estadoPresupuesto(hash, { ...datos, duplicado: true }),
  ).toBeUndefined();
  expect(
    estadoPresupuesto(hash, {
      ...datos,
      presupuestoModeloDisponible: false,
      llamadasModeloUsuarioHoy: 25,
    })?.persona,
  ).toEqual({ usados: 25, tope: 25, estado: "agotado" });
});
test("costo ausente es desconocido, sin filtrar datos del proveedor", () => {
  const usage = {
    inputTokens: 444,
    outputTokens: 21,
    cacheReadTokens: 20,
    cacheWriteTokens: 4,
    contenido: "privado",
  };
  expect(consumoModelo(hash, { kind: "model", usage })).toEqual({
    usuario: hash.slice(0, 16),
    entrada: 444,
    salida: 21,
    cacheLectura: 20,
    cacheEscritura: 4,
    usd: null,
  });
  expect(
    consumoModelo(hash, { kind: "model", usage: { ...usage, costUsd: 0.01 } })
      ?.usd,
  ).toBe(0.01);
  expect(consumoModelo("invalido", { kind: "model", usage })).toBeUndefined();
});
