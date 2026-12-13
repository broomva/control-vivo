/**
 * La métrica del reto sobre un espacio construido solo con acciones, donde
 * cada causa tiene un monto conocido y todo suma lo asignado al peso.
 *
 * Fondo: 150 M de la Gobernación + 50 M de una cooperante = 200 M; dos
 * rubros al 50 %. Compras (proveedor «Mantas» precalificado salvo P4):
 *   P1  R1  12 M  factura validada de 10 M, recibido 6 de 10, pago girado
 *                 → 6 M vinculados (y pagados: 10 M × 6/10, la regla del
 *                 giro), 4 M facturados sin recibido, 2 M sin factura.
 *   P2  R1   8 M  aprobada, sin factura                 → 8 M sin factura.
 *   P3  R1  10 M  factura parecida a la de P1: retenida  → 10 M factura en revisión.
 *   P4  R1   7 M  proveedor en revisión                 → 7 M proveedor no validado.
 *   P5  R2  90 M  facturada y recibida entera; luego la cooperante retira sus
 *                 50 M, el tope de R2 baja a 75 M y R2 queda congelado
 *                                                      → 90 M rubro congelado.
 * Asignado 127 M; vinculado 6 M (4,72 %).
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import { ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import { type CompraDeMetrica, metricaDelReto } from "./metrica";
import { leerVistaPublica, type VistaPublica } from "./vista";

let base: BaseDePrueba;
const espera = 60_000;
const nit = (numero: string) => `${numero}-${digitoVerificacionNit(numero)}`;
let ws: string;
const ids: Record<string, string> = {};

function correr(
  actionId: string,
  payload: unknown,
  rol: Rol,
  id: string = rol,
  workspaceId: string = ws,
) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

async function accion(
  actionId: string,
  payload: unknown,
  rol: Rol,
  workspaceId: string = ws,
) {
  const r = await correr(actionId, payload, rol, rol, workspaceId);
  if (r.decision === "bloqueado" || r.error) {
    throw new Error(`${actionId}: ${JSON.stringify(r.error ?? r.alertas)}`);
  }
  return r.datos as Record<string, string>;
}

async function leer(filtro = {}): Promise<VistaPublica> {
  const v = await leerVistaPublica(ws, filtro);
  if (!v) throw new Error("espacio inexistente");
  return v;
}

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  ws = await base.crearWorkspace("Fondo de la métrica");
  const actor = async (nombre: string, tipo: string, numero: string) =>
    (
      await accion(
        "actor.registrar",
        { nombre, tipo, nit: nit(numero) },
        "coordinador",
      )
    ).actorId;
  ids.gobernacion = await actor(
    "Gobernación de la Métrica",
    "publico",
    "800111222",
  );
  ids.cooperante = await actor(
    "Cooperante de la Métrica",
    "cooperante",
    "900333444",
  );
  await accion(
    "presupuesto.comprometer",
    { actorId: ids.gobernacion, montoCop: "150000000", soporte: "Soporte" },
    "coordinador",
  );
  ids.compromisoCooperante = (
    await accion(
      "presupuesto.comprometer",
      { actorId: ids.cooperante, montoCop: "50000000", soporte: "Soporte" },
      "coordinador",
    )
  ).compromisoId;
  const rubro = async (codigo: string, nombre: string) =>
    (
      await accion(
        "rubro.crear",
        { codigo, nombre, frente: "Atención", urgencia: 1, pisoBps: 0 },
        "coordinador",
      )
    ).rubroId;
  ids.r1 = await rubro("M1", "Abrigo");
  ids.r2 = await rubro("M2", "Techo");
  await accion(
    "topes.definir",
    {
      reparto: [
        { rubroId: ids.r1, bps: 5000 },
        { rubroId: ids.r2, bps: 5000 },
      ],
      motivo: "Reparto inicial",
    },
    "coordinador",
  );
  const proveedor = async (
    razonSocial: string,
    numero: string,
    previos: number,
  ) =>
    (
      await accion(
        "proveedor.inscribir",
        {
          nit: nit(numero),
          tipoPersona: "juridica",
          razonSocial,
          actividadCiiu: "4111",
          fechaConstitucion: "2015-05-02",
          representanteLegal: "Representante de prueba",
          beneficiariosFinales: ["Beneficiario de prueba"],
          contratosPrevios: previos,
        },
        "ordenador",
      )
    ).proveedorId;
  const mantas = await proveedor("Mantas de la Métrica S.A.S.", "901222333", 3);
  const nuevo = await proveedor(
    "Abrigos Nuevos de la Métrica S.A.S.",
    "901444555",
    0,
  );
  const crear = async (
    rubroId: string,
    proveedorId: string,
    montoCop: string,
  ) =>
    (
      await accion(
        "asignacion.crear",
        {
          rubroId,
          actorId: ids.gobernacion,
          proveedorId,
          concepto: "Objeto de prueba",
          municipio: "La Colina",
          montoCop,
          cantidad: "10",
          unidad: "Unidad",
        },
        "ordenador",
      )
    ).asignacionId;
  const aprobar = (asignacionId: string) =>
    accion("asignacion.aprobar", { asignacionId }, "aprobador");
  const facturar = (
    asignacionId: string,
    numero: string,
    cufe: string,
    montoCop: string,
    fecha: string,
  ) =>
    correr(
      "factura.registrar",
      {
        asignacionId,
        nitEmisor: nit("901222333"),
        numero,
        cufe: cufe.repeat(96),
        montoCop,
        fecha,
      },
      "ordenador",
    );
  const recibir = (asignacionId: string, cantidadRecibida: string) =>
    accion(
      "recibido.registrar",
      {
        asignacionId,
        cantidadEsperada: "10",
        cantidadRecibida,
        receptor: "Receptora de prueba",
        canal: "web",
        evidencia: { acta: "Acta" },
      },
      "receptor",
    );

  ids.p1 = await crear(ids.r1, mantas, "12000000");
  await aprobar(ids.p1);
  const f1 = await facturar(ids.p1, "FM-1", "a", "10000000", "2026-03-01");
  expect(f1.decision).toBe("permitido");
  await recibir(ids.p1, "6");
  const pago = await correr(
    "pago.girar",
    { facturaId: (f1.datos as { facturaId: string }).facturaId },
    "aprobador",
    "pagador",
  );
  expect(pago.decision).toBe("permitido");

  ids.p2 = await crear(ids.r1, mantas, "8000000");
  await aprobar(ids.p2);

  ids.p3 = await crear(ids.r1, mantas, "10000000");
  await aprobar(ids.p3);
  const f3 = await facturar(ids.p3, "FM-3", "b", "10000000", "2026-03-03");
  expect(f3.alertas.map((a) => a.codigo)).toEqual(["FACTURA_PARECIDA"]);

  ids.p4 = await crear(ids.r1, nuevo, "7000000");

  ids.p5 = await crear(ids.r2, mantas, "90000000");
  await aprobar(ids.p5);
  const f5 = await facturar(ids.p5, "FM-5", "c", "90000000", "2026-05-01");
  expect(f5.decision).toBe("permitido");
  await recibir(ids.p5, "10");
  // La cooperante retira su aporte: el tope de R2 baja a 75 M < 90 M.
  const retiro = await correr(
    "presupuesto.retirar",
    { compromisoId: ids.compromisoCooperante, motivo: "Retiro de prueba" },
    "coordinador",
  );
  expect(retiro.decision).not.toBe("bloqueado");
}, espera);

afterAll(async () => {
  await base.cerrar();
}, espera);

const suma = (valores: string[]) =>
  valores.reduce((s, v) => s + BigInt(v), 0n).toString();

describe("métrica del reto: proveedor validado, rubro aprobado, factura y recibido", () => {
  test("cada causa con su monto y todo suma lo asignado, al peso", async () => {
    const { metrica } = await leer();
    expect(metrica).toEqual({
      asignadoCop: "127000000",
      vinculadoCop: "6000000",
      porcentajeBps: 472,
      faltante: {
        proveedorNoValidadoCop: "7000000",
        rubroCongeladoCop: "90000000",
        sinFacturaCop: "10000000",
        compraEnRevisionCop: "0",
        facturaEnRevisionCop: "10000000",
        sinRecibidoCop: "4000000",
      },
      pagado: { totalCop: "6000000", vinculadoCop: "6000000" },
    });
    expect(
      suma([metrica.vinculadoCop, ...Object.values(metrica.faltante)]),
    ).toBe(metrica.asignadoCop);
  });

  test("entrega parcial: la proporción recibida sobre lo facturado, la del giro", async () => {
    // P1: 12 M asignados, factura de 10 M, 6 de 10 recibidos. El giro pagó
    // 10 M × 6/10 = 6 M; la métrica cuenta lo mismo, no 12 M × 6/10 = 7,2 M.
    const { metrica, compras } = await leer({ estado: "pagado" });
    expect(compras.map((c) => c.compraId)).toEqual([ids.p1]);
    expect(metrica).toEqual({
      asignadoCop: "12000000",
      vinculadoCop: "6000000",
      porcentajeBps: 5000,
      faltante: {
        proveedorNoValidadoCop: "0",
        rubroCongeladoCop: "0",
        sinFacturaCop: "2000000",
        compraEnRevisionCop: "0",
        facturaEnRevisionCop: "0",
        sinRecibidoCop: "4000000",
      },
      pagado: { totalCop: "6000000", vinculadoCop: "6000000" },
    });
  });

  test("con filtros la métrica sigue la selección y sigue cuadrando", async () => {
    const r2 = (await leer()).opciones.rubros.find(
      (r) => r.nombre === "Techo",
    )?.clave;
    const casos: [Record<string, string>, string, string][] = [
      [{ rubro: r2 ?? "" }, "90000000", "0"],
      [{ estado: "en-revision" }, "17000000", "0"],
      [{ aportante: ids.gobernacion }, "127000000", "6000000"],
    ];
    for (const [filtro, asignado, vinculado] of casos) {
      const { metrica, filtro: aplicado } = await leer(filtro);
      expect(aplicado.ignorados).toEqual([]);
      expect([filtro, metrica.asignadoCop, metrica.vinculadoCop]).toEqual([
        filtro,
        asignado,
        vinculado,
      ]);
      expect(
        suma([metrica.vinculadoCop, ...Object.values(metrica.faltante)]),
      ).toBe(metrica.asignadoCop);
    }
  });

  test("dos facturas en una compra: la regla del giro factura por factura, ni un peso más", async () => {
    // 5.000.001 y 7.000.001 con 5 de 10 recibidos: el giro paga 2.500.000 y
    // 3.500.000 (cada una hacia abajo). Sobre el total daría 6.000.001.
    const w = await base.crearWorkspace("Fondo de dos facturas");
    const actorId = (
      await accion(
        "actor.registrar",
        {
          nombre: "Gobernación de Dos Facturas",
          tipo: "publico",
          nit: nit("800222333"),
        },
        "coordinador",
        w,
      )
    ).actorId;
    await accion(
      "presupuesto.comprometer",
      { actorId, montoCop: "100000000", soporte: "Soporte" },
      "coordinador",
      w,
    );
    const rubroId = (
      await accion(
        "rubro.crear",
        {
          codigo: "D1",
          nombre: "Dotación",
          frente: "Atención",
          urgencia: 1,
          pisoBps: 0,
        },
        "coordinador",
        w,
      )
    ).rubroId;
    await accion(
      "topes.definir",
      { reparto: [{ rubroId, bps: 10000 }], motivo: "Reparto inicial" },
      "coordinador",
      w,
    );
    const proveedorId = (
      await accion(
        "proveedor.inscribir",
        {
          nit: nit("901666777"),
          tipoPersona: "juridica",
          razonSocial: "Dotaciones de Dos Facturas S.A.S.",
          actividadCiiu: "4111",
          fechaConstitucion: "2015-05-02",
          representanteLegal: "Representante de prueba",
          beneficiariosFinales: ["Beneficiario de prueba"],
          contratosPrevios: 3,
        },
        "ordenador",
        w,
      )
    ).proveedorId;
    const { asignacionId } = await accion(
      "asignacion.crear",
      {
        rubroId,
        actorId,
        proveedorId,
        concepto: "Objeto de prueba",
        municipio: "La Colina",
        montoCop: "13000000",
        cantidad: "10",
        unidad: "Unidad",
      },
      "ordenador",
      w,
    );
    await accion("asignacion.aprobar", { asignacionId }, "aprobador", w);
    const facturaIds: string[] = [];
    for (const [numero, letra, montoCop] of [
      ["FD-1", "d", "5000001"],
      ["FD-2", "e", "7000001"],
    ]) {
      const f = await accion(
        "factura.registrar",
        {
          asignacionId,
          nitEmisor: nit("901666777"),
          numero,
          cufe: letra.repeat(96),
          montoCop,
          fecha: "2026-03-01",
        },
        "ordenador",
        w,
      );
      facturaIds.push(f.facturaId);
    }
    await accion(
      "recibido.registrar",
      {
        asignacionId,
        cantidadEsperada: "10",
        cantidadRecibida: "5",
        receptor: "Receptora de prueba",
        canal: "web",
        evidencia: { acta: "Acta" },
      },
      "receptor",
      w,
    );
    const metrica = async () => (await leerVistaPublica(w))?.metrica;
    const antes = await metrica();
    expect([
      antes?.vinculadoCop,
      antes?.faltante.sinRecibidoCop,
      antes?.faltante.sinFacturaCop,
    ]).toEqual(["6000000", "6000002", "999998"]);
    const giros: string[] = [];
    for (const facturaId of facturaIds) {
      const pago = await correr(
        "pago.girar",
        { facturaId },
        "aprobador",
        "pagador",
        w,
      );
      expect(pago.decision).toBe("permitido");
      giros.push((pago.datos as { montoCop: string }).montoCop);
    }
    expect(giros).toEqual(["2500000", "3500000"]);
    const despues = await metrica();
    expect(despues?.vinculadoCop).toBe(suma(giros));
    expect(despues?.pagado).toEqual({
      totalCop: "6000000",
      vinculadoCop: "6000000",
    });
  });

  test("un tramo bloqueado con el proveedor validado no se esconde en otra causa: falla", () => {
    const compra = {
      id: "compra-imposible",
      rubro_id: "rubro",
      monto_cop: "10",
      estado_proveedor: "precalificado",
      en_lista_restrictiva: false,
      esperada: null,
      recibida: null,
      factura_en_revision_cop: "0",
      etapas: new Map([["bloqueado", 10n]]),
      facturasValidadasCop: [],
    } as unknown as CompraDeMetrica;
    expect(() => metricaDelReto([compra], new Set())).toThrow(
      "tramo bloqueado con el proveedor validado",
    );
  });

  test("sin gasto en la selección: estado neutro, ni 0 % ni NaN", async () => {
    const vacio = await leer({ aportante: ids.cooperante });
    expect(vacio.filtro.ignorados).toEqual([]);
    expect([vacio.metrica.asignadoCop, vacio.metrica.porcentajeBps]).toEqual([
      "0",
      null,
    ]);
    const otro = await base.crearWorkspace("Fondo sin compras");
    const v = await leerVistaPublica(otro);
    expect(v?.metrica.porcentajeBps).toBeNull();
  });
});
