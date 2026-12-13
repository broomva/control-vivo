import { expect, test } from "bun:test";
import { ACCIONES, type Tablero } from "@control-vivo/ontology";
import { flujo } from "./flujo";
import { contratos, grafoTipos } from "./grafo";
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
    facturadoEnRevisionCop: "0",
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
  const retiro = flujo(
    tablero,
    {
      actores: [{ nombre: "Fondo", actorId: "fondo" }],
      compromisos: [{ actorId: "fondo", montoCop: "9007199254740983" }],
      asignaciones: [],
      proveedores: [],
      facturas: [],
      alertas: [],
      necesidades: undefined,
    },
    "fondo",
  );
  expect(retiro.total).toBe("10");
  expect(retiro.rubros[0]).toMatchObject({
    tope: "5",
    congelado: true,
    exceso: "5",
    libre: "0",
  });
  expect(retiro.pagado).toBe(datos.pagado);
  expect(datos.total).toBe(tablero.totalComprometidoCop);
  expect(datos.pagado).toBe("10");
  expect(datos.asignado).toBe("20");
  expect(datos.rubros.map((r) => r.tope)).toEqual(
    tablero.rubros.map((r) => r.topeCop),
  );
});
test("el municipio de la semilla no tiene una ubicación inventada", () => {
  for (const nombre of ["San Rafael del Río (demo)"])
    expect(ubicacion(nombre)).toBeUndefined();
  expect(ubicacion("Desconocido")).toBeUndefined();
});
test("el grafo contiene todas las acciones del registro y sus contratos", () => {
  const definiciones = contratos();
  const grafo = grafoTipos(definiciones);
  for (const a of ACCIONES) {
    expect(grafo.aristas.some((e) => e.id === a.id)).toBe(true);
    expect(definiciones.find((d) => d.id === a.id)?.roles).toEqual(a.roles);
  }
  expect(grafo.nodos.map((n) => n.id)).toEqual(
    expect.arrayContaining([
      "actor",
      "compromiso",
      "rubro",
      "proveedor",
      "asignacion",
      "factura",
      "recibido",
      "pago",
      "alerta",
      "evento",
    ]),
  );
});
