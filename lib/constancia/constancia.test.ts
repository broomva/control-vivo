import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { conTransaccion, ejecutar, leerConstancia } from "@control-vivo/kernel";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Documento } from "@/components/constancia/documento";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import {
  agrupar,
  type ConstanciaPublica,
  codigoVerificacion,
  esPersonaJuridica,
  estadoDe,
  etiquetasDeVerificacion,
  leerAportantes,
  leerConstanciaPublica,
  municipioPublico,
  nivelDe,
  verificarConstancia,
} from ".";

/** El HTML que ve el público, renderizado con el mismo componente de la página. */
function html(constancia: ConstanciaPublica) {
  return renderToStaticMarkup(
    createElement(Documento, { constancia, urlVerificacion: null }),
  );
}

async function sql(texto: string, valores: unknown[]) {
  await conTransaccion(async (tx) => {
    await tx.query(texto, valores);
    return { confirmar: true, valor: undefined };
  });
}

/** Texto centinela: si aparece en el HTML público, un texto libre se filtró. */
const CENTINELA = "Zq7Centinela";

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
  // Tercer espacio: validez (retiro en mayúsculas, saldo cambiado, entrega sin aporte).
  let ws3: string;
  let entrego: string;
  const fotos3: Record<string, ConstanciaPublica> = {};
  // Cuarto espacio: un centinela en cada campo de texto libre.
  let ws4: string;
  let libre: string;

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

    // --- Tercer espacio: la validez es función del contenido.
    ws3 = await base.crearWorkspace("Emergencia de prueba de validez");
    const agua3 = await accion(ws3, "rubro.crear", "coordinador", {
      codigo: "AGUA",
      nombre: "Agua y saneamiento",
      frente: "Vida",
      urgencia: 1,
      pisoBps: 0,
    });
    await accion(ws3, "topes.definir", "coordinador", {
      reparto: [{ rubroId: agua3.rubroId, bps: 10000 }],
      motivo: "Reparto de prueba",
    });
    entrego = (
      await accion(ws3, "actor.registrar", "coordinador", {
        nombre: "Fundación Que Entregó de Prueba",
        tipo: "privado",
        nit: nit("901999006"),
      })
    ).actorId;
    const principal = await accion(
      ws3,
      "presupuesto.comprometer",
      "coordinador",
      {
        actorId: entrego,
        montoCop: "50000000",
        soporte: "Convenio de prueba 06",
      },
    );
    const menor = await accion(ws3, "presupuesto.comprometer", "coordinador", {
      actorId: entrego,
      montoCop: "1000000",
      soporte: "Carta de prueba 06",
    });
    const proveedor3 = (
      await accion(ws3, "proveedor.inscribir", "ordenador", {
        nit: nit("901999106"),
        razonSocial: "Proveedor 106 de Prueba S.A.S.",
        fechaConstitucion: "2012-01-01",
        actividadCiiu: "3600",
        representanteLegal: "Representante de Prueba",
        beneficiariosFinales: ["Beneficiario de Prueba"],
        contratosPrevios: 4,
      })
    ).proveedorId;
    const asignacion3 = (
      await accion(ws3, "asignacion.crear", "ordenador", {
        rubroId: agua3.rubroId,
        actorId: entrego,
        proveedorId: proveedor3,
        concepto: "Carrotanques de prueba",
        municipio: "medellin",
        montoCop: "10000000",
        cantidad: "10",
        unidad: "viaje",
        precioUnitarioCop: "1000000",
      })
    ).asignacionId;
    await accion(ws3, "asignacion.aprobar", "aprobador", {
      asignacionId: asignacion3,
    });
    await accion(ws3, "factura.registrar", "ordenador", {
      asignacionId: asignacion3,
      nitEmisor: nit("901999106"),
      numero: "PV-1",
      cufe: createHash("sha384").update("prueba-validez").digest("hex"),
      montoCop: "10000000",
      fecha: "2026-12-12",
    });
    await accion(ws3, "recibido.registrar", "receptor", {
      asignacionId: asignacion3,
      cantidadEsperada: "10",
      cantidadRecibida: "10",
      receptor: RECEPTOR,
      canal: "web",
      evidencia: { acta: "Acta de prueba" },
    });
    fotos3.entregada = await publica(ws3, entrego);
    // Un saldo cambia sin evento nuevo: el código cambia igual.
    await sql(
      "update compromisos_presupuesto set monto_cop = monto_cop + 1 where id = $1",
      [principal.compromisoId],
    );
    fotos3.saldoCambiado = await publica(ws3, entrego);
    await sql(
      "update compromisos_presupuesto set monto_cop = monto_cop - 1 where id = $1",
      [principal.compromisoId],
    );
    fotos3.saldoRestaurado = await publica(ws3, entrego);
    // Un UUID válido en mayúsculas: el retiro se enlaza igual.
    await accion(ws3, "presupuesto.retirar", "coordinador", {
      compromisoId: menor.compromisoId.toUpperCase(),
      motivo: "Retiro de prueba en mayúsculas",
    });
    fotos3.retiroMayusculas = await publica(ws3, entrego.toUpperCase());
    // Retira el único compromiso que queda, con la entrega ya verificada.
    await accion(ws3, "presupuesto.retirar", "coordinador", {
      compromisoId: principal.compromisoId,
      motivo: "Retiro de prueba total",
    });
    fotos3.sinAporte = await publica(ws3, entrego);

    // --- Cuarto espacio: un centinela en cada campo de texto libre.
    const S = (campo: string) => `${CENTINELA}-${campo}`;
    ws4 = await base.crearWorkspace("Emergencia de prueba de texto libre");
    const rubro4 = await accion(ws4, "rubro.crear", "coordinador", {
      codigo: S("codigo"),
      nombre: S("nombre-rubro"),
      frente: S("frente"),
      urgencia: 1,
      pisoBps: 0,
    });
    await accion(ws4, "topes.definir", "coordinador", {
      reparto: [{ rubroId: rubro4.rubroId, bps: 10000 }],
      motivo: S("motivo-topes"),
    });
    libre = (
      await accion(ws4, "actor.registrar", "coordinador", {
        nombre: "Fundación del Texto Libre de Prueba",
        tipo: "ong",
        nit: nit("901999007"),
      })
    ).actorId;
    await accion(ws4, "presupuesto.comprometer", "coordinador", {
      actorId: libre,
      montoCop: "100000000",
      soporte: S("soporte"),
    });
    const retirable = await accion(
      ws4,
      "presupuesto.comprometer",
      "coordinador",
      {
        actorId: libre,
        montoCop: "1000000",
        soporte: S("soporte-2"),
      },
    );
    await accion(ws4, "presupuesto.retirar", "coordinador", {
      compromisoId: retirable.compromisoId,
      motivo: S("motivo-retiro"),
    });
    const inscribir4 = async (numero: string) =>
      (
        await accion(ws4, "proveedor.inscribir", "ordenador", {
          nit: nit(numero),
          razonSocial: S(`razon-${numero}`),
          fechaConstitucion: "2012-01-01",
          actividadCiiu: "3600",
          representanteLegal: S("representante"),
          beneficiariosFinales: [S("beneficiario")],
          contratosPrevios: 4,
        })
      ).proveedorId;
    const uno = await inscribir4("901999107");
    const dos = await inscribir4("901999108");
    const asignar4 = async (proveedorId: string, municipio: string) =>
      (
        await accion(ws4, "asignacion.crear", "ordenador", {
          rubroId: rubro4.rubroId,
          actorId: libre,
          proveedorId,
          concepto: S("concepto"),
          municipio,
          montoCop: "10000000",
          cantidad: "10",
          unidad: S("unidad"),
          precioUnitarioCop: "1000000",
        })
      ).asignacionId;
    // Apartada en "M"; aprobadas en "M|pendiente" con dos proveedores.
    await asignar4(uno, S("municipio"));
    const q1 = await asignar4(uno, S("municipio|pendiente"));
    const q2 = await asignar4(uno, S("municipio|pendiente"));
    const r = await asignar4(dos, S("municipio|pendiente"));
    const anulada4 = await asignar4(dos, S("municipio"));
    for (const asignacionId of [q1, q2, r]) {
      await accion(ws4, "asignacion.aprobar", "aprobador", { asignacionId });
    }
    await accion(ws4, "asignacion.anular", "ordenador", {
      asignacionId: anulada4,
      motivo: S("motivo-anular"),
    });
    const facturar4 = (asignacionId: string, numero: string) =>
      accion(ws4, "factura.registrar", "ordenador", {
        asignacionId,
        nitEmisor: nit("901999107"),
        numero,
        cufe: createHash("sha384").update(numero).digest("hex"),
        montoCop: "10000000",
        fecha: "2026-12-12",
      });
    await facturar4(q1, S("factura-1"));
    // Mismo emisor y mismo valor: queda en revisión y se libera con un motivo.
    const parecida = await facturar4(q2, S("factura-2"));
    await accion(ws4, "factura.resolver", "aprobador", {
      facturaId: parecida.facturaId,
      decision: "liberar",
      motivo: S("motivo-resolver"),
    });
    await accion(ws4, "recibido.registrar", "receptor", {
      asignacionId: q1,
      cantidadEsperada: "10",
      cantidadRecibida: "10",
      receptor: S("receptor"),
      canal: "web",
      evidencia: { acta: S("evidencia") },
    });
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
    // Vocabulario fijo: nombre estatutario del rubro, municipio fuera de
    // DIVIPOLA y proveedor por ordinal; nunca el texto escrito.
    expect(fraccion).toMatchObject({
      rubro: "Agua y saneamiento",
      municipio: "Municipio no catalogado",
      proveedor: "Proveedor 1",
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
    expect(vigente).toMatch(/^CV-\d{6}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect((await verificarConstancia(ws, empresa, vigente))?.resultado).toBe(
      "vigente",
    );
    expect(
      (await verificarConstancia(ws, empresa, anterior.toLowerCase()))
        ?.resultado,
    ).toBe("desactualizada");
    expect(
      (await verificarConstancia(ws, empresa, "CV-000000-0000-0000-0000"))
        ?.resultado,
    ).toBe("desconocida");
    // Un código cuya secuencia no es un evento de este aportante no sirve aquí.
    const ajenos = (await leerConstancia(ws, persona))?.eventos ?? [];
    expect(
      (
        await verificarConstancia(
          ws,
          empresa,
          codigoVerificacion(ajenos[0]?.seq ?? "0", {}),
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
    expect([c.vigente, c.numero, c.codigo]).toEqual([false, null, null]);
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

  test("identidad: un UUID en mayúsculas enlaza el retiro y cambia el código", () => {
    const antes = fotos3.saldoRestaurado;
    const despues = fotos3.retiroMayusculas;
    // Leída con el id del actor en mayúsculas, es la misma constancia.
    expect(despues.actor.actorId).toBe(entrego);
    const retirado = despues.compromisos.find((c) => c.estado === "retirado");
    expect(retirado?.eventos.map((e) => e.actionId)).toEqual([
      "presupuesto.comprometer",
      "presupuesto.retirar",
    ]);
    expect(despues.otrosEventos.map((e) => e.actionId)).not.toContain(
      "presupuesto.retirar",
    );
    expect(despues.totales.comprometidoCop).toBe("50000000");
    expect(despues.vigente).toBe(true);
    expect(despues.codigo).not.toBe(antes.codigo);
  });

  test("validez: cualquier cambio de saldo cambia el código, aunque no haya evento nuevo", async () => {
    const { entregada, saldoCambiado, saldoRestaurado } = fotos3;
    expect(saldoCambiado.numero).toBe(entregada.numero);
    expect(saldoCambiado.codigo).not.toBe(entregada.codigo);
    // El mismo contenido da el mismo código.
    expect(saldoRestaurado.codigo).toBe(entregada.codigo);
    // Hoy no hay compromiso vigente: ningún código viejo responde vigente.
    for (const viejo of [entregada.codigo, saldoCambiado.codigo]) {
      const v = await verificarConstancia(ws3, entrego, viejo as string);
      expect(v).toMatchObject({
        resultado: "desactualizada",
        hayVigente: false,
        numeroVigente: null,
        codigoVigente: null,
      });
    }
  });

  test("validez: sin compromiso vigente, una entrega verificada no hace constancia", () => {
    const c = fotos3.sinAporte;
    expect(fotos3.entregada.nivel).toBe("entregado_y_verificado");
    expect(c.totales).toMatchObject({
      comprometidoCop: "0",
      asignadoCop: "10000000",
      recibidoCop: "10000000",
    });
    expect(c.nivel).toBe("sin_aporte_vigente");
    expect([c.vigente, c.numero, c.codigo]).toEqual([false, null, null]);
    const pagina = html(c);
    expect(pagina).toContain("Historial de aporte");
    expect(pagina).not.toContain("Constancia de aporte trazable");
    expect(pagina).not.toContain("Código de verificación");
    expect(pagina).not.toMatch(/CV-\d{6}-/);
    expect(pagina).not.toContain("Nº ");
  });

  test("ningún texto libre de las acciones llega al HTML público", async () => {
    const c = await publica(ws4, libre);
    const pagina = html(c);
    // La página se renderizó con su contenido, y el centinela no está en ningún lado.
    expect(pagina).toContain("Fundación del Texto Libre de Prueba");
    expect(c.fracciones.length).toBeGreaterThan(0);
    expect(c.compromisos).toHaveLength(2);
    expect(pagina.toLowerCase()).not.toContain(CENTINELA.toLowerCase());
    expect(JSON.stringify(c).toLowerCase()).not.toContain(
      CENTINELA.toLowerCase(),
    );
    // Y sí estuvo en la base: el centinela entró por cada campo.
    const lectura = await leerConstancia(ws4, libre);
    expect(JSON.stringify(lectura)).toContain(CENTINELA);
    // El soporte se publica como referencia, distinta por compromiso.
    expect(c.compromisos.map((k) => k.soporteRef)).toEqual([
      expect.stringMatching(/^SOP-[0-9A-F]{10}$/),
      expect.stringMatching(/^SOP-[0-9A-F]{10}$/),
    ]);
    expect(new Set(c.compromisos.map((k) => k.soporteRef)).size).toBe(2);
    expect(pagina).toContain(c.compromisos[0].soporteRef);
  });

  test("las fracciones se agrupan por clave estructurada, con el proveedor en la clave", async () => {
    const c = await publica(ws4, libre);
    // Apartada en "M"; aprobadas en "M|pendiente": proveedor 1 (dos) y proveedor 2.
    const filas = c.fracciones.map((f) => [
      f.proveedor,
      f.pendiente,
      f.asignadoCop,
    ]);
    expect(filas).toEqual([
      ["Proveedor 1", true, "10000000"],
      ["Proveedor 1", false, "20000000"],
      ["Proveedor 2", false, "10000000"],
    ]);
    expect(c.fracciones.map((f) => f.rubro)).toEqual([
      "Rubro definido por la coordinación 1",
      "Rubro definido por la coordinación 1",
      "Rubro definido por la coordinación 1",
    ]);
    // La agrupación nunca concatena: tuplas distintas, grupos distintos.
    expect(
      agrupar(
        [
          ["r", "M|pendiente", "p", false],
          ["r", "M", "p", true],
          ["r|M", "pendiente", "p", false],
          ["r", "M|pendiente", "p", false],
        ] as const,
        (fila) => fila,
      ).map((g) => g.length),
    ).toEqual([2, 1, 1]);
    expect(municipioPublico("medellin")).toBe("MEDELLÍN, ANTIOQUIA");
    expect(municipioPublico("Municipio|pendiente")).toBe(
      "Municipio no catalogado",
    );
    expect(fotos3.entregada.fracciones[0].municipio).toBe(
      "MEDELLÍN, ANTIOQUIA",
    );
  });

  test("el rótulo de verificación sigue el origen registrado de cada una", async () => {
    expect(etiquetasDeVerificacion([])).toEqual([
      "Sin verificaciones externas registradas",
    ]);
    expect(
      etiquetasDeVerificacion([
        { fuente: "rues", origen: "simulado", cantidad: 2 },
        { fuente: "dian", origen: "croma", cantidad: 1 },
      ]),
    ).toEqual(["RUES: verificación simulada", "DIAN: verificación en línea"]);
    // Una verificación en línea registrada para su proveedor cambia el rótulo.
    const antes = await publica(ws3, entrego);
    await sql(
      `insert into verificaciones_externas
         (workspace_id, nit, fuente, solicitado_en, origen, estado, datos)
       values ($1, $2, 'rues', now(), 'croma', 'encontrado', '{}')`,
      [ws3, nit("901999106")],
    );
    const despues = await publica(ws3, entrego);
    expect(despues.verificaciones).toContainEqual({
      fuente: "rues",
      origen: "croma",
      cantidad: 1,
    });
    const pagina = html(despues);
    for (const rotulo of etiquetasDeVerificacion(despues.verificaciones)) {
      expect(pagina).toContain(rotulo);
    }
    expect(pagina).toContain("RUES: verificación en línea");
    expect(etiquetasDeVerificacion(antes.verificaciones)).not.toContain(
      "RUES: verificación en línea",
    );
    expect(pagina).not.toContain("DIAN y RUES simulados");
  });

  test("el HTML muestra cada evento de compromisos, fracciones y otros", () => {
    for (const c of [fotos2[3], fotos3.retiroMayusculas, fotos3.sinAporte]) {
      const pagina = html(c);
      const grupos = {
        compromisos: c.compromisos.flatMap((k) => k.eventos),
        fracciones: c.fracciones.flatMap((f) => f.eventos),
        otros: c.otrosEventos,
      };
      expect(grupos.compromisos.length).toBeGreaterThan(0);
      for (const [grupo, eventos] of Object.entries(grupos)) {
        for (const e of eventos) {
          expect([grupo, e.seq, pagina.includes(`>#${e.seq}<`)]).toEqual([
            grupo,
            e.seq,
            true,
          ]);
        }
      }
    }
  });
});
