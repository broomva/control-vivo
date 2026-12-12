import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Modo, Rol } from "@control-vivo/ontology";
import {
  coberturaPorMunicipio,
  conLectura,
  conTransaccion,
  ejecutar,
  verificarEspina,
} from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";

let base: BaseDePrueba;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
});
afterAll(async () => {
  await base.cerrar();
});

const reporte = {
  municipioCodigo: "05001",
  municipio: "Medellín",
  concepto: "Kits de aseo",
  cantidad: "10",
  unidad: "caja",
  prioridad: 1,
};

function registrar(
  workspaceId: string,
  cambios: Record<string, unknown> = {},
  rol: Rol = "ordenador",
  mode: Modo = "commit",
) {
  return ejecutar({
    workspaceId,
    actionId: "necesidad.registrar",
    payload: { ...reporte, ...cambios },
    usuario: { id: "operador", rol },
    mode,
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

interface Compra {
  actor?: string;
  estado?: "apartada" | "contratada" | "pagada" | "anulada";
  cantidad: string | null;
  municipio?: string;
  concepto?: string;
  unidad?: string | null;
}

// Datos de prueba en los distintos estados del ciclo de compra.
async function compras(workspaceId: string, filas: Compra[]) {
  await conTransaccion(async (tx) => {
    const {
      rows: [ids],
    } = await tx.query<{ rubro: string; proveedor: string }>(
      `
      with r as (
        insert into rubros(workspace_id,codigo,nombre,frente,urgencia,tope_bps)
        values ($1,'aseo','Aseo','Atención',1,10000) returning id
      ), p as (
        insert into proveedores(workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
        values ($1,'000000003','Suministros de la Loma','2019-01-01','0000','precalificado',10000) returning id
      ) select r.id as rubro, p.id as proveedor from r,p`,
      [workspaceId],
    );
    for (const compra of filas) {
      const {
        actor = "Fondo Sol",
        cantidad,
        estado = "apartada",
        municipio = "MEDELLIN",
        concepto = " kits-de  ASEO ",
        unidad = "CAJA",
      } = compra;
      await tx.query(
        `
        insert into actores(workspace_id,nit,nombre,tipo)
        values ($1,$2,$2,'ong') on conflict (workspace_id,nit) do nothing`,
        [workspaceId, actor],
      );
      await tx.query(
        `
        insert into asignaciones (workspace_id, actor_id, rubro_id, proveedor_id, municipio, concepto, unidad, cantidad,
          estado, monto_cop, pagado_cop, solicitada_por)
        select $1,id,$3,$4,$5,$6,$7,$8,$9,1,case when $9 = 'pagada' then 1 else 0 end,'operador'
          from actores where workspace_id=$1 and nit=$2`,
        [
          workspaceId,
          actor,
          ids.rubro,
          ids.proveedor,
          municipio,
          concepto,
          unidad,
          cantidad,
          estado,
        ],
      );
    }
    return { confirmar: true, valor: null };
  });
}

test("registro por el ejecutor con roles, cantidad positiva, campos cerrados y evento", async () => {
  const ws = await base.crearWorkspace();
  expect((await registrar(ws, {}, "auditor")).error?.codigo).toBe(
    "ROL_NO_AUTORIZADO",
  );
  for (const cambios of [
    { cantidad: "0" },
    { cantidad: "0.0001" },
    { municipioCodigo: undefined },
    { municipioCodigo: "5001" },
    { municipioCodigo: 11001 },
    { municipioCodigo: "11001 " },
    { municipioCodigo: "0500A" },
    { municipioCodigo: "99999" },
    { municipio: " " },
    { concepto: "---" },
    { unidad: " " },
    { prioridad: 0 },
    { beneficiario: "dato ajeno" },
  ]) {
    expect((await registrar(ws, cambios)).error?.codigo).toBe(
      "ENTRADA_INVALIDA",
    );
  }
  expect(
    (await registrar(ws, {}, "ordenador", "simulate")).eventoId,
  ).toBeNull();
  expect((await coberturaPorMunicipio(ws)).necesidades).toEqual([]);
  const alta = await registrar(ws, {}, "coordinador");
  expect(alta.decision).toBe("permitido");
  expect(alta.eventoId).not.toBeNull();
  const filas = await conLectura((tx) =>
    tx.query(
      "select id, reportada_por, estado from necesidades where workspace_id = $1",
      [ws],
    ),
  );
  expect(filas.rows).toEqual([
    {
      id: alta.datos.necesidadId,
      reportada_por: "operador",
      estado: "vigente",
    },
  ]);
  expect((await coberturaPorMunicipio(ws)).necesidades).toEqual([
    {
      necesidadId: String(alta.datos.necesidadId),
      municipioCodigo: reporte.municipioCodigo,
      municipio: "MEDELLÍN",
      concepto: reporte.concepto,
      unidad: reporte.unidad,
      prioridad: 1,
      cantidadNecesaria: "10.000",
      cantidadCubierta: "0.000",
      cantidadFaltante: "10.000",
      actores: [],
      sobrecobertura: false,
      variosActores: false,
      posibleDuplicado: false,
    },
  ]);
  expect(await conLectura((tx) => verificarEspina(tx, ws))).toMatchObject({
    integra: true,
    eventos: 1,
  });
});

test("el duplicado normalizado se bloquea sin sumar demanda y deja alerta auditable", async () => {
  const ws = await base.crearWorkspace();
  expect((await registrar(ws)).ok).toBe(true);
  const repetida = await registrar(ws, {
    municipio: "MEDELLIN",
    concepto: " KÍTS-de   ASEO ",
    unidad: "CAJA",
    cantidad: "90",
  });
  expect(repetida.decision).toBe("bloqueado");
  expect(repetida.alertas[0]).toMatchObject({
    nivel: "bloqueo",
    codigo: "NECESIDAD_DUPLICADA",
  });
  const alerta = await conLectura((tx) =>
    tx.query(
      "select codigo from alertas where workspace_id=$1 and evento_id=$2",
      [ws, repetida.eventoId],
    ),
  );
  expect(alerta.rows).toEqual([{ codigo: "NECESIDAD_DUPLICADA" }]);
  expect(
    (await coberturaPorMunicipio(ws)).necesidades.map(
      (n) => n.cantidadNecesaria,
    ),
  ).toEqual(["10.000"]);
  expect((await registrar(ws, { unidad: "bolsa" })).ok).toBe(true);
  expect(
    (
      await registrar(ws, {
        municipioCodigo: "11001",
        municipio: "Bogotá D.C.",
      })
    ).ok,
  ).toBe(true);
});

test("DIVIPOLA fija el nombre aunque se omita y bloquea el de otro municipio", async () => {
  const ws = await base.crearWorkspace();
  const ajena = await registrar(ws, { municipio: "Mocoa" });
  expect(ajena.decision).toBe("bloqueado");
  expect(ajena.alertas[0]).toMatchObject({
    nivel: "bloqueo",
    codigo: "MUNICIPIO_NO_CORRESPONDE",
  });
  expect((await registrar(ws, { municipio: undefined })).ok).toBe(true);
  await compras(ws, [{ municipio: "Mocoa", cantidad: "3" }]);
  const cobertura = await coberturaPorMunicipio(ws);
  expect(cobertura.necesidades).toMatchObject([
    {
      municipioCodigo: "05001",
      municipio: "MEDELLÍN",
      cantidadCubierta: "0.000",
    },
  ]);
  expect(cobertura.asignacionesSinNecesidad).toMatchObject([
    { municipio: "Mocoa" },
  ]);
});

test("DIVIPOLA identifica el reporte, el cruce de compras sigue por nombre normalizado", async () => {
  const ws = await base.crearWorkspace();
  const municipioCodigo = "11001";
  expect(
    (await registrar(ws, { municipioCodigo, municipio: "Bogotá D.C." })).ok,
  ).toBe(true);
  const otraGrafia = await registrar(ws, {
    municipioCodigo,
    municipio: "Bogotá DC",
  });
  expect(otraGrafia.alertas[0]?.codigo).toBe("MUNICIPIO_NO_CORRESPONDE");
  await compras(ws, [
    { municipio: "BOGOTA D.C.", cantidad: "2" },
    { municipio: "Bogotá DC", cantidad: "3" },
  ]);
  const { necesidades, asignacionesSinNecesidad } =
    await coberturaPorMunicipio(ws);
  expect(necesidades).toMatchObject([
    { municipioCodigo, municipio: "BOGOTÁ, D.C.", cantidadCubierta: "2.000" },
  ]);
  expect(asignacionesSinNecesidad).toMatchObject([
    { municipio: "Bogotá DC", cantidad: "3.000" },
  ]);
});

test("una asignación ambigua entre municipios homónimos se informa una vez sin sumarla", async () => {
  const ws = await base.crearWorkspace();
  for (const municipioCodigo of ["05400", "76400"]) {
    expect(
      (await registrar(ws, { municipioCodigo, municipio: "La Unión" })).ok,
    ).toBe(true);
  }
  await compras(ws, [{ municipio: "La Union", cantidad: "5" }]);
  const { necesidades, sinCuantificar, asignacionesSinNecesidad } =
    await coberturaPorMunicipio(ws);
  expect(
    necesidades.map((n) => [n.municipioCodigo, n.cantidadCubierta]),
  ).toEqual([
    ["05400", "0.000"],
    ["76400", "0.000"],
  ]);
  expect(sinCuantificar).toMatchObject([{ cantidad: "5.000" }]);
  expect(asignacionesSinNecesidad).toEqual([]);
});

test("los CHECK rechazan códigos inválidos y NaN, el tipo numeric(18,3) rechaza Infinity", async () => {
  const ws = await base.crearWorkspace();
  const insertar = (codigo: string, cantidad: string) =>
    conLectura((tx) =>
      tx.query(
        `insert into necesidades(workspace_id,municipio_codigo,municipio,concepto,cantidad,unidad,prioridad,reportada_por)
     values ($1,$2,'Medellín','Madera',$3,'m',1,'operador')`,
        [ws, codigo, cantidad],
      ),
    );
  await expect(insertar("5001", "1")).rejects.toMatchObject({ code: "23514" });
  await expect(insertar("05001", "NaN")).rejects.toMatchObject({
    code: "23514",
  });
  for (const valor of ["Infinity", "-Infinity"]) {
    await expect(insertar("05001", valor)).rejects.toMatchObject({
      code: "22003",
    });
  }
});

test("un actor suma apartada, contratada y pagada una vez, sin anuladas ni redondeo", async () => {
  const ws = await base.crearWorkspace();
  await registrar(ws, { cantidad: "999999999999999.999" });
  await compras(ws, [
    { cantidad: "999999999999999.001" },
    { cantidad: "0.100", estado: "contratada" },
    { cantidad: "0.897", estado: "pagada" },
    { cantidad: "1", estado: "anulada", actor: "Fondo Luna" },
  ]);
  const {
    necesidades: [n],
  } = await coberturaPorMunicipio(ws);
  expect(n).toMatchObject({
    cantidadCubierta: "999999999999999.998",
    cantidadFaltante: "0.001",
    variosActores: false,
    sobrecobertura: false,
    posibleDuplicado: false,
  });
  expect(n.actores).toHaveLength(1);
  expect(n.actores[0]).toMatchObject({
    nombre: "Fondo Sol",
    cantidad: "999999999999999.998",
  });
});

test("dos actores señalan posible duplicado aunque la compra cubra la cantidad exacta", async () => {
  const ws = await base.crearWorkspace();
  await registrar(ws);
  await compras(ws, [
    { cantidad: "6" },
    { cantidad: "4", actor: "Fondo Luna" },
  ]);
  const {
    necesidades: [n],
  } = await coberturaPorMunicipio(ws);
  expect(n).toMatchObject({
    cantidadCubierta: "10.000",
    cantidadFaltante: "0.000",
    variosActores: true,
    sobrecobertura: false,
    posibleDuplicado: true,
  });
  expect(n.actores.map((a) => [a.nombre, a.cantidad])).toEqual([
    ["Fondo Luna", "4.000"],
    ["Fondo Sol", "6.000"],
  ]);
});

test("sobrecobertura de una milésima alerta con un solo actor y deja faltante cero", async () => {
  const ws = await base.crearWorkspace();
  await registrar(ws);
  await compras(ws, [{ cantidad: "10.001" }]);
  const {
    necesidades: [n],
  } = await coberturaPorMunicipio(ws);
  expect(n).toMatchObject({
    cantidadCubierta: "10.001",
    cantidadFaltante: "0.000",
    variosActores: false,
    sobrecobertura: true,
    posibleDuplicado: true,
  });
});

test("compras sin necesidad quedan visibles por concepto y municipio sin mezclar unidades", async () => {
  const ws = await base.crearWorkspace();
  await registrar(ws);
  await registrar(ws, { unidad: "bolsa", prioridad: 2 });
  await compras(ws, [
    { cantidad: "2", municipio: "Cali" },
    { cantidad: "3", concepto: "Carpas" },
    { cantidad: "1", unidad: "bolsa" },
    { cantidad: "5", unidad: "litro" },
    { cantidad: null },
    { cantidad: "7", unidad: null },
    { cantidad: "8", concepto: "Carpas", estado: "anulada" },
  ]);
  const cobertura = await coberturaPorMunicipio(ws);
  expect(
    cobertura.necesidades.map((n) => [n.unidad, n.cantidadCubierta]),
  ).toEqual([
    ["caja", "0.000"],
    ["bolsa", "1.000"],
  ]);
  expect(
    cobertura.asignacionesSinNecesidad.map((a) => a.cantidad).sort(),
  ).toEqual(["2.000", "3.000"]);
  expect(cobertura.sinCuantificar.map((a) => a.cantidad).sort()).toEqual([
    "5.000",
    "7.000",
    null,
  ]);
});

test("aislamiento de necesidades, actores y compras sin reporte entre espacios", async () => {
  const a = await base.crearWorkspace();
  const b = await base.crearWorkspace();
  expect((await registrar(a)).ok).toBe(true);
  expect((await registrar(b)).ok).toBe(true);
  await compras(b, [
    { cantidad: "4" },
    { cantidad: "5", concepto: "Cobijas" },
    { cantidad: null },
  ]);
  const cobertura = await coberturaPorMunicipio(a);
  expect(cobertura.necesidades).toHaveLength(1);
  expect(cobertura.necesidades[0]).toMatchObject({
    cantidadCubierta: "0.000",
    actores: [],
  });
  expect(cobertura.asignacionesSinNecesidad).toEqual([]);
  expect(cobertura.sinCuantificar).toEqual([]);
  const otro = await coberturaPorMunicipio(b);
  expect(otro.necesidades[0].cantidadCubierta).toBe("4.000");
  expect(otro.sinCuantificar).toHaveLength(1);
});

test("la clave conserva exponentes y fracciones y quita las tildes y la virgulilla", async () => {
  const valores = [
    "m",
    "m²",
    "m³",
    "m2",
    "Tubería ½ pulgada",
    "Tubería ¾ pulgada",
    "Peña",
    "Medellín",
    "µg",
    "μg",
    "g",
    "1½",
    "1 1/2",
    "11/2",
  ];
  const claves = await conLectura((tx) =>
    tx.query<{ clave: string }>(
      "select clave_necesidad(valor) as clave from unnest($1::text[]) with ordinality as t(valor, orden) order by orden",
      [valores],
    ),
  );
  expect(claves.rows.map((r) => r.clave)).toEqual([
    "m",
    "m2",
    "m3",
    "m2",
    "tuberia 1 2 pulgada",
    "tuberia 3 4 pulgada",
    "pena",
    "medellin",
    "ug",
    "ug",
    "g",
    "1 1 2",
    "1 1 2",
    "11 2",
  ]);
});

test("no mezcla longitud, área, volumen ni diámetros de tubería", async () => {
  const ws = await base.crearWorkspace();
  for (const unidad of ["m²", "m", "m³"]) {
    expect((await registrar(ws, { concepto: "Madera", unidad })).decision).toBe(
      "permitido",
    );
  }
  const repetida = await registrar(ws, { concepto: "Madera", unidad: "m2" });
  expect(repetida.alertas[0]?.codigo).toBe("NECESIDAD_DUPLICADA");
  for (const concepto of ["Tubería ½ pulgada", "Tubería ¾ pulgada"]) {
    expect((await registrar(ws, { concepto, unidad: "m" })).ok).toBe(true);
  }
  await compras(ws, [
    { cantidad: "2", concepto: "Madera", unidad: "m2" },
    { cantidad: "3", concepto: "Madera", unidad: "m³" },
    { cantidad: "4", concepto: "Tuberia 1/2 pulgada", unidad: "m" },
  ]);
  const { necesidades } = await coberturaPorMunicipio(ws);
  expect(
    Object.fromEntries(
      necesidades.map((n) => [`${n.concepto} ${n.unidad}`, n.cantidadCubierta]),
    ),
  ).toEqual({
    "Madera m": "0.000",
    "Madera m²": "2.000",
    "Madera m³": "3.000",
    "Tubería ½ pulgada m": "4.000",
    "Tubería ¾ pulgada m": "0.000",
  });
});

test("la cobertura excluye cantidades no finitas de las asignaciones", async () => {
  const ws = await base.crearWorkspace();
  await registrar(ws);
  await compras(ws, [{ cantidad: "NaN" }, { cantidad: "2" }]);
  const cobertura = await coberturaPorMunicipio(ws);
  expect(cobertura.necesidades[0].cantidadCubierta).toBe("2.000");
  expect(cobertura.sinCuantificar).toMatchObject([{ cantidad: null }]);
});
