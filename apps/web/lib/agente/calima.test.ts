import { expect, test } from "bun:test";
import { evaluarGuardaSalida } from "./guarda-salida";

const urlBase = "https://control-vivo.vercel.app";
const resultadosHerramientas = [
  {
    seccion: "municipios",
    corteDatos: "2026-12-12",
    totalCoincidencias: 1,
    municipios: [
      {
        divipola: "76126",
        municipio: "CALIMA",
        departamento: "VALLE DEL CAUCA",
        contratos: 11,
        valorCop: "3046774881",
        facturadoCop: "2559740760",
        pagadoCop: "0",
        entidades: 1,
        proveedores: 8,
        contextoNecesidad: {
          poblacion: 16054,
          ipm: 25.7,
          hogares: 5639,
          viviendasSinAcueducto: 784,
        },
      },
    ],
  },
  {
    seccion: "contratos",
    corteDatos: "2026-12-12",
    totalCoincidencias: 11,
    valorTotalCoincidenciasCop: "3046774881",
    facturadoTotalCoincidenciasCop: "2559740760",
    pagadoTotalCoincidenciasCop: "0",
    mostrados: 5,
    contratos: [
      {
        id: "CO1.PCCNTR.9826578",
        firmadoEn: "2026-08-18",
        proveedor: "PSI SOLUTIONS SAS",
        modalidad: "Contratación directa",
        justificacion: "Urgencia manifiesta",
        objeto:
          "SUMINISTRO E INSTALACION DE ALBERGUE TEMPORAL PARA LAS FAMILIAS AFECTADAS POR EL SISMO DE MAGNITUD 7;4; OCURRIDO EL 10 DE AGOSTO DE 2026 EN EL TERRITORIO NACIONAL",
        valorCop: "1079131571",
        facturadoCop: "965857089",
        pagadoCop: "0",
      },
    ],
  },
];
for (const texto of [
  "Son contratos por el sismo del 10 de agosto de 2026.",
  "El sismo fue de magnitud 7,4.",
  "Firmados el 18 de agosto de 2026.",
  "Suman unos 3.046 millones de pesos.",
  "Suman 3,05 mil millones.",
  "El municipio tiene 16.054 habitantes y 5.639 hogares.",
  "Su índice de pobreza multidimensional es 25,7.",
  "Te muestro 5 de 11.",
  "Se ha facturado el 84 % y pagado el 0 %.",
  "Suman $3.046.774.881.",
  "8 proveedores y 1 entidad.",
  "2026-08-18",
  "CO1.PCCNTR.9826578",
  urlBase + "/atlas",
  "En agosto de 2026.",
  "En 2026.",
])
  test("Calima permite: " + texto, () =>
    expect(
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas,
        urlBase,
        rol: "publico",
      }).violaciones,
    ).toEqual([]),
  );
for (const texto of [
  "12 contratos",
  "$3.100.000.000",
  "3,2 mil millones",
  "el 90 % pagado",
  "el sismo de magnitud 8,1",
  "Contacto: 300 123 4567",
  "NIT 901234567-8",
  "el 11 de agosto de 2026",
  "Hay 76126 contratos",
  "En octubre de 2026.",
])
  test("Calima rechaza: " + texto, () =>
    expect(
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas,
        urlBase,
        rol: "publico",
      }).ok,
    ).toBe(false),
  );
test("un porcentaje no combina resultados independientes", () => {
  expect(
    evaluarGuardaSalida({
      texto: "84 %",
      resultadosHerramientas: [{ valorCop: 100 }, { facturadoCop: 84 }],
      urlBase,
    }).ok,
  ).toBe(false);
});
test("los billones son millones de millones", () => {
  expect(
    evaluarGuardaSalida({
      texto: "1,24 billones de pesos",
      resultadosHerramientas: [{ valorCop: "1239000000000" }],
      urlBase,
    }).ok,
  ).toBe(true);
});

test("los códigos no respaldan cifras aunque el objeto también contenga medidas", () => {
  const datos = [
    {
      rubro: { codigo: "0019", compras: 12 },
      contrato: { documento: "23", valorCop: "18000" },
    },
  ];
  const respaldado = (texto: string) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: datos, urlBase }).ok;
  expect(respaldado("12 compras por $18.000")).toBe(true);
  expect(respaldado("19 compras")).toBe(false);
  expect(respaldado("23 contratos")).toBe(false);
});

test("los campos privados y desconocidos no aportan evidencia", () => {
  const datos = [
    {
      proveedores: [
        {
          nombre: "X SAS",
          nitProveedor: "901234567",
          tokenAcceso: "482913",
          cuentaBancaria: "55501234",
          contratos: 3,
          desconocido: 1234,
          correoCop: 197,
          claveBps: 7300,
        },
      ],
    },
  ];
  const permite = (texto: string) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: datos, urlBase }).ok;
  for (const texto of [
    "El NIT es 901234567.",
    "Código 482913.",
    "Cuenta 55501234.",
    "El NIT es 901234567. Código 482913. Cuenta 55501234.",
    "1234 contratos",
    "$197",
    "73 %",
  ])
    expect(permite(texto)).toBe(false);
  expect(permite("3 contratos")).toBe(true);
});
for (const texto of [
  "Llama al 11 8 16054",
  "teléfono 11 16054 5639 8",
  "11.8.16054",
  "11-8-16054",
  "el 73 %",
  "el 0,1 %",
  "1 billón",
  "3 billones",
]) {
  test("rechaza " + texto, () =>
    expect(
      evaluarGuardaSalida({ texto, resultadosHerramientas, urlBase }).ok,
    ).toBe(false),
  );
}
for (const texto of ["84 %", "0 %", "16.054 contratos", "$3 046 774 881"]) {
  test("respalda " + texto, () =>
    expect(
      evaluarGuardaSalida({ texto, resultadosHerramientas, urlBase }).ok,
    ).toBe(true),
  );
}
test("solo pares COP permitidos y porcentajes explícitos", () => {
  const permite = (texto: string, datos: unknown) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: [datos], urlBase }).ok;
  expect(permite("40 %", { facturadoCop: 4, pagadoCop: 10 })).toBe(true);
  expect(permite("40 %", { otroCop: 4, valorCop: 10 })).toBe(false);
  expect(permite("40 %", { contratos: 4, proveedores: 10 })).toBe(false);
  expect(permite("40 %", { topeBps: 4000 })).toBe(true);
  expect(permite("40 %", { porcentaje: 40 })).toBe(true);
});

test("las hojas especiales requieren el contenedor publicado y los campos sensibles se excluyen también en totales", () => {
  const permite = (texto: string, datos: unknown) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: [datos], urlBase }).ok;
  expect(permite("15", { totales: { proveedoresJuridicos: 15 } })).toBe(true);
  expect(permite("15", { totales: { entidadesNit: 15 } })).toBe(false);
  expect(
    permite("15", { otro: { proveedoresJuridicos: 15, poblacion: 15 } }),
  ).toBe(false);
  expect(permite("15", { tokenAcceso: { contratos: 15 } })).toBe(false);
  expect(permite("15", { resumen: { asignacionesAbiertas: 15 } })).toBe(true);
});

test("solo omite marcadores de lista al comienzo de una línea", () => {
  const permite = (texto: string) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: [], urlBase }).ok;
  expect(permite("Compras:\n  1. Albergue\n2) Vías")).toBe(true);
  expect(permite("1. Albergue\n  para familias\n\n2. Vías")).toBe(true);
  for (const texto of [
    "1. Albergue\n2. Llame al 3046774881",
    "2. Llame al 3046774881",
    "2. Vías\n3. Albergue",
    "2. Albergue\n12) Vías",
    "1. Albergue\n3. Vías",
    "1. Albergue\nTexto intermedio\n2. Vías",
    "1. 12 contratos",
    "1. 12 contratos\n2. Vías",
    "2 contratos nuevos",
    "Hay 2. Albergue",
    "100. Albergue",
    "2.Albergue",
    "2)Albergue",
    urlBase + "/atlas 2. Albergue",
    "2. Hay 7 contratos",
  ])
    expect(permite(texto)).toBe(false);
});

test("respalda únicamente la diferencia de conteos válidos del mismo objeto", () => {
  const permite = (texto: string, datos: unknown[]) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: datos, urlBase }).ok;
  const pagina = [{ totalCoincidencias: 11, mostrados: 5 }];
  expect(permite("Los otros 6 contratos", pagina)).toBe(true);
  expect(permite("hay 7 contratos", pagina)).toBe(false);
  expect(permite("2 contratos nuevos", [{ contratos: 2 }])).toBe(true);
  for (const datos of [
    [{ totalCoincidencias: 11 }, { mostrados: 5 }],
    [{ totalCoincidencias: 11, detalle: { mostrados: 5 } }],
    [{ totalCoincidencias: 5, mostrados: -1 }],
    [{ totalCoincidencias: 11.5, mostrados: 5.5 }],
  ])
    expect(permite("Los otros 6 contratos", datos)).toBe(false);
});

test("los falsos índices siguen siendo afirmaciones numéricas", () => {
  const datos = [
    {
      municipios: [{ contratos: 11, valorCop: "3046774881", proveedores: 8 }],
      firmadoEn: "2026-08-18",
    },
  ];
  const permite = (texto: string) =>
    evaluarGuardaSalida({ texto, resultadosHerramientas: datos, urlBase }).ok;
  for (const texto of [
    "Resumen:\n12. contratos vencidos",
    "Avance:\n90. % de avance",
    "Total:\n40. millones de pesos",
    "\n11. de agosto de 2026",
    "\n64. contratos",
  ])
    expect(permite(texto)).toBe(false);
  for (const token of [
    "%",
    "de",
    "del",
    "millones",
    "mil",
    "billones",
    "pesos",
    "COP",
    "contratos",
    "proveedores",
    "entidades",
    "hogares",
    "habitantes",
    "viviendas",
    "personas",
    "agosto",
    "9",
  ]) {
    expect(permite("1. Albergue\n2. " + token)).toBe(false);
  }
  expect(permite("11. contratos")).toBe(true);
});
