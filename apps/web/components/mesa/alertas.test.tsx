import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { expedientesDeAlertas } from "@/lib/alertas-mesa";
import type { ContratoSecop } from "@/lib/atlas/sismo";
import { datosParaCaso, prepararCaso } from "@/lib/casos-control";
import { formatearCop } from "@/lib/formato";
import { leerAlertas } from "@/lib/lecturas";
import { redactarSolicitud } from "@/lib/rutas-control";
import {
  leerEntrada,
  reproducirEnEspacio,
} from "../../../../packages/kernel/scripts/reproducir";
import { prepararBaseDePrueba } from "../../../../packages/kernel/src/pruebas";
import { alertaCapacidadFinanciera } from "../../../../packages/kernel/src/verificaciones/capacidad";
import { AlertasPorOrigen, MONTOS_MESA, solicitudDeMesa } from "./alertas";

test("cada alerta del corte se enlaza al intento o al primer contrato de la inscripción, incluso si se bloqueó", async () => {
  const base = await prepararBaseDePrueba();
  const verificador = process.env.CONTROL_VIVO_VERIFICADOR;
  try {
    const id = await base.crearWorkspace();
    const entrada = await leerEntrada();
    const { resumen } = await reproducirEnEspacio(id, entrada);
    const { filas } = await leerAlertas(id);
    const expedientes = await expedientesDeAlertas(id);
    expect(expedientes.size).toBe(filas.length);
    expect((await expedientesDeAlertas(await base.crearWorkspace())).size).toBe(
      0,
    );

    const porId = new Map(resumen.contratos.map((c) => [c.id, c]));
    const motor = filas.filter((a) => a.actionId === "asignacion.crear");
    expect(motor.length).toBe(resumen.porAlerta.reduce((n, a) => n + a.n, 0));
    for (const a of motor) {
      const contrato = porId.get(expedientes.get(a.id) ?? "");
      expect(contrato?.alertas).toContain(a.codigo);
      if (a.nivel === "bloqueo") expect(contrato?.decision).toBe("bloqueado");
    }
    const orden = resumen.contratos.map((c) => c.id);
    for (const a of filas.filter((a) => a.actionId === "proveedor.inscribir")) {
      const asociados = motor
        .filter((m) => m.datos.proveedorId === a.datos.proveedorId)
        .map((m) => expedientes.get(m.id));
      expect(expedientes.get(a.id)).toBe(
        orden.find((c) => asociados.includes(c)),
      );
    }
    const contratos: ContratoSecop[] = await Bun.file(
      new URL("../../public/datos/sismo/contratos.json", import.meta.url),
    ).json();
    const html = renderToStaticMarkup(
      <AlertasPorOrigen
        alertas={filas}
        expedientes={expedientes}
        contratos={contratos}
      />,
    );
    expect(html.match(/Qué se puede hacer/g)?.length).toBe(filas.length);
    expect(html).toContain("Motor de reglas");
    expect(html).toContain("Registro del proveedor");
    expect(
      html.match(/href="https:\/\/community.secop.gov.co\//g)?.length,
    ).toBe(filas.length);
    expect(html.match(/<h3/g)?.length).toBe(filas.length);
    expect(html).not.toMatch(
      /PROVEEDOR_|proveedorId|asignacionId|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-/i,
    );
    expect(html).not.toContain("no declaró beneficiarios");
  } finally {
    if (verificador === undefined) delete process.env.CONTROL_VIVO_VERIFICADOR;
    else process.env.CONTROL_VIVO_VERIFICADOR = verificador;
    await base.cerrar();
  }
}, 60000);

test("ordena por Prioridad aprendida y muestra la explicación breve con conteos reales por fila", () => {
  const alertaDescartada = {
    id: "alerta-descartada",
    eventoId: null,
    actionId: "asignacion.crear",
    nivel: "revision" as const,
    codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
    mensaje: "La actividad registrada no coincide con el rubro estimado.",
    datos: {},
    estado: "abierta" as const,
    creadoEn: "2026-12-13T10:00:00.000Z",
  };
  const alertaConfirmada = {
    id: "alerta-confirmada",
    eventoId: null,
    actionId: "factura.registrar",
    nivel: "revision" as const,
    codigo: "FACTURA_PARECIDA",
    mensaje: "Hay otra factura del mismo emisor por igual valor en siete días.",
    datos: {},
    estado: "abierta" as const,
    creadoEn: "2026-12-13T10:01:00.000Z",
  };

  const priorizadas = [
    {
      ...alertaConfirmada,
      proveedorId: null,
      proveedorNombre: "Suministros del Cauca SAS",
      montoCop: "15000000",
      puntaje: 103.5,
      partes: {
        severidadBase: 60,
        pesoAprendido: 1.4545,
        factorMonto: 1.186,
        montoCop: "15000000",
        prior: { a: 1, b: 1 },
        porRegla: {
          confirmadas: 7,
          descartadas: 2,
          resueltas: 9,
          precisionSuavizada: 0.7273,
          precisionPorcentaje: 72.7,
          peso: 1.4545,
        },
        porProveedor: null,
      },
      explicacion: "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
    },
    {
      ...alertaDescartada,
      proveedorId: null,
      proveedorNombre: "Logística del Sur SAS",
      montoCop: "30000000",
      puntaje: 26.8,
      partes: {
        severidadBase: 60,
        pesoAprendido: 0.3636,
        factorMonto: 1.2286,
        montoCop: "30000000",
        prior: { a: 1, b: 1 },
        porRegla: {
          confirmadas: 1,
          descartadas: 8,
          resueltas: 9,
          precisionSuavizada: 0.1818,
          precisionPorcentaje: 18.2,
          peso: 0.3636,
        },
        porProveedor: null,
      },
      explicacion: "Este tipo de alerta se confirmó 1 de 9 veces en esta Mesa.",
    },
  ];

  const html = renderToStaticMarkup(
    <AlertasPorOrigen
      alertas={[alertaDescartada, alertaConfirmada]}
      priorizadas={priorizadas}
      ordenInicial="prioridad"
      expedientes={new Map()}
      contratos={[]}
    />,
  );

  expect(html).toContain("Prioridad aprendida");
  expect(html).toContain("Por origen");
  expect(html).toContain("Qué se puede hacer");
  expect(html).toContain(
    "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
  );
  expect(html).toContain(
    "Este tipo de alerta se confirmó 1 de 9 veces en esta Mesa.",
  );
  expect(html.indexOf("Suministros del Cauca SAS")).toBeLessThan(
    html.indexOf("Logística del Sur SAS"),
  );
  expect(html).not.toContain("—");
  expect(html).not.toMatch(
    /PROVEEDOR_|FACTURA_PARECIDA|proveedorId|asignacionId/i,
  );
});

test("el borrador de cada alerta conserva su propio mensaje y sus importes", () => {
  const contrato = {
    id: "EXP-42",
    entidad: { nombre: "Entidad de prueba" },
    valorCop: "12000000",
    url: "https://www.contratos.gov.co/consulta/EXP-42",
  } as ContratoSecop;
  for (const [valor, otro] of [
    ["1500000", "1700000"],
    ["1700000", "1500000"],
  ]) {
    const mensaje = `La factura registra ${valor} pesos por encima de lo asignado.`;
    const alerta = {
      codigo: "FACTURADO_SUPERA_ASIGNADO",
      mensaje,
      datos: { diferenciaCop: valor, nitEmisor: "9988776655" },
    };
    const props = solicitudDeMesa(alerta, contrato, false);
    const texto = redactarSolicitud(props, props.contrato);
    expect(texto).toContain(mensaje);
    expect(texto).not.toContain(otro);
    expect(texto).toContain(`Diferencia: ${formatearCop(valor)}`);
    expect(texto).toContain(
      "Contrato EXP-42. Valor del contrato: $ 12.000.000",
    );
    expect(texto).toContain(
      "el total facturado superaba el monto de la compra",
    );
    expect(texto).not.toContain("9988776655");
  }
});

test("la solicitud conserva la frase factual y excluye señalamientos y documentos del mensaje", () => {
  const mensaje =
    "La factura registra $ 1.200. Posible fraude. Cédula 12.345.678.";
  const props = solicitudDeMesa(
    { codigo: "AGENTE_NOTA", mensaje, datos: {} },
    undefined,
    false,
  );
  const texto = redactarSolicitud(props, props.contrato);
  expect(texto).toContain("La factura registra $ 1.200.");
  expect(texto).not.toMatch(
    /12\.345\.678|irregular|sospechoso|fraude|corrupción|delito/i,
  );
});

test("la solicitud conserva las fechas y oculta solo el número de documento", () => {
  const mensaje =
    "La factura llegó el 2026-09-22. Se recibió el 22/09/2026 con la cédula 12.345.678 en el expediente.";
  const props = solicitudDeMesa(
    { codigo: "AGENTE_NOTA", mensaje, datos: {} },
    undefined,
    false,
  );
  const texto = redactarSolicitud(props, props.contrato);
  expect(texto).toContain("La factura llegó el 2026-09-22.");
  expect(texto).toContain(
    "Se recibió el 22/09/2026 con la cédula [número omitido] en el expediente.",
  );
  expect(texto).not.toContain("12.345.678");
});

test("sin contrato enlazado la Mesa conserva el expediente público y oculta el documento en pantalla y en la solicitud", () => {
  const mensaje =
    "La factura del expediente CO1.PCCNTR.1234567 está pendiente. C.C. 12.345.678.";
  const alerta = {
    id: "fila",
    codigo: "AGENTE_NOTA",
    mensaje,
    datos: {},
    creadoEn: "2026-12-13",
    actionId: "agente.nota",
    nivel: "aviso",
    estado: "abierta",
  } as const;
  const html = renderToStaticMarkup(
    <AlertasPorOrigen
      alertas={[alerta]}
      expedientes={new Map()}
      contratos={[]}
    />,
  );
  const props = solicitudDeMesa(alerta, undefined, false);
  for (const salida of [html, redactarSolicitud(props)]) {
    expect(salida).toContain(
      "La factura del expediente CO1.PCCNTR.1234567 está pendiente.",
    );
    expect(salida).toContain("C.C. [número omitido]");
    expect(salida).not.toContain("12.345.678");
  }
});

test.each([
  ["Se solicitó el informe de supervisión a la oficina anticorrupción.", true],
  [
    "La Secretaría de Transparencia remitió una copia de la Ley anticorrupción.",
    true,
  ],
  ["Se escribió a la Comisión de Lucha contra la Corrupción de Bogotá.", true],
  ["El proveedor es corrupto", false],
  ["Se denunció corrupción del contratista", false],
  ["Hay corrupción en la empresa.", false],
  ["Se atribuyen actos de corrupción al proveedor.", false],
] as const)("nota para la solicitud: %s", (mensaje, conservar) => {
  const props = solicitudDeMesa(
    { codigo: "AGENTE_NOTA", mensaje, datos: {} },
    undefined,
    false,
  );
  const texto = redactarSolicitud(props);
  if (conservar) expect(texto).toContain(mensaje);
  else expect(texto).not.toContain(mensaje);
});

test("la solicitud conserva la gestión documentada en una nota mixta", () => {
  const mensaje = "Se recibió el informe, pero el proveedor es corrupto.";
  const props = solicitudDeMesa(
    { codigo: "AGENTE_NOTA", mensaje, datos: {} },
    undefined,
    false,
  );
  const texto = redactarSolicitud(props);
  expect(texto).toContain("Se recibió el informe.");
  expect(texto).not.toContain("corrupto");
});

test("la comparación real de capacidad financiera sobrevive en Mesa y en el borrador", () => {
  const resultado = alertaCapacidadFinanciera(50000000n, "20000000", null);
  if (!resultado) throw new Error("Se esperaba la alerta de capacidad");
  const alerta = {
    ...resultado,
    datos: resultado.datos ?? {},
    id: "fila",
    creadoEn: "2026-09-22T10:00:00Z",
    actionId: "asignacion.crear",
    estado: "abierta" as const,
  };
  expect(alerta.mensaje).toContain("50000000/20000000 COP");
  const html = renderToStaticMarkup(
    <AlertasPorOrigen
      alertas={[alerta]}
      expedientes={new Map()}
      contratos={[]}
    />,
  );
  const props = solicitudDeMesa(alerta, undefined, false);
  expect(html).toContain(alerta.mensaje);
  expect(redactarSolicitud(props)).toContain(alerta.mensaje);
});

test("el caso conserva cada cifra que la Mesa muestra en una alerta", () => {
  const datos = Object.fromEntries(
    Object.keys(MONTOS_MESA).map((campo, i) => [campo, String(1000 + i)]),
  );
  expect(datosParaCaso(datos)).toMatchObject(datos);
  // El caso de un pago sobre el saldo lleva el saldo disponible.
  expect(
    datosParaCaso({ montoCop: "85000000", disponibleCop: "50000000" }),
  ).toEqual({ montoCop: "85000000", disponibleCop: "50000000" });
});

test.each([
  "FACTURA_DUPLICADA",
  "SOBRECOSTO",
  "PRECIO_SOBRE_REFERENCIA",
  "PAGO_SOBRE_SALDO",
])("cada borrador de %s muestra cada cifra que la Mesa muestra", (codigo) => {
  const datos = Object.fromEntries(
    Object.keys(MONTOS_MESA).map((campo, i) => [campo, String(1000 * (i + 1))]),
  );
  const caso = prepararCaso({ codigo, datos: datosParaCaso(datos) });
  expect(caso.borradores.length).toBeGreaterThan(0);
  for (const borrador of caso.borradores)
    for (const valor of Object.values(datos))
      expect(borrador.texto).toContain(formatearCop(valor));
});
