import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  MAXIMO_TARDIO_COP,
  type Modo,
  type ResultadoAccion,
  type Rol,
} from "@control-vivo/ontology";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  listarFacturas,
  listarPagos,
  listarProveedores,
  listarRecibidos,
  verificarActividadProveedor,
  verificarCuadre,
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

function accion(
  workspaceId: string,
  actionId: string,
  payload: unknown,
  rol: Rol = "ordenador",
  mode: Modo = "commit",
  usuarioId: string = rol,
) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id: usuarioId },
    mode,
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

function bloqueo(resultado: ResultadoAccion, codigo: string) {
  expect(resultado.decision).toBe("bloqueado");
  expect(resultado.alertas).toMatchObject([{ nivel: "bloqueo", codigo }]);
}

const proveedor = {
  nit: "900123456-8",
  razonSocial: "Manantial del Lucero S.A.S.",
  actividadCiiu: "3600",
  fechaConstitucion: "2018-05-02",
  representanteLegal: "Rosa del Lucero",
  beneficiariosFinales: ["Sol del Río"],
  contratosPrevios: 3,
};

async function compra(
  codigo = "AGUA",
  monto = "30001",
  cantidad: string | null = "30",
) {
  const workspaceId = await base.crearWorkspace();
  const inscrito = await accion(workspaceId, "proveedor.inscribir", proveedor);
  expect(inscrito.datos.estado).toBe("precalificado");
  const asignacionId = await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop = $2 where id = $1",
      [workspaceId, monto],
    );
    const {
      rows: [fila],
    } = await tx.query<{ id: string }>(
      `with actor as (
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo del Lucero','publico','900123455-0') returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,contratada_cop)
         values ($1,$2,'Prueba','Emergencia',1,10000,$3) returning id
       )
       insert into asignaciones (workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,cantidad,monto_cop,estado,solicitada_por)
       select $1,rubro.id,actor.id,$4,'Suministros','Villa Lucero',$5,$3,'contratada','solicitante' from actor,rubro returning id`,
      [workspaceId, codigo, monto, inscrito.datos.proveedorId, cantidad],
    );
    return { confirmar: true, valor: fila.id };
  });
  const factura = {
    asignacionId,
    nitEmisor: proveedor.nit,
    numero: "FV-1",
    cufe: "a".repeat(96),
    montoCop: monto,
    fecha: "2026-03-01",
  };
  const recibido = {
    asignacionId,
    cantidadEsperada: 30,
    cantidadRecibida: 30,
    receptor: "Mar del Río",
    canal: "web",
    evidencia: { acta: "Recibí los suministros" },
  };
  return {
    workspaceId,
    asignacionId,
    factura,
    proveedorId: inscrito.datos.proveedorId,
    recibido,
    facturar: (cambios: Partial<typeof factura> & { tipo?: string } = {}) =>
      accion(workspaceId, "factura.registrar", { ...factura, ...cambios }),
    recibir: (
      cantidadRecibida: number | string,
      cantidadEsperada: number | string = 30,
    ) =>
      accion(
        workspaceId,
        "recibido.registrar",
        { ...recibido, cantidadRecibida, cantidadEsperada },
        "receptor",
      ),
    girar: (facturaId: unknown, mode: Modo = "commit", usuarioId?: string) =>
      accion(
        workspaceId,
        "pago.girar",
        { facturaId },
        "aprobador",
        mode,
        usuarioId,
      ),
  };
}

async function verificarConAntecedentes(
  workspaceId: string,
  proveedorId: unknown,
) {
  return ejecutar(
    {
      workspaceId,
      actionId: "proveedor.verificar",
      payload: { proveedorId, fuente: "procuraduria" },
      usuario: { rol: "aprobador", id: "aprobador" },
      mode: "commit",
      idempotencyKey: llaveDePrueba(crypto.randomUUID()),
    },
    {
      origen: "simulado",
      async consultar() {
        return {
          estado: "simulado",
          datos: { antecedentes: true },
          hash: null,
        };
      },
    },
  );
}

test("volver a revisión tras contratar retiene el giro parcial hasta precalificar", async () => {
  const { workspaceId, proveedorId, facturar, recibir, girar } = await compra();
  const factura = await facturar();
  expect(factura.decision).toBe("permitido");
  const revision = await verificarConAntecedentes(workspaceId, proveedorId);
  expect(revision).toMatchObject({
    decision: "revision",
    datos: { estado: "nuevo_en_revision" },
  });
  expect((await recibir(15)).ok).toBe(true);
  const intento = await girar(factura.datos.facturaId);
  bloqueo(intento, "PROVEEDOR_SIN_PRECALIFICAR");
  expect(await listarPagos(workspaceId)).toEqual([]);
  const evento = await conLectura((tx) =>
    tx.query(
      "select action_id, decision, resultado from spine_events where workspace_id=$1 and id=$2",
      [workspaceId, intento.eventoId],
    ),
  );
  expect(evento.rows).toMatchObject([
    {
      action_id: "pago.girar",
      decision: "bloqueado",
      resultado: { alertas: intento.alertas },
    },
  ]);
  expect(
    (
      await accion(
        workspaceId,
        "proveedor.resolver",
        {
          proveedorId,
          decision: "precalificar",
          motivo: "Soportes revisados",
        },
        "aprobador",
      )
    ).ok,
  ).toBe(true);
  expect(await girar(factura.datos.facturaId)).toMatchObject({
    decision: "permitido",
    datos: { montoCop: "15000", retenidoCop: "15001" },
  });
});

test.each([
  "nuevo_en_revision",
  "rechazado",
])("factura de proveedor %s se registra en revisión y solo se libera tras precalificar", async (estado) => {
  const { workspaceId, proveedorId, facturar } = await compra();
  const resolverProveedor = (decision: string) =>
    accion(
      workspaceId,
      "proveedor.resolver",
      {
        proveedorId,
        decision,
        motivo: "Revisión de soportes",
      },
      "aprobador",
    );
  await verificarConAntecedentes(workspaceId, proveedorId);
  if (estado === "rechazado")
    expect((await resolverProveedor("rechazar")).ok).toBe(true);
  const verificacion = await verificarConAntecedentes(workspaceId, proveedorId);
  const evento = await conLectura((tx) =>
    tx.query(
      "select resultado->'datos'->>'estado' as estado from spine_events where workspace_id=$1 and id=$2",
      [workspaceId, verificacion.eventoId],
    ),
  );
  expect(evento.rows).toEqual([{ estado }]);
  const factura = await facturar({ montoCop: "10000" });
  const facturaId = factura.datos.facturaId;
  expect(factura).toMatchObject({
    decision: "revision",
    datos: { estado: "en_revision" },
  });
  expect(factura.alertas).toMatchObject([
    {
      nivel: "revision",
      codigo: "PROVEEDOR_SIN_PRECALIFICAR",
      mensaje: expect.stringContaining(
        estado === "rechazado" ? "rechazado" : "proveedor sigue en revisión",
      ),
      datos: { estadoProveedor: estado, proveedorId, facturaId },
    },
  ]);
  const resolver = (id: unknown, decision: string) =>
    accion(
      workspaceId,
      "factura.resolver",
      {
        facturaId: id,
        decision,
        motivo: "Cotejo de soportes",
      },
      "aprobador",
    );
  bloqueo(await resolver(facturaId, "liberar"), "PROVEEDOR_SIN_PRECALIFICAR");
  expect(await listarFacturas(workspaceId)).toMatchObject([
    { estado: "en_revision" },
  ]);
  const otra = await facturar({
    numero: "FV-2",
    cufe: "b".repeat(96),
    montoCop: "5000",
  });
  expect((await resolver(otra.datos.facturaId, "rechazar")).datos.estado).toBe(
    "rechazada",
  );
  if (estado === "nuevo_en_revision") {
    expect((await resolverProveedor("precalificar")).ok).toBe(true);
    expect(await resolver(facturaId, "liberar")).toMatchObject({
      decision: "permitido",
      datos: { estado: "registrada" },
    });
  }
});

test("solo un receptor humano puede confirmar el recibido", async () => {
  const { workspaceId, recibido, recibir } = await compra();
  expect(
    (await accion(workspaceId, "recibido.registrar", recibido, "service_agent"))
      .error?.codigo,
  ).toBe("ROL_NO_AUTORIZADO");
  expect(await listarRecibidos(workspaceId)).toEqual([]);
  expect((await recibir(30)).decision).toBe("permitido");
});

test(
  "inscripción tardía, hallazgos, NIT inválido, duplicado y resolución por aprobador",
  async () => {
    const ws = await base.crearWorkspace();
    await conTransaccion(async (tx) => {
      await tx.query(
        "update workspaces set creado_en = now() - interval '10 days' where id = $1",
        [ws],
      );
      return { confirmar: true, valor: null };
    });
    bloqueo(
      await accion(ws, "proveedor.inscribir", {
        ...proveedor,
        nit: "900123456-7",
      }),
      "NIT_INVALIDO",
    );
    expect(await listarProveedores(ws)).toEqual([]);
    const reciente = {
      ...proveedor,
      actividadCiiu: " 3600 ",
      fechaConstitucion: new Date().toISOString().slice(0, 10),
      beneficiariosFinales: [],
    };
    const alta = await accion(
      ws,
      "proveedor.inscribir",
      reciente,
      "coordinador",
    );
    expect(alta.decision).toBe("revision");
    expect(alta.alertas).toMatchObject([
      { codigo: "EMPRESA_RECIENTE", nivel: "revision" },
      { codigo: "SIN_BENEFICIARIOS_FINALES", nivel: "revision" },
    ]);
    expect(await listarProveedores(ws)).toMatchObject([
      {
        estado: "nuevo_en_revision",
        actividadCiiu: "3600",
        montoMaximoCop: MAXIMO_TARDIO_COP.toString(),
        verificacion: {
          simulada: true,
          representanteLegal: proveedor.representanteLegal,
        },
      },
    ]);
    bloqueo(
      await accion(ws, "proveedor.inscribir", proveedor),
      "PROVEEDOR_DUPLICADO",
    );
    const resolver = {
      proveedorId: alta.datos.proveedorId,
      decision: "precalificar",
      motivo: "Soportes revisados",
    };
    expect(
      (await accion(ws, "proveedor.resolver", resolver)).error?.codigo,
    ).toBe("ROL_NO_AUTORIZADO");
    expect(
      (await accion(ws, "proveedor.resolver", resolver, "aprobador")).datos
        .estado,
    ).toBe("precalificado");
    bloqueo(
      await accion(ws, "proveedor.resolver", resolver, "aprobador"),
      "PROVEEDOR_NO_EN_REVISION",
    );
  },
  espera,
);

test(
  "dos registros simultáneos dejan una factura y se bloquean ambas formas de duplicado",
  async () => {
    const { workspaceId, facturar, factura } = await compra();
    const resultados = await Promise.all([facturar(), facturar()]);
    expect(resultados.map((r) => r.decision).sort()).toEqual([
      "bloqueado",
      "permitido",
    ]);
    expect(resultados.find((r) => !r.ok)?.alertas[0].codigo).toBe(
      "FACTURA_DUPLICADA",
    );
    bloqueo(await facturar(), "FACTURA_DUPLICADA");
    bloqueo(await facturar({ cufe: "b".repeat(96) }), "FACTURA_DUPLICADA");
    bloqueo(
      await facturar({ numero: "FV-2", cufe: factura.cufe.toUpperCase() }),
      "FACTURA_DUPLICADA",
    );
    const facturas = await listarFacturas(workspaceId);
    expect(facturas).toHaveLength(1);
    const duplicado = await conLectura((tx) =>
      tx.query(
        `insert into facturas (workspace_id, asignacion_id, nit_emisor, numero, cufe, monto_cop, fecha, estado)
       select workspace_id, asignacion_id, nit_emisor, 'FV-3', upper(cufe), monto_cop, fecha, estado
         from facturas where workspace_id = $1 on conflict do nothing returning id`,
        [workspaceId],
      ),
    );
    expect(duplicado.rowCount).toBe(0);
    expect(facturas[0]).toMatchObject({
      tipo: "venta",
      estado: "registrada",
      verificacionDian: { simulada: true, valida: true },
    });
    expect(
      (await conLectura((tx) => verificarEspina(tx, workspaceId))).integra,
    ).toBe(true);
  },
  espera,
);

test(
  "la revisión por similitud impide el giro hasta la liberación",
  async () => {
    const { workspaceId, facturar, recibir, girar } = await compra();
    const primera = await facturar({ montoCop: "15000" });
    const segunda = await facturar({
      numero: "FV-2",
      cufe: "b".repeat(96),
      montoCop: "15000",
      fecha: "2026-03-08",
    });
    expect(segunda).toMatchObject({
      decision: "revision",
      datos: { estado: "en_revision" },
      alertas: [{ nivel: "revision", codigo: "FACTURA_PARECIDA" }],
    });
    const facturaId = segunda.datos.facturaId;
    await recibir(30);
    bloqueo(await girar(facturaId), "FACTURA_NO_LIBERADA");
    expect(await listarPagos(workspaceId)).toEqual([]);
    const resolucion = {
      facturaId,
      decision: "liberar",
      motivo: "Corresponde a otro lote",
    };
    expect(
      (await accion(workspaceId, "factura.resolver", resolucion, "aprobador"))
        .datos.estado,
    ).toBe("registrada");
    bloqueo(
      await accion(workspaceId, "factura.resolver", resolucion, "aprobador"),
      "FACTURA_NO_EN_REVISION",
    );
    expect((await girar(facturaId)).datos.montoCop).toBe("15000");
    expect((await girar(primera.datos.facturaId)).datos.montoCop).toBe("15000");
    expect(await verificarCuadre(workspaceId)).toEqual([]);
  },
  espera,
);

test(
  "la actividad ajena exige revisión y solo el rechazo libera el saldo facturable",
  async () => {
    const { workspaceId, facturar } = await compra("EDUCACION");
    const pendiente = await facturar({ montoCop: "30000" });
    expect(pendiente.alertas).toMatchObject([
      { nivel: "revision", codigo: "PROVEEDOR_ACTIVIDAD_AJENA" },
    ]);
    const otra = { numero: "FV-2", cufe: "b".repeat(96), montoCop: "2" };
    const exceso = await facturar(otra);
    bloqueo(exceso, "FACTURADO_SUPERA_ASIGNADO");
    expect(exceso.datos.diferenciaCop).toBe("1");
    const resolucion = {
      facturaId: pendiente.datos.facturaId,
      decision: "rechazar",
      motivo: "Sin soporte",
    };
    expect(
      (await accion(workspaceId, "factura.resolver", resolucion, "aprobador"))
        .datos.estado,
    ).toBe("rechazada");
    expect((await facturar(otra)).decision).toBe("revision");
    expect(await verificarCuadre(workspaceId)).toEqual([]);
  },
  espera,
);

test(
  "el emisor, el CUFE y la asignación deben corresponder al espacio de trabajo",
  async () => {
    const { facturar, factura } = await compra();
    for (const nitEmisor of ["900123455-0", "900123456", "900.123.456-8"]) {
      bloqueo(await facturar({ nitEmisor }), "EMISOR_NO_COINCIDE");
    }
    bloqueo(await facturar({ cufe: "inválido" }), "CUFE_INVALIDO");
    const otro = await base.crearWorkspace();
    bloqueo(
      await accion(otro, "factura.registrar", factura),
      "ASIGNACION_NO_CONTRATADA",
    );
    expect(await listarFacturas(otro)).toEqual([]);
  },
  espera,
);

function saldos(workspaceId: string) {
  return conLectura(
    async (tx) =>
      (
        await tx.query(
          `select a.estado, a.pagado_cop, r.apartada_cop, r.contratada_cop, r.pagada_cop
       from asignaciones a join rubros r on r.id = a.rubro_id where a.workspace_id = $1`,
          [workspaceId],
        )
      ).rows[0],
  );
}

test(
  "24 de 30 unidades pagan 24 000 de 30 001 pesos y la última entrega libera solo los 6 001 restantes",
  async () => {
    const { workspaceId, facturar, recibir, girar } = await compra();
    const { facturaId } = (await facturar()).datos;
    bloqueo(await girar(facturaId), "SIN_RECIBIDO");
    bloqueo(await recibir(31), "RECIBIDO_SUPERA_ESPERADO");
    expect(await recibir(24)).toMatchObject({
      decision: "permitido",
      alertas: [{ nivel: "aviso", codigo: "ENTREGA_PARCIAL" }],
    });
    bloqueo(await recibir(7), "RECIBIDO_SUPERA_ESPERADO");
    bloqueo(await recibir(1, 25), "CANTIDAD_ESPERADA_NO_COINCIDE");
    bloqueo(
      await girar(facturaId, "commit", "solicitante"),
      "SEGREGACION_DE_FUNCIONES",
    );
    expect(await listarPagos(workspaceId)).toEqual([]);
    expect((await girar(facturaId)).datos).toMatchObject({
      montoCop: "24000",
      retenidoCop: "6001",
    });
    expect(await saldos(workspaceId)).toEqual({
      estado: "contratada",
      pagado_cop: "24000",
      apartada_cop: "0",
      contratada_cop: "6001",
      pagada_cop: "24000",
    });
    bloqueo(await girar(facturaId), "SIN_SALDO_PAGABLE");
    expect((await recibir(6)).alertas).toEqual([]);
    expect(await listarRecibidos(workspaceId)).toHaveLength(2);
    const giros = await Promise.all([girar(facturaId), girar(facturaId)]);
    expect(giros.find((r) => r.ok)?.datos).toMatchObject({
      montoCop: "6001",
      retenidoCop: "0",
    });
    expect(giros.find((r) => !r.ok)?.alertas[0].codigo).toBe(
      "FACTURA_NO_LIBERADA",
    );
    expect(await saldos(workspaceId)).toEqual({
      estado: "pagada",
      pagado_cop: "30001",
      apartada_cop: "0",
      contratada_cop: "0",
      pagada_cop: "30001",
    });
    expect((await listarFacturas(workspaceId))[0].estado).toBe("pagada");
    const pagos = await listarPagos(workspaceId);
    expect(pagos).toHaveLength(2);
    expect(
      pagos.reduce((total, pago) => total + BigInt(pago.montoCop), 0n),
    ).toBe(30001n);
    expect(await verificarCuadre(workspaceId)).toEqual([]);
  },
  espera,
);

test(
  "las milésimas de entrega y los pesos mayores que el entero seguro conservan precisión",
  async () => {
    const { facturar, recibir, girar } = await compra(
      "OTRO",
      "9007199254740995",
      null,
    );
    const { facturaId } = (await facturar()).datos;
    expect((await recibir("0.001", "0.003")).ok).toBe(true);
    bloqueo(await recibir("0.001", "0.002"), "CANTIDAD_ESPERADA_NO_COINCIDE");
    expect((await girar(facturaId)).datos).toMatchObject({
      montoCop: "3002399751580331",
      retenidoCop: "6004799503160664",
    });
  },
  espera,
);

async function instantanea() {
  return conLectura(async (tx) => {
    const { rows } = await tx.query<{ tabla: string }>(
      "select tablename as tabla from pg_tables where schemaname = current_schema() order by tablename",
    );
    const tablas: Record<string, string[]> = {};
    for (const { tabla } of rows) {
      const contenido = await tx.query<{ fila: string }>(
        `select to_jsonb(t)::text as fila from "${tabla}" t order by fila`,
      );
      tablas[tabla] = contenido.rows.map((r) => r.fila);
    }
    return tablas;
  });
}

test(
  "simulate revierte todas las tablas y un bloqueo confirmado solo registra el intento, alerta e idempotencia",
  async () => {
    const { workspaceId, facturar, recibir, girar } = await compra();
    const { facturaId } = (await facturar()).datos;
    await recibir(30);
    const antes = await instantanea();
    const simulacion = await girar(facturaId, "simulate");
    expect(simulacion).toMatchObject({
      decision: "permitido",
      eventoId: null,
      datos: { montoCop: "30001", retenidoCop: "0" },
    });
    expect(await instantanea()).toEqual(antes);
    const intento = await girar(facturaId, "commit", "solicitante");
    bloqueo(intento, "SEGREGACION_DE_FUNCIONES");
    const despues = await instantanea();
    for (const tabla of Object.keys(antes)) {
      if (["alertas", "spine_events", "idempotency_keys"].includes(tabla)) {
        expect(despues[tabla]).toHaveLength(antes[tabla].length + 1);
      } else {
        expect(despues[tabla]).toEqual(antes[tabla]);
      }
    }
    const auditado = await conLectura((tx) =>
      tx.query(
        `select e.decision,a.nivel,a.codigo from spine_events e join alertas a on a.evento_id = e.id
      where e.workspace_id = $1 and e.id = $2`,
        [workspaceId, intento.eventoId],
      ),
    );
    expect(auditado.rows).toEqual([
      {
        decision: "bloqueado",
        nivel: "bloqueo",
        codigo: "SEGREGACION_DE_FUNCIONES",
      },
    ]);
  },
  espera,
);

test(
  "el cuadre detecta excesos inyectados por asignación y rubro con el tope vigente",
  async () => {
    const { workspaceId, asignacionId, facturar } = await compra();
    await facturar();
    expect(await verificarCuadre(workspaceId)).toEqual([]);
    await conTransaccion(async (tx) => {
      await tx.query(
        "update facturas set monto_cop = monto_cop + 1 where workspace_id = $1",
        [workspaceId],
      );
      await tx.query(
        "update workspaces set total_comprometido_cop = 29999 where id = $1",
        [workspaceId],
      );
      return { confirmar: true, valor: null };
    });
    const fallas = await verificarCuadre(workspaceId);
    expect(fallas).toMatchObject([
      {
        codigo: "FACTURADO_SUPERA_ASIGNADO",
        asignacionId,
        facturadoCop: "30002",
        asignadoCop: "30001",
        diferenciaCop: "1",
      },
      {
        codigo: "FACTURADO_SUPERA_ASIGNADO",
        asignacionId: null,
        diferenciaCop: "1",
      },
      {
        codigo: "ASIGNADO_SUPERA_TOPE",
        asignacionId: null,
        topeCop: "29999",
        diferenciaCop: "2",
      },
    ]);
    await conTransaccion(async (tx) => {
      await tx.query(
        "update rubros set contratada_cop = contratada_cop + 1 where workspace_id = $1",
        [workspaceId],
      );
      return { confirmar: true, valor: null };
    });
    const alterado = await verificarCuadre(workspaceId);
    expect(
      alterado.find((f) => f.codigo === "SALDO_RUBRO_NO_COINCIDE"),
    ).toMatchObject({
      asignadoCop: "30001",
      saldoRubroCop: "30002",
      diferenciaCop: "1",
    });
    expect(
      alterado.find((f) => f.codigo === "ASIGNADO_SUPERA_TOPE")?.diferenciaCop,
    ).toBe("3");
  },
  espera,
);

test(
  "las variantes de número y tipo se bloquean incluso con otro CUFE",
  async () => {
    const { workspaceId, facturar } = await compra();
    expect((await facturar({ montoCop: "15000" })).decision).toBe("permitido");
    for (const variante of [
      { tipo: "VENTA" },
      { numero: "fv-1" },
      { numero: "FV  1" },
      { numero: " fv \t-  1 " },
    ]) {
      bloqueo(
        await facturar({
          ...variante,
          montoCop: "15000",
          cufe: "b".repeat(96),
        }),
        "FACTURA_DUPLICADA",
      );
    }
    expect(await listarFacturas(workspaceId)).toHaveLength(1);
  },
  espera,
);

test(
  "las variantes concurrentes se guardan una sola vez con número y tipo normalizados",
  async () => {
    const { workspaceId, facturar } = await compra();
    const intentos = await Promise.all([
      facturar({
        numero: " fv  1 ",
        tipo: "  NOTA   Crédito ",
        montoCop: "15000",
      }),
      facturar({
        numero: "Fv-1",
        tipo: "nota\tcrédito",
        cufe: "b".repeat(96),
        montoCop: "15000",
      }),
    ]);
    expect(intentos.map((r) => r.decision).sort()).toEqual([
      "bloqueado",
      "permitido",
    ]);
    expect(intentos.find((r) => !r.ok)?.alertas[0].codigo).toBe(
      "FACTURA_DUPLICADA",
    );
    expect(await listarFacturas(workspaceId)).toMatchObject([
      { numero: "FV1", tipo: "nota crédito" },
    ]);
  },
  espera,
);

test(
  "el índice de PostgreSQL detecta variantes de número y tipo con otro CUFE",
  async () => {
    const { workspaceId, facturar } = await compra();
    await facturar({ montoCop: "15000" });
    const filas = await conLectura((tx) =>
      tx.query(
        `insert into facturas (workspace_id,asignacion_id,nit_emisor,numero,tipo,cufe,monto_cop,fecha,estado)
     select workspace_id,asignacion_id,nit_emisor,' fv   001 ', ' VENTA ',repeat('b',96),monto_cop,fecha,estado
       from facturas where workspace_id = $1 on conflict do nothing returning id`,
        [workspaceId],
      ),
    );
    expect(filas.rowCount).toBe(0);
  },
  espera,
);

test(
  "una factura anterior a la normalización se reconoce antes de verificar el saldo",
  async () => {
    const { workspaceId, facturar } = await compra();
    expect((await facturar()).decision).toBe("permitido");
    await conTransaccion(async (tx) => {
      await tx.query(
        "update facturas set numero = $2, tipo = $3 where workspace_id = $1",
        [workspaceId, " fv\u00a0 1 ", " VENTA\t"],
      );
      return { confirmar: true, valor: null };
    });
    bloqueo(await facturar({ cufe: "b".repeat(96) }), "FACTURA_DUPLICADA");
  },
  espera,
);

test(
  "una factura rechazada no genera similitud ni oculta la vigente más cercana",
  async () => {
    const { workspaceId, facturar } = await compra();
    const vigente = await facturar({ montoCop: "10000" });
    const previa = await facturar({
      numero: "FV-2",
      fecha: "2026-03-08",
      montoCop: "10000",
      cufe: "b".repeat(96),
    });
    const rechazo = await accion(
      workspaceId,
      "factura.resolver",
      {
        facturaId: previa.datos.facturaId,
        decision: "rechazar",
        motivo: "Anulada por el proveedor",
      },
      "aprobador",
    );
    expect(rechazo.datos.estado).toBe("rechazada");
    const reemplazo = await facturar({
      numero: "FV-3",
      fecha: "2026-03-15",
      montoCop: "10000",
      cufe: "c".repeat(96),
    });
    expect(reemplazo).toMatchObject({ decision: "permitido", alertas: [] });
    const cercana = await facturar({
      numero: "FV-4",
      fecha: "2026-03-07",
      montoCop: "10000",
      cufe: "d".repeat(96),
    });
    expect(cercana.alertas).toMatchObject([
      {
        codigo: "FACTURA_PARECIDA",
        datos: { facturaPreviaId: vigente.datos.facturaId },
      },
    ]);
  },
  espera,
);

for (const origen of ["asignación", "rubro"]) {
  test(
    `un saldo insuficiente en ${origen} bloquea el pago sin error de PostgreSQL`,
    async () => {
      const { workspaceId, facturar, recibir, girar } = await compra();
      const { facturaId } = (await facturar()).datos;
      await recibir(30);
      await conTransaccion(async (tx) => {
        await tx.query(
          origen === "asignación"
            ? "update asignaciones set pagado_cop = 1 where workspace_id = $1"
            : "update rubros set contratada_cop = contratada_cop - 1 where workspace_id = $1",
          [workspaceId],
        );
        return { confirmar: true, valor: null };
      });
      const antes = await saldos(workspaceId);
      const pago = await girar(facturaId);
      bloqueo(
        pago,
        origen === "asignación"
          ? "PAGO_SUPERA_ASIGNADO"
          : "PAGO_SUPERA_CONTRATADO",
      );
      expect(pago.eventoId).not.toBeNull();
      expect(await listarPagos(workspaceId)).toEqual([]);
      expect(await saldos(workspaceId)).toEqual(antes);
      expect((await listarFacturas(workspaceId))[0].estado).toBe("registrada");
    },
    espera,
  );
}

for (const registro of ["factura", "recibido"]) {
  test(
    `el registro de ${registro} exige bloqueo exclusivo de la asignación`,
    async () => {
      const { asignacionId, facturar, recibir } = await compra();
      // KEY SHARE permite la validación de la FK y solo frena un FOR UPDATE.
      const { pendiente, esperando } = await conLectura(async (tx) => {
        await tx.query(
          "select id from asignaciones where id = $1 for key share",
          [asignacionId],
        );
        let termino = false;
        const pendiente = (
          registro === "factura" ? facturar() : recibir(30)
        ).finally(() => {
          termino = true;
        });
        const limite = Date.now() + 15000;
        while (!termino && Date.now() < limite) {
          const espera = await tx.query(
            "select 1 from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid)) limit 1",
          );
          if (espera.rowCount) return { pendiente, esperando: true };
        }
        return { pendiente, esperando: false };
      });
      expect((await pendiente).decision).toBe("permitido");
      expect(esperando).toBe(true);
    },
    espera,
  );
}

test(
  "el índice de PostgreSQL bloquea guiones Unicode en inserciones directas",
  async () => {
    const { workspaceId, facturar } = await compra();
    expect((await facturar({ numero: "FE-0123" })).decision).toBe("permitido");
    const variantes = Array.from(
      "\u2010\u2011\u2012\u2013\u2014\u2015\u2212",
      (guion) => `FE${guion}0123`,
    );
    const intento = await conLectura((tx) =>
      tx.query(
        `insert into facturas (workspace_id, asignacion_id, nit_emisor, numero, tipo, cufe, monto_cop, fecha, estado)
         select f.workspace_id, f.asignacion_id, f.nit_emisor, v.numero, f.tipo,
                repeat(md5(v.numero), 3), f.monto_cop, f.fecha, f.estado
           from facturas f cross join unnest($2::text[]) as v(numero)
          where f.workspace_id = $1 on conflict do nothing returning numero`,
        [workspaceId, variantes],
      ),
    );
    expect(intento.rows).toEqual([]);
  },
  espera,
);

test(
  "FE-0123, fe 123 y FE0123 comparten la clave de PostgreSQL",
  async () => {
    const { workspaceId, facturar } = await compra();
    expect(
      (await facturar({ numero: "FE-0123", montoCop: "10000" })).decision,
    ).toBe("permitido");
    for (const numero of ["fe 123", "FE0123", "FE-0123"]) {
      bloqueo(
        await facturar({ numero, montoCop: "10000", cufe: "d".repeat(96) }),
        "FACTURA_DUPLICADA",
      );
    }
    const filas = await conLectura((tx) =>
      tx.query(
        "select numero, numero_normalizado from facturas where workspace_id = $1",
        [workspaceId],
      ),
    );
    expect(filas.rows).toEqual([
      { numero: "FE123", numero_normalizado: "FE123" },
    ]);
  },
  espera,
);

test(
  "actividad antes de asignar usa el contexto de la transacción y aísla espacios",
  async () => {
    const { workspaceId, asignacionId } = await compra("ALOJAMIENTO");
    const otro = await base.crearWorkspace();
    await conLectura(async (tx) => {
      const {
        rows: [ids],
      } = await tx.query(
        "select proveedor_id, rubro_id from asignaciones where id=$1",
        [asignacionId],
      );
      const consultar = (id: string) =>
        verificarActividadProveedor(
          { tx, workspace: { id } },
          ids.proveedor_id,
          ids.rubro_id,
        );
      await tx.query(
        "update proveedores set actividad_ciiu='3110' where id=$1",
        [ids.proveedor_id],
      );
      expect(await consultar(workspaceId)).toMatchObject({
        nivel: "revision",
        codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
        datos: { actividadCiiu: "3110", rubroCodigo: "ALOJAMIENTO" },
      });
      expect(await consultar(otro)).toBeNull();
      await tx.query(
        "update proveedores set actividad_ciiu='5511' where id=$1",
        [ids.proveedor_id],
      );
      expect(await consultar(workspaceId)).toBeNull();
      await tx.query("update rubros set codigo='OTRO' where id=$1", [
        ids.rubro_id,
      ]);
      expect(await consultar(workspaceId)).toBeNull();
    });
  },
  espera,
);

test(
  "la lista restrictiva simulada bloquea antes de inscribir y queda en la espina",
  async () => {
    const ws = await base.crearWorkspace();
    const alta = await accion(ws, "proveedor.inscribir", {
      ...proveedor,
      nit: "999999999999999-2",
      enListaRestrictiva: false,
    });
    bloqueo(alta, "PROVEEDOR_LISTA_RESTRICTIVA");
    expect(alta.alertas[0].mensaje).toContain("SIMULADO");
    expect(alta.datos).toMatchObject({
      simulada: true,
      enListaRestrictiva: true,
    });
    expect(await listarProveedores(ws)).toEqual([]);
    expect(await conLectura((tx) => verificarEspina(tx, ws))).toMatchObject({
      integra: true,
      eventos: 1,
    });
    await accion(ws, "proveedor.inscribir", proveedor);
    expect(await listarProveedores(ws)).toMatchObject([
      {
        enListaRestrictiva: false,
        verificacion: { simulada: true, enListaRestrictiva: false },
      },
    ]);
  },
  espera,
);
