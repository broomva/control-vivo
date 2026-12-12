import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { ejecutar, leerConstancia } from "@control-vivo/kernel";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import {
  codigoVerificacion,
  esPersonaJuridica,
  estadoDe,
  leerAportantes,
  leerConstanciaPublica,
  nivelDe,
  verificarConstancia,
} from ".";

function nit(numero: string) {
  return `${numero}-${digitoVerificacionNit(numero)}`;
}
const NIT_EMPRESA = nit("901999001");
const NIT_PERSONA = nit("1012345678");
const NIT_PROVEEDOR = nit("901999101");
const RECEPTOR = "Receptora Ficticia de Prueba";

let contador = 0;
async function accion(
  workspaceId: string,
  actionId: string,
  rol: Rol,
  payload: unknown,
) {
  const resultado = await ejecutar({
    workspaceId,
    actionId,
    payload,
    mode: "commit",
    idempotencyKey: llaveDePrueba(`constancia-${++contador}`),
    usuario: { id: `prueba-${rol}`, rol },
  });
  expect([actionId, resultado.error, resultado.decision]).toEqual([
    actionId,
    undefined,
    resultado.decision === "revision" ? "revision" : "permitido",
  ]);
  return resultado.datos as Record<string, string>;
}

/** Todas las llaves de un objeto, a cualquier profundidad. */
function llaves(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(llaves);
  if (valor && typeof valor === "object") {
    return Object.entries(valor).flatMap(([k, v]) => [k, ...llaves(v)]);
  }
  return [];
}

describe("constancia de aporte trazable", () => {
  let base: BaseDePrueba;
  let ws: string;
  // Segundo espacio: solo lo validado cuenta.
  let ws2: string;
  let aportante: string;
  let retirado: string;
  let sinAporte: string;
  let enRevisionAsig: string;
  const fotos2: NonNullable<
    Awaited<ReturnType<typeof leerConstanciaPublica>>
  >[] = [];
  let otroWs: string;
  let empresa: string;
  let persona: string;
  let ajeno: string;
  let asignacionId: string;
  let facturaId: string;
  const niveles: string[] = [];
  const codigos: (string | null)[] = [];

  async function foto() {
    const c = await leerConstanciaPublica(ws, empresa);
    if (!c) throw new Error("sin constancia");
    niveles.push(c.nivel);
    codigos.push(c.codigo);
    return c;
  }

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    ws = await base.crearWorkspace("Emergencia de prueba de constancias");
    otroWs = await base.crearWorkspace("Otra emergencia");
    const agua = await accion(ws, "rubro.crear", "coordinador", {
      codigo: "AGUA",
      nombre: "Agua y saneamiento",
      frente: "Vida",
      urgencia: 1,
      pisoBps: 0,
    });
    const salud = await accion(ws, "rubro.crear", "coordinador", {
      codigo: "SALUD",
      nombre: "Salud",
      frente: "Vida",
      urgencia: 1,
      pisoBps: 0,
    });
    await accion(ws, "topes.definir", "coordinador", {
      reparto: [
        { rubroId: agua.rubroId, bps: 6000 },
        { rubroId: salud.rubroId, bps: 4000 },
      ],
      motivo: "Reparto de prueba",
    });
    empresa = (
      await accion(ws, "actor.registrar", "coordinador", {
        nombre: "Fundación Prueba Trazable",
        tipo: "privado",
        nit: NIT_EMPRESA,
      })
    ).actorId;
    persona = (
      await accion(ws, "actor.registrar", "coordinador", {
        nombre: "Donante Persona Natural",
        tipo: "privado",
        nit: NIT_PERSONA,
      })
    ).actorId;
    ajeno = (
      await accion(otroWs, "actor.registrar", "coordinador", {
        nombre: "Actor de Otra Emergencia",
        tipo: "publico",
        nit: nit("899999001"),
      })
    ).actorId;
    await accion(ws, "presupuesto.comprometer", "coordinador", {
      actorId: empresa,
      montoCop: "100000000",
      soporte: "Convenio de prueba 01",
    });
    await accion(ws, "presupuesto.comprometer", "coordinador", {
      actorId: persona,
      montoCop: "5000000",
      soporte: "Carta de prueba",
    });
    await foto(); // 0: comprometido

    const { proveedorId } = await accion(
      ws,
      "proveedor.inscribir",
      "ordenador",
      {
        nit: NIT_PROVEEDOR,
        razonSocial: "Proveedor de Prueba S.A.S.",
        fechaConstitucion: "2012-01-01",
        actividadCiiu: "3600",
        representanteLegal: "Representante de Prueba",
        beneficiariosFinales: ["Beneficiario de Prueba"],
        contratosPrevios: 4,
      },
    );
    asignacionId = (
      await accion(ws, "asignacion.crear", "ordenador", {
        rubroId: agua.rubroId,
        actorId: empresa,
        proveedorId,
        concepto: "Carrotanques de prueba",
        municipio: "Municipio de Prueba",
        montoCop: "10000000",
        cantidad: "10",
        unidad: "viaje",
        precioUnitarioCop: "1000000",
      })
    ).asignacionId;
    await accion(ws, "asignacion.aprobar", "aprobador", { asignacionId });
    facturaId = (
      await accion(ws, "factura.registrar", "ordenador", {
        asignacionId,
        nitEmisor: NIT_PROVEEDOR,
        numero: "PR-1",
        cufe: createHash("sha384").update("prueba-constancia").digest("hex"),
        montoCop: "10000000",
        fecha: "2026-12-12",
      })
    ).facturaId;
    const recibir = (cantidad: string) =>
      accion(ws, "recibido.registrar", "receptor", {
        asignacionId,
        cantidadEsperada: "10",
        cantidadRecibida: cantidad,
        receptor: RECEPTOR,
        canal: "web",
        evidencia: { acta: "Acta de prueba" },
      });
    await recibir("5");
    await foto(); // 1: en ejecución, mitad recibida
    await recibir("5");
    await foto(); // 2: entregado y verificado, sin pagar
    await accion(ws, "pago.girar", "aprobador", { facturaId });
    await foto(); // 3: entregado y verificado, pagado

    // --- Segundo espacio: revisión, aprobación pendiente, anulación, retiro.
    ws2 = await base.crearWorkspace("Emergencia de prueba de lo validado");
    const agua2 = await accion(ws2, "rubro.crear", "coordinador", {
      codigo: "AGUA",
      nombre: "Agua y saneamiento",
      frente: "Vida",
      urgencia: 1,
      pisoBps: 0,
    });
    const salud2 = await accion(ws2, "rubro.crear", "coordinador", {
      codigo: "SALUD",
      nombre: "Salud",
      frente: "Vida",
      urgencia: 1,
      pisoBps: 0,
    });
    await accion(ws2, "topes.definir", "coordinador", {
      reparto: [
        { rubroId: agua2.rubroId, bps: 6000 },
        { rubroId: salud2.rubroId, bps: 4000 },
      ],
      motivo: "Reparto de prueba",
    });
    const registrar = async (nombre: string, numero: string) =>
      (
        await accion(ws2, "actor.registrar", "coordinador", {
          nombre,
          tipo: "privado",
          nit: nit(numero),
        })
      ).actorId;
    aportante = await registrar("Fundación Validada de Prueba", "901999002");
    retirado = await registrar("Fundación Que Retiró de Prueba", "901999003");
    sinAporte = await registrar("Fundación Sin Aporte de Prueba", "901999004");
    await accion(ws2, "presupuesto.comprometer", "coordinador", {
      actorId: aportante,
      montoCop: "100000000",
      soporte: "Convenio de prueba 02",
    });
    const { compromisoId } = await accion(
      ws2,
      "presupuesto.comprometer",
      "coordinador",
      {
        actorId: retirado,
        montoCop: "20000000",
        soporte: "Carta de prueba 03",
      },
    );
    await accion(ws2, "presupuesto.retirar", "coordinador", {
      compromisoId,
      motivo: "Retiro de prueba",
    });
    const inscribir = async (numero: string, ciiu: string) =>
      (
        await accion(ws2, "proveedor.inscribir", "ordenador", {
          nit: nit(numero),
          razonSocial: `Proveedor ${numero} de Prueba S.A.S.`,
          fechaConstitucion: "2012-01-01",
          actividadCiiu: ciiu,
          representanteLegal: "Representante de Prueba",
          beneficiariosFinales: ["Beneficiario de Prueba"],
          contratosPrevios: 4,
        })
      ).proveedorId;
    const papeleria = await inscribir("901999102", "4761");
    const aguas = await inscribir("901999103", "3600");

    // Botiquines a una papelería: la asignación queda apartada, en revisión.
    enRevisionAsig = (
      await accion(ws2, "asignacion.crear", "ordenador", {
        rubroId: salud2.rubroId,
        actorId: aportante,
        proveedorId: papeleria,
        concepto: "Botiquines de prueba",
        municipio: "Municipio Validado",
        montoCop: "10000000",
        cantidad: "10",
        unidad: "botiquín",
        precioUnitarioCop: "1000000",
      })
    ).asignacionId;
    fotos2.push(await publica(ws2, aportante)); // 0: apartada
    await accion(ws2, "asignacion.aprobar", "aprobador", {
      asignacionId: enRevisionAsig,
    });
    const factura = await accion(ws2, "factura.registrar", "ordenador", {
      asignacionId: enRevisionAsig,
      nitEmisor: nit("901999102"),
      numero: "PB-1",
      cufe: createHash("sha384").update("prueba-revision").digest("hex"),
      montoCop: "10000000",
      fecha: "2026-12-12",
    });
    await accion(ws2, "recibido.registrar", "receptor", {
      asignacionId: enRevisionAsig,
      cantidadEsperada: "10",
      cantidadRecibida: "10",
      receptor: RECEPTOR,
      canal: "web",
      evidencia: { acta: "Acta de prueba" },
    });
    fotos2.push(await publica(ws2, aportante)); // 1: factura en revisión
    await accion(ws2, "factura.resolver", "aprobador", {
      facturaId: factura.facturaId,
      decision: "liberar",
      motivo: "Soportes revisados (prueba)",
    });
    fotos2.push(await publica(ws2, aportante)); // 2: factura liberada
    const { asignacionId: anulada } = await accion(
      ws2,
      "asignacion.crear",
      "ordenador",
      {
        rubroId: agua2.rubroId,
        actorId: aportante,
        proveedorId: aguas,
        concepto: "Carrotanques que se anulan",
        municipio: "Municipio Validado",
        montoCop: "5000000",
        cantidad: "5",
        unidad: "viaje",
        precioUnitarioCop: "1000000",
      },
    );
    await accion(ws2, "asignacion.anular", "ordenador", {
      asignacionId: anulada,
      motivo: "Ya no se necesita (prueba)",
    });
    fotos2.push(await publica(ws2, aportante)); // 3: con una anulada
  });

  async function publica(espacio: string, actorId: string) {
    const c = await leerConstanciaPublica(espacio, actorId);
    if (!c) throw new Error("sin constancia");
    return c;
  }

  afterAll(async () => {
    await base.cerrar();
  });

  test("los totales cuadran donde el kernel lo garantiza y lo no trazado es la diferencia", async () => {
    const lectura = await leerConstancia(ws, empresa);
    const t = lectura?.totales;
    expect(t).toEqual({
      comprometidoCop: "100000000",
      retiradoCop: "0",
      asignadoCop: "10000000",
      pendienteAprobacionCop: "0",
      facturadoCop: "10000000",
      enRevisionCop: "0",
      recibidoCop: "10000000",
      pagadoCop: "10000000",
      sinAsignarCop: "90000000",
      asignadoSobreLoComprometidoCop: "0",
    });
    const n = (v?: string) => BigInt(v ?? "0");
    expect(n(t?.comprometidoCop)).toBeGreaterThanOrEqual(n(t?.asignadoCop));
    expect(n(t?.asignadoCop)).toBeGreaterThanOrEqual(n(t?.facturadoCop));
    expect(n(t?.facturadoCop)).toBeGreaterThanOrEqual(n(t?.pagadoCop));
    expect(n(t?.sinAsignarCop)).toBe(n(t?.comprometidoCop) - n(t?.asignadoCop));
  });

  test("cada paso del dinero trae sus eventos de la espina", async () => {
    const c = await leerConstanciaPublica(ws, empresa);
    expect(c?.fracciones).toHaveLength(1);
    const fraccion = c?.fracciones[0];
    expect(fraccion).toMatchObject({
      rubroCodigo: "AGUA",
      municipio: "Municipio de Prueba",
      estado: "pagado",
    });
    expect(fraccion?.eventos.map((e) => e.actionId)).toEqual([
      "asignacion.crear",
      "asignacion.aprobar",
      "factura.registrar",
      "recibido.registrar",
      "recibido.registrar",
      "pago.girar",
    ]);
    expect(c?.compromisos[0].eventos.map((e) => e.actionId)).toEqual([
      "presupuesto.comprometer",
    ]);
    expect(c?.otrosEventos.map((e) => e.actionId)).toEqual(["actor.registrar"]);
    for (const e of fraccion?.eventos ?? []) {
      expect(e.hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  test("el nivel se calcula para cada uno de los tres estados", () => {
    expect(niveles).toEqual([
      "comprometido",
      "en_ejecucion",
      "entregado_y_verificado",
      "entregado_y_verificado",
    ]);
    const m = (a: string, f: string, r: string, p: string) => ({
      estado: "contratada" as const,
      asignadoCop: a,
      facturadoCop: f,
      recibidoCop: r,
      pagadoCop: p,
    });
    expect(nivelDe([], "1")).toBe("comprometido");
    expect(nivelDe([], "0")).toBe("sin_aporte_vigente");
    expect(
      nivelDe([m("10", "10", "10", "0"), m("5", "5", "4", "0")], "15"),
    ).toBe("en_ejecucion");
    expect(
      nivelDe([m("10", "10", "10", "0"), m("5", "5", "5", "5")], "15"),
    ).toBe("entregado_y_verificado");
    // Una apartada no cuenta, ni para subir ni para bajar el nivel.
    expect(
      nivelDe(
        [
          m("10", "10", "10", "0"),
          { ...m("5", "0", "0", "0"), estado: "apartada" },
        ],
        "15",
      ),
    ).toBe("entregado_y_verificado");
    expect(estadoDe(m("10", "0", "0", "0"))).toBe("asignado");
    expect(estadoDe(m("10", "10", "5", "0"))).toBe("facturado");
    expect(estadoDe(m("10", "10", "10", "5"))).toBe("recibido_y_verificado");
    expect(estadoDe(m("10", "10", "10", "10"))).toBe("pagado");
  });

  test("el código cambia con cada evento nuevo y el viejo responde desactualizada", async () => {
    expect(new Set(codigos).size).toBe(codigos.length);
    const anterior = codigos[2] as string;
    const vigente = codigos[3] as string;
    expect(vigente).toMatch(/^CV-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect((await verificarConstancia(ws, empresa, vigente))?.resultado).toBe(
      "vigente",
    );
    expect(
      (await verificarConstancia(ws, empresa, anterior.toLowerCase()))
        ?.resultado,
    ).toBe("desactualizada");
    expect(
      (await verificarConstancia(ws, empresa, "CV-0000-0000-0000"))?.resultado,
    ).toBe("desconocida");
    // El código de otro actor con el mismo evento no sirve aquí.
    expect(
      (
        await verificarConstancia(
          ws,
          empresa,
          codigoVerificacion(persona, "0".repeat(64)),
        )
      )?.resultado,
    ).toBe("desconocida");
  });

  test("lo público no lleva datos personales", async () => {
    const c = await leerConstanciaPublica(ws, empresa);
    const prohibidas = [
      "nit",
      "nitEmisor",
      "usuarioId",
      "usuario_id",
      "rol",
      "receptor",
      "solicitadaPor",
      "aprobadaPor",
      "representanteLegal",
      "beneficiariosFinales",
      "evidencia",
      "payload",
      "email",
    ];
    expect(llaves(c).filter((k) => prohibidas.includes(k))).toEqual([]);
    const texto = JSON.stringify(c);
    for (const dato of [
      NIT_EMPRESA,
      NIT_PROVEEDOR,
      RECEPTOR,
      "Representante de Prueba",
      "Beneficiario de Prueba",
      "prueba-ordenador",
      "prueba-aprobador",
      "prueba-receptor",
    ]) {
      expect([dato, texto.includes(dato)]).toEqual([dato, false]);
    }
    const aportantes = await leerAportantes(ws);
    expect(aportantes).toEqual([
      {
        actorId: empresa,
        nombre: "Fundación Prueba Trazable",
        tipo: "privado",
        comprometidoCop: "100000000",
      },
    ]);
  });

  test("solo personas jurídicas: la constancia de una persona natural no se publica", async () => {
    expect(esPersonaJuridica(NIT_EMPRESA)).toBe(true);
    expect(esPersonaJuridica(NIT_PERSONA)).toBe(false);
    expect(await leerConstanciaPublica(ws, persona)).toBeNull();
    expect(await verificarConstancia(ws, persona, "x")).toBeNull();
  });

  test("actor desconocido o de otro espacio: no se lee (404)", async () => {
    expect(await leerConstanciaPublica(ws, randomUUID())).toBeNull();
    expect(await leerConstanciaPublica(ws, "no-es-un-id")).toBeNull();
    expect(await leerConstancia(ws, ajeno)).toBeUndefined();
    expect(await leerConstanciaPublica(ws, ajeno)).toBeNull();
    expect(await verificarConstancia(ws, ajeno, "x")).toBeNull();
  });

  test("una asignación apartada es pendiente de aprobación y no cuenta como asignado", () => {
    const c = fotos2[0];
    expect(c.totales).toMatchObject({
      asignadoCop: "0",
      pendienteAprobacionCop: "10000000",
      sinAsignarCop: "90000000",
    });
    expect(c.fracciones).toEqual([
      expect.objectContaining({
        pendiente: true,
        estado: "pendiente_aprobacion",
        asignadoCop: "10000000",
      }),
    ]);
    expect(c.nivel).toBe("comprometido");
  });

  test("una factura en revisión no cuenta como facturado ni avanza el nivel; liberada, sí", () => {
    const [, enRevision, liberada] = fotos2;
    expect(enRevision.totales).toMatchObject({
      asignadoCop: "10000000",
      pendienteAprobacionCop: "0",
      facturadoCop: "0",
      enRevisionCop: "10000000",
      recibidoCop: "10000000",
    });
    expect(enRevision.fracciones).toEqual([
      expect.objectContaining({
        pendiente: false,
        estado: "asignado",
        facturadoCop: "0",
        enRevisionCop: "10000000",
      }),
    ]);
    expect(enRevision.nivel).toBe("en_ejecucion");

    expect(liberada.totales).toMatchObject({
      facturadoCop: "10000000",
      enRevisionCop: "0",
    });
    expect(liberada.fracciones[0].estado).toBe("recibido_y_verificado");
    expect(liberada.nivel).toBe("entregado_y_verificado");
  });

  test("una asignación anulada no suma, pero sus eventos se ven y dan el número", async () => {
    const [, , antes, despues] = fotos2;
    expect(despues.totales).toEqual(antes.totales);
    expect(despues.fracciones.map((f) => f.clave)).toEqual(
      antes.fracciones.map((f) => f.clave),
    );
    const otros = despues.otrosEventos.map((e) => e.actionId);
    expect(otros).toContain("asignacion.crear");
    expect(otros).toContain("asignacion.anular");
    expect(despues.numero).toBe(
      `CA-${despues.otrosEventos.at(-1)?.seq.padStart(6, "0")}`,
    );
    // Todo evento de la lectura aparece en el documento, una sola vez.
    const lectura = await leerConstancia(ws2, aportante);
    const vistos = [
      ...despues.compromisos.flatMap((c) => c.eventos),
      ...despues.fracciones.flatMap((f) => f.eventos),
      ...despues.otrosEventos,
    ].map((e) => e.seq);
    expect(vistos.sort()).toEqual(
      (lectura?.eventos ?? []).map((e) => e.seq).sort(),
    );
  });

  test("un compromiso retirado sin asignaciones: sin aporte vigente, y sin compromiso: 404", async () => {
    const c = await publica(ws2, retirado);
    expect(c.nivel).toBe("sin_aporte_vigente");
    expect(c.totales).toMatchObject({
      comprometidoCop: "0",
      retiradoCop: "20000000",
    });
    expect(c.compromisos.map((k) => k.estado)).toEqual(["retirado"]);
    expect(c.compromisos[0].eventos.map((e) => e.actionId)).toEqual([
      "presupuesto.comprometer",
      "presupuesto.retirar",
    ]);
    expect(await leerConstanciaPublica(ws2, sinAporte)).toBeNull();
    expect(await verificarConstancia(ws2, sinAporte, "x")).toBeNull();
    const aportantes = await leerAportantes(ws2);
    expect(aportantes.map((a) => [a.nombre, a.comprometidoCop]).sort()).toEqual(
      [
        ["Fundación Validada de Prueba", "100000000"],
        ["Fundación Que Retiró de Prueba", "0"],
      ].sort(),
    );
  });
});
