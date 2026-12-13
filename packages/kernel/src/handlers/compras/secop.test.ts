import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  claveFacturaSinCufe,
  clavePagoSecop,
  type Rol,
} from "@control-vivo/ontology";
import {
  conLectura,
  conTransaccion,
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
  test("registra factura sin CUFE, evita doble conteo por clase y reporta DIFERENCIA_ENTRE_FUENTES en revisión", async () => {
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
      estadoSecop: "Registro",
      pagoConfirmado: false,
      montoCop: "600000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-09-10",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 10,
      secuencia: 1,
    });
    expect(r1.ok).toBe(true);
    expect(r1.decision).toBe("permitido");
    expect(r1.alertas).toEqual([]);

    // Misma clase repetida (p. ej. Pagado sobre Registro de la misma factura) no suma doble
    const clave1b = claveFacturaSinCufe({
      contratoId: "CO1.PCCNTR.TEST.1",
      fecha: "2026-09-12",
      montoCop: "600000",
      secuencia: 1,
    });
    const r1b = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.1",
      claveSecop: clave1b,
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "600000",
      valorContratoCop: "1000000",
      fechaFactura: "2026-09-12",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 10,
      secuencia: 1,
    });
    expect(r1b.decision).toBe("permitido");
    expect(r1b.alertas).toEqual([]);

    // Otra clase distinta sí supera el valor del contrato y genera revisión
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
      claseNumero: 11,
      secuencia: 1,
    });
    expect(r2.ok).toBe(true);
    expect(r2.decision).toBe("revision");
    expect(r2.alertas).toMatchObject([
      { nivel: "revision", codigo: "DIFERENCIA_ENTRE_FUENTES" },
    ]);
    expect(r2.alertas[0].mensaje).toContain("SECOP II sin CUFE");

    const facturas = await listarFacturasSecop(ws);
    expect(facturas).toHaveLength(3);
    expect(facturas.every((f) => f.sinCufe === true)).toBe(true);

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
      claseNumero: 10,
      secuencia: 1,
    });
    expect(dup.decision).toBe("bloqueado");
    expect(dup.alertas[0].codigo).toBe("FACTURA_DUPLICADA");

    // Contrato ambiguo persiste claseNumero null y evalúa DIFERENCIA_ENTRE_FUENTES a nivel contrato
    const amb = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.AMB.1",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.AMB.1",
        fecha: null,
        montoCop: "45299561",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "En Gestión",
      pagoConfirmado: false,
      montoCop: "45299561",
      valorContratoCop: "226464908",
      fechaFactura: null,
      fechaInicioContrato: "2026-09-03",
      claseNumero: null,
      facturadoClasesDistintasContratoCop: "407630255",
      secuencia: 1,
    });
    expect(amb.decision).toBe("revision");
    expect(amb.alertas).toMatchObject([
      { nivel: "revision", codigo: "DIFERENCIA_ENTRE_FUENTES" },
    ]);

    // 60 -> 50 en la misma clase (contrato 100) no alerta; 60 -> 120 en la misma clase sí alerta
    const r60 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.CLASE.MAX",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.CLASE.MAX",
        fecha: "2026-09-10",
        montoCop: "60",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Registro",
      pagoConfirmado: false,
      montoCop: "60",
      valorContratoCop: "100",
      fechaFactura: "2026-09-10",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 7,
      secuencia: 1,
    });
    expect(r60.decision).toBe("permitido");

    const r50 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.CLASE.MAX",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.CLASE.MAX",
        fecha: "2026-09-12",
        montoCop: "50",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Registro",
      pagoConfirmado: false,
      montoCop: "50",
      valorContratoCop: "100",
      fechaFactura: "2026-09-12",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 7,
      secuencia: 1,
    });
    expect(r50.decision).toBe("permitido");
    expect(r50.alertas).toEqual([]);

    const r120 = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.CLASE.MAX",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.CLASE.MAX",
        fecha: "2026-09-15",
        montoCop: "120",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "120",
      valorContratoCop: "100",
      fechaFactura: "2026-09-15",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 7,
      secuencia: 1,
    });
    expect(r120.decision).toBe("revision");
    expect(r120.alertas).toMatchObject([
      {
        nivel: "revision",
        codigo: "DIFERENCIA_ENTRE_FUENTES",
        datos: { facturadoCop: "120", diferenciaCop: "20" },
      },
    ]);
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

  test("pago.secop evalúa por fecha contra facturas previas, ignora planeados y rechaza asignación ajena", async () => {
    const ws = await base.crearWorkspace();
    const otroWs = await base.crearWorkspace();

    // Inserta una asignación en otroWs para verificar aislamiento por workspace
    const asignacionAjena = await conTransaccion(async (tx) => {
      const r = await tx.query<{ id: string }>(
        `with actor as (
           insert into actores (workspace_id, nombre, tipo, nit)
           values ($1, 'Entidad Ajena', 'publico', '900111222-1') returning id
         ), rubro as (
           insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps, es_reserva)
           values ($1, 'SALUD', 'Salud', 'Vida', 1, 10000, false) returning id
         ), prov as (
           insert into proveedores (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop)
           values ($1, '900333444-5', 'Proveedor Ajeno', '2020-01-01', '4711', 'precalificado', 1000000) returning id
         )
         insert into asignaciones (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, estado, solicitada_por)
         select $1, rubro.id, actor.id, prov.id, 'Prueba', 'Bogotá', 100000, 'apartada', 'test'
           from actor, rubro, prov
         returning id`,
        [otroWs],
      );
      return { confirmar: true, valor: r.rows[0].id };
    });

    const cruzadoFactura = await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.CROSS",
      asignacionId: asignacionAjena,
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.CROSS",
        fecha: "2026-10-01",
        montoCop: "50000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "50000",
      valorContratoCop: "100000",
      fechaFactura: "2026-10-01",
      fechaInicioContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(cruzadoFactura.decision).toBe("bloqueado");
    expect(cruzadoFactura.alertas[0].codigo).toBe("ASIGNACION_NO_VIGENTE");

    const cruzadoPago = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.CROSS",
      asignacionId: asignacionAjena,
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.CROSS",
        fecha: "2026-10-05",
        montoCop: "50000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "50000",
      fechaReal: "2026-10-05",
      secuencia: 1,
    });
    expect(cruzadoPago.decision).toBe("bloqueado");
    expect(cruzadoPago.alertas[0].codigo).toBe("ASIGNACION_NO_VIGENTE");

    // Pago ejecutado antes de la primera factura emite PAGO_SIN_FACTURA
    await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.4",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.4",
        fecha: "2026-09-22",
        montoCop: "300000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "300000",
      valorContratoCop: "500000",
      fechaFactura: "2026-09-22",
      fechaInicioContrato: "2026-09-01",
      claseNumero: 1,
      secuencia: 1,
    });
    const pSin = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.4",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.4",
        fecha: "2026-09-11",
        montoCop: "100000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "100000",
      fechaReal: "2026-09-11",
      fechaMinimaFacturaContrato: "2026-09-22",
      secuencia: 1,
    });
    expect(pSin.decision).toBe("revision");
    expect(pSin.alertas).toMatchObject([
      { nivel: "revision", codigo: "PAGO_SIN_FACTURA" },
    ]);

    // Pago planeado (Aprobado sin fechaReal) no dispara alerta
    const planeado = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: null,
        montoCop: "200000",
        secuencia: 1,
      }),
      estadoSecop: "Aprobado",
      montoCop: "200000",
      fechaReal: null,
      secuencia: 1,
    });
    expect(planeado.decision).toBe("permitido");
    expect(planeado.alertas).toEqual([]);

    // Pago ejecutado acumulado supera lo facturado fechado hasta su fecha
    await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-05",
        montoCop: "300000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "300000",
      valorContratoCop: "500000",
      fechaFactura: "2026-10-05",
      fechaInicioContrato: "2026-10-01",
      claseNumero: 1,
      secuencia: 1,
    });
    await ejecutarSecop(ws, "factura.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      claveSecop: claveFacturaSinCufe({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-25",
        montoCop: "300000",
        secuencia: 1,
      }),
      sinCufe: true,
      estadoSecop: "Pagado",
      pagoConfirmado: true,
      montoCop: "300000",
      valorContratoCop: "500000",
      fechaFactura: "2026-10-25",
      fechaInicioContrato: "2026-10-01",
      claseNumero: 2,
      secuencia: 1,
    });
    const p1 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-10",
        montoCop: "200000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "200000",
      fechaReal: "2026-10-10",
      fechaMinimaFacturaContrato: "2026-10-05",
      secuencia: 1,
    });
    expect(p1.decision).toBe("permitido");

    const p2 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.TEST.5",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.TEST.5",
        fecha: "2026-10-18",
        montoCop: "200000",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "200000",
      fechaReal: "2026-10-18",
      fechaMinimaFacturaContrato: "2026-10-05",
      secuencia: 1,
    });
    expect(p2.decision).toBe("revision");
    expect(p2.alertas).toMatchObject([
      { nivel: "revision", codigo: "PAGADO_SUPERA_FACTURADO" },
    ]);

    const pagos = await listarPagosSecop(ws);
    expect(pagos).toHaveLength(4);

    const espina = await conLectura((tx) => verificarEspina(tx, ws));
    expect(espina.integra).toBe(true);
    expect(espina.eventos).toBe(9);
  });
});

describe("payment-loses-known-class-total en PostgreSQL", () => {
  test("dos facturas de 100 sin clase por fechas distintas conservan techo 100: pago 150 alerta diferencia 50 y pago 90 no alerta", async () => {
    const ws = await base.crearWorkspace();
    for (const [secuencia, totalContrato] of [
      [1, "0"],
      [2, "100"],
    ] as const) {
      const f = await ejecutarSecop(ws, "factura.secop", {
        contratoId: "CO1.PCCNTR.K.CLASE",
        claveSecop: claveFacturaSinCufe({
          contratoId: "CO1.PCCNTR.K.CLASE",
          fecha: null,
          montoCop: "100",
          secuencia,
        }),
        sinCufe: true,
        estadoSecop: "En Gestión",
        pagoConfirmado: false,
        montoCop: "100",
        valorContratoCop: "200",
        fechaFactura: null,
        fechaInicioContrato: "2026-08-01",
        claseNumero: null,
        facturadoClasesDistintasContratoCop: totalContrato,
        secuencia,
      });
      expect(f.decision).toBe("permitido");
    }

    // Control: pago de 90 <= 100 no alerta (sin pasar el total por payload de pago)
    const ok90 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.K.CLASE",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.K.CLASE",
        fecha: "2026-09-20",
        montoCop: "90",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "90",
      fechaReal: "2026-09-20",
      fechaMinimaFacturaContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(ok90.decision).toBe("permitido");
    expect(ok90.alertas).toEqual([]);

    // Contraejemplo en contrato espejo: pago de 150 > 100 debe alertar diferencia 50 (no comparar con 200)
    for (const [secuencia, totalContrato] of [
      [1, "0"],
      [2, "100"],
    ] as const) {
      await ejecutarSecop(ws, "factura.secop", {
        contratoId: "CO1.PCCNTR.K.CLASE.2",
        claveSecop: claveFacturaSinCufe({
          contratoId: "CO1.PCCNTR.K.CLASE.2",
          fecha: null,
          montoCop: "100",
          secuencia,
        }),
        sinCufe: true,
        estadoSecop: "En Gestión",
        pagoConfirmado: false,
        montoCop: "100",
        valorContratoCop: "200",
        fechaFactura: null,
        fechaInicioContrato: "2026-08-01",
        claseNumero: null,
        facturadoClasesDistintasContratoCop: totalContrato,
        secuencia,
      });
    }
    const alerta150 = await ejecutarSecop(ws, "pago.secop", {
      contratoId: "CO1.PCCNTR.K.CLASE.2",
      clavePago: clavePagoSecop({
        contratoId: "CO1.PCCNTR.K.CLASE.2",
        fecha: "2026-09-20",
        montoCop: "150",
        secuencia: 1,
      }),
      estadoSecop: "Pagado",
      montoCop: "150",
      fechaReal: "2026-09-20",
      fechaMinimaFacturaContrato: "2026-09-01",
      secuencia: 1,
    });
    expect(alerta150.decision).toBe("revision");
    expect(alerta150.alertas).toMatchObject([
      {
        nivel: "revision",
        codigo: "PAGADO_SUPERA_FACTURADO",
        datos: { facturadoCop: "100", pagadoCop: "150", diferenciaCop: "50" },
      },
    ]);
  });
});
