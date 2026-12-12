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
  });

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
      facturadoCop: "10000000",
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
      asignadoCop: a,
      facturadoCop: f,
      recibidoCop: r,
      pagadoCop: p,
    });
    expect(nivelDe([])).toBe("comprometido");
    expect(nivelDe([m("10", "10", "10", "0"), m("5", "5", "4", "0")])).toBe(
      "en_ejecucion",
    );
    expect(nivelDe([m("10", "10", "10", "0"), m("5", "5", "5", "5")])).toBe(
      "entregado_y_verificado",
    );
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
});
