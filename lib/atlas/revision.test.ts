import { expect, test } from "bun:test";
import { fondoPrueba } from "./__fixtures__/fondo";
import { muestra } from "./__fixtures__/sismo";
import { actorMesa, proveedorMesa } from "./datos";
import { agruparProveedores } from "./flujo";
import { esLectura } from "./fondo";
import { compactar, fondos } from "./fondos";
import { validarReproduccion } from "./opcionales";
import {
  conDecisiones,
  explicaciones,
  limiteLegible,
  nombreRubro,
} from "./reproduccion";
import { enlacePublico, type Reproduccion } from "./sismo";

const grupo = { n: 0, valorCop: "0" };
const contrato = {
  ...muestra.contratos[0],
  valorCop: "0",
  pagadoCop: "0",
  facturadoCop: "0",
};
const motor: Reproduccion = {
  corteDatos: muestra.meta.corteDatos,
  motorCommit: "prueba",
  limites: ["Prueba"],
  porAlerta: [
    { ...grupo, codigo: "PROVEEDOR_EN_REVISION", origen: "dato_no_publico" },
  ],
  totales: {
    valorCop: "0",
    contratos: 1,
    permitidos: grupo,
    bloqueados: grupo,
    revision: { ...grupo, soloPorDatoNoPublico: grupo },
    noEvaluados: { n: 1, valorCop: "0" },
  },
  contratos: [
    {
      id: contrato.id,
      decision: "no_evaluado",
      rubro: "SIN_MAPEO",
      motivo: "MONTO_CERO",
      valorCop: "0",
      alertas: [],
    },
  ],
};

test("la reproducción opcional descarta estructuras dañadas", () => {
  expect(
    validarReproduccion(motor, motor.corteDatos, [contrato]),
  ).toBeDefined();
  for (const valor of [
    null,
    {},
    { ...motor, contratos: [{}] },
    { ...motor, limites: 3 },
    { ...motor, porAlerta: null },
    { ...motor, totales: {} },
  ])
    expect(
      validarReproduccion(valor, motor.corteDatos, [contrato]),
    ).toBeUndefined();
});
test("una decisión por monto cero queda seleccionable sin dibujar un pago", () => {
  const base = fondos(muestra.flujo, [contrato], false);
  const red = conDecisiones(base, [contrato], motor);
  const vista = compactar(
    red,
    [...muestra.flujo.capas.slice(0, -1), "decision"],
    "",
    3,
  );
  const nodo = vista.columnas.at(-1)?.[0];
  expect(nodo?.etiqueta).toBe("Sin evaluar");
  expect(vista.porNodo.get(nodo?.id ?? "")).toEqual(new Set([contrato.id]));
  expect(vista.pasos).toHaveLength(0);
  expect(explicaciones(motor.contratos[0], motor)[0]).toContain("cero");
});
test("las filas y los límites no imprimen códigos ni atribuyen al proveedor los datos faltantes", () => {
  const texto = explicaciones(
    {
      id: contrato.id,
      rubro: "LOGISTICA",
      decision: "revision",
      alertas: ["PROVEEDOR_EN_REVISION", "CODIGO_NUEVO"],
    },
    motor,
  ).join(" ");
  expect(texto).toContain("sin dato público");
  expect(texto).not.toContain("_");
  expect(
    limiteLegible("PROVEEDOR_ACTIVIDAD_AJENA y CODIGO_NUEVO"),
  ).not.toContain("_");
  expect(nombreRubro("LOGISTICA")).toBe("Logística y operación");
  expect(nombreRubro("SIN_MAPEO")).toBe("sin rubro identificable");
});
test("se admiten solo enlaces https a los tres dominios públicos", () => {
  for (const host of [
    "www.datos.gov.co",
    "community.secop.gov.co",
    "www.contratos.gov.co",
  ])
    expect(enlacePublico(`https://${host}/`)).toBeDefined();
  for (const url of [
    "https://www.datos.gov.co.ejemplo.org/",
    "https://www.datos.gov.co@ejemplo.org",
    "http://www.datos.gov.co",
    "javascript:void(0)",
    "//www.datos.gov.co",
  ])
    expect(enlacePublico(url)).toBeUndefined();
});
test("la consulta del fondo rechaza respuestas incompletas y montos no enteros", () => {
  expect(esLectura(fondoPrueba)).toBe(true);
  for (const d of [
    null,
    {},
    { ...fondoPrueba, nodos: null },
    { ...fondoPrueba, enlaces: {} },
    { ...fondoPrueba, capas: "x" },
    { ...fondoPrueba, nodos: [{ ...fondoPrueba.nodos[0], valorCop: "1.5" }] },
  ])
    expect(esLectura(d)).toBe(false);
});
test("la Mesa descarta nombres antes de enviar las compras y consolida las personas naturales", () => {
  const proveedores = [
    {},
    { tipoPersona: "natural" },
    { tipoPersona: "juridica" },
  ].map((verificacion, i) =>
    proveedorMesa({
      verificacion,
      proveedorId: String(i),
      razonSocial: "Nombre de prueba",
    }),
  );
  expect(proveedores[0]).toEqual({
    proveedorId: "0",
    natural: true,
    nombre: "Personas naturales",
  });
  expect(
    actorMesa({ actorId: "A", nombre: "Nombre privado", tipo: "privado" }),
  ).toEqual({ actorId: "A", nombre: "Personas naturales" });
  expect(proveedores[2].nombre).toBe("Nombre de prueba");
  const grupos = agruparProveedores({
    proveedores,
    asignaciones: proveedores.map(({ proveedorId }) => ({
      proveedorId,
      actorId: "A",
      rubroId: "R",
      asignacionId: proveedorId,
      concepto: "Compra",
      municipio: "Municipio",
      montoCop: "1",
      pagadoCop: "0",
    })),
  });
  expect(grupos).toHaveLength(2);
  expect(grupos[0].compras).toHaveLength(2);
});
test("los límites de la simulación no exponen comandos, funciones ni identificadores", () => {
  expect(limiteLegible("motorCommit. bun run datos:reproducir")).toContain(
    "reglas vigentes",
  );
  expect(limiteLegible("El motor usa now()")).toContain(
    "fecha de la simulación",
  );
  for (const valor of [
    "otraFuncion()",
    "objeto_interno",
    "VARIABLE_INTERNA",
    "datos:reproducir",
  ])
    expect(limiteLegible(valor)).not.toContain(valor);
});
