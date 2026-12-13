import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { expedientesDeAlertas } from "@/lib/alertas-mesa";
import type { ContratoSecop } from "@/lib/atlas/sismo";
import { leerAlertas } from "@/lib/lecturas";
import {
  leerEntrada,
  reproducirEnEspacio,
} from "../../../../packages/kernel/scripts/reproducir";
import { prepararBaseDePrueba } from "../../../../packages/kernel/src/pruebas";
import { AlertasPorOrigen } from "./alertas";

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
