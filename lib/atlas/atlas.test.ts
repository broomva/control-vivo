import { expect, test } from "bun:test";
import type { Tablero } from "@control-vivo/ontology";
import tvec from "../../public/datos/tvec-por-departamento.json";
import { exportar } from "../../scripts/atlas/exportar-tvec";
import { flujo } from "./flujo";
import { ubicacion } from "./territorio";

test("el flujo conserva el total, el gasto y los pagos del tablero en pesos enteros", () => {
  const tablero: Tablero = {
    workspaceId: "demo",
    nombre: "Prueba",
    perfil: "pnud_popp",
    actualizadoEn: "",
    alertasAbiertas: 0,
    totalComprometidoCop: "9007199254740993",
    facturadoCop: "15",
    rubros: ["Agua", "Salud"].map((nombre) => ({
      nombre,
      rubroId: nombre,
      codigo: nombre,
      frente: "Atención",
      esReserva: false,
      topeBps: 5000,
      topeCop: "4503599627370496",
      apartadaCop: "2",
      contratadaCop: "3",
      pagadaCop: "5",
      disponibleCop: "4503599627370486",
      sinRespaldoCop: "0",
      congelado: false,
    })),
  };
  const datos = flujo(tablero);
  expect(datos.total).toBe(tablero.totalComprometidoCop);
  expect(datos.pagado).toBe("10");
  expect(datos.asignado).toBe("20");
  expect(datos.rubros.map((r) => r.tope)).toEqual(
    tablero.rubros.map((r) => r.topeCop),
  );
});
test("cada municipio de la emergencia de muestra tiene posición", () => {
  for (const nombre of ["San Rafael del Río (demo)"])
    expect(ubicacion(nombre)).toBeDefined();
  expect(ubicacion("Desconocido")).toBeUndefined();
});
test("la exportación TVEC usa solo agregados conocidos", async () => {
  const fila = tvec.datos[0];
  const salida = await exportar(async (sql) => {
    expect(sql).toContain("quantileExact");
    return [
      { ...fila, entidad: "Entidad ficticia" },
      { ...fila, departamento: "Desconocido" },
    ];
  });
  expect(salida.datos).toEqual([fila]);
});
