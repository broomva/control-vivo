import "./handlers";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { digitoVerificacionNit } from "@control-vivo/ontology";
import { conTransaccion } from "./db";
import { ejecutar } from "./ejecutor";
import { prepararBaseDePrueba } from "./pruebas";
import {
  type AlertaParaPriorizar,
  calcularFactorMonto,
  calcularPrecisionSuavizada,
  type DesenlaceMesa,
  leerAlertasPriorizadas,
  PRIOR_RIESGO,
  priorizarAlertas,
  SEVERIDAD_BASE_ALERTA,
} from "./riesgo";

function nitConDv(base: string): string {
  return `${base}-${digitoVerificacionNit(base)}`;
}

function alertaBase(
  parcial: Partial<AlertaParaPriorizar> & { id: string; codigo: string },
): AlertaParaPriorizar {
  return {
    eventoId: null,
    actionId: null,
    nivel: "revision",
    mensaje: `Alerta ${parcial.codigo}`,
    datos: {},
    estado: "abierta",
    creadoEn: "2026-12-13T10:00:00.000Z",
    proveedorId: null,
    proveedorNombre: null,
    montoCop: null,
    ...parcial,
  };
}

describe("priorización determinista de riesgo (funciones puras)", () => {
  test("un código sin historial conserva la severidad base con el prior documentado", () => {
    const sinHistorial = calcularPrecisionSuavizada(0, 0);
    expect(sinHistorial.confirmadas).toBe(0);
    expect(sinHistorial.descartadas).toBe(0);
    expect(sinHistorial.resueltas).toBe(0);
    expect(sinHistorial.precisionSuavizada).toBeCloseTo(
      PRIOR_RIESGO.a / (PRIOR_RIESGO.a + PRIOR_RIESGO.b),
      4,
    );
    expect(sinHistorial.peso).toBe(1);

    const ordenadas = priorizarAlertas(
      [
        alertaBase({
          id: "a-aviso",
          codigo: "ENTREGA_PARCIAL",
          nivel: "aviso",
        }),
        alertaBase({
          id: "a-bloqueo",
          codigo: "FACTURA_DUPLICADA",
          nivel: "bloqueo",
        }),
        alertaBase({
          id: "a-revision",
          codigo: "FACTURA_PARECIDA",
          nivel: "revision",
        }),
      ],
      [],
    );

    expect(ordenadas.map((a) => a.id)).toEqual([
      "a-bloqueo",
      "a-revision",
      "a-aviso",
    ]);
    expect(ordenadas[0].puntaje).toBe(SEVERIDAD_BASE_ALERTA.bloqueo);
    expect(ordenadas[1].puntaje).toBe(SEVERIDAD_BASE_ALERTA.revision);
    expect(ordenadas[2].puntaje).toBe(SEVERIDAD_BASE_ALERTA.aviso);
    expect(ordenadas[0].partes.pesoAprendido).toBe(1);
    expect(ordenadas[0].explicacion).toBe(
      "Sin historial resuelto en esta Mesa; se ordena por severidad base y monto.",
    );
    expect(ordenadas[0].explicacion).not.toContain("—");
  });

  test("aprende del historial por código usando precisión suavizada y explica los conteos exactos", () => {
    const desenlaces: DesenlaceMesa[] = [
      ...Array.from({ length: 7 }, () => ({
        codigo: "FACTURA_PARECIDA",
        proveedorId: null,
        resolucion: "confirmada" as const,
      })),
      ...Array.from({ length: 2 }, () => ({
        codigo: "FACTURA_PARECIDA",
        proveedorId: null,
        resolucion: "descartada" as const,
      })),
      ...Array.from({ length: 1 }, () => ({
        codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
        proveedorId: null,
        resolucion: "confirmada" as const,
      })),
      ...Array.from({ length: 8 }, () => ({
        codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
        proveedorId: null,
        resolucion: "descartada" as const,
      })),
    ];

    const ordenadas = priorizarAlertas(
      [
        alertaBase({
          id: "ajena",
          codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
          nivel: "revision",
          montoCop: "10000000",
        }),
        alertaBase({
          id: "parecida",
          codigo: "FACTURA_PARECIDA",
          nivel: "revision",
          montoCop: "10000000",
        }),
      ],
      desenlaces,
    );

    expect(ordenadas.map((a) => a.id)).toEqual(["parecida", "ajena"]);
    expect(ordenadas[0].partes.porRegla.confirmadas).toBe(7);
    expect(ordenadas[0].partes.porRegla.resueltas).toBe(9);
    expect(ordenadas[0].partes.porRegla.precisionSuavizada).toBeCloseTo(
      (7 + PRIOR_RIESGO.a) / (9 + PRIOR_RIESGO.a + PRIOR_RIESGO.b),
      4,
    );
    expect(ordenadas[0].explicacion).toBe(
      "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
    );
    expect(ordenadas[1].partes.porRegla.confirmadas).toBe(1);
    expect(ordenadas[1].partes.porRegla.resueltas).toBe(9);
    expect(ordenadas[1].explicacion).toBe(
      "Este tipo de alerta se confirmó 1 de 9 veces en esta Mesa.",
    );
    expect(ordenadas[0].puntaje).toBeGreaterThan(ordenadas[1].puntaje);
  });

  test("incorpora historial por proveedor cuando existe y pondera el monto en juego", () => {
    const desenlaces: DesenlaceMesa[] = [
      ...Array.from({ length: 4 }, () => ({
        codigo: "OTRO_CODIGO",
        proveedorId: "prov-riesgo",
        resolucion: "confirmada" as const,
      })),
      ...Array.from({ length: 4 }, () => ({
        codigo: "OTRO_CODIGO",
        proveedorId: "prov-limpio",
        resolucion: "descartada" as const,
      })),
    ];

    const porProveedor = priorizarAlertas(
      [
        alertaBase({
          id: "a-limpio",
          codigo: "FACTURA_PARECIDA",
          proveedorId: "prov-limpio",
          montoCop: "5000000",
        }),
        alertaBase({
          id: "a-riesgo",
          codigo: "FACTURA_PARECIDA",
          proveedorId: "prov-riesgo",
          montoCop: "5000000",
        }),
      ],
      desenlaces,
    );

    expect(porProveedor.map((a) => a.id)).toEqual(["a-riesgo", "a-limpio"]);
    expect(porProveedor[0].partes.porProveedor?.confirmadas).toBe(4);
    expect(porProveedor[0].partes.porProveedor?.resueltas).toBe(4);
    expect(porProveedor[0].explicacion).toContain("4 de 4");
    expect(porProveedor[1].partes.porProveedor?.confirmadas).toBe(0);
    expect(porProveedor[1].partes.porProveedor?.resueltas).toBe(4);

    // Factor de monto: neutro sin monto y monótono creciente con el dinero en juego.
    expect(calcularFactorMonto(null)).toBe(1);
    expect(calcularFactorMonto("0")).toBe(1);
    expect(calcularFactorMonto("100000000")).toBeGreaterThan(
      calcularFactorMonto("1000000"),
    );

    const porMonto = priorizarAlertas(
      [
        alertaBase({
          id: "menor",
          codigo: "FACTURA_PARECIDA",
          montoCop: "1000000",
        }),
        alertaBase({
          id: "mayor",
          codigo: "FACTURA_PARECIDA",
          montoCop: "500000000",
        }),
      ],
      [],
    );
    expect(porMonto.map((a) => a.id)).toEqual(["mayor", "menor"]);
  });
});

describe("ciclo de retroalimentación de riesgo contra PostgreSQL", () => {
  let base: Awaited<ReturnType<typeof prepararBaseDePrueba>>;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
  });

  afterAll(async () => {
    await base.cerrar();
  });

  test("resolver alertas en la base de pruebas cambia el orden de prioridad aprendida", async () => {
    const ws = await base.crearWorkspace("Mesa aprendizaje");

    // Dos alertas abiertas de igual severidad ('revision'), con monto mayor en
    // PROVEEDOR_ACTIVIDAD_AJENA para que inicialmente salga primero.
    const { alertaAjena, alertaParecida } = await conTransaccion(async (tx) => {
      const a1 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
         values ($1, 'revision', 'PROVEEDOR_ACTIVIDAD_AJENA', 'Actividad ajena al rubro', '{"montoCop":"20000000"}'::jsonb, 'abierta', '2026-12-13T10:00:00Z')
         returning id`,
        [ws],
      );
      const a2 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
         values ($1, 'revision', 'FACTURA_PARECIDA', 'Factura parecida en ventana de 7 días', '{"montoCop":"10000000"}'::jsonb, 'abierta', '2026-12-13T10:01:00Z')
         returning id`,
        [ws],
      );
      // También un aviso interno del agente que debe quedar excluido del ranking.
      await tx.query(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado)
         values ($1, 'aviso', 'AGENTE_NOTA', 'Nota de ronda', '{}'::jsonb, 'abierta')`,
        [ws],
      );
      return {
        confirmar: true,
        valor: {
          alertaAjena: a1.rows[0].id,
          alertaParecida: a2.rows[0].id,
        },
      };
    });

    // Antes del historial, la alerta de mayor monto encabeza el ranking.
    const antes = await leerAlertasPriorizadas(ws);
    expect(antes.alertas.map((a) => a.id)).toEqual([
      alertaAjena,
      alertaParecida,
    ]);
    expect(antes.totalDesenlaces).toBe(0);

    // Ahora los funcionarios resuelven alertas históricas: confirman 5 de 6
    // FACTURA_PARECIDA y descartan 5 de 5 PROVEEDOR_ACTIVIDAD_AJENA.
    await conTransaccion(async (tx) => {
      for (let i = 0; i < 5; i++) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
           values ($1, 'revision', 'FACTURA_PARECIDA', 'Histórica confirmada', '{}'::jsonb, 'resuelta', 'confirmada', now(), 'auditor-1')`,
          [ws],
        );
      }
      await tx.query(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
         values ($1, 'revision', 'FACTURA_PARECIDA', 'Histórica descartada', '{}'::jsonb, 'resuelta', 'descartada', now(), 'auditor-1')`,
        [ws],
      );
      for (let i = 0; i < 5; i++) {
        await tx.query(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, resolucion, resuelta_en, resuelta_por)
           values ($1, 'revision', 'PROVEEDOR_ACTIVIDAD_AJENA', 'Histórica descartada', '{}'::jsonb, 'resuelta', 'descartada', now(), 'auditor-1')`,
          [ws],
        );
      }
      return { confirmar: true, valor: undefined };
    });

    // Después de las resoluciones en Mesa, FACTURA_PARECIDA pasa al primer lugar.
    const despues = await leerAlertasPriorizadas(ws);
    expect(despues.totalDesenlaces).toBe(11);
    expect(despues.alertas.map((a) => a.id)).toEqual([
      alertaParecida,
      alertaAjena,
    ]);
    expect(despues.alertas[0].partes.porRegla).toMatchObject({
      confirmadas: 5,
      descartadas: 1,
      resueltas: 6,
    });
    expect(despues.alertas[0].explicacion).toBe(
      "Este tipo de alerta se confirmó 5 de 6 veces en esta Mesa.",
    );
    expect(despues.alertas[1].partes.porRegla).toMatchObject({
      confirmadas: 0,
      descartadas: 5,
      resueltas: 5,
    });
    expect(despues.alertas[1].explicacion).toBe(
      "Este tipo de alerta se confirmó 0 de 5 veces en esta Mesa.",
    );
  });

  test("también aprende de decisiones reales de la Mesa ya registradas en spine_events (proveedor.resolver)", async () => {
    const ws = await base.crearWorkspace("Mesa decisiones reales");
    const coordinador = { id: "coord-1", rol: "coordinador" as const };
    const aprobador = { id: "aprob-1", rol: "aprobador" as const };

    // Proveedor 1: empresa reciente con alerta -> la Mesa lo RECHAZA (confirma riesgo).
    const p1 = await ejecutar({
      workspaceId: ws,
      usuario: coordinador,
      actionId: "proveedor.inscribir",
      mode: "commit",
      idempotencyKey: "riesgo-prov-1",
      payload: {
        nit: nitConDv("900123456"),
        razonSocial: "Constructora Reciente Uno SAS",
        fechaConstitucion: "2026-10-01",
        actividadCiiu: "4290",
        representanteLegal: "Ana Ruiz",
        beneficiariosFinales: ["Ana Ruiz"],
        contratosPrevios: 2,
      },
    });
    expect(p1.ok).toBe(true);
    expect(p1.alertas.some((a) => a.codigo === "EMPRESA_RECIENTE")).toBe(true);

    const res1 = await ejecutar({
      workspaceId: ws,
      usuario: aprobador,
      actionId: "proveedor.resolver",
      mode: "commit",
      idempotencyKey: "riesgo-res-1",
      payload: {
        proveedorId: p1.datos.proveedorId as string,
        decision: "rechazar",
        motivo: "Sin capacidad demostrada para la emergencia",
      },
    });
    expect(res1.ok).toBe(true);

    // Proveedor 2: sin experiencia -> la Mesa lo PRECALIFICA (descarta riesgo).
    const p2 = await ejecutar({
      workspaceId: ws,
      usuario: coordinador,
      actionId: "proveedor.inscribir",
      mode: "commit",
      idempotencyKey: "riesgo-prov-2",
      payload: {
        nit: nitConDv("900234567"),
        razonSocial: "Suministros Nuevos Dos SAS",
        fechaConstitucion: "2020-01-15",
        actividadCiiu: "4690",
        representanteLegal: "Luis Perez",
        beneficiariosFinales: ["Luis Perez"],
        contratosPrevios: 0,
      },
    });
    expect(p2.ok).toBe(true);
    expect(p2.alertas.some((a) => a.codigo === "SIN_EXPERIENCIA")).toBe(true);

    const res2 = await ejecutar({
      workspaceId: ws,
      usuario: aprobador,
      actionId: "proveedor.resolver",
      mode: "commit",
      idempotencyKey: "riesgo-res-2",
      payload: {
        proveedorId: p2.datos.proveedorId as string,
        decision: "precalificar",
        motivo: "Acreditó experiencia equivalente en bodega regional",
      },
    });
    expect(res2.ok).toBe(true);

    // Cerramos las alertas históricas de p1 y p2 como resueltas (sin rellenar resolucion)
    // para verificar la inferencia desde spine_events, y creamos dos alertas nuevas abiertas.
    const { nuevaReciente, nuevaSinExp } = await conTransaccion(async (tx) => {
      await tx.query(
        "update alertas set estado = 'resuelta' where workspace_id = $1",
        [ws],
      );
      const r1 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado)
         values ($1, 'revision', 'EMPRESA_RECIENTE', 'Nueva alerta reciente', '{}'::jsonb, 'abierta')
         returning id`,
        [ws],
      );
      const r2 = await tx.query<{ id: string }>(
        `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado)
         values ($1, 'revision', 'SIN_EXPERIENCIA', 'Nueva alerta sin experiencia', '{}'::jsonb, 'abierta')
         returning id`,
        [ws],
      );
      return {
        confirmar: true,
        valor: { nuevaReciente: r1.rows[0].id, nuevaSinExp: r2.rows[0].id },
      };
    });

    const priorizadas = await leerAlertasPriorizadas(ws);
    expect(priorizadas.alertas.map((a) => a.id)).toEqual([
      nuevaReciente,
      nuevaSinExp,
    ]);
    expect(priorizadas.alertas[0].partes.porRegla).toMatchObject({
      confirmadas: 1,
      descartadas: 0,
      resueltas: 1,
    });
    expect(priorizadas.alertas[1].partes.porRegla).toMatchObject({
      confirmadas: 0,
      descartadas: 1,
      resueltas: 1,
    });
  });
});
