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
    recibido,
    facturar: (cambios: Partial<typeof factura> = {}) =>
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
    bloqueo(await facturar({ nitEmisor: "900123455-0" }), "EMISOR_NO_COINCIDE");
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
