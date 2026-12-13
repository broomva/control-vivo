import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
  conLectura,
  ejecutar,
  leerTablero,
  verificarEspina,
} from "@control-vivo/kernel";
import { limiteLegible } from "../../apps/web/lib/atlas/reproduccion";
import { RUBROS } from "../../packages/kernel/scripts/seed";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import {
  huellaRubros,
  prepararFacturasYPagosSecop,
  reproducir,
  validarDestino,
} from "./reproducir";
import { type Contrato, origen, resumir } from "./reproducir-resumen";
import { nombrePublicoRubro, PERFIL, rubroDe } from "./rubros";
import type { ProveedorInstantanea } from "./transformar";

let base: BaseDePrueba;
beforeAll(async () => {
  validarDestino(process.env.DATABASE_URL);
  base = await prepararBaseDePrueba();
});
afterAll(async () => await base?.cerrar());

test("rechaza antes de conectar una base remota, ambigua o sin host", () => {
  for (const url of [
    undefined,
    "",
    "postgres:///base",
    "postgres://remota.invalid/db",
    "postgres://localhost/db?host=remota.invalid",
    "postgres://127.0.0.1/db?hostaddr=192.0.2.1",
  ]) {
    expect(() => validarDestino(url)).toThrow();
  }
  validarDestino("postgresql://127.0.0.1/db");
  validarDestino("postgres://localhost:5432/db");
  validarDestino("postgres://remota.invalid/db", true);
});

test("el perfil de reproducción coincide con los rubros de la semilla", () => {
  const porCodigo = (a: { codigo: string }, b: { codigo: string }) =>
    a.codigo.localeCompare(b.codigo);
  const semilla = RUBROS.map((r) => ({
    ...r,
    esReserva: r.esReserva ?? false,
  }));
  const perfil = PERFIL.map(
    ([codigo, nombre, frente, urgencia, pisoBps, topeBps]) => ({
      codigo,
      nombre,
      frente,
      urgencia,
      pisoBps,
      topeBps,
      esReserva: codigo === "RESERVA",
    }),
  );
  expect(semilla.sort(porCodigo)).toEqual(perfil.sort(porCodigo));
});

test("clasifica por prefijo más específico, luego tipo, sin enviar sobrantes a reserva", () => {
  for (const [unspsc, esperado] of [
    ["V1.83101500", "AGUA"],
    ["83112506", "SERVICIOS"],
    ["V1.72141510", "ESCOMBROS"],
    ["72141003", "VIAS"],
    ["86100000", "EDUCACION"],
    ["V1.50100000", "ALIMENTACION"],
    ["V1.90111500", "ALOJAMIENTO"],
    ["56100000", "AYUDA_NO_ALIMENTARIA"],
    ["85100000", "SALUD"],
    ["78100000", "LOGISTICA"],
    ["99100000", "SIN_MAPEO"],
  ])
    expect(rubroDe({ unspsc, tipoContrato: "Otro" })).toBe(esperado);
  expect(
    rubroDe({ unspsc: "", tipoContrato: "Arrendamiento de inmuebles" }),
  ).toBe("ALOJAMIENTO");
  for (const prefijo of [
    "15",
    "22",
    "26",
    "27",
    "30",
    "31",
    "39",
    "43",
    "721214",
    "721417",
    "80",
    "81",
    "82",
    "84",
    "99",
  ]) {
    expect(
      rubroDe({ unspsc: prefijo.padEnd(8, "0"), tipoContrato: "Consultoría" }),
    ).toBe("SIN_MAPEO");
  }
});

test("separa alertas de datos ausentes de las reglas de asignación", () => {
  for (const codigo of ["PROVEEDOR_EN_REVISION", "PRECIO_SIN_COMPARAR"])
    expect(origen(codigo)).toBe("dato_no_publico");
  for (const codigo of [
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "CUPO_EXCEDIDO",
    "PROVEEDOR_SOBRE_MAXIMO",
    "NIT_INVALIDO",
  ])
    expect(origen(codigo)).toBe("regla");
});

const normal: ProveedorInstantanea = {
  nit: "900123456",
  nombre: "Mercados del Valle Azul SAS",
  contratos: 1,
  valorCop: "100",
  pagadoCop: "0",
  secopRegistradoEn: "2020-01-01",
  ruesMatriculadoEn: "2018-01-01",
  ciiu: "4711",
  estadoMatricula: "ACTIVA",
  ultimoAnoRenovado: 2026,
  senales: [],
};
const normalConDv = { ...normal, nit: "9001234568" };
const tarde: ProveedorInstantanea = {
  ...normal,
  nit: "9001234550",
  secopRegistradoEn: "2026-08-20",
  senales: [
    {
      codigo: "REGISTRO_SECOP_POSTERIOR",
      detalle: "Registro posterior",
      fuente: "qmzu-gj57",
      fechaFuente: "2026-12-12",
      tipoFechaFuente: "corte",
    },
  ],
};
const reciente: ProveedorInstantanea = {
  ...normal,
  nit: "900123459",
  ruesMatriculadoEn: "2026-05-01",
  ciiu: "4111",
  senales: [
    {
      codigo: "EMPRESA_RECIENTE",
      detalle: "Matrícula reciente",
      fuente: "c82u-588k",
      fechaFuente: "2026-12-12",
      tipoFechaFuente: "registro",
    },
  ],
};
const inactiva: ProveedorInstantanea = {
  ...normal,
  nit: "900123460",
  estadoMatricula: "CANCELADA",
  senales: [
    {
      codigo: "SANCION_PREVIA",
      detalle: "Sanción previa",
      fuente: "4n4q-k399",
      fechaFuente: "2026-12-12",
      tipoFechaFuente: "registro",
    },
  ],
};
const sinDatos: ProveedorInstantanea = {
  ...normal,
  nit: "900123461",
  ciiu: null,
  ruesMatriculadoEn: null,
  senales: [
    {
      codigo: "SIN_REGISTRO_ABIERTO",
      detalle: "Sin cruce",
      fuente: "c82u-588k",
      fechaFuente: "2026-12-12",
      tipoFechaFuente: "corte",
    },
  ],
};

function contrato(
  id: string,
  p = normal,
  cambios: Partial<Contrato> = {},
): Contrato {
  return {
    id,
    firmadoEn: "2026-08-21",
    entidad: {
      nit: "800000001",
      nombre: "Municipio de Valle Azul",
      municipio: "Valle Azul",
    },
    proveedor: { id: p.nit, nombre: p.nombre, tipo: "juridica" },
    valorCop: "100",
    unspsc: "V1.50100000",
    tipoContrato: "Suministros",
    objeto: "Mercados para albergues",
    ...cambios,
  };
}

const entrada = {
  corteDatos: "2026-09-01",
  motorCommit: "motor de prueba",
  proveedores: [normal, normalConDv, tarde, reciente, inactiva, sinDatos],
  contratos: [
    contrato("L", normal, { valorCop: "500000001" }),
    contrato("J", normal, { valorCop: "0" }),
    contrato("K", sinDatos),
    contrato("I", normal, { unspsc: "V1.99100000" }),
    contrato("H", inactiva),
    contrato("G", reciente),
    contrato("F", tarde),
    contrato("E", tarde, { unspsc: "" }),
    contrato("D", normalConDv, {
      entidad: { ...contrato("A").entidad, nombre: "Secretaría de Valle Azul" },
    }),
    contrato("C"),
    contrato("B", normal, {
      valorCop: "9007199254740993",
      proveedor: { tipo: "natural", nombre: null, id: "pn-0001" },
    }),
    contrato("Z", normal, { firmadoEn: "2026-08-10" }),
  ],
};

function comprobarTotales(
  t: Awaited<ReturnType<typeof reproducir>>["totales"],
) {
  const grupos = [t.permitidos, t.revision, t.bloqueados, t.noEvaluados];
  expect(grupos.reduce((n, g) => n + g.n, 0)).toBe(t.contratos);
  expect(grupos.reduce((v, g) => v + BigInt(g.valorCop), 0n)).toBe(
    BigInt(t.valorCop),
  );
  const motivos = Object.values(t.noEvaluados.porMotivo);
  expect(motivos.reduce((n, m) => n + m.n, 0)).toBe(t.noEvaluados.n);
  expect(motivos.reduce((v, m) => v + BigInt(m.valorCop), 0n)).toBe(
    BigInt(t.noEvaluados.valorCop),
  );
  const { soloPorDatoNoPublico: a, porRegla: b } = t.revision;
  expect(a.n + b.n).toBe(t.revision.n);
  expect(BigInt(a.valorCop) + BigInt(b.valorCop)).toBe(
    BigInt(t.revision.valorCop),
  );
}

test("el ejecutor reproduce en orden, conserva COP y separa registro, revisión y bloqueo", async () => {
  const ws = randomUUID();
  const r = await reproducir(entrada, ws);
  comprobarTotales(r.totales);
  expect(r.contratos.map((c) => c.id).join("")).toBe("ZBCDEFGHIJKL");
  expect(r.contratos[0].alertas).toEqual(["PROVEEDOR_EN_REVISION"]);
  const orden = await conLectura(
    async (tx) =>
      (
        await tx.query(
          `select action_id, payload->>'soporte' as soporte from spine_events
     where workspace_id=$1 and action_id in ('presupuesto.comprometer','asignacion.crear') order by seq`,
          [ws],
        )
      ).rows,
  );
  expect(
    orden
      .slice(0, 11)
      .map((f) => f.soporte)
      .join(""),
  ).toBe("ZBCDEFGHIKL");
  expect(orden.slice(11).every((f) => f.action_id === "asignacion.crear")).toBe(
    true,
  );
  expect(
    r.limites.some((l) =>
      l.includes("bloqueó 1 contrato por $500.000.001 COP"),
    ),
  ).toBe(true);
  expect(r.contratos.at(-1)?.alertas).toEqual(["PROVEEDOR_SOBRE_MAXIMO"]);
  expect(r.contratos[1]).toMatchObject({
    decision: "no_evaluado",
    motivo: "PERSONA_NATURAL",
    valorCop: "9007199254740993",
    senalesRegistro: [],
    alertas: [],
  });
  expect(r.contratos[4]).toMatchObject({
    motivo: "SIN_MAPEO",
    senalesRegistro: ["REGISTRO_SECOP_POSTERIOR"],
  });
  expect(r.contratos[5]).toMatchObject({
    alertas: ["PROVEEDOR_EN_REVISION"],
    senalesRegistro: ["REGISTRO_SECOP_POSTERIOR"],
  });
  expect(r.contratos[6]).toMatchObject({
    alertas: ["PROVEEDOR_EN_REVISION", "PROVEEDOR_ACTIVIDAD_AJENA"],
    senalesRegistro: ["EMPRESA_RECIENTE"],
  });
  expect(r.contratos[7]).toMatchObject({
    alertas: ["PROVEEDOR_EN_REVISION"],
    senalesRegistro: ["SANCION_PREVIA"],
  });
  expect(r.contratos[9]).toMatchObject({ motivo: "MONTO_CERO", valorCop: "0" });
  expect(r.contratos[10]).toMatchObject({
    motivo: "REGISTRO_INCOMPLETO",
    senalesRegistro: ["SIN_REGISTRO_ABIERTO"],
  });

  // Proveedores sin cruce por declaraciones_contradictorias o sin_declaracion_verificada
  // vuelven a REGISTRO_INCOMPLETO (no PERSONA_NATURAL), y MONTO_CERO sigue primero.
  const rMotivos = await reproducir(
    {
      corteDatos: "2026-09-01",
      motorCommit: "motor de prueba",
      proveedores: [],
      contratos: [
        contrato("NV1", normal, {
          proveedor: {
            id: "pn-0098",
            nombre: null,
            tipo: "natural",
            clasificacion: "sin_declaracion_verificada",
          },
          objeto: null,
        }),
        contrato("NV2", normal, {
          proveedor: {
            id: "pn-0099",
            nombre: null,
            tipo: "natural",
            clasificacion: "declaraciones_contradictorias",
          },
          objeto: null,
        }),
        contrato("NV3", normal, {
          valorCop: "0",
          proveedor: {
            id: "pn-0100",
            nombre: null,
            tipo: "natural",
            clasificacion: "sin_declaracion_verificada",
          },
          objeto: null,
        }),
      ],
    },
    randomUUID(),
  );
  expect(rMotivos.contratos[0]).toMatchObject({
    decision: "no_evaluado",
    motivo: "REGISTRO_INCOMPLETO",
  });
  expect(rMotivos.contratos[1]).toMatchObject({
    decision: "no_evaluado",
    motivo: "REGISTRO_INCOMPLETO",
  });
  expect(rMotivos.contratos[2]).toMatchObject({
    decision: "no_evaluado",
    motivo: "MONTO_CERO",
  });
  expect(r.totales.noEvaluados.porMotivo).toEqual({
    PERSONA_NATURAL: { n: 1, valorCop: "9007199254740993" },
    SIN_MAPEO: { n: 2, valorCop: "200" },
    REGISTRO_INCOMPLETO: { n: 1, valorCop: "100" },
    MONTO_CERO: { n: 1, valorCop: "0" },
  });
  expect(r.limites).toContain(
    "El motor evaluó 7 de 12 contratos y dejó 5 sin evaluar (1 por tratarse de personas naturales, 2 por falta de un rubro compatible, 1 por datos de registro incompletos y 1 por valor cero).",
  );
  expect(r.totales.revision).toEqual({
    n: 6,
    valorCop: "600",
    soloPorDatoNoPublico: { n: 5, valorCop: "500" },
    porRegla: { n: 1, valorCop: "100" },
  });
  expect(r.porAlerta).toContainEqual({
    codigo: "PROVEEDOR_ACTIVIDAD_AJENA",
    origen: "regla",
    n: 1,
    valorCop: "100",
  });
  expect(r.porEntidad).toHaveLength(2);
  expect(r.porSemana.map((s) => s.bloqueados)).toEqual([0, 1]);
  expect(process.env.CONTROL_VIVO_SCHEMA).toBe(base.esquema);
  const tablero = await leerTablero(ws);
  expect(tablero?.perfil).toBe("fondo_milagro");
  expect(tablero?.totalComprometidoCop).toBe(
    entrada.contratos.reduce((v, c) => v + BigInt(c.valorCop), 0n).toString(),
  );
  expect(
    tablero?.rubros.find((r) => r.codigo === "ALIMENTACION"),
  ).toMatchObject({ topeBps: 1500, apartadaCop: "600" });
  const espina = await conLectura((tx) => verificarEspina(tx, ws));
  expect(espina).toMatchObject({
    integra: true,
    eventos: PERFIL.length + 1 + 1 + 4 + 11 + 7,
  });
  const registros = await conLectura(
    async (tx) =>
      (
        await tx.query(
          "select payload from spine_events where workspace_id=$1 and action_id='proveedor.inscribir' order by seq",
          [ws],
        )
      ).rows,
  );
  expect(registros).toHaveLength(4);
  expect(registros[0].payload.nit).toBe("900123456-8");
  expect(registros[1].payload).toMatchObject({
    nit: "900123455-0",
    contratosPrevios: 1,
    beneficiariosFinales: [],
  });
  expect(registros[2].payload).toMatchObject({
    actividadCiiu: reciente.ciiu,
    fechaConstitucion: reciente.ruesMatriculadoEn,
  });
  await expect(reproducir(entrada, ws)).rejects.toMatchObject({
    code: "23505",
  });
  expect(await conLectura((tx) => verificarEspina(tx, ws))).toEqual(espina);
  expect(
    JSON.stringify(
      await reproducir({
        ...entrada,
        contratos: [...entrada.contratos].reverse(),
      }),
    ),
  ).toBe(JSON.stringify(r));
});

// La instantánea nunca trae beneficiarios. Probamos la ruta permitida con
// un expediente ficticio completo, fuera de la reproducción publicada.
test("una asignación sin alertas se contabiliza como permitida", async () => {
  const workspaceId = randomUUID();
  const c = contrato("A");
  await reproducir(
    { ...entrada, contratos: [contrato("B", normal, { valorCop: "10000" })] },
    workspaceId,
  );
  const { actorId, rubroId } = await conLectura(
    async (tx) =>
      (
        await tx.query(
          'select a.id as "actorId", r.id as "rubroId" from actores a join rubros r using (workspace_id) where a.workspace_id=$1 and r.codigo=$2',
          [workspaceId, "ALIMENTACION"],
        )
      ).rows[0],
  );
  const proveedor = await ejecutar({
    workspaceId,
    actionId: "proveedor.inscribir",
    mode: "commit",
    idempotencyKey: llaveDePrueba("completo"),
    usuario: { id: "prueba", rol: "coordinador" },
    payload: {
      nit: "900123455-0",
      razonSocial: "Mercados de Prueba SAS",
      actividadCiiu: "4711",
      fechaConstitucion: "2010-01-01",
      representanteLegal: "Representante de prueba",
      beneficiariosFinales: ["Beneficiario de prueba"],
      contratosPrevios: 1,
    },
  });
  const r = await ejecutar({
    workspaceId,
    actionId: "asignacion.crear",
    mode: "simulate",
    idempotencyKey: llaveDePrueba("permitida"),
    usuario: { id: "prueba", rol: "ordenador" },
    payload: {
      actorId,
      rubroId,
      proveedorId: proveedor.datos.proveedorId,
      concepto: c.objeto,
      municipio: c.entidad.municipio,
      montoCop: c.valorCop,
    },
  });
  expect(r.decision).toBe("permitido");
  expect(r.alertas).toEqual([]);
  const resumen = resumir(
    [
      {
        contrato: c,
        evaluacion: {
          id: c.id,
          decision: r.decision,
          rubro: rubroDe(c),
          alertas: [],
          senalesRegistro: [],
        },
      },
    ],
    entrada.corteDatos,
    entrada.motorCommit,
    huellaRubros(),
  );
  expect(resumen.totales.permitidos).toEqual({ n: 1, valorCop: c.valorCop });
  comprobarTotales(resumen.totales);
});

test("el archivo publicado concilia cada contrato, sus señales y las dos particiones en COP", async () => {
  const leer = (archivo: string) =>
    Bun.file(
      `${import.meta.dir}/../../apps/web/public/datos/sismo/${archivo}.json`,
    ).json();
  const r: Awaited<ReturnType<typeof reproducir>> = await leer("reproduccion");
  const contratos: Contrato[] = await leer("contratos");
  const proveedores: ProveedorInstantanea[] = await leer("proveedores");
  const meta = await leer("meta");
  const senales = new Map(
    proveedores.map((p) => [p.nit, p.senales.map((s) => s.codigo)]),
  );
  const porId = new Map(contratos.map((c) => [c.id, c]));
  expect(r.corteDatos).toBe(meta.corteDatos);
  expect(r.motorCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(r.rubrosHuella).toBe(huellaRubros());
  expect(r.totales.permitidos).toEqual({ n: 0, valorCop: "0" });
  expect(
    r.limites.some((l) =>
      l.includes(
        "Por eso ningún contrato puede resultar permitido en esta reproducción.",
      ),
    ),
  ).toBe(true);
  expect(r.totales.contratos).toBe(meta.totales.contratos);
  expect(r.totales.valorCop).toBe(meta.totales.valorCop);
  expect(r.porEntidad).toHaveLength(meta.totales.entidades);
  comprobarTotales(r.totales);
  const filas = r.contratos.map((evaluacion) => {
    const contrato = porId.get(evaluacion.id);
    if (!contrato)
      throw new Error(`Contrato ausente o repetido: ${evaluacion.id}`);
    porId.delete(evaluacion.id);
    expect(evaluacion.rubro).toBe(nombrePublicoRubro(rubroDe(contrato)));
    expect(evaluacion.senalesRegistro).toEqual(
      senales.get(contrato.proveedor.id) ?? [],
    );
    if (evaluacion.decision === "no_evaluado") {
      expect(evaluacion.valorCop).toBe(contrato.valorCop);
      expect(evaluacion.alertas).toEqual([]);
      expect(evaluacion.motivo).toBeTruthy();
    }
    if (contrato.proveedor.tipo === "natural")
      expect(evaluacion.decision).toBe("no_evaluado");
    return { contrato, evaluacion };
  });
  expect(porId.size).toBe(0);
  expect(r.limites.some((l) => l.includes("motorCommit"))).toBe(true);
  const codigosInternos = new Set([...PERFIL.map(([c]) => c), "SIN_MAPEO"]);
  for (const c of r.contratos) {
    expect(codigosInternos.has(c.rubro)).toBe(false);
  }
  const limiteGenerico =
    "Este resultado depende de las reglas y los datos disponibles al hacer la simulación.";
  for (const limite of r.limites) {
    expect(limiteLegible(limite)).not.toBe(limiteGenerico);
  }
  const ultimoLimite = r.limites.at(-1) ?? "";
  expect(ultimoLimite).toContain("sin CUFE");
  expect(limiteLegible(ultimoLimite)).toBe(ultimoLimite);
  expect(r.facturacionSecop).toMatchObject({
    facturas: 813,
    facturasSinCufe: 813,
    contratosConFactura: 529,
    pagos: 590,
    pagosPagados: 186,
    pagadoCop: "20177191226",
    pagosPlaneados: 342,
    planeadoCop: "11021313867",
    pagosPendientesRegistro: 51,
    pagosRechazados: 11,
    contratosConPago: 354,
    alertas: 6,
  });
  expect(
    resumir(
      filas,
      r.corteDatos,
      r.motorCommit,
      r.rubrosHuella,
      r.facturacionSecop,
    ),
  ).toEqual(r);
});

test("reproducir procesa facturas sin CUFE y pagos en modo reanudable sin duplicar filas", async () => {
  const ws = await base.crearWorkspace("Secop facturas fixture");
  const c1 = contrato("F1", normal, {
    valorCop: "100000",
    firmadoEn: "2026-09-10",
  });
  const c2 = contrato("F2", normal, {
    valorCop: "100000",
    firmadoEn: "2026-09-10",
  });
  const c3 = contrato("F3", normal, {
    valorCop: "100000",
    firmadoEn: "2026-09-10",
  });
  const { facturas, pagos } = prepararFacturasYPagosSecop(
    [
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "60000",
        pagoConfirmado: false,
      },
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "60000",
        pagoConfirmado: false,
      },
      {
        id: c3.id,
        estado: "Pagado",
        valorTotalCop: "60000",
        pagoConfirmado: true,
      },
    ],
    [
      {
        id: c1.id,
        estado: "Pagado",
        valorAPagarCop: "150000",
        fechaReal: "2026-09-20",
      },
      {
        id: c2.id,
        estado: "Pagado",
        valorAPagarCop: "50000",
        fechaReal: "2026-09-22",
      },
    ],
    [
      [c1.id, 1, "2026-09-15 10:00:00"],
      [c1.id, 1, "2026-09-15 10:05:00"],
      [c3.id, 5, "2026-09-01 08:00:00"],
    ],
  );
  const entrada = {
    contratos: [c1, c2, c3],
    proveedores: [normal],
    facturas,
    pagos,
    corteDatos: "2026-12-12",
    motorCommit: "prueba",
  };
  const r1 = await reproducir(entrada, ws, {
    reanudable: { prefijo: "fix:v1:" },
  });
  expect(r1.facturacionSecop).toMatchObject({
    facturas: 3,
    facturasSinCufe: 3,
    pagos: 2,
    alertas: 4,
  });
  expect(r1.facturacionSecop?.porAlerta).toEqual([
    { codigo: "FACTURA_FUERA_DE_VIGENCIA", nivel: "revision", n: 1 },
    { codigo: "FACTURA_PARECIDA", nivel: "revision", n: 1 },
    { codigo: "PAGADO_SUPERA_FACTURADO", nivel: "revision", n: 1 },
    { codigo: "PAGO_SIN_FACTURA", nivel: "revision", n: 1 },
  ]);
  const r2 = await reproducir(entrada, ws, {
    reanudable: { prefijo: "fix:v1:" },
  });
  expect(r2.facturacionSecop).toEqual(r1.facturacionSecop);
});

test("R87b: fila en cero fechada + fila positiva sin fecha dejan fechaFactura y claseNumero en null sin emitir alerta", async () => {
  const ws = crypto.randomUUID();
  const c1 = contrato("R87B1", normal, {
    valorCop: "4132000",
    firmadoEn: "2026-08-25",
  });
  const c2 = contrato("R87B2", normal, {
    valorCop: "200000000",
    firmadoEn: "2026-09-03",
  });
  const { facturas, pagos } = prepararFacturasYPagosSecop(
    [
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "4132000",
        pagoConfirmado: false,
      },
      {
        id: c1.id,
        estado: "Registro",
        valorTotalCop: "0",
        pagoConfirmado: false,
      },
      {
        id: c2.id,
        estado: "En Gestión",
        valorTotalCop: "181165347",
        pagoConfirmado: false,
      },
      {
        id: c2.id,
        estado: "En Gestión",
        valorTotalCop: "45299561",
        pagoConfirmado: false,
      },
    ],
    [],
    [
      [c1.id, null, null],
      [c1.id, 4, "2026-08-11 09:00:00"],
      [c2.id, 97, "2026-09-14 21:20:00"],
      [c2.id, 149, "2026-11-27 21:03:00"],
    ],
  );
  expect(facturas).toHaveLength(4);
  expect(facturas.every((f) => f.fechaFactura === null)).toBe(true);
  expect(facturas.every((f) => f.claseNumero === null)).toBe(true);

  const res = await reproducir(
    {
      contratos: [c1, c2],
      proveedores: [normal],
      facturas,
      pagos,
      corteDatos: "2026-12-12",
      motorCommit: "prueba",
    },
    ws,
  );
  // c1 emite 0 alertas (no presta la fecha del registro en cero); c2 emite solo DIFERENCIA_ENTRE_FUENTES
  expect(res.facturacionSecop?.porAlerta).toEqual([
    { codigo: "DIFERENCIA_ENTRE_FUENTES", nivel: "revision", n: 1 },
  ]);

  const filas = await conLectura((tx) =>
    tx.query<{
      contrato_id: string;
      fecha_factura: string | null;
      clase_numero: number | null;
    }>(
      "select contrato_id, fecha_factura::text, clase_numero from secop_facturas where workspace_id = $1",
      [ws],
    ),
  );
  expect(filas.rows).toHaveLength(4);
  expect(
    filas.rows.every(
      (r) => r.fecha_factura === null && r.clase_numero === null,
    ),
  ).toBe(true);
});

test("P20 Stratum A: montos iguales con distinto estado/confirmación y fechas/clases distintas dejan fechaFactura y claseNumero en null", async () => {
  const ws = crypto.randomUUID();
  const c1 = contrato("P20A1", normal, {
    valorCop: "10000000",
    firmadoEn: "2026-08-25",
  });
  const { facturas, pagos } = prepararFacturasYPagosSecop(
    [
      {
        id: c1.id,
        estado: "Pagado",
        valorTotalCop: "5000000",
        pagoConfirmado: true,
      },
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "5000000",
        pagoConfirmado: false,
      },
    ],
    [],
    [
      [c1.id, 10, "2026-08-11 09:00:00"],
      [c1.id, 11, "2026-09-20 10:00:00"],
    ],
  );
  expect(facturas).toHaveLength(2);
  expect(facturas.every((f) => f.fechaFactura === null)).toBe(true);
  expect(facturas.every((f) => f.claseNumero === null)).toBe(true);

  const res = await reproducir(
    {
      contratos: [c1],
      proveedores: [normal],
      facturas,
      pagos,
      corteDatos: "2026-12-12",
      motorCommit: "prueba",
    },
    ws,
  );
  expect(res.facturacionSecop?.alertas).toBe(0);
  const filas = await conLectura((tx) =>
    tx.query<{ fecha_factura: string | null; clase_numero: number | null }>(
      "select fecha_factura::text, clase_numero from secop_facturas where workspace_id = $1",
      [ws],
    ),
  );
  expect(filas.rows).toHaveLength(2);
  expect(
    filas.rows.every(
      (r) => r.fecha_factura === null && r.clase_numero === null,
    ),
  ).toBe(true);
});

test("R4 P20: dos facturas de 100 con misma clase y distinta fecha conservan techo 100 para pagos (150 alerta 50; 90 no alerta)", async () => {
  const wsAlert = crypto.randomUUID();
  const c1 = contrato("R4A", normal, {
    valorCop: "200",
    firmadoEn: "2026-08-01",
  });
  const prepAlert = prepararFacturasYPagosSecop(
    [
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "100",
        pagoConfirmado: false,
      },
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "100",
        pagoConfirmado: false,
      },
    ],
    [
      {
        id: c1.id,
        estado: "Pagado",
        valorAPagarCop: "150",
        fechaReal: "2026-09-20",
      },
    ],
    [
      [c1.id, 1, "2026-09-01 09:00:00"],
      [c1.id, 1, "2026-09-10 09:00:00"],
    ],
  );
  const resAlert = await reproducir(
    {
      contratos: [c1],
      proveedores: [normal],
      facturas: prepAlert.facturas,
      pagos: prepAlert.pagos,
      corteDatos: "2026-12-12",
      motorCommit: "prueba",
    },
    wsAlert,
  );
  expect(resAlert.facturacionSecop?.porAlerta).toEqual([
    { codigo: "PAGADO_SUPERA_FACTURADO", nivel: "revision", n: 1 },
  ]);

  const wsOk = crypto.randomUUID();
  const prepOk = prepararFacturasYPagosSecop(
    [
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "100",
        pagoConfirmado: false,
      },
      {
        id: c1.id,
        estado: "En Gestión",
        valorTotalCop: "100",
        pagoConfirmado: false,
      },
    ],
    [
      {
        id: c1.id,
        estado: "Pagado",
        valorAPagarCop: "90",
        fechaReal: "2026-09-20",
      },
    ],
    [
      [c1.id, 1, "2026-09-01 09:00:00"],
      [c1.id, 1, "2026-09-10 09:00:00"],
    ],
  );
  const resOk = await reproducir(
    {
      contratos: [c1],
      proveedores: [normal],
      facturas: prepOk.facturas,
      pagos: prepOk.pagos,
      corteDatos: "2026-12-12",
      motorCommit: "prueba",
    },
    wsOk,
  );
  expect(resOk.facturacionSecop?.alertas).toBe(0);
});
