import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { createHash } from "node:crypto";
import type { Modo, Rol } from "@control-vivo/ontology";
import { etiquetaRues } from "../../../../apps/web/lib/verificacion-proveedor";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  listarFacturas,
  listarProveedores,
  verificarEspina,
} from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import { leerRondaAgente, leerVerificacionesAgente } from "./agente";
import { alertaCapacidadFinanciera } from "./capacidad";
import {
  crearCroma,
  seleccionarVerificador,
  type VerificadorExterno,
} from "./puerto";

let base: BaseDePrueba;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
});
afterAll(async () => {
  await base.cerrar();
});

const empresa = {
  nit: "900123456-8",
  razonSocial: "Empresa declarada de prueba S.A.S.",
  tipoPersona: "juridica",
  fechaConstitucion: "2008-04-22",
  actividadCiiu: "0000",
  representanteLegal: "Declarado",
  beneficiariosFinales: ["Declarado"],
  contratosPrevios: 1,
};
const nit = empresa.nit.split("-")[0];
const privado = "CAMPO_DESCARTADO_DE_PRUEBA";
const rues = {
  found: true,
  document_number: nit,
  entity: {
    nit,
    name: "Taller Inventado del Eclipse S.A.S.",
    registration_status: "ACTIVA",
    registration_date: "2012-01-04",
    last_renewed_year: String(new Date().getUTCFullYear()),
    primary_activity: { code: "3110", description: null },
    legal_organization: "SOCIEDAD LIMITADA",
    cancellation_date: null,
    commercial_email: privado,
    commercial_phones: [privado],
    commercial_address: privado,
  },
  financials: [
    { year: "2024", total_assets: 9000, ordinary_revenue: 9000 },
    { year: "2025", total_assets: 8000, ordinary_revenue: 4000 },
  ],
  related_parties: [
    {
      name: privado,
      document_number: privado,
      role: null,
      document_type: null,
    },
  ],
  renewals: [],
  notices: [],
};

function conTransporte(
  responder: (ruta: string, datos: Record<string, string>) => Response,
) {
  const llamadas: { ruta: string; cuerpo: Record<string, unknown> }[] = [];
  const puerto = crearCroma("fixture", async (url, init) => {
    const ruta = new URL(url).pathname;
    const cuerpo = JSON.parse(String(init.body));
    llamadas.push({ ruta, cuerpo });
    return responder(ruta, cuerpo);
  });
  return { puerto, llamadas };
}
const respuesta = (data: unknown) => Response.json({ data });
function accion(
  workspaceId: string,
  actionId: string,
  payload: unknown,
  puerto: VerificadorExterno,
  mode: Modo = "commit",
  rol: Rol = "ordenador",
  idempotencyKey = llaveDePrueba(crypto.randomUUID()),
) {
  return ejecutar(
    {
      workspaceId,
      actionId,
      payload,
      mode,
      usuario: { id: "responsable-ficticio", rol },
      idempotencyKey,
    },
    puerto,
  );
}

test("RUES determina los datos del proveedor; la espina y la caché solo conservan la proyección y el hash", async () => {
  const ws = await base.crearWorkspace();
  const { puerto, llamadas } = conTransporte(() => respuesta(rues));
  const alta = await accion(
    ws,
    "proveedor.inscribir",
    {
      ...empresa,
      representanteLegal: privado,
      beneficiariosFinales: [privado],
      related_parties: [privado],
      telefono: privado,
    },
    puerto,
  );
  expect(alta.decision).toBe("permitido");
  expect(llamadas).toEqual([
    { ruta: "/co/rues/entity-by-nit/v1", cuerpo: { document_number: nit } },
  ]);
  expect((await listarProveedores(ws))[0]).toMatchObject({
    razonSocial: rues.entity.name,
    fechaConstitucion: "2012-01-04",
    actividadCiiu: "3110",
    verificacion: {
      simulada: false,
      matriculaActiva: true,
      vinculados: 1,
      activosCop: "8000",
      ingresosCop: "4000",
    },
  });
  expect(etiquetaRues(alta.datos.verificacion)).toMatch(
    /^Verificado con RUES \(vía Croma\) · .+ COT$/,
  );
  const {
    rows: [r],
  } = await conLectura((tx) =>
    tx.query(
      `select v.*, s.usuario_id,s.resultado,s.payload,
    k.resultado as resultado_idempotente from verificaciones_externas v join spine_events s using(workspace_id)
    join idempotency_keys k using(workspace_id) where workspace_id=$1`,
      [ws],
    ),
  );
  expect(JSON.stringify(r)).not.toContain(privado);
  expect(JSON.stringify(alta)).not.toContain(privado);
  const hash = createHash("sha256")
    .update(await respuesta(rues).text())
    .digest("hex");
  expect(r).toMatchObject({
    usuario_id: "responsable-ficticio",
    fuente: "rues",
    hash_respuesta: hash,
    resultado: { datos: { comprobante: { hash, fuente: "rues" } } },
  });
  expect((await conLectura((tx) => verificarEspina(tx, ws))).integra).toBe(
    true,
  );
  const { rubroId, actorId } = await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop=20000 where id=$1",
      [ws],
    );
    const {
      rows: [ids],
    } = await tx.query(
      `with a as (insert into actores(workspace_id,nombre,tipo,nit) values ($1,'Fondo Inventado','publico','900123455-0') returning id),
       r as (insert into rubros(workspace_id,codigo,nombre,frente,urgencia,tope_bps) values ($1,'ALOJAMIENTO','Alojamiento','Prueba',1,10000) returning id)
       select a.id as "actorId", r.id as "rubroId" from a,r`,
      [ws],
    );
    return { confirmar: true, valor: ids };
  });
  const asignar = await accion(
    ws,
    "asignacion.crear",
    {
      rubroId,
      actorId,
      proveedorId: alta.datos.proveedorId,
      concepto: "Refugio",
      municipio: "Colina",
      montoCop: "6000",
    },
    puerto,
  );
  expect(asignar.decision).toBe("revision");
  expect(asignar.alertas.map((a) => a.codigo)).toContain(
    "PROVEEDOR_ACTIVIDAD_AJENA",
  );
  expect(
    asignar.alertas.find((a) => a.codigo === "CAPACIDAD_FINANCIERA")?.mensaje,
  ).toContain("150 %");
  expect(llamadas).toHaveLength(1);
});

test("una matrícula reciente o cancelada entra en revisión aunque el formulario diga otra cosa", async () => {
  const ws = await base.crearWorkspace();
  const { puerto } = conTransporte(() =>
    respuesta({
      ...rues,
      entity: {
        ...rues.entity,
        registration_status: "CANCELADA",
        registration_date: new Date().toISOString().slice(0, 10),
      },
    }),
  );
  const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
  expect(alta.datos.estado).toEqual("nuevo_en_revision");
  expect(alta.alertas.map((a) => a.codigo)).toEqual([
    "EMPRESA_RECIENTE",
    "PROVEEDOR_NO_HABILITADO",
  ]);
});

test("sin consultas pagadas para personas naturales, tipo desconocido, agentes o previsualizaciones", async () => {
  const { puerto, llamadas } = conTransporte(() => respuesta(rues));
  for (const [tipoPersona, mode, rol] of [
    ["natural", "commit", "ordenador"],
    [undefined, "commit", "ordenador"],
    ["juridica", "simulate", "ordenador"],
    ["juridica", "commit", "service_agent"],
  ] as const) {
    const ws = await base.crearWorkspace();
    const alta = await accion(
      ws,
      "proveedor.inscribir",
      { ...empresa, tipoPersona },
      puerto,
      mode,
      rol,
    );
    expect(alta.decision).toBe("revision");
    expect(alta.alertas[0].codigo).toBe("VERIFICACION_NO_DISPONIBLE");
    expect(alta.datos.estado).toBe("nuevo_en_revision");
    expect(etiquetaRues(alta.datos.verificacion)).toBe(
      "RUES pendiente de verificación",
    );
    expect((await listarProveedores(ws)).length).toBe(
      mode === "simulate" ? 0 : 1,
    );
  }
  expect(llamadas).toHaveLength(0);
  expect(seleccionarVerificador().origen).toBe("simulado");
  expect(etiquetaRues({ simulada: true })).toBe("Simulado");
});

test("429, timeout, cuerpo incompleto y respuesta asíncrona requieren revisión sin filtrar el cuerpo", async () => {
  for (const [motivo, fallo] of [
    ["HTTP_429", () => new Response(privado, { status: 429 })],
    ["HTTP_5XX", () => new Response(privado, { status: 503 })],
    [
      "TIEMPO_AGOTADO",
      () => {
        throw new DOMException(privado, "TimeoutError");
      },
    ],
    ["RESPUESTA_INVALIDA", () => respuesta({ found: true })],
    ["HTTP_INESPERADO", () => new Response(privado, { status: 202 })],
    [
      "ERROR_DE_RED",
      () => {
        throw new TypeError(privado);
      },
    ],
  ] as const) {
    const { puerto, llamadas } = conTransporte(fallo);
    const ws = await base.crearWorkspace();
    const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
    expect(alta.decision).toBe("revision");
    expect(alta.datos.estado).toBe("nuevo_en_revision");
    expect(alta.alertas[0].codigo).toBe("VERIFICACION_NO_DISPONIBLE");
    const {
      rows: [evento],
    } = await conLectura((tx) =>
      tx.query("select resultado from spine_events where id=$1", [
        alta.eventoId,
      ]),
    );
    expect(evento.resultado.datos.comprobante.datos).toEqual({ motivo });
    expect(JSON.stringify(evento)).not.toContain(privado);
    expect(JSON.stringify(alta)).not.toContain(privado);
    expect(llamadas).toHaveLength(1);
  }
});

test("antecedentes son una acción por fuente; concurrencia, vencimiento y aislamiento de caché", async () => {
  const { puerto, llamadas } = conTransporte((ruta) => {
    if (ruta.includes("/rues/")) return respuesta(rues);
    if (ruta.includes("/secop/"))
      return respuesta({
        provider_document: nit,
        as_of: "2026-01-02T00:00:00Z",
        total: 2,
        results: [{ name: privado }],
      });
    return respuesta({
      found: true,
      document_number: nit,
      document_type: "NIT",
      has_records: true,
      full_name: privado,
    });
  });
  const ws = await base.crearWorkspace();
  const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
  const revisar = (fuente: string) =>
    accion(
      ws,
      "proveedor.verificar",
      { proveedorId: alta.datos.proveedorId, fuente },
      puerto,
    );
  expect((await revisar("rues")).datos.comprobante).toMatchObject({
    cache: true,
    fuente: "rues",
  });
  const dos = await Promise.all([
    revisar("procuraduria"),
    revisar("procuraduria"),
  ]);
  expect(dos.map((r) => r.decision)).toEqual(["revision", "revision"]);
  expect(llamadas[1].cuerpo).toEqual({
    document_number: nit,
    document_type: "NIT",
  });
  expect(llamadas.length).toBe(2);
  expect(JSON.stringify(dos)).not.toContain(privado);
  expect(
    dos.map((r) => (r.datos.comprobante as { cache: boolean }).cache).sort(),
  ).toEqual([false, true]);
  expect((await revisar("secop_sanciones")).alertas[0].codigo).toBe(
    "PROVEEDOR_CON_ANTECEDENTES",
  );
  expect(llamadas.at(-1)?.cuerpo).toEqual({
    provider_document: nit,
    per_page: 1,
  });
  expect((await revisar("contraloria")).alertas[0].codigo).toBe(
    "VERIFICACION_NO_DISPONIBLE",
  );
  expect(llamadas).toHaveLength(3);
  await conTransaccion(async (tx) => {
    await tx.query(
      "update verificaciones_externas set solicitado_en=now()-interval '24 hours' where workspace_id=$1 and fuente='procuraduria'",
      [ws],
    );
    return { confirmar: true, valor: null };
  });
  await revisar("procuraduria");
  const otro = await base.crearWorkspace();
  const otraAlta = await accion(otro, "proveedor.inscribir", empresa, puerto);
  await accion(
    otro,
    "proveedor.verificar",
    { proveedorId: otraAlta.datos.proveedorId, fuente: "procuraduria" },
    puerto,
  );
  expect(
    llamadas.filter((l) => l.ruta.includes("/procuraduria/")),
  ).toHaveLength(3);
});

test("DIAN conserva la caché del bloqueo, verifica emisor y total, aísla CUFE y conserva la regla de duplicados", async () => {
  const ws = await base.crearWorkspace();
  const { puerto, llamadas } = conTransporte((ruta, body) => {
    if (ruta.includes("/rues/")) return respuesta(rues);
    const cufe = body.cufe;
    if (cufe.startsWith("c")) return respuesta({ found: false, cufe });
    if (cufe.startsWith("d")) return new Response(null, { status: 503 });
    return respuesta({
      found: true,
      cufe,
      issuer: { nit: cufe.startsWith("b") ? "900000005" : nit, name: privado },
      recipient: { nit: null, name: privado },
      total: 1000,
    });
  });
  const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
  const asignacionId = await conTransaccion(async (tx) => {
    const {
      rows: [a],
    } = await tx.query(
      `with a as (insert into actores(workspace_id,nombre,tipo,nit) values ($1,'Fondo del Eclipse','publico','900123455-0') returning id),
       r as (insert into rubros(workspace_id,codigo,nombre,frente,urgencia,tope_bps) values ($1,'AYUDA_NO_ALIMENTARIA','Ayuda','Prueba',1,10000) returning id)
       insert into asignaciones(workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,monto_cop,estado,solicitada_por)
       select $1,r.id,a.id,$2,'Muebles','Villa de Prueba',10000,'contratada','origen' from a,r returning id`,
      [ws, alta.datos.proveedorId],
    );
    return { confirmar: true, valor: a.id };
  });
  const factura = (
    letra: string,
    montoCop: string,
    key = llaveDePrueba(crypto.randomUUID()),
  ) =>
    accion(
      ws,
      "factura.registrar",
      {
        asignacionId,
        nitEmisor: empresa.nit,
        numero: letra,
        tipo: "venta",
        cufe: letra.repeat(96),
        fecha: "2025-02-01",
        montoCop,
      },
      puerto,
      "commit",
      "ordenador",
      key,
    );
  const key = llaveDePrueba("mismo-intento-dian");
  const bloqueos = await Promise.all([
    factura("a", "999", key),
    factura("a", "999", key),
  ]);
  expect(bloqueos.filter((r) => r.repetido)).toHaveLength(1);
  expect(bloqueos[0].alertas[0].codigo).toBe("FACTURA_NO_COINCIDE_DIAN");
  expect(llamadas[1]).toEqual({
    ruta: "/co/dian/electronic-document/v1",
    cuerpo: { document_number: nit, cufe: "a".repeat(96) },
  });
  expect(await listarFacturas(ws)).toHaveLength(0);
  expect((await factura("a", "1000")).datos.comprobante).toMatchObject({
    cache: true,
    fuente: "dian",
  });
  expect((await factura("a", "1000")).alertas[0].codigo).toBe(
    "FACTURA_DUPLICADA",
  );
  expect(llamadas).toHaveLength(2);
  expect((await factura("b", "1000")).alertas[0].codigo).toBe(
    "FACTURA_NO_COINCIDE_DIAN",
  );
  const ausente = await factura("c", "200");
  expect(ausente.alertas[0].codigo).toBe("FACTURA_NO_ENCONTRADA_DIAN");
  expect(ausente.datos.estado).toBe("en_revision");
  expect((await factura("d", "300")).alertas[0].codigo).toBe(
    "VERIFICACION_NO_DISPONIBLE",
  );
  expect(llamadas).toHaveLength(5);
  expect(JSON.stringify(await listarFacturas(ws))).not.toContain(privado);
  expect((await conLectura((tx) => verificarEspina(tx, ws))).integra).toBe(
    true,
  );
});

test("montos mayores que un Number seguro conservan cada peso", async () => {
  const cufe = "a".repeat(96);
  const { puerto } = conTransporte(
    () =>
      new Response(
        `{"data":{"found":true,"cufe":"${cufe}","issuer":{"nit":"${nit}"},"total":9007199254740993}}`,
      ),
  );
  expect(
    (
      await puerto.consultar({
        fuente: "dian",
        nit: empresa.nit,
        cufe,
        personaJuridica: true,
      })
    ).datos.totalCop,
  ).toBe("9007199254740993");
  expect(alertaCapacidadFinanciera(1n, "0", null)?.mensaje).toContain(
    "base cero",
  );
  expect(alertaCapacidadFinanciera(10n, "10", "20")).toBeNull();
});

test("la lista restrictiva simulada bloquea también con Croma antes de gastar crédito", async () => {
  const ws = await base.crearWorkspace();
  const { puerto, llamadas } = conTransporte(() => respuesta(rues));
  const alta = await accion(
    ws,
    "proveedor.inscribir",
    { ...empresa, nit: "999999999999999-2" },
    puerto,
  );
  expect(alta.decision).toBe("bloqueado");
  expect(alta.alertas[0].codigo).toBe("PROVEEDOR_LISTA_RESTRICTIVA");
  expect(alta.alertas[0].mensaje).toContain("SIMULADO");
  expect(alta.datos).toMatchObject({
    enListaRestrictiva: true,
    listaRestrictivaSimulada: true,
  });
  expect(llamadas).toHaveLength(0);
  expect(await listarProveedores(ws)).toEqual([]);
  await accion(ws, "proveedor.inscribir", empresa, puerto);
  expect((await listarProveedores(ws))[0]).toMatchObject({
    enListaRestrictiva: false,
    verificacion: { listaRestrictivaSimulada: true, simulada: false },
  });
});

test("la selección con clave respeta simulación explícita, CI y pruebas", () => {
  // Proceso aislado: solo lee el modo seleccionado, sin invocar el transporte.
  const modo = (variables: Record<string, string>) => {
    const proceso = Bun.spawnSync(
      [
        process.execPath,
        "-e",
        'import {seleccionarVerificador,simulado} from "../index.ts"; const p=seleccionarVerificador();console.log(p===simulado?"simulado":p.origen);',
      ],
      {
        cwd: import.meta.dir,
        env: {
          PATH: process.env.PATH,
          NODE_ENV: "production",
          CI: "",
          CONTROL_VIVO_SCHEMA: "public",
          CROMA_API_KEY: "fixture",
          CONTROL_VIVO_VERIFICADOR: "",
          ...variables,
        },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    expect(proceso.exitCode).toBe(0);
    return proceso.stdout.toString().trim();
  };
  expect(modo({})).toBe("croma");
  expect(modo({ CONTROL_VIVO_VERIFICADOR: "simulado" })).toBe("simulado");
  expect(modo({ CI: "true" })).toBe("simulado");
  expect(modo({ NODE_ENV: "test" })).toBe("simulado");
  expect(modo({ CROMA_API_KEY: "" })).toBe("simulado");
});

test("el POST recibe la señal de ocho segundos y su aborto queda en revisión", async () => {
  const control = new AbortController();
  const timeout = spyOn(AbortSignal, "timeout").mockReturnValue(control.signal);
  let recibida: AbortSignal | null | undefined;
  try {
    const puerto = crearCroma("fixture", async (_url, init) => {
      recibida = init.signal;
      control.abort();
      init.signal?.throwIfAborted();
      return respuesta(rues);
    });
    const recibo = await puerto.consultar({
      fuente: "rues",
      nit: empresa.nit,
      personaJuridica: true,
    });
    expect(timeout).toHaveBeenCalledWith(8000);
    expect(recibida).toBe(control.signal);
    expect(recibo).toMatchObject({
      estado: "no_disponible",
      datos: { motivo: "TIEMPO_AGOTADO" },
      hash: null,
    });
  } finally {
    timeout.mockRestore();
  }
});

test("un fallo queda en la espina y el siguiente intento consulta; el éxito posterior usa caché", async () => {
  const ws = await base.crearWorkspace();
  let primera = true;
  const { puerto, llamadas } = conTransporte(() => {
    if (primera) {
      primera = false;
      return new Response(null, { status: 503 });
    }
    return respuesta(rues);
  });
  const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
  expect(alta.datos.comprobante).toMatchObject({
    estado: "no_disponible",
    datos: { motivo: "HTTP_5XX" },
  });
  const revisar = () =>
    accion(
      ws,
      "proveedor.verificar",
      { proveedorId: alta.datos.proveedorId, fuente: "rues" },
      puerto,
    );
  expect((await revisar()).datos.comprobante).toMatchObject({
    estado: "encontrado",
    cache: false,
  });
  expect((await revisar()).datos.comprobante).toMatchObject({
    estado: "encontrado",
    cache: true,
  });
  expect((await listarProveedores(ws))[0].verificacion).not.toHaveProperty(
    "motivo",
  );
  expect(llamadas).toHaveLength(2);
  const { rows } = await conLectura((tx) =>
    tx.query(
      "select estado from verificaciones_externas where workspace_id=$1 order by id",
      [ws],
    ),
  );
  expect(rows.map((r) => r.estado)).toEqual(["no_disponible", "encontrado"]);
});

test("una reserva fallida deja CUOTA_NO_DISPONIBLE en la espina antes de usar la red", async () => {
  const ws = await base.crearWorkspace();
  const { puerto, llamadas } = conTransporte(() => respuesta(rues));
  await conTransaccion(async (tx) => {
    await tx.query("alter table cupos_croma rename to cupos_en_mantenimiento");
    return { confirmar: true, valor: null };
  });
  try {
    const alta = await accion(ws, "proveedor.inscribir", empresa, puerto);
    expect(alta.decision).toBe("revision");
    expect(alta.datos.comprobante).toMatchObject({
      datos: { motivo: "CUOTA_NO_DISPONIBLE" },
      hash: null,
    });
    const {
      rows: [evento],
    } = await conLectura((tx) =>
      tx.query("select resultado from spine_events where id=$1", [
        alta.eventoId,
      ]),
    );
    expect(evento.resultado.datos.comprobante.datos).toEqual({
      motivo: "CUOTA_NO_DISPONIBLE",
    });
    expect(llamadas).toHaveLength(0);
  } finally {
    await conTransaccion(async (tx) => {
      await tx.query(
        "alter table cupos_en_mantenimiento rename to cupos_croma",
      );
      return { confirmar: true, valor: null };
    });
  }
});

test("el crédito número 100 es único entre espacios y el cupo vuelve a las 24 h", async () => {
  await conTransaccion(async (tx) => {
    await tx.query(
      "update cupos_croma set usado_en=now() where fuente='dian' and numero<100",
    );
    return { confirmar: true, valor: null };
  });
  const { puerto, llamadas } = conTransporte((_ruta, body) =>
    respuesta({ found: false, cufe: body.cufe }),
  );
  const consultar = () =>
    puerto.consultar({
      fuente: "dian",
      nit: empresa.nit,
      cufe: "a".repeat(96),
      personaJuridica: true,
    });
  const dos = await Promise.all([consultar(), consultar()]);
  expect(dos.map((r) => r.estado).sort()).toEqual([
    "no_disponible",
    "no_encontrado",
  ]);
  expect(llamadas).toHaveLength(1);
  await conTransaccion(async (tx) => {
    await tx.query(
      "update cupos_croma set usado_en=now()-interval '24 hours' where fuente='dian' and numero=1",
    );
    return { confirmar: true, valor: null };
  });
  expect((await consultar()).estado).toBe("no_encontrado");
  expect(llamadas).toHaveLength(2);
});

test("verificación del agente usa el NIT del espacio, filtra, reutiliza y encadena", async () => {
  const ws = await base.crearWorkspace();
  const otra = await base.crearWorkspace();
  const { puerto, llamadas } = conTransporte(() => respuesta(rues));
  const alta = await ejecutar({
    workspaceId: ws,
    usuario: { id: "reproduccion-coordinador", rol: "coordinador" },
    actionId: "proveedor.inscribir",
    payload: { ...empresa, tipoPersona: undefined },
    mode: "commit",
    idempotencyKey: `reproduccion:v1:proveedor:${empresa.nit}`,
  });
  const proveedorId = String(alta.datos.proveedorId);
  const ronda = () => conLectura((tx) => leerRondaAgente(tx, ws));
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into alertas(workspace_id,nivel,codigo,mensaje,datos)
       values ($1,'bloqueo','CUPO_EXCEDIDO','Cupo insuficiente',$2)`,
      [ws, { proveedorId }],
    );
    return { confirmar: true, valor: null };
  });
  expect((await ronda()).candidatos.map((c) => c.proveedorId)).toEqual([
    proveedorId,
  ]);
  const verificar = (id: string, mode: Modo = "commit") =>
    accion(
      id,
      "agente.verificar",
      { proveedorId, fuente: "rues" },
      puerto,
      mode,
      "service_agent",
    );
  expect((await verificar(otra)).ok).toBe(false);
  expect((await verificar(ws, "simulate")).eventoId).toBeNull();
  expect(llamadas).toHaveLength(0);
  for (const cache of [false, true]) {
    const r = await verificar(ws);
    expect(r.eventoId).toBeTruthy();
    expect(r.datos.comprobante).toMatchObject({
      cache,
      matriculaActiva: true,
      origen: "croma",
    });
    for (const valor of [privado, nit, rues.entity.name, "related_parties"])
      expect(JSON.stringify(r)).not.toContain(valor);
  }
  expect(llamadas).toHaveLength(1);
  expect(llamadas[0].cuerpo).toEqual({ document_number: nit });
  expect((await ronda()).candidatos).toEqual([]);
  const recibos = await conLectura((tx) =>
    leerVerificacionesAgente(tx, ws, proveedorId),
  );
  expect(recibos?.verificaciones).toHaveLength(1);
  expect(JSON.stringify(recibos)).not.toContain(nit);
  expect(
    await conLectura((tx) => leerVerificacionesAgente(tx, otra, proveedorId)),
  ).toBeNull();
  await conTransaccion(async (tx) => {
    await tx.query(
      "update verificaciones_externas set solicitado_en=now()-interval '24 hours' where workspace_id=$1",
      [ws],
    );
    return { confirmar: true, valor: null };
  });
  expect((await ronda()).candidatos.map((c) => c.proveedorId)).toEqual([
    proveedorId,
  ]);
  expect(await conLectura((tx) => verificarEspina(tx, ws))).toMatchObject({
    integra: true,
    eventos: 3,
  });
});
