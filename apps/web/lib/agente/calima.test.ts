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
