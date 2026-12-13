import { expect, test } from "bun:test";
import { adiciones } from "./adiciones";
import { competencia, enlazar } from "./competencia";
import { ejecucion } from "./ejecucion";
import { corte } from "./fuentes";
import { inversion } from "./inversion";
import { multas, sujetos } from "./sanciones";
import { limitarSondeo } from "./sondear-croma";
import { variantesNitParaConsulta } from "./transformar";

const evento = {
  id_contrato: "A",
  identificador: "evt-a",
  tipo: "Adicion en el valor",
  fecharegistro: "2026-09-02",
};
const version = {
  id_contrato: "A",
  identificador_modificacion: "evt-a",
  estado_modificacion: "Cancelado",
  valor_modificacion: "9007199254740993.7",
  dias_extendidos: "5.00",
};

test("separa el valor registrado del incremento y evita sumar plazos acumulados", () => {
  const datos = adiciones(
    ["B", "A"],
    [
      { id_contrato: "A", dias_adicionados: "7" },
      { id_contrato: "B", dias_adicionados: "0" },
    ],
    [
      evento,
      {
        ...evento,
        identificador: "evt-b",
        tipo: "Modificacion General",
        fecharegistro: "2026-09-01",
      },
    ],
    [version],
    "2026-10-01",
  );
  const [a, b] = datos.contratos;
  expect(a).toMatchObject({
    id: "A",
    adicionesEnValor: 1,
    valorAdicionadoCop: null,
    diasAdicionados: 7,
  });
  expect(a.cambios[0].version).toBeNull();
  expect(a.cambios[1].version).toMatchObject({
    estado: "Cancelado",
    valorModificacionCop: "9007199254740994",
    diasExtendidos: 5,
  });
  expect(b).toMatchObject({ id: "B", cambios: [], diasAdicionados: 0 });
});

test("no atribuye a otro contrato una versión ni oculta faltantes o duplicados", () => {
  const plazos = [{ id_contrato: "A" }];
  expect(() => adiciones(["A"], [], [], [], "")).toThrow("Plazos");
  expect(() =>
    adiciones(["A"], plazos, [evento], [{ ...version, id_contrato: "B" }], ""),
  ).toThrow("Modificación");
  expect(() => adiciones(["A"], plazos, [evento, evento], [], "")).toThrow(
    "Modificación",
  );
});

test("el sondeo cuenta fallas y solo devuelve estado y conteo, sin divulgar respuestas", async () => {
  let envios = 0;
  const cliente = limitarSondeo(async () => {
    envios++;
    if (envios === 1) return new Response("no disponible", { status: 400 });
    return Response.json({
      data: { total: 1, results: [{ contenido: "ejemplo" }] },
    });
  });
  expect(await cliente.consultar("ejemplo", {})).toEqual({ estado: 400 });
  for (let n = 1; n < 80; n++)
    expect(await cliente.consultar("ejemplo", {})).toEqual({
      estado: 200,
      total: 1,
      encontrado: undefined,
    });
  await expect(cliente.consultar("ejemplo", {})).rejects.toThrow("Límite");
  expect(envios).toBe(80);
});

test("deduplica ofertas por portafolio y no multiplica proponentes por contrato", () => {
  const puente = ["A", "B"].map((id_contrato) => ({
    id_contrato,
    proceso_de_compra: "P",
  }));
  const contratos = ["B", "A"].map((id) => ({ id, url: "CO1.NTC.10" }));
  const candidato = {
    id_del_portafolio: "P",
    id_del_proceso: "X",
    urlproceso: "CO1.NTC.10",
    modalidad_de_contratacion: "Ejemplo",
    proveedores_invitados: "3",
  };
  const oferta = {
    id_del_proceso_de_compra: "P",
    identificador_de_la_oferta: "O",
  };
  const ofertas = [oferta, oferta];
  const datos = competencia(
    enlazar(contratos, puente, [candidato]),
    ofertas,
    [{ id_procedimiento: "X" }],
    "",
  );
  expect(datos.procesos).toHaveLength(1);
  expect(datos.procesos[0]).toMatchObject({
    contratos: ["A", "B"],
    ofertasRecibidas: 1,
    registrosProponentes: 1,
    proveedoresInvitados: 3,
  });
  const otros = [
    { ...candidato, id_del_proceso: "Y", urlproceso: "CO1.NTC.101" },
    candidato,
  ];
  expect(
    competencia(enlazar(contratos, puente, otros), ofertas, [], "").procesos[0],
  ).toMatchObject({ id: "X", ofertasPortafolio: 1, ofertasRecibidas: null });
  expect(() =>
    enlazar(contratos, puente, [
      ...otros,
      { ...candidato, id_del_proceso: "Z" },
    ]),
  ).toThrow("ambiguo");
});

test("separa roles jurídicos y rechaza NIT ajenos o documentos opacos", () => {
  const entidad = { nit: "899000001" };
  const [base, conDv] = variantesNitParaConsulta("900000002");
  const { proveedores, entidades } = sujetos([
    { entidad, proveedor: { tipo: "juridica", id: conDv } },
    { entidad, proveedor: { tipo: "natural", id: "pn-0001" } },
  ]);
  expect([...proveedores]).toEqual([base]);
  expect([...entidades]).toEqual([entidad.nit]);
  const filas = [
    {
      documento_contratista: conDv,
      nit_entidad: entidad.nit,
      valor_sancion: "234",
      fecha_de_firmeza: "2024-04-21",
    },
  ];
  expect(multas(filas, "documento_contratista", proveedores)).toEqual([
    { nit: base, firmeza: "2024-04-21", valorCop: "234" },
  ]);
  expect(() => multas(filas, "nit_entidad", proveedores)).toThrow("fuera");
  expect(() =>
    multas(
      [{ documento_contratista: "pn-0001" }],
      "documento_contratista",
      proveedores,
    ),
  ).toThrow("inválido");
});

test("conserva pesos exactos, fechas ausentes y confirmaciones negativas en fuentes independientes", () => {
  const juridica = { id: "C", proveedor: { tipo: "juridica" } };
  const r = {
    id_contrato: "C",
    estado: "Registro",
    valor_total: "9007199254740993.5",
    pago_confirmado: false,
    extra: "omitido",
  };
  expect(ejecucion("facturas", [r], [juridica], "").registros).toEqual([
    {
      id: "C",
      estado: "Registro",
      valorTotalCop: "9007199254740994",
      pagoConfirmado: false,
    },
  ]);
  expect(
    ejecucion(
      "pagos",
      [{ id_del_contrato: "C", valor_a_pagar: "0" }],
      [juridica],
      "",
    ).registros[0],
  ).toMatchObject({ fechaReal: null, valorAPagarCop: "0" });
  expect(() => ejecucion("cdp", [r], [], "")).toThrow("fuera");
});

test("publica solo conteos e importes agregados de personas naturales", () => {
  const fila = {
    id_del_contrato: "oculto",
    valor_a_pagar: "9007199254740993",
    fecha_real_de_pago: "2026-01-01",
  };
  const datos = ejecucion(
    "pagos",
    [fila, fila],
    [{ id: "oculto", proveedor: { tipo: "natural" } }],
    "",
  );
  expect(datos.registros).toEqual([]);
  expect(datos.proveedoresAnonimizados).toEqual({
    filas: 2,
    contratos: 1,
    sumaFilasCop: "18014398509481986",
  });
  expect(JSON.stringify(datos)).not.toMatch(
    /oculto|2026-01-01T?00:00:00|fechaReal/,
  );
});

test("una ficha por proyecto, sin atribuir su valor a los contratos", () => {
  const v = ["B", "A", "B"].map((id_contracto) => ({
    id_contracto,
    codigo_bpin: "123",
    validacion_bpin: "Validado",
  }));
  const ficha = {
    bpin: "123",
    estadoproyecto: "Activo",
    sector: "Ejemplo",
    tipoproyecto: "Ejemplo",
    valortotalproyecto: "999",
  };
  const salida = inversion(["A", "B"], v, [ficha], [], "");
  expect(salida.proyectos).toHaveLength(1);
  expect(salida.proyectos[0]).toMatchObject({
    contratos: ["A", "B"],
    valorProyectoCop: "999",
    ejecucion: [],
  });
  expect(() => inversion(["A", "B"], v, [], [], "")).toThrow("Falta ficha");
  expect(() => inversion(["A"], v, [ficha], [], "")).toThrow("inválido");
});

test("los complementos publicados conservan el corte SECOP II sin datos personales", async () => {
  const { contratos, ids } = await corte();
  const permitidos = new Set(ids);
  const { entidades, proveedores } = sujetos(contratos);
  const leer = async (nombre: string) => {
    const archivo = await Bun.file(
      `apps/web/public/datos/sismo/${nombre}.json`,
    ).text();
    const privado =
      /pn-\d+|"proveedor"\s*:|"(?:documento|representante|supervisor|direccion|ordenador|cuenta|banco|correo|objeto)[^"]*"\s*:/i;
    expect(privado.test(archivo)).toBe(false);
    const datos = JSON.parse(archivo);
    expect(new Date(datos.fuente.extraidoEn).toISOString()).toBe(
      datos.fuente.extraidoEn,
    );
    expect(datos.limites.length).toBeGreaterThan(0);
    expect(
      datos.fuente.conjuntos.every((c: { url: string }) =>
        c.url.startsWith("https://www.datos.gov.co/d/"),
      ),
    ).toBe(true);
    return datos;
  };
  const cambios = await leer("adiciones");
  expect(cambios.contratos.map((c: { id: string }) => c.id)).toEqual(
    ids.toSorted(),
  );
  const procesos = await leer("competencia");
  expect(
    procesos.procesos
      .flatMap((p: { contratos: string[] }) => p.contratos)
      .sort(),
  ).toEqual(ids.toSorted());
  const inversion = await leer("inversion");
  for (const p of inversion.proyectos)
    expect(p.contratos.every((id: string) => permitidos.has(id))).toBe(true);
  const sanciones = await leer("sanciones");
  for (const r of sanciones.secopI.proveedoresContratistas)
    expect(proveedores.has(r.nit)).toBe(true);
  for (const r of [
    ...sanciones.secopI.entidadesContratistas,
    ...sanciones.secopI.entidadesEmisoras,
  ])
    expect(entidades.has(r.nit)).toBe(true);
  const roles = {
    porContrato: permitidos,
    porProveedor: proveedores,
    porEntidadComoProveedor: entidades,
    porEntidadCreadora: entidades,
  };
  expect(Object.keys(sanciones.registrosSecopII).sort()).toEqual(
    Object.keys(roles).sort(),
  );
  for (const [rol, validos] of Object.entries(roles)) {
    for (const fila of sanciones.registrosSecopII[rol])
      expect(validos.has(fila.referencia)).toBe(true);
  }
  const juridicos = new Set(
    contratos.filter((c) => c.proveedor.tipo === "juridica").map((c) => c.id),
  );
  for (const nombre of [
    "facturas",
    "pagos",
    "garantias",
    "entregas",
    "cdp",
    "suspensiones",
  ]) {
    const datos = await leer(nombre);
    const asociados = datos.registros.map((r: { id: string }) => r.id);
    const idsPublicados =
      JSON.stringify(datos).match(/CO1\.PCCNTR\.\d+/g) ?? [];
    expect(idsPublicados.every((id) => juridicos.has(id))).toBe(true);
    expect(asociados.every((id: string) => juridicos.has(id))).toBe(true);
    expect(datos.limites[0]).not.toMatch(/personas naturales/i);
    expect(datos.limites[0]).toContain("proveedores anonimizados");
    expect(Object.keys(datos.proveedoresAnonimizados).sort()).toEqual([
      "contratos",
      "filas",
      "sumaFilasCop",
    ]);
    expect(datos.total.filas).toBe(
      asociados.length + datos.proveedoresAnonimizados.filas,
    );
    expect(datos.total.contratos).toBe(
      datos.contratosConRegistro + datos.proveedoresAnonimizados.contratos,
    );
    if (nombre === "facturas")
      expect(datos.total.pagoConfirmado).toEqual({
        filas: 232,
        contratos: 160,
      });
    expect(new Set(asociados).size).toBe(datos.contratosConRegistro);
  }
});
