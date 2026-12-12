import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  verificarEspina,
} from "@control-vivo/kernel";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../packages/kernel/src/pruebas";
import { GET as getAlertas } from "./alertas/route";
import { GET as getPendientes } from "./pendientes/route";
import { GET as getProveedores } from "./proveedores/route";
import { GET as getTablero } from "./tablero/route";

let base: BaseDePrueba;
let workspaceId: string;
let marcaIntermediaIso: string;

function solicitudConSesion(
  ruta: string,
  rol = "service_agent",
  wsId = workspaceId,
): Request {
  return new Request(`http://localhost${ruta}`, {
    headers: {
      "x-demo-rol": rol,
      "x-workspace-id": wsId,
    },
  });
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Emergencia Lecturas Demo");

  await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop = $1 where id = $2",
      ["1000000000", workspaceId],
    );

    const actor = await tx.query<{ id: string }>(
      `insert into actores (workspace_id, nombre, tipo, nit)
       values ($1, 'Fondo Territorial Ficticio', 'publico', '900111222-3')
       returning id`,
      [workspaceId],
    );

    const rubro = await tx.query<{ id: string }>(
      `insert into rubros
         (workspace_id, codigo, nombre, frente, urgencia, es_reserva, tope_bps, piso_bps, apartada_cop, contratada_cop, pagada_cop)
       values
         ($1, 'AGU-01', 'Agua y saneamiento ficticio', 'Humanitario', 1, false, 4000, 1000, 50000000, 120000000, 30000000)
       returning id`,
      [workspaceId],
    );

    const prov1 = await tx.query<{ id: string }>(
      `insert into proveedores
         (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
       values
         ($1, '901234567-8', 'Suministros Andinos Ficticios SAS', '2018-04-12', '4690', 'precalificado', 500000000, '{"simulado":true,"rues":"activo"}'::jsonb)
       returning id`,
      [workspaceId],
    );

    const prov2 = await tx.query<{ id: string }>(
      `insert into proveedores
         (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
       values
         ($1, '909876543-1', 'Comercializadora Nueva Ficticia SAS', '2026-10-01', '4711', 'nuevo_en_revision', 80000000, '{"simulado":true,"alerta":"reciente"}'::jsonb)
       returning id`,
      [workspaceId],
    );

    const asigAbierta = await tx.query<{ id: string }>(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, cantidad, unidad, precio_unitario_cop, monto_cop, pagado_cop, estado, solicitada_por, aprobada_por)
       values
         ($1, $2, $3, $4, 'Plantas potabilizadoras portátiles', 'Mocoa', 10, 'unidad', 12000000, 120000000, 20000000, 'contratada', 'demo-ordenador', 'demo-aprobador')
       returning id`,
      [workspaceId, rubro.rows[0].id, actor.rows[0].id, prov1.rows[0].id],
    );

    await tx.query(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, pagado_cop, estado, solicitada_por)
       values
         ($1, $2, $3, $4, 'Asignación ya pagada', 'Mocoa', 30000000, 30000000, 'pagada', 'demo-ordenador'),
         ($1, $2, $3, $5, 'Asignación anulada', 'Mocoa', 15000000, 0, 'anulada', 'demo-ordenador')`,
      [
        workspaceId,
        rubro.rows[0].id,
        actor.rows[0].id,
        prov1.rows[0].id,
        prov2.rows[0].id,
      ],
    );

    await tx.query(
      `insert into facturas
         (workspace_id, asignacion_id, nit_emisor, numero, tipo, cufe, monto_cop, fecha, verificacion_dian, estado)
       values
         ($1, $2, '901234567-8', 'FE-1001', 'venta', 'cufe-simulado-1001', 60000000, '2026-12-10', '{"simulado":true,"valido":true}'::jsonb, 'en_revision'),
         ($1, $2, '901234567-8', 'FE-1000', 'venta', 'cufe-simulado-1000', 20000000, '2026-12-08', '{"simulado":true,"valido":true}'::jsonb, 'pagada')`,
      [workspaceId, asigAbierta.rows[0].id],
    );

    await tx.query(
      `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
       values
         ($1, 'aviso', 'ALERTA_ANTERIOR', 'Alerta antigua abierta', '{}'::jsonb, 'abierta', '2026-12-12T10:00:00Z'),
         ($1, 'revision', 'ALERTA_RESUELTA', 'Alerta cerrada', '{}'::jsonb, 'resuelta', '2026-12-12T12:00:00Z'),
         ($1, 'bloqueo', 'FACTURA_DUPLICADA', 'Intento de factura duplicada', '{"numero":"FE-1001"}'::jsonb, 'abierta', '2026-12-12T12:30:00Z')`,
      [workspaceId],
    );

    marcaIntermediaIso = "2026-12-12T11:00:00Z";
    return { confirmar: true, valor: undefined };
  });
}, 30_000);

afterAll(async () => {
  await base.cerrar();
}, 30_000);

describe("acción agente.nota", () => {
  test("service_agent puede simular y confirmar agente.nota dejando rastro en la espina sin crear alertas", async () => {
    const simulada = await ejecutar({
      workspaceId,
      actionId: "agente.nota",
      payload: {
        origen: "ronda_programada",
        resumen: "Ronda detectó una alerta nueva por factura duplicada.",
        alertasRevisadas: 1,
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-nota-sim"),
      usuario: { id: "demo-service_agent", rol: "service_agent" },
    });
    expect(simulada.ok).toBe(true);
    expect(simulada.decision).toBe("permitido");
    expect(simulada.eventoId).toBeNull();

    const solicitud = {
      workspaceId,
      actionId: "agente.nota",
      payload: {
        origen: "ronda_programada",
        resumen: "Ronda detectó una alerta nueva por factura duplicada.",
        alertasRevisadas: 1,
        referencia: "ronda-2026-12-12T12:40Z",
      },
      mode: "commit" as const,
      idempotencyKey: llaveDePrueba("agente-nota-commit"),
      usuario: { id: "demo-service_agent", rol: "service_agent" as const },
    };

    const primera = await ejecutar(solicitud);
    const segunda = await ejecutar(solicitud);
    expect(primera.ok).toBe(true);
    expect(primera.eventoId).not.toBeNull();
    expect(primera.alertas).toEqual([]);
    expect(segunda.repetido).toBe(true);
    expect(segunda.eventoId).toBe(primera.eventoId);

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
    expect(espina.eventos).toBeGreaterThanOrEqual(1);
  });

  test("rechaza roles no autorizados para agente.nota", async () => {
    const res = await ejecutar({
      workspaceId,
      actionId: "agente.nota",
      payload: {
        origen: "consulta",
        resumen: "Intento de ordenador",
      },
      mode: "commit",
      idempotencyKey: llaveDePrueba("agente-nota-rol"),
      usuario: { id: "demo-ordenador", rol: "ordenador" },
    });
    expect(res.ok).toBe(false);
    expect(res.error?.codigo).toBe("ROL_NO_AUTORIZADO");
  });
});

describe("endpoints /api/lecturas/**", () => {
  test("todos los endpoints exigen sesión (401 sin cabeceras)", async () => {
    const rutas = [
      () => getTablero(new Request("http://localhost/api/lecturas/tablero")),
      () => getAlertas(new Request("http://localhost/api/lecturas/alertas")),
      () =>
        getPendientes(new Request("http://localhost/api/lecturas/pendientes")),
      () =>
        getProveedores(
          new Request("http://localhost/api/lecturas/proveedores"),
        ),
    ];

    for (const llamada of rutas) {
      const resp = await llamada();
      expect(resp.status).toBe(401);
    }
  });

  test("GET /api/lecturas/tablero devuelve cupos recalculados como texto entero", async () => {
    const resp = await getTablero(solicitudConSesion("/api/lecturas/tablero"));
    expect(resp.status).toBe(200);
    const cuerpo = await resp.json();
    expect(cuerpo.workspaceId).toBe(workspaceId);
    expect(cuerpo.totalComprometidoCop).toBe("1000000000");
    expect(cuerpo.rubros).toHaveLength(1);
    expect(cuerpo.rubros[0].topeCop).toBe("400000000");
    expect(cuerpo.rubros[0].disponibleCop).toBe("200000000");
    expect(cuerpo.rubros[0].sinRespaldoCop).toBe("0");
    expect(cuerpo.alertasAbiertas).toBe(2);

    const noExiste = await getTablero(
      solicitudConSesion(
        "/api/lecturas/tablero",
        "service_agent",
        "00000000-0000-4000-8000-000000000000",
      ),
    );
    expect(noExiste.status).toBe(404);
  });

  test("GET /api/lecturas/alertas filtra alertas abiertas y soporta ?desde=", async () => {
    const todasAbiertas = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas"),
    );
    expect(todasAbiertas.status).toBe(200);
    const cuerpoAbiertas = await todasAbiertas.json();
    expect(cuerpoAbiertas.total).toBe(2);

    const soloNuevas = await getAlertas(
      solicitudConSesion(
        `/api/lecturas/alertas?desde=${encodeURIComponent(marcaIntermediaIso)}`,
      ),
    );
    expect(soloNuevas.status).toBe(200);
    const cuerpoNuevas = await soloNuevas.json();
    expect(cuerpoNuevas.total).toBe(1);
    expect(cuerpoNuevas.alertas[0].codigo).toBe("FACTURA_DUPLICADA");

    const invalida = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?desde=no-es-fecha"),
    );
    expect(invalida.status).toBe(400);
  });

  test("GET /api/lecturas/pendientes devuelve solo asignaciones abiertas y facturas pendientes", async () => {
    const resp = await getPendientes(
      solicitudConSesion("/api/lecturas/pendientes"),
    );
    expect(resp.status).toBe(200);
    const cuerpo = await resp.json();
    expect(cuerpo.asignacionesAbiertas).toHaveLength(1);
    expect(cuerpo.asignacionesAbiertas[0].montoCop).toBe("120000000");
    expect(cuerpo.asignacionesAbiertas[0].pagadoCop).toBe("20000000");
    expect(cuerpo.asignacionesAbiertas[0].saldoPorPagarCop).toBe("100000000");
    expect(cuerpo.facturasPendientes).toHaveLength(1);
    expect(cuerpo.facturasPendientes[0].numero).toBe("FE-1001");
    expect(cuerpo.totales.montoAsignacionesAbiertasCop).toBe("120000000");
    expect(cuerpo.totales.montoFacturasPendientesCop).toBe("60000000");
  });

  test("GET /api/lecturas/proveedores lista proveedores y filtra por ?nit=", async () => {
    const todos = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores"),
    );
    expect(todos.status).toBe(200);
    const cuerpoTodos = await todos.json();
    expect(cuerpoTodos.total).toBe(2);

    const porNit = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores?nit=901234567-8"),
    );
    expect(porNit.status).toBe(200);
    const cuerpoNit = await porNit.json();
    expect(cuerpoNit.total).toBe(1);
    expect(cuerpoNit.proveedores[0].razonSocial).toBe(
      "Suministros Andinos Ficticios SAS",
    );
    // 120M contratada + 30M pagada = 150M comprometido (anulada excluida)
    expect(cuerpoNit.proveedores[0].comprometidoCop).toBe("150000000");
    expect(cuerpoNit.proveedores[0].disponibleProveedorCop).toBe("350000000");

    const estadoInvalido = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores?estado=desconocido"),
    );
    expect(estadoInvalido.status).toBe(400);
  });
});
