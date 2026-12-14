import { expect, test } from "bun:test";
import { evaluarGuardaSalida } from "./agente/guarda-salida";
import {
  CAMPOS_MONTO,
  PIE_CASO,
  prepararCaso,
  textoCaso,
  textoCompletoCaso,
} from "./casos-control";
import { POR_CODIGO, rutasSugeridas } from "./rutas-control";

const contrato = {
  id: "CO1.PCCNTR.1234567",
  entidad: "Municipio de Prueba",
  url: "https://community.secop.gov.co/Public/Tendering/OpportunityDetail/Index?noticeUID=CO1.NTC.1234567&asPopupView=true",
};

test.each([
  ["PRECIO_SOBRE_REFERENCIA", ["peticion", "veeduria"]],
  ["SOBRECOSTO", ["peticion", "veeduria", "fiscal", "popular"]],
  ["COTIZACION_UNICA", ["peticion", "veeduria"]],
  ["SIN_EXPERIENCIA", ["peticion", "veeduria"]],
  ["FACTURA_DUPLICADA", ["peticion", "veeduria", "fiscal", "popular", "penal"]],
  ["SIN_CATALOGO", ["peticion"]],
] as const)("%s prepara un borrador por ruta y conserva su fundamento", (codigo, esperadas) => {
  const caso = prepararCaso({ codigo }, contrato);
  expect(caso.rutas).toEqual(rutasSugeridas(codigo));
  expect(caso.borradores.map((b) => b.ruta)).toEqual([...esperadas]);
  for (const [i, borrador] of caso.borradores.entries()) {
    expect(borrador.fundamento).toBe(caso.rutas[i].base);
    expect(borrador.texto).toContain(borrador.fundamento);
    expect(borrador.referencia.id).toBe(contrato.id);
    expect(borrador.referencia.url).toContain("noticeUID=CO1.NTC.1234567");
    expect(borrador.nombre).toMatch(/^_+$/);
    expect(borrador.contacto).toMatch(/^_+$/);
  }
});

test("no muestra un conteo de compras en cero o negativo", () => {
  for (const n of [0, -3, "0", "-3"]) {
    const caso = prepararCaso(
      { codigo: "SOBRECOSTO", datos: { precioUnitarioCop: "2450000", n } },
      contrato,
    );
    expect(caso.hechos).not.toContain("Compras en la referencia");
  }
});

test("proyecta los hechos y cifras de la alerta, y deja fuera nombres, documentos y texto libre", () => {
  const caso = prepararCaso(
    {
      codigo: "SOBRECOSTO",
      datos: {
        precioUnitarioCop: "2450000",
        medianaCop: "1200000",
        p75Cop: "1750000",
        n: 43,
        proveedor: "Rita Nombre Ficticio",
        cedula: "1060000001",
        concepto: "Rita Nombre Ficticio",
        saldoCop: "1060000001 cédula",
      },
    },
    {
      ...contrato,
      entidad: "Rita Nombre Ficticio",
      url: `${contrato.url}&cedula=1060000001`,
    },
  );
  const salida = JSON.stringify(caso);
  expect(salida).not.toContain("Rita");
  expect(salida).not.toContain("1060000001");
  expect(salida).not.toContain("asPopupView");
  expect(caso.hechos).toContain("Precio unitario: $ 2.450.000");
  expect(caso.hechos).toContain("Mediana de referencia: $ 1.200.000");
  expect(caso.hechos).toContain("Compras en la referencia: 43");
  expect(caso.hechos).toContain("indicios no constituyen prueba");
  expect(caso.borradores[0].destinatario).toBe("Entidad contratante");

  const guarda = evaluarGuardaSalida({
    texto: textoCaso(caso),
    resultadosHerramientas: [
      { herramienta: "preparar_caso", salida: caso.evidencia },
    ],
    urlBase: "https://controlvivo.example",
    rol: "auditor",
  });
  expect(guarda.violaciones).toEqual([]);
  expect(guarda.ok).toBe(true);
});

test("ignora referencias que podrían ser documentos y deja la revisión y radicación en manos humanas", () => {
  const caso = prepararCaso(
    { codigo: "SIN_EXPERIENCIA" },
    {
      id: "1060000001",
      entidad: "Municipio de Prueba 1060000001",
      url: "https://community.secop.gov.co/1060000001",
    },
  );
  const salida = textoCaso(caso);
  expect(salida).not.toContain("1060000001");
  expect(salida).toContain("Control Vivo nunca bloquea");
  expect(salida).toContain("actúe la autoridad competente");
  expect(salida).toContain("Una persona debe revisar y radicar los borradores");
});

test.each([
  ...Object.keys(POR_CODIGO),
  "CODIGO_NUEVO",
])("%s: reúne los hechos de un caso extenso sin perder solicitudes en WhatsApp", (codigo) => {
  const caso = prepararCaso(
    {
      codigo,
      reproduccion: true,
      // Cada campo con etiqueta propia, con el mayor entero que acepta el caso.
      datos: {
        ...Object.fromEntries(
          CAMPOS_MONTO.map((campo) => [campo, "999999999999999999"]),
        ),
        n: 1000000,
      },
    },
    { ...contrato, entidad: `Municipio ${"a".repeat(110)}` },
  );
  const texto = textoCaso(caso);
  expect(texto.length).toBeLessThanOrEqual(4096);
  expect(texto.endsWith(PIE_CASO)).toBe(true);
  expect(texto).toContain(caso.hechos);
  expect(texto).toContain(contrato.id);
  for (const borrador of caso.borradores)
    expect(texto).toContain(borrador.peticion);
});

test("la guarda exige procedencia del caso para su ficha SECOP y rechaza otro enlace", () => {
  const caso = prepararCaso({ codigo: "SIN_EXPERIENCIA" }, contrato);
  const texto = textoCaso(caso);
  const resultadosHerramientas = [
    { herramienta: "preparar_caso", salida: caso.evidencia },
  ];
  const urlBase = "https://controlvivo.example";
  expect(
    evaluarGuardaSalida({
      texto,
      resultadosHerramientas,
      urlBase,
      rol: "publico",
    }).ok,
  ).toBe(false);
  expect(
    evaluarGuardaSalida({
      texto: texto.replace(/CO1\.NTC\.1234567/g, "CO1.NTC.1234568"),
      resultadosHerramientas,
      urlBase,
      rol: "auditor",
    }).ok,
  ).toBe(false);
});

test("sin plantilla para la regla, los hechos nombran la señal y no copian el hecho libre", () => {
  const caso = prepararCaso(
    {
      codigo: "SEGREGACION_DE_FUNCIONES",
      datos: { hecho: "Rita Nombre Ficticio aprobó y pagó" },
    },
    contrato,
  );
  expect(caso.hechos).toContain("la señal «segregacion de funciones»");
  expect(caso.hechos).not.toContain("Rita");
  const raro = prepararCaso({ codigo: "x<script>" }, contrato);
  expect(raro.hechos).toContain("«sin código»");
});

test("copiar en el navegador conserva cada borrador íntegro, también en un caso extenso", () => {
  const caso = prepararCaso(
    {
      codigo: "FACTURA_DUPLICADA",
      datos: { montoCop: "999999999999999999", n: 1000000 },
    },
    { ...contrato, entidad: `Municipio ${"a".repeat(110)}` },
  );
  const completo = textoCompletoCaso(caso);
  for (const borrador of caso.borradores)
    expect(completo).toContain(borrador.texto);
});

test("cada cifra de la alerta llega al borrador, también la que no tiene etiqueta propia", () => {
  // La alerta de capacidad compara el monto con los ingresos y los activos.
  const caso = prepararCaso(
    {
      codigo: "CAPACIDAD_FINANCIERA",
      datos: {
        montoCop: "50000000",
        ingresosCop: "20000000",
        activosCop: "30000000",
        pagadoPrevioTotalCop: "130000000",
        "malo Cop": "1",
        proveedor: "1060000001",
      },
    },
    contrato,
  );
  expect(caso.borradores.length).toBeGreaterThan(0);
  for (const borrador of caso.borradores) {
    expect(borrador.texto).toContain(
      "Monto registrado en la alerta: $ 50.000.000.",
    );
    expect(borrador.texto).toContain("Ingresos: $ 20.000.000.");
    expect(borrador.texto).toContain("Activos: $ 30.000.000.");
    expect(borrador.texto).toContain("Pagado previo total: $ 130.000.000.");
    expect(borrador.texto).not.toContain("malo");
    expect(borrador.texto).not.toContain("1060000001");
  }
});

test("la guarda acepta cada cifra del caso, también la de un campo con nombre de código", () => {
  for (const campo of ["rubroCongeladoCop", "saldoRubroCop", "faltanteCop"]) {
    const caso = prepararCaso({
      codigo: "RUBRO_CONGELADO",
      datos: { [campo]: "7340000" },
    });
    const texto = textoCaso(caso);
    expect(texto).toContain("$ 7.340.000");
    expect(
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas: [
          { herramienta: "preparar_caso", salida: caso.evidencia },
        ],
        urlBase: "https://controlvivo.example",
        rol: "publico",
      }).ok,
    ).toBe(true);
  }
});
