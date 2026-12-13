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
