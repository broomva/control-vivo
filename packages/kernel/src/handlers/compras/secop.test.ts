import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  claveFacturaSinCufe,
  clavePagoSecop,
  type Rol,
} from "@control-vivo/ontology";
import {
  conLectura,
  ejecutar,
  listarFacturasSecop,
  listarPagosSecop,
  verificarEspina,
} from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

function ejecutarSecop(
  workspaceId: string,
  actionId: "factura.secop" | "pago.secop",
  payload: Record<string, unknown>,
  rol: Rol = "coordinador",
  idempotencyKey = llaveDePrueba(crypto.randomUUID()),
) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id: "reproduccion-coordinador" },
    mode: "commit",
    idempotencyKey,
  });
}

describe("factura.secop y pago.secop en el ejecutor del kernel", () => {
  test("registra factura sin CUFE con identidad determinística y alerta si supera el valor del contrato", async () => {
    const ws = await base.crearWorkspace();
    const clave1 = claveFacturaSinCufe({
      contratoId: "CO1.PCCNTR.TEST.1",
      fecha: "2026-09-10",
      montoCop: "600000",
      secuencia: 1,
    });
    const r1 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.1",
      claveSecop: clave1,
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "600000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-09-10",
      fechaInicioContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(r1.ok).toBe(true);
    expect(r1.decision).toBe("permitido");
    expect(r1.alertas).toEqual([]);

    const clave2 = claveFacturaSinCufe({
      contratoId: "CO1.PCCNTR.TEST.1",
      fecha: "2026-09-20",
      montoCop: "500000",
      secuencia: 1,
    });
    const r2 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.1",
      claveSecop: clave2,
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "500000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-09-20",
      fechaInicioContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(r2.ok).toBe(true);
    expect(r2.decision).toBe("revision");
    expect(r2.alertas).toMatchObject([
      { nivel: "bloqueo", codigo: "FACTURADO_SUPERA_ASIGNADO" },
    ]);
    expect(r2.alertas[0].mensaje).toContain("SECOP II sin CUFE");

    const facturas = await listarFacturasSecop(ws);
    expect(facturas).toHaveLength(2);
    expect(facturas.every((f) => f.sinCufe === true)).toBe(true);
    expect(facturas[0].verificacion).toMatchObject({
      origen: "secop_ii",
      sinCufe: true,
    });

    // Repetir con distinta llave de idempotencia bloquea por claveSecop duplicada
    const dup = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.1",
      claveSecop: clave1,
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "600000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-09-10",
      fechaInicioContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(dup.decision).toBe("bloqueado");
    expect(dup.alertas[0].codigo).toBe("FACTURA_DUPLICADA");
  });

  test("alerta factura fechada antes de la firma o después del fin del contrato", async () => {
    const ws = await base.crearWorkspace();
    const antes = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.2",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.2",
        fecha: "2026-08-20",
        montoCop: "100000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "100000",
      valorContratoCop: "500000",
      fechaFactura: "2026-08-20",
      fechaInicioContrato: "2026-09-01",
      fechaFinContrato: "2026-10-01",
      secuencia: 1,
    });
    expect(antes.decision).toBe("revision");
    expect(antes.alertas).toMatchObject([
      {
        nivel: "revision",
        codigo: "FACTURA_FUERA_DE_VIGENCIA",
        datos: { motivoVigencia: "anterior_a_inicio" },
      },
    ]);

    const despues = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.2",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.2",
        fecha: "2026-10-12",
        montoCop: "100000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "100000",
      valorContratoCop: "500000",
      fechaFactura: "2026-10-12",
      fechaInicioContrato: "2026-09-01",
      fechaFinContrato: "2026-10-01",
      secuencia: 1,
    });
    expect(despues.decision).toBe("revision");
    expect(despues.alertas).toMatchObject([
      {
        nivel: "revision",
        codigo: "FACTURA_FUERA_DE_VIGENCIA",
        datos: { motivoVigencia: "posterior_a_fin" },
      },
    ]);
  });

  test("dos facturas del mismo contrato con igual monto y fecha emiten FACTURA_PARECIDA", async () => {
    const ws = await base.crearWorkspace();
    const f1 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.3",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.3",
        fecha: "2026-11-13",
        montoCop: "250000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "250000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-11-13",
      fechaInicioContrato: "2026-11-01",
      secuencia: 1,
    });
    expect(f1.decision).toBe("permitido");

    const f2 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.3",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.3",
        fecha: "2026-11-13",
        montoCop: "250000",
        secuencia: 2,
      }),
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "250000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-11-13",
      fechaInicioContrato: "2026-11-01",
      secuencia: 2,
    });
    expect(f2.decision).toBe("revision");
    expect(f2.alertas).toMatchObject([
      { nivel: "revision", codigo: "FACTURA_PARECIDA" },
    ]);
  });

  test("pago.secop alerta PAGO_SIN_FACTURA, PAGADO_SUPERA_FACTURADO y mantiene idempotencia y espina", async () => {
    const ws = await base.crearWorkspace();
    // Pago sin factura
    const pSin = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.4",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.4",
        fecha: "2026-10-10",
        montoCop: "100000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "100000",
      fechaReal: "2026-10-10",
      secuencia: 1,
    });
    expect(pSin.decision).toBe("revision");
    expect(pSin.alertas).toMatchObject([
      { nivel: "bloqueo", codigo: "PAGO_SIN_FACTURA" },
    ]);

    // Contrato con factura 300.000 y pagos acumulados 400.000
    const llaveFactura = llaveDePrueba("secop-test-fac-5");
    await ejecutarSecop(
      ws,
      "factura.secop",
      {
        contratoId: "CO1.PCCNTR.TEST.5",
        claveSecop: claveFacturaSinCufe({
          contratoId: "CO1.PCCNTR.TEST.5",
          fecha: "2026-10-05",
          montoCop: "300000",
          secuencia: 1,
        }),
        sinCufe: true,
        estadoSecop: "En Gestión",
        pagoConfirmado: false,
        montoCop: "300000",
        valorContratoCop: "500000",
        fechaFactura: "2026-10-05",
        fechaInicioContrato: "2026-10-01",
        secuencia: 1,
      },
      "coordinador",
      llaveFactura,
    );

    const p1 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-06",
        montoCop: "200000",
        secuencia: 1,
      }),
      estadoSecop: "Aprobado",
      montoCop: "200000",
      fechaReal: "2026-10-06",
      secuencia: 1,
    });
    expect(p1.decision).toBe("permitido");

    const p2 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-08",
        montoCop: "200000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "200000",
      fechaReal: "2026-10-08",
      secuencia: 1,
    });
    expect(p2.decision).toBe("revision");
    expect(p2.alertas).toMatchObject([
      { nivel: "bloqueo", codigo: "PAGADO_SUPERA_FACTURADO" },
    ]);

    const pagos = await listarPagosSecop(ws);
    expect(pagos).toHaveLength(3);

    const espina = await conLectura((tx) => verificarEspina(tx, ws));
    expect(espina.integra).toBe(true);
    expect(espina.eventos).toBe(4);
  });
});
