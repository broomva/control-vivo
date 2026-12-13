import { afterAll, beforeAll, expect, test } from "bun:test";
import type {
  Modo,
  RescateConjunto,
  ResultadoAccion,
  Rol,
} from "@control-vivo/ontology";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  leerTablero,
  listarActores,
  listarAsignaciones,
  listarCambiosTope,
  listarCompromisos,
  verificarEspina,
} from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, 30000);
afterAll(async () => {
  await base.cerrar();
}, 30000);

const actor = {
  nombre: "Fondo Río de Nubes",
  tipo: "publico",
  nit: "000000001",
};
const agua = {
  codigo: "agua",
  nombre: "Agua",
  frente: "Atención",
  urgencia: 1,
  pisoBps: 1000,
};
const motivo = "Ajuste por la emergencia";

function acciones(workspaceId: string) {
  return (
    actionId: string,
    payload: unknown,
    rol: Rol = "coordinador",
    mode: Modo = "commit",
    id: string = rol,
  ) =>
    ejecutar({
      workspaceId,
      actionId,
      payload,
      usuario: { id, rol },
      mode,
      idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    });
}

function bloqueado(r: ResultadoAccion, codigo: string) {
  expect(r.decision).toBe("bloqueado");
  expect(r.alertas[0]).toMatchObject({ nivel: "bloqueo", codigo });
}

async function escenario(estadoProveedor = "precalificado") {
  const workspaceId = await base.crearWorkspace();
  const ejecutarAccion = acciones(workspaceId);
  const { actorId, rubroId, reservaId, proveedorId } = await conTransaccion(
    async (tx) => {
      const datos = await tx.query<{
        actorId: string;
        rubroId: string;
        reservaId: string;
        proveedorId: string;
      }>(
        `with entidad as (
         insert into actores (workspace_id, nombre, tipo, nit) values ($1,$2,$3,$4) returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
         values ($1,'agua','Agua','Atención',1,5000,1000) returning id
       ), reserva as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps,es_reserva)
         values ($1,'reserva','Reserva','Atención',2,5000,2000,true) returning id
       ), proveedor as (
         insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
         values ($1,'000000002','Suministros Nube Verde','2020-01-01','3600',$5,20000) returning id
       )
       select entidad.id as "actorId", rubro.id as "rubroId", reserva.id as "reservaId", proveedor.id as "proveedorId"
       from entidad,rubro,reserva,proveedor`,
        [workspaceId, actor.nombre, actor.tipo, actor.nit, estadoProveedor],
      );
      return { confirmar: true, valor: datos.rows[0] };
    },
  );
  const comprometer = (montoCop: string) =>
    ejecutarAccion(
      "presupuesto.comprometer",
      { actorId, montoCop, soporte: "Acta del fondo" },
      "ordenador",
    );
  const inicial = await comprometer("10000");
  expect(inicial.decision).toBe("permitido");
  const asignar = (
    montoCop: string,
    extra: Record<string, unknown> = {},
    mode: Modo = "commit",
  ) =>
    ejecutarAccion(
      "asignacion.crear",
      {
        rubroId,
        actorId,
        proveedorId,
        concepto: "Agua potable",
        municipio: "Río Claro",
        montoCop,
        ...extra,
      },
      "ordenador",
      mode,
    );
  const saldo = async () =>
    (await leerTablero(workspaceId))?.rubros.find((r) => r.rubroId === rubroId);
  return {
    workspaceId,
    ejecutarAccion,
    comprometer,
    asignar,
    saldo,
    actorId,
    rubroId,
    reservaId,
    proveedorId,
  };
}

test("registra actores y rubros únicos y exige el reparto completo de cada espacio", async () => {
  const workspaceId = await base.crearWorkspace();
  const accion = acciones(workspaceId);
  const registro = await accion("actor.registrar", actor);
  expect(await listarActores(workspaceId)).toMatchObject([
    { ...actor, actorId: registro.datos.actorId },
  ]);
  bloqueado(await accion("actor.registrar", actor), "ACTOR_DUPLICADO");
  const rubroId = (await accion("rubro.crear", agua)).datos.rubroId;
  bloqueado(await accion("rubro.crear", agua), "RUBRO_DUPLICADO");
  const otro = (
    await accion("rubro.crear", { ...agua, codigo: "vias", nombre: "Vías" })
  ).datos.rubroId;
  expect(
    (await leerTablero(workspaceId))?.rubros.map((r) => r.topeBps),
  ).toEqual([0, 0]);
  const definir = (reparto: unknown[]) =>
    accion("topes.definir", { reparto, motivo });
  const mitad = { rubroId, bps: 5000 };
  for (const reparto of [
    [{ rubroId, bps: 10000 }],
    [mitad, mitad],
    [mitad, { rubroId: otro, bps: 4999 }],
    [mitad, { rubroId: crypto.randomUUID(), bps: 5000 }],
  ])
    bloqueado(await definir(reparto), "REPARTO_INVALIDO");
  bloqueado(
    await definir([
      { rubroId, bps: 999 },
      { rubroId: otro, bps: 9001 },
    ]),
    "PISO_PROTEGIDO",
  );
  const reparto = [mitad, { rubroId: otro, bps: 5000 }];
  expect((await definir(reparto)).decision).toBe("permitido");
  expect((await definir(reparto)).datos.cambios).toEqual([]);
  expect(await listarCambiosTope(workspaceId)).toHaveLength(2);
}, 60000);

test("aparta el último peso y registra el bloqueo del siguiente sin mover dinero", async () => {
  const { workspaceId, asignar, saldo, reservaId } = await escenario();
  expect((await asignar("5000")).datos.disponibleDespuesCop).toBe("0");
  const antes = await saldo();
  const rechazo = await asignar("1");
  bloqueado(rechazo, "CUPO_EXCEDIDO");
  expect(rechazo.datos).toMatchObject({
    disponibleCop: "0",
    faltanteCop: "1",
    rescate: {
      suficiente: true,
      movimientos: [{ desdeRubroId: reservaId, bps: 1 }],
    },
  });
  expect(await saldo()).toEqual(antes);
  expect(await listarAsignaciones(workspaceId)).toHaveLength(1);
  const evidencia = await conLectura((tx) =>
    tx.query(
      `select e.decision,a.codigo,a.nivel from spine_events e join alertas a on a.evento_id=e.id
     where e.workspace_id = $1 and e.id = $2`,
      [workspaceId, rechazo.eventoId],
    ),
  );
  expect(evidencia.rows).toEqual([
    { decision: "bloqueado", codigo: "CUPO_EXCEDIDO", nivel: "bloqueo" },
  ]);
}, 30000);

test("dos solicitudes simultáneas por el último peso solo lo apartan una vez", async () => {
  const { workspaceId, asignar, saldo } = await escenario();
  expect((await asignar("4999")).ok).toBe(true);
  const intentos = await Promise.all([asignar("1"), asignar("1")]);
  expect(intentos.map((r) => r.decision).sort()).toEqual([
    "bloqueado",
    "permitido",
  ]);
  expect(intentos.find((r) => !r.ok)?.alertas[0].codigo).toBe("CUPO_EXCEDIDO");
  expect(await saldo()).toMatchObject({
    apartadaCop: "5000",
    disponibleCop: "0",
  });
  expect(await listarAsignaciones(workspaceId)).toHaveLength(2);
}, 30000);

test("el retiro congela sin borrar contratos y el regreso del aporte descongela", async () => {
  const {
    workspaceId,
    ejecutarAccion,
    comprometer,
    asignar,
    saldo,
    rubroId,
    reservaId,
  } = await escenario();
  const aporte = await comprometer("5000");
  expect(aporte.datos).toMatchObject({
    totalAntesCop: "10000",
    totalDespuesCop: "15000",
  });
  expect(aporte.datos.rubros).toContainEqual({
    rubroId,
    antes: { topeCop: "5000", disponibleCop: "5000", sinRespaldoCop: "0" },
    despues: { topeCop: "7500", disponibleCop: "7500", sinRespaldoCop: "0" },
  });
  const { asignacionId } = (await asignar("6500")).datos;
  expect(
    (await ejecutarAccion("asignacion.aprobar", { asignacionId }, "aprobador"))
      .ok,
  ).toBe(true);
  const contrato = await listarAsignaciones(workspaceId);
  const retirar = () =>
    ejecutarAccion("presupuesto.retirar", {
      compromisoId: aporte.datos.compromisoId,
      motivo,
    });
  const retiro = await retirar();
  expect(retiro.decision).toBe("revision");
  expect(retiro.alertas).toHaveLength(1);
  expect(retiro.alertas[0]).toMatchObject({
    nivel: "revision",
    codigo: "RUBRO_SOBRE_TOPE",
    datos: {
      rubroId,
      sinRespaldoCop: "1500",
    },
  });
  expect(retiro.datos.rescate).toEqual({
    suficiente: true,
    faltanteCop: "0",
    movimientos: [
      { desdeRubroId: reservaId, haciaRubroId: rubroId, bps: 1500 },
    ],
  });
  expect(await listarAsignaciones(workspaceId)).toEqual(contrato);
  expect((await listarCompromisos(workspaceId))[0]).toMatchObject({
    montoCop: "5000",
    estado: "retirado",
  });
  bloqueado(await retirar(), "COMPROMISO_NO_VIGENTE");
  expect(await saldo()).toMatchObject({
    congelado: true,
    contratadaCop: "6500",
    sinRespaldoCop: "1500",
    disponibleCop: "0",
  });
  const intento = await asignar("1");
  bloqueado(intento, "RUBRO_CONGELADO");
  expect(intento.datos.faltanteCop).toBe("1501");
  const regreso = await comprometer("5000");
  expect(regreso.alertas[0]).toMatchObject({
    nivel: "aviso",
    codigo: "RUBRO_DESCONGELADO",
    datos: { rubroId },
  });
  expect(await saldo()).toMatchObject({
    congelado: false,
    disponibleCop: "1000",
  });
  expect((await asignar("1000")).ok).toBe(true);
}, 60000);

test("la reasignación respeta el piso y lo usado y registra solo los cambios efectivos", async () => {
  const { workspaceId, ejecutarAccion, asignar, saldo, rubroId, reservaId } =
    await escenario();
  const mover = (desdeRubroId: string, haciaRubroId: string, bps: number) =>
    ejecutarAccion(
      "topes.reasignar",
      { desdeRubroId, haciaRubroId, bps, motivo },
      "aprobador",
    );
  expect((await mover(reservaId, rubroId, 1000)).ok).toBe(true);
  expect((await asignar("6000")).ok).toBe(true);
  bloqueado(await mover(rubroId, reservaId, 1), "TOPE_BAJO_LO_USADO");
  bloqueado(await mover(reservaId, rubroId, 2001), "PISO_PROTEGIDO");
  bloqueado(
    await ejecutarAccion("topes.definir", {
      reparto: [
        { rubroId, bps: 5999 },
        { rubroId: reservaId, bps: 4001 },
      ],
      motivo,
    }),
    "TOPE_BAJO_LO_USADO",
  );
  expect(await saldo()).toMatchObject({ topeBps: 6000, apartadaCop: "6000" });
  const cambios = await listarCambiosTope(workspaceId);
  expect(cambios).toHaveLength(2);
  expect(cambios.find((c) => c.rubroId === rubroId)).toMatchObject({
    bpsAntes: 5000,
    bpsDespues: 6000,
    motivo,
    usuarioId: "aprobador",
  });
  expect(cambios.find((c) => c.rubroId === reservaId)).toMatchObject({
    bpsAntes: 5000,
    bpsDespues: 4000,
  });
}, 30000);

async function instantanea(workspaceId: string) {
  const tablas = [
    "workspaces",
    "actores",
    "compromisos_presupuesto",
    "rubros",
    "cambios_tope",
    "proveedores",
    "asignaciones",
    "facturas",
    "recibidos",
    "pagos",
    "spine_events",
    "alertas",
    "idempotency_keys",
  ];
  const consultas = tablas.map((tabla) => {
    const columna = tabla === "workspaces" ? "id" : "workspace_id";
    return `select '${tabla}' as tabla, to_jsonb(t)::text as fila from ${tabla} t where ${columna} = $1`;
  });
  return conLectura(
    async (tx) =>
      (
        await tx.query(`${consultas.join(" union all ")} order by tabla,fila`, [
          workspaceId,
        ])
      ).rows,
  );
}

test("simulate no cambia ninguna tabla al permitir o bloquear", async () => {
  const { workspaceId, asignar } = await escenario();
  const antes = await instantanea(workspaceId);
  const permitida = await asignar("5000", {}, "simulate");
  expect(permitida.decision).toBe("permitido");
  expect(permitida.eventoId).toBeNull();
  expect(await instantanea(workspaceId)).toEqual(antes);
  const rechazo = await asignar("5001", {}, "simulate");
  bloqueado(rechazo, "CUPO_EXCEDIDO");
  expect(rechazo.eventoId).toBeNull();
  expect(await instantanea(workspaceId)).toEqual(antes);
}, 30000);

test("valida reserva, cantidad exacta, actor, habilitación y máximo acumulado del proveedor", async () => {
  const { workspaceId, asignar, ejecutarAccion, reservaId, proveedorId } =
    await escenario();
  bloqueado(await asignar("1", { rubroId: reservaId }), "ASIGNACION_A_RESERVA");
  bloqueado(
    await asignar("1", { actorId: crypto.randomUUID() }),
    "ACTOR_NO_ENCONTRADO",
  );
  bloqueado(
    await asignar("1", { proveedorId: crypto.randomUUID() }),
    "PROVEEDOR_NO_HABILITADO",
  );
  const precio = { cantidad: "1.125", precioUnitarioCop: "800", unidad: "kg" };
  bloqueado(await asignar("899", precio), "MONTO_NO_CUADRA");
  const cambiarProveedor = (estado: string) =>
    conTransaccion(async (tx) => {
      await tx.query(
        "update proveedores set estado = $2, monto_maximo_cop = 1000 where id = $1",
        [proveedorId, estado],
      );
      return { confirmar: true, valor: null };
    });
  await cambiarProveedor("rechazado");
  bloqueado(await asignar("1"), "PROVEEDOR_NO_HABILITADO");
  await cambiarProveedor("nuevo_en_revision");
  const primera = await asignar("900", precio);
  expect(primera.decision).toBe("revision");
  expect(primera.alertas[0]).toMatchObject({
    nivel: "revision",
    codigo: "PROVEEDOR_EN_REVISION",
  });
  expect((await listarAsignaciones(workspaceId))[0]).toMatchObject({
    ...precio,
    montoCop: "900",
    estado: "apartada",
    solicitadaPor: "ordenador",
  });
  bloqueado(await asignar("101"), "PROVEEDOR_SOBRE_MAXIMO");
  expect((await asignar("100")).ok).toBe(true);
  expect(
    (
      await ejecutarAccion("asignacion.anular", {
        asignacionId: primera.datos.asignacionId,
        motivo,
      })
    ).ok,
  ).toBe(true);
  expect((await asignar("900", precio)).ok).toBe(true);
}, 60000);

test("conserva ambas alertas del proveedor y solo aparta cupo al confirmar", async () => {
  const { workspaceId, rubroId, proveedorId, asignar, saldo } =
    await escenario();
  await conTransaccion(async (tx) => {
    await tx.query("update rubros set codigo = 'AGUA' where id = $1", [
      rubroId,
    ]);
    await tx.query(
      "update proveedores set actividad_ciiu = '3110', estado = 'nuevo_en_revision' where id = $1",
      [proveedorId],
    );
    return { confirmar: true, valor: null };
  });
  const antes = await instantanea(workspaceId);
  const simulada = await asignar("100", {}, "simulate");
  expect(simulada.decision).toBe("revision");
  expect(simulada.alertas.map((a) => a.codigo).sort()).toEqual([
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "PROVEEDOR_EN_REVISION",
  ]);
  expect(await instantanea(workspaceId)).toEqual(antes);
  const confirmada = await asignar("100");
  expect(confirmada.decision).toBe("revision");
  expect(
    confirmada.alertas.find((a) => a.codigo === "PROVEEDOR_ACTIVIDAD_AJENA"),
  ).toMatchObject({
    nivel: "revision",
    datos: { actividadCiiu: "3110", rubroCodigo: "AGUA" },
  });
  expect(await saldo()).toMatchObject({ apartadaCop: "100" });
});

test.each([
  "precalificar",
  "rechazar",
])("apartar con revisión abierta conserva el cupo hasta resolver el proveedor (%s)", async (decision) => {
  const { workspaceId, proveedorId, ejecutarAccion, asignar, saldo } =
    await escenario("nuevo_en_revision");
  const reserva = await asignar("900");
  expect(reserva.decision).toBe("revision");
  expect(reserva.alertas).toContainEqual(
    expect.objectContaining({
      nivel: "revision",
      codigo: "PROVEEDOR_EN_REVISION",
    }),
  );
  const aprobar = () =>
    ejecutarAccion(
      "asignacion.aprobar",
      {
        asignacionId: reserva.datos.asignacionId,
      },
      "aprobador",
    );
  const intento = await aprobar();
  bloqueado(intento, "PROVEEDOR_SIN_PRECALIFICAR");
  const evento = await conLectura((tx) =>
    tx.query(
      "select action_id, decision, resultado from spine_events where workspace_id=$1 and id=$2",
      [workspaceId, intento.eventoId],
    ),
  );
  expect(evento.rows).toMatchObject([
    {
      action_id: "asignacion.aprobar",
      decision: "bloqueado",
      resultado: { alertas: intento.alertas },
    },
  ]);
  expect(await saldo()).toMatchObject({
    apartadaCop: "900",
    contratadaCop: "0",
  });
  expect(
    (
      await ejecutarAccion(
        "proveedor.resolver",
        { proveedorId, decision, motivo },
        "aprobador",
      )
    ).ok,
  ).toBe(true);
  if (decision === "rechazar") {
    bloqueado(await aprobar(), "PROVEEDOR_SIN_PRECALIFICAR");
  } else {
    expect((await aprobar()).decision).toBe("permitido");
    expect(await saldo()).toMatchObject({
      apartadaCop: "0",
      contratadaCop: "900",
    });
  }
});

test("separa funciones, conserva saldos por estado y verifica la espina tras una secuencia mixta", async () => {
  const { workspaceId, asignar, ejecutarAccion, saldo } = await escenario();
  const { asignacionId } = (await asignar("3000")).datos;
  const aprobar = (id: unknown) =>
    ejecutarAccion("asignacion.aprobar", { asignacionId: id }, "aprobador");
  bloqueado(
    await ejecutarAccion(
      "asignacion.aprobar",
      { asignacionId },
      "aprobador",
      "commit",
      "ordenador",
    ),
    "SEGREGACION_DE_FUNCIONES",
  );
  expect(await saldo()).toMatchObject({
    apartadaCop: "3000",
    contratadaCop: "0",
  });
  expect((await aprobar(asignacionId)).ok).toBe(true);
  bloqueado(await aprobar(asignacionId), "ASIGNACION_NO_APARTADA");
  const segunda = await asignar("1900");
  expect((await aprobar(segunda.datos.asignacionId)).ok).toBe(true);
  const anular = () =>
    ejecutarAccion(
      "asignacion.anular",
      { asignacionId: segunda.datos.asignacionId, motivo },
      "ordenador",
    );
  expect((await anular()).ok).toBe(true);
  bloqueado(await anular(), "ASIGNACION_NO_VIGENTE");
  expect((await asignar("2000")).ok).toBe(true);
  expect(await saldo()).toMatchObject({
    apartadaCop: "2000",
    contratadaCop: "3000",
  });
  const asignaciones = await listarAsignaciones(workspaceId);
  const tablero = await leerTablero(workspaceId);
  expect(tablero?.rubros).toHaveLength(2);
  for (const rubro of tablero?.rubros ?? []) {
    const activas = asignaciones.filter(
      (a) => a.rubroId === rubro.rubroId && a.estado !== "anulada",
    );
    const total = activas.reduce(
      (s, a) => {
        const pagado = BigInt(a.pagadoCop);
        if (a.estado === "apartada") s.apartada += BigInt(a.montoCop);
        if (a.estado === "contratada")
          s.contratada += BigInt(a.montoCop) - pagado;
        s.pagada += pagado;
        return s;
      },
      { apartada: 0n, contratada: 0n, pagada: 0n },
    );
    expect(rubro.apartadaCop).toBe(total.apartada.toString());
    expect(rubro.contratadaCop).toBe(total.contratada.toString());
    expect(rubro.pagadaCop).toBe(total.pagada.toString());
  }
  const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
  expect(espina.integra).toBe(true);
  expect(espina.eventos).toBe(10);
}, 60000);

test("respeta el cupo apartado antes de un recorte, protege pagos parciales y permite rescatar el rubro", async () => {
  const {
    workspaceId,
    ejecutarAccion,
    comprometer,
    asignar,
    saldo,
    rubroId,
    reservaId,
  } = await escenario();
  const aporte = await comprometer("2000");
  const { asignacionId } = (await asignar("6000")).datos;
  const retiro = await ejecutarAccion("presupuesto.retirar", {
    compromisoId: aporte.datos.compromisoId,
    motivo,
  });
  expect(retiro.decision).toBe("revision");
  expect(
    (await ejecutarAccion("asignacion.aprobar", { asignacionId }, "aprobador"))
      .ok,
  ).toBe(true);
  // El pago pertenece a compras. La prueba parte de un contrato parcialmente pagado.
  await conTransaccion(async (tx) => {
    await tx.query(
      "update asignaciones set pagado_cop = 1000 where workspace_id = $1 and id = $2",
      [workspaceId, asignacionId],
    );
    await tx.query(
      "update rubros set contratada_cop = 5000, pagada_cop = 1000 where workspace_id = $1 and id = $2",
      [workspaceId, rubroId],
    );
    return { confirmar: true, valor: null };
  });
  bloqueado(
    await ejecutarAccion("asignacion.anular", { asignacionId, motivo }),
    "ASIGNACION_CON_PAGOS",
  );
  expect(await saldo()).toMatchObject({
    congelado: true,
    contratadaCop: "5000",
    pagadaCop: "1000",
    sinRespaldoCop: "1000",
  });
  const rescate = await ejecutarAccion("topes.reasignar", {
    desdeRubroId: reservaId,
    haciaRubroId: rubroId,
    bps: 1000,
    motivo,
  });
  expect(rescate.ok).toBe(true);
  expect(await saldo()).toMatchObject({
    congelado: false,
    contratadaCop: "5000",
    pagadaCop: "1000",
    sinRespaldoCop: "0",
  });
}, 60000);

test("ejecuta el rescate en dos pasos y permite un reparto que cubre solo parte del faltante", async () => {
  const { ejecutarAccion, rubroId, reservaId, comprometer, asignar, saldo } =
    await escenario();
  const vias = await ejecutarAccion("rubro.crear", {
    ...agua,
    codigo: "vias",
    nombre: "Vías",
    pisoBps: 0,
  });
  const viasId = vias.datos.rubroId;
  const reparto = (bpsAgua: number) => ({
    reparto: [
      { rubroId, bps: bpsAgua },
      { rubroId: reservaId, bps: 8000 - bpsAgua },
      { rubroId: viasId, bps: 2000 },
    ],
    motivo,
  });
  expect((await ejecutarAccion("topes.definir", reparto(5000))).ok).toBe(true);
  const aporte = await comprometer("3000");
  expect((await asignar("6500")).ok).toBe(true);
  const retiro = await ejecutarAccion("presupuesto.retirar", {
    compromisoId: aporte.datos.compromisoId,
    motivo,
  });
  const movimientos = [
    { desdeRubroId: reservaId, haciaRubroId: rubroId, bps: 1000 },
    { desdeRubroId: viasId, haciaRubroId: rubroId, bps: 500 },
  ];
  expect(retiro.datos.rescate).toEqual({
    suficiente: true,
    faltanteCop: "0",
    movimientos,
  });
  const parcial = await ejecutarAccion(
    "topes.definir",
    reparto(6000),
    "coordinador",
    "simulate",
  );
  const mover = (paso: number) =>
    ejecutarAccion("topes.reasignar", {
      ...movimientos[paso],
      motivo,
    });
  const primero = await mover(0);
  expect(
    [parcial, primero].map((r) => r.alertas[0]?.codigo ?? r.decision),
  ).toEqual(["permitido", "permitido"]);
  expect(await saldo()).toMatchObject({
    topeBps: 6000,
    congelado: true,
    sinRespaldoCop: "500",
  });
  bloqueado(await asignar("1"), "RUBRO_CONGELADO");
  bloqueado(
    await ejecutarAccion("topes.reasignar", {
      desdeRubroId: rubroId,
      haciaRubroId: reservaId,
      bps: 1,
      motivo,
    }),
    "TOPE_BAJO_LO_USADO",
  );
  expect((await mover(1)).decision).toBe("permitido");
  expect(await saldo()).toMatchObject({
    topeBps: 6500,
    congelado: false,
    sinRespaldoCop: "0",
  });
}, 60000);

test("un traslado permite financiar por etapas un rubro nuevo sin dejarlo ceder por debajo del piso", async () => {
  const { ejecutarAccion, reservaId, workspaceId } = await escenario();
  const nuevo = await ejecutarAccion("rubro.crear", {
    ...agua,
    codigo: "vias",
    nombre: "Vías",
    pisoBps: 1500,
  });
  const viasId = nuevo.datos.rubroId;
  const paso = {
    desdeRubroId: reservaId,
    haciaRubroId: viasId,
    bps: 500,
    motivo,
  };
  const primero = await ejecutarAccion("topes.reasignar", paso);
  expect(primero.decision).toBe("permitido");
  expect(
    (await leerTablero(workspaceId))?.rubros.find((r) => r.rubroId === viasId)
      ?.topeBps,
  ).toBe(500);
  bloqueado(
    await ejecutarAccion("topes.reasignar", {
      desdeRubroId: viasId,
      haciaRubroId: reservaId,
      bps: 1,
      motivo,
    }),
    "PISO_PROTEGIDO",
  );
  expect(
    (await ejecutarAccion("topes.reasignar", { ...paso, bps: 1000 })).ok,
  ).toBe(true);
}, 30000);

test("un traslado mayor que el tope de origen es inválido aun con piso cero", async () => {
  const { ejecutarAccion, reservaId, workspaceId } = await escenario();
  const nuevo = await ejecutarAccion("rubro.crear", {
    ...agua,
    codigo: "vias",
    nombre: "Vías",
    pisoBps: 0,
  });
  bloqueado(
    await ejecutarAccion("topes.reasignar", {
      desdeRubroId: nuevo.datos.rubroId,
      haciaRubroId: reservaId,
      bps: 1,
      motivo,
    }),
    "TRASLADO_INVALIDO",
  );
  expect(await listarCambiosTope(workspaceId)).toEqual([]);
}, 30000);

test("un traslado bloquea un reparto inconsistente antes de calcular topes", async () => {
  const { ejecutarAccion, rubroId, reservaId, workspaceId } = await escenario();
  for (const tope of [10000, 4000]) {
    await conTransaccion(async (tx) => {
      await tx.query("update rubros set tope_bps = $2 where id = $1", [
        rubroId,
        tope,
      ]);
      return { confirmar: true, valor: null };
    });
    bloqueado(
      await ejecutarAccion("topes.reasignar", {
        desdeRubroId: reservaId,
        haciaRubroId: rubroId,
        bps: 1,
        motivo,
      }),
      "REPARTO_INVALIDO",
    );
  }
  expect(await listarCambiosTope(workspaceId)).toEqual([]);
}, 30000);

test("aísla las acciones y lecturas con identificadores reales de otro espacio", async () => {
  const a = await escenario();
  const b = await escenario();
  const traslado = {
    desdeRubroId: b.reservaId,
    haciaRubroId: b.rubroId,
    bps: 1,
    motivo,
  };
  expect((await b.ejecutarAccion("topes.reasignar", traslado)).ok).toBe(true);
  const { asignacionId } = (await b.asignar("10")).datos;
  const [{ compromisoId }] = await listarCompromisos(b.workspaceId);
  const antes = await instantanea(b.workspaceId);

  bloqueado(
    await a.ejecutarAccion("presupuesto.comprometer", {
      actorId: b.actorId,
      montoCop: "1",
      soporte: "Acta",
    }),
    "ACTOR_NO_ENCONTRADO",
  );
  bloqueado(
    await a.ejecutarAccion("presupuesto.retirar", { compromisoId, motivo }),
    "COMPROMISO_NO_VIGENTE",
  );
  bloqueado(
    await a.ejecutarAccion("topes.definir", {
      reparto: [
        { rubroId: a.reservaId, bps: 5000 },
        { rubroId: b.rubroId, bps: 5000 },
      ],
      motivo,
    }),
    "REPARTO_INVALIDO",
  );
  bloqueado(
    await a.ejecutarAccion("topes.reasignar", {
      ...traslado,
      desdeRubroId: a.reservaId,
    }),
    "TRASLADO_INVALIDO",
  );
  bloqueado(
    await a.asignar("1", { actorId: b.actorId }),
    "ACTOR_NO_ENCONTRADO",
  );
  bloqueado(
    await a.asignar("1", { rubroId: b.rubroId }),
    "RUBRO_NO_ENCONTRADO",
  );
  bloqueado(
    await a.asignar("1", { proveedorId: b.proveedorId }),
    "PROVEEDOR_NO_HABILITADO",
  );
  bloqueado(
    await a.ejecutarAccion("asignacion.aprobar", { asignacionId }, "aprobador"),
    "ASIGNACION_NO_APARTADA",
  );
  bloqueado(
    await a.ejecutarAccion("asignacion.anular", { asignacionId, motivo }),
    "ASIGNACION_NO_VIGENTE",
  );

  expect(await instantanea(b.workspaceId)).toEqual(antes);
  expect((await listarActores(a.workspaceId)).map((r) => r.actorId)).toEqual([
    a.actorId,
  ]);
  expect(
    (await listarCompromisos(a.workspaceId)).map((r) => r.actorId),
  ).toEqual([a.actorId]);
  expect(await listarCambiosTope(a.workspaceId)).toEqual([]);
  expect(await listarAsignaciones(a.workspaceId)).toEqual([]);
  expect(await listarCambiosTope(b.workspaceId)).toHaveLength(2);
  expect(await listarAsignaciones(b.workspaceId)).toMatchObject([
    { asignacionId, estado: "apartada" },
  ]);
}, 60000);

test("el retiro simulado y confirmado propone un único rescate ejecutable por orden de urgencia", async () => {
  const {
    workspaceId,
    ejecutarAccion,
    rubroId,
    reservaId,
    comprometer,
    asignar,
  } = await escenario();
  const crear = async (codigo: string, urgencia: number) =>
    (
      await ejecutarAccion("rubro.crear", {
        ...agua,
        codigo,
        nombre: codigo,
        urgencia,
        pisoBps: 0,
      })
    ).datos.rubroId;
  const viasId = await crear("vias", 2);
  const logisticaId = await crear("logistica", 3);
  const reparto = [
    { rubroId, bps: 5000 },
    { rubroId: viasId, bps: 2000 },
    { rubroId: reservaId, bps: 2500 },
    { rubroId: logisticaId, bps: 500 },
  ];
  expect((await ejecutarAccion("topes.definir", { reparto, motivo })).ok).toBe(
    true,
  );
  const { compromisoId } = (await comprometer("3000")).datos;
  expect((await asignar("5300")).ok).toBe(true);
  expect((await asignar("2600", { rubroId: viasId })).ok).toBe(true);
  const retirar = (mode: Modo) =>
    ejecutarAccion(
      "presupuesto.retirar",
      { compromisoId, motivo },
      "coordinador",
      mode,
    );
  const antes = await instantanea(workspaceId);
  const simulado = await retirar("simulate");
  expect(await instantanea(workspaceId)).toEqual(antes);
  const retiro = await retirar("commit");
  expect(retiro.alertas.map((a) => a.codigo)).toEqual([
    "RUBRO_SOBRE_TOPE",
    "RUBRO_SOBRE_TOPE",
  ]);
  expect(retiro.datos.rescate).toEqual({
    suficiente: true,
    faltanteCop: "0",
    movimientos: [
      { desdeRubroId: reservaId, haciaRubroId: rubroId, bps: 300 },
      { desdeRubroId: reservaId, haciaRubroId: viasId, bps: 200 },
      { desdeRubroId: logisticaId, haciaRubroId: viasId, bps: 400 },
    ],
  });
  expect(simulado.datos.rescate).toEqual(retiro.datos.rescate);
  const rescate = retiro.datos.rescate as RescateConjunto;
  for (const movimiento of rescate.movimientos) {
    expect(
      (await ejecutarAccion("topes.reasignar", { ...movimiento, motivo }))
        .decision,
    ).toBe("permitido");
  }
  const tablero = await leerTablero(workspaceId);
  expect(tablero?.rubros.every((r) => !r.congelado)).toBe(true);
  expect(tablero?.rubros.find((r) => r.esReserva)?.topeBps).toBe(2000);
}, 60000);
