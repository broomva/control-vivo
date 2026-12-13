import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import {
  conTransaccion,
  ejecutar,
  flujoDelFondo,
  leerConstancia,
  totalesFacturados,
} from "@control-vivo/kernel";
import {
  digitoVerificacionNit,
  nombrePublicable,
  type Rol,
} from "@control-vivo/ontology";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DocumentoConstancia,
  DocumentoSeguimiento,
} from "@/components/constancia/documento";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../packages/kernel/src/pruebas";
import {
  agrupar,
  type ConstanciaPublica,
  estadoDe,
  leerAportantes,
  leerPaginaDelAporte,
  leerSeguimientoPublico,
  municipioPublico,
  type SeguimientoPublico,
  tituloDe,
  verificarConstancia,
} from ".";

function nit(numero: string) {
  return `${numero}-${digitoVerificacionNit(numero)}`;
}
const RECEPTOR = "Receptora Ficticia de Prueba";
/** Texto centinela: si aparece en lo público, un texto libre se filtró. */
const CENTINELA = "Zq7Centinela";
/** Hora fija: dos lecturas del mismo contenido deben ser idénticas. */
const AHORA = new Date("2026-12-12T12:00:00Z");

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

async function sql(texto: string, valores: unknown[]) {
  await conTransaccion(async (tx) => {
    await tx.query(texto, valores);
    return { confirmar: true, valor: undefined };
  });
}

function htmlConstancia(constancia: ConstanciaPublica) {
  return renderToStaticMarkup(
    createElement(DocumentoConstancia, {
      constancia,
      urlVerificacion: `/constancia/${constancia.actor.actorId}/verificar`,
    }),
  );
}
function htmlSeguimiento(seguimiento: SeguimientoPublico) {
  return renderToStaticMarkup(
    createElement(DocumentoSeguimiento, { seguimiento }),
  );
}

/** Todas las llaves de un objeto, a cualquier profundidad. */
function llaves(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.flatMap(llaves);
  if (valor && typeof valor === "object") {
    return Object.entries(valor).flatMap(([k, v]) => [k, ...llaves(v)]);
  }
  return [];
}

async function constancia(ws: string, actorId: string) {
  const p = await leerPaginaDelAporte(ws, actorId, AHORA);
  return p?.tipo === "constancia" ? p.constancia : null;
}
async function seguimiento(ws: string, actorId: string) {
  const s = await leerSeguimientoPublico(ws, actorId, AHORA);
  if (!s) throw new Error("sin seguimiento");
  return s;
}

/** Lo que el tablero cuenta como facturado y en revisión en el espacio. */
async function totalesDelTablero(ws: string) {
  const t = await conTransaccion(async (tx) => ({
    confirmar: false,
    valor: await totalesFacturados(tx, ws),
  }));
  return [String(t.facturadoCop), String(t.enRevisionCop)];
}

describe("constancia y seguimiento del aporte", () => {
  let base: BaseDePrueba;
  // 1: flujo completo de una empresa; persona natural; actor de otro espacio.
  let ws: string;
  let otroWs: string;
  let empresa: string;
  let persona: string;
  let privadoConNit: string;
  let ajeno: string;
  const codigosEmpresa: string[] = [];
  // 2: apartada, factura en revisión, liberada, anulada; retiro; sin aporte.
  let ws2: string;
  let aportante: string;
  let retirado: string;
  let sinAporte: string;
  const seg2: SeguimientoPublico[] = [];
  // 3: los dos casos del revisor, identidad y validez por contenido.
  let ws3: string;
  let entrego: string;
  const foto3: Record<string, ConstanciaPublica | null> = {};
  let seg3SinAporte: SeguimientoPublico;
  let seg3AntesAjeno: SeguimientoPublico;
  let seg3DespuesAjeno: SeguimientoPublico;
  // 4: un centinela en cada campo de texto libre; agrupación.
  let ws4: string;
  let libre: string;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    const S = (campo: string) => `${CENTINELA}-${campo}`;
    const rubroYTopes = async (espacio: string, codigo = "AGUA") => {
      const r = await accion(espacio, "rubro.crear", "coordinador", {
        codigo,
        nombre: codigo === "AGUA" ? "Agua y saneamiento" : S("nombre-rubro"),
        frente: codigo === "AGUA" ? "Vida" : S("frente"),
        urgencia: 1,
        pisoBps: 0,
      });
      await accion(espacio, "topes.definir", "coordinador", {
        reparto: [{ rubroId: r.rubroId, bps: 10000 }],
        motivo: codigo === "AGUA" ? "Reparto de prueba" : S("motivo-topes"),
      });
      return r.rubroId;
    };
    const registrar = async (espacio: string, nombre: string, numero: string) =>
      (
        await accion(espacio, "actor.registrar", "coordinador", {
          nombre,
          tipo: "ong",
          nit: nit(numero),
        })
      ).actorId;
    const comprometer = (
      espacio: string,
      actorId: string,
      montoCop: string,
      soporte: string,
    ) =>
      accion(espacio, "presupuesto.comprometer", "coordinador", {
        actorId,
        montoCop,
        soporte,
      });
    const inscribir = async (
      espacio: string,
      numero: string,
      ciiu = "3600",
      texto = (c: string) => `${c} de Prueba`,
    ) =>
      (
        await accion(espacio, "proveedor.inscribir", "ordenador", {
          nit: nit(numero),
          razonSocial: texto(`razon-${numero}`),
          fechaConstitucion: "2012-01-01",
          actividadCiiu: ciiu,
          representanteLegal: texto("representante"),
          beneficiariosFinales: [texto("beneficiario")],
          contratosPrevios: 4,
        })
      ).proveedorId;
    const asignar = async (
      espacio: string,
      rubroId: string,
      actorId: string,
      proveedorId: string,
      municipio: string,
      texto = (c: string) => `${c} de prueba`,
    ) =>
      (
        await accion(espacio, "asignacion.crear", "ordenador", {
          rubroId,
          actorId,
          proveedorId,
          concepto: texto("concepto"),
          municipio,
          montoCop: "10000000",
          cantidad: "10",
          unidad: texto("unidad"),
          precioUnitarioCop: "1000000",
        })
      ).asignacionId;
    const facturar = (
      espacio: string,
      asignacionId: string,
      numeroNit: string,
      numero: string,
    ) =>
      accion(espacio, "factura.registrar", "ordenador", {
        asignacionId,
        nitEmisor: nit(numeroNit),
        numero,
        cufe: createHash("sha384").update(numero).digest("hex"),
        montoCop: "10000000",
        fecha: "2026-12-12",
      });
    const recibir = (
      espacio: string,
      asignacionId: string,
      cantidad: string,
      receptor = RECEPTOR,
      acta = "Acta de prueba",
    ) =>
      accion(espacio, "recibido.registrar", "receptor", {
        asignacionId,
        cantidadEsperada: "10",
        cantidadRecibida: cantidad,
        receptor,
        canal: "web",
        evidencia: { acta },
      });

    // --- 1. Flujo completo. La constancia solo muestra compromisos: las
    // asignaciones, facturas, recibidos y pagos no cambian su código.
    ws = await base.crearWorkspace("Emergencia de prueba de constancias");
    otroWs = await base.crearWorkspace("Otra emergencia");
    const agua = await rubroYTopes(ws);
    empresa = await registrar(ws, "Fundación Prueba Trazable", "901999001");
    persona = (
      await accion(ws, "actor.registrar", "coordinador", {
        nombre: "Donante Persona Natural",
        tipo: "privado",
        nit: nit("1012345678"),
      })
    ).actorId;
    // `privado` con un documento de forma de NIT de empresa: también se nombra.
    privadoConNit = (
      await accion(ws, "actor.registrar", "coordinador", {
        nombre: "Empresa Privada de Prueba S.A.S.",
        tipo: "privado",
        nit: nit("901999009"),
      })
    ).actorId;
    ajeno = await registrar(otroWs, "Actor de Otra Emergencia", "899999001");
    await comprometer(ws, empresa, "100000000", "Convenio de prueba 01");
    await comprometer(ws, persona, "5000000", "Carta de prueba");
    await comprometer(ws, privadoConNit, "7000000", "Carta de prueba 09");
    const sello = async () => {
      const c = await constancia(ws, empresa);
      codigosEmpresa.push(c?.codigo ?? "");
    };
    await sello();
    const proveedor1 = await inscribir(ws, "901999101");
    const asignacion1 = await asignar(
      ws,
      agua,
      empresa,
      proveedor1,
      "Municipio de Prueba",
    );
    await accion(ws, "asignacion.aprobar", "aprobador", {
      asignacionId: asignacion1,
    });
    const { facturaId } = await facturar(ws, asignacion1, "901999101", "PR-1");
    await recibir(ws, asignacion1, "10");
    await accion(ws, "pago.girar", "aprobador", { facturaId });
    await sello();

    // --- 2. Solo cuenta lo validado.
    ws2 = await base.crearWorkspace("Emergencia de prueba de lo validado");
    const salud2 = await rubroYTopes(ws2, "SALUD");
    aportante = await registrar(
      ws2,
      "Fundación Validada de Prueba",
      "901999002",
    );
    retirado = await registrar(
      ws2,
      "Fundación Que Retiró de Prueba",
      "901999003",
    );
    sinAporte = await registrar(
      ws2,
      "Fundación Sin Aporte de Prueba",
      "901999004",
    );
    await comprometer(ws2, aportante, "100000000", "Convenio de prueba 02");
    const { compromisoId } = await comprometer(
      ws2,
      retirado,
      "20000000",
      "Carta de prueba 03",
    );
    await accion(ws2, "presupuesto.retirar", "coordinador", {
      compromisoId,
      motivo: "Retiro de prueba",
    });
    const papeleria = await inscribir(ws2, "901999102", "4761");
    const enRevision = await asignar(
      ws2,
      salud2,
      aportante,
      papeleria,
      "Municipio Validado",
    );
    seg2.push(await seguimiento(ws2, aportante)); // 0: apartada
    await accion(ws2, "asignacion.aprobar", "aprobador", {
      asignacionId: enRevision,
    });
    const factura2 = await facturar(ws2, enRevision, "901999102", "PB-1");
    await recibir(ws2, enRevision, "10");
    seg2.push(await seguimiento(ws2, aportante)); // 1: factura en revisión
    await accion(ws2, "factura.resolver", "aprobador", {
      facturaId: factura2.facturaId,
      decision: "liberar",
      motivo: "Soportes revisados (prueba)",
    });
    seg2.push(await seguimiento(ws2, aportante)); // 2: factura liberada
    const anulada2 = await asignar(
      ws2,
      salud2,
      aportante,
      papeleria,
      "Municipio Validado",
    );
    await accion(ws2, "asignacion.anular", "ordenador", {
      asignacionId: anulada2,
      motivo: "Ya no se necesita (prueba)",
    });
    seg2.push(await seguimiento(ws2, aportante)); // 3: con una anulada

    // --- 3. Casos del revisor, identidad y validez.
    ws3 = await base.crearWorkspace("Emergencia de prueba de validez");
    const agua3 = await rubroYTopes(ws3);
    entrego = await registrar(
      ws3,
      "Fundación Que Entregó de Prueba",
      "901999006",
    );
    const otro3 = await registrar(
      ws3,
      "Fundación Vecina de Prueba",
      "901999008",
    );
    const principal = await comprometer(
      ws3,
      entrego,
      "50000000",
      "Convenio de prueba 06",
    );
    const menor = await comprometer(
      ws3,
      entrego,
      "1000000",
      "Carta de prueba 06",
    );
    const proveedor3 = await inscribir(ws3, "901999106");
    foto3.inicial = await constancia(ws3, entrego);
    // Caso 2 del revisor: ninguna asignación viva, y una verificación
    // externa "no disponible" y luego "encontrado" del proveedor de una
    // asignación anulada. Nada de eso se muestra: el código no cambia.
    const anulada3 = await asignar(ws3, agua3, entrego, proveedor3, "medellin");
    await accion(ws3, "asignacion.anular", "ordenador", {
      asignacionId: anulada3,
      motivo: "Anulada de prueba",
    });
    const verificacion = (estado: string) =>
      sql(
        `insert into verificaciones_externas
           (workspace_id, nit, fuente, solicitado_en, origen, estado, datos)
         values ($1, $2, 'rues', now(), 'croma', $3, '{}')`,
        [ws3, nit("901999106"), estado],
      );
    await verificacion("no_disponible");
    foto3.noDisponible = await constancia(ws3, entrego);
    await verificacion("encontrado");
    foto3.encontrado = await constancia(ws3, entrego);
    // Cambiar en SQL cualquier dato mostrado cambia el código.
    const cambia = async (nombre: string, hacer: string, deshacer: string) => {
      await sql(hacer, [principal.compromisoId, entrego]);
      foto3[nombre] = await constancia(ws3, entrego);
      await sql(deshacer, [principal.compromisoId, entrego]);
    };
    await cambia(
      "monto",
      "update compromisos_presupuesto set monto_cop = monto_cop + 1 where id = $1 and $2::uuid is not null",
      "update compromisos_presupuesto set monto_cop = monto_cop - 1 where id = $1 and $2::uuid is not null",
    );
    await cambia(
      "soporte",
      "update compromisos_presupuesto set soporte = soporte || ' bis' where id = $1 and $2::uuid is not null",
      "update compromisos_presupuesto set soporte = left(soporte, -4) where id = $1 and $2::uuid is not null",
    );
    await cambia(
      "fecha",
      "update compromisos_presupuesto set creado_en = creado_en + interval '1 day' where id = $1 and $2::uuid is not null",
      "update compromisos_presupuesto set creado_en = creado_en - interval '1 day' where id = $1 and $2::uuid is not null",
    );
    await cambia(
      "nombre",
      "update actores set nombre = nombre || ' bis' where id = $2 and $1::uuid is not null",
      "update actores set nombre = left(nombre, -4) where id = $2 and $1::uuid is not null",
    );
    foto3.restaurada = await constancia(ws3, entrego);
    // Un evento de otro actor con campos del payload que apuntan a este
    // (declarados o no) y un centinela: no cambia nada de este aportante.
    seg3AntesAjeno = await seguimiento(ws3, entrego);
    await accion(ws3, "presupuesto.comprometer", "coordinador", {
      actorId: otro3,
      montoCop: "3000000",
      soporte: "Carta vecina de prueba",
      compromisoId: principal.compromisoId,
      asignacionId: anulada3,
      nota: S("payload-ajeno"),
    });
    const asignacionAjena = await asignar(
      ws3,
      agua3,
      otro3,
      proveedor3,
      "Cali",
    );
    await accion(ws3, "asignacion.aprobar", "aprobador", {
      asignacionId: asignacionAjena,
      actorId: entrego,
      compromisoId: menor.compromisoId,
      nota: S("payload-ajeno-2"),
    });
    foto3.despuesAjeno = await constancia(ws3, entrego);
    seg3DespuesAjeno = await seguimiento(ws3, entrego);
    // Identidad: un UUID válido en mayúsculas retira el compromiso correcto.
    await accion(ws3, "presupuesto.retirar", "coordinador", {
      compromisoId: menor.compromisoId.toUpperCase(),
      motivo: "Retiro de prueba en mayúsculas",
    });
    foto3.retiroMayusculas = await constancia(ws3, entrego.toUpperCase());
    // Caso 1 del revisor: retiro total.
    await accion(ws3, "presupuesto.retirar", "coordinador", {
      compromisoId: principal.compromisoId,
      motivo: "Retiro de prueba total",
    });
    foto3.sinAporte = await constancia(ws3, entrego);
    seg3SinAporte = await seguimiento(ws3, entrego);

    // --- 4. Un centinela en cada campo de texto libre.
    ws4 = await base.crearWorkspace("Emergencia de prueba de texto libre");
    const rubro4 = await rubroYTopes(ws4, S("codigo"));
    libre = (
      await accion(ws4, "actor.registrar", "coordinador", {
        nombre: "Fundación del Texto Libre de Prueba",
        tipo: "ong",
        nit: nit("901999007"),
      })
    ).actorId;
    await comprometer(ws4, libre, "100000000", S("soporte"));
    const retirable = await comprometer(ws4, libre, "1000000", S("soporte-2"));
    await comprometer(ws4, libre, "2000000", S("soporte-3"));
    await accion(ws4, "presupuesto.retirar", "coordinador", {
      compromisoId: retirable.compromisoId,
      motivo: S("motivo-retiro"),
    });
    const uno = await inscribir(ws4, "901999107", "3600", S);
    const dos = await inscribir(ws4, "901999108", "3600", S);
    const asignar4 = (proveedorId: string, municipio: string) =>
      asignar(ws4, rubro4, libre, proveedorId, municipio, S);
    // Apartada en "M"; aprobadas en "M|pendiente" (dos del proveedor 1, una
    // del 2) y una del proveedor 1 en Medellín.
    await asignar4(uno, S("municipio"));
    const q1 = await asignar4(uno, S("municipio|pendiente"));
    const q2 = await asignar4(uno, S("municipio|pendiente"));
    const r = await asignar4(dos, S("municipio|pendiente"));
    const m = await asignar4(uno, "Medellín");
    const anulada4 = await asignar4(dos, S("municipio"));
    for (const asignacionId of [q1, q2, r, m]) {
      await accion(ws4, "asignacion.aprobar", "aprobador", { asignacionId });
    }
    await accion(ws4, "asignacion.anular", "ordenador", {
      asignacionId: anulada4,
      motivo: S("motivo-anular"),
    });
    await facturar(ws4, q1, "901999107", S("factura-1"));
    // Mismo emisor y mismo valor: queda en revisión y se libera con un motivo.
    const parecida = await facturar(ws4, q2, "901999107", S("factura-2"));
    await accion(ws4, "factura.resolver", "aprobador", {
      facturaId: parecida.facturaId,
      decision: "liberar",
      motivo: S("motivo-resolver"),
    });
    await facturar(ws4, r, "901999108", S("factura-3"));
    // Otra parecida que nadie resuelve: queda retenida.
    await facturar(ws4, m, "901999107", S("factura-4"));
    await recibir(ws4, q1, "10", S("receptor"), S("evidencia"));
  });

  afterAll(async () => {
    await base.cerrar();
  });

  test("la constancia muestra solo compromisos vigentes, total, número y código", async () => {
    const c = await constancia(ws, empresa);
    expect(c).toMatchObject({
      actor: { actorId: empresa, nombre: "Fundación Prueba Trazable" },
      totalCop: "100000000",
      compromisos: [
        {
          montoCop: "100000000",
          soporteRef: expect.stringMatching(/^SOP-[0-9A-F]{10}$/),
        },
      ],
      consultadaEn: AHORA.toISOString(),
    });
    expect(c?.codigo).toMatch(
      /^CV-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/,
    );
    expect(c?.numero).toMatch(/^CA-[0-9A-F]{8}$/);
    // Asignar, facturar, recibir y pagar no cambian lo que la constancia muestra.
    expect(codigosEmpresa).toEqual([c?.codigo ?? "", c?.codigo ?? ""]);
    // Otra hora de consulta: mismo código.
    const luego = await leerPaginaDelAporte(ws, empresa, new Date());
    expect(luego?.tipo === "constancia" && luego.constancia.codigo).toBe(
      c?.codigo as string,
    );
  });

  test("lo público no lleva datos personales", async () => {
    const c = await constancia(ws, empresa);
    const s = await seguimiento(ws, empresa);
    const prohibidas = [
      "nit",
      "usuarioId",
      "rol",
      "receptor",
      "soporte",
      "payload",
    ];
    expect(llaves([c, s]).filter((k) => prohibidas.includes(k))).toEqual([]);
    const texto = JSON.stringify([c, s]);
    for (const dato of [
      nit("901999001"),
      nit("901999101"),
      RECEPTOR,
      "Convenio de prueba 01",
      "prueba-ordenador",
    ]) {
      expect([dato, texto.includes(dato)]).toEqual([dato, false]);
    }
  });

  test("se publican aportantes privados con aporte sin cruzar espacios", async () => {
    for (const actorId of [persona, privadoConNit]) {
      expect(await leerPaginaDelAporte(ws, actorId)).not.toBeNull();
      expect(await leerSeguimientoPublico(ws, actorId)).not.toBeNull();
      expect(await verificarConstancia(ws, actorId, "x")).not.toBeNull();
    }
    expect((await leerAportantes(ws)).map((a) => a.nombre).sort()).toEqual([
      "Donante Persona Natural",
      "Empresa Privada de Prueba S.A.S.",
      "Fundación Prueba Trazable",
    ]);
    expect(await leerPaginaDelAporte(ws, randomUUID())).toBeNull();
    expect(await leerPaginaDelAporte(ws, "no-es-un-id")).toBeNull();
    expect(await leerConstancia(ws, ajeno)).toBeUndefined();
    expect(await leerPaginaDelAporte(ws, ajeno)).toBeNull();
    expect(await verificarConstancia(ws, ajeno, "x")).toBeNull();
    expect(await leerPaginaDelAporte(ws2, sinAporte)).toBeNull();
    expect(await leerSeguimientoPublico(ws2, sinAporte)).toBeNull();
  });

  test("seguimiento: apartada, en revisión, liberada y anulada", () => {
    const [apartada, revision, liberada, anulada] = seg2;
    expect(apartada.totales).toMatchObject({
      apartadoCop: "10000000",
      contratadoCop: "0",
    });
    expect(apartada.fracciones).toEqual([
      expect.objectContaining({
        pendiente: true,
        estado: "pendiente_aprobacion",
      }),
    ]);
    expect(revision.totales).toMatchObject({
      contratadoCop: "10000000",
      facturadoCop: "0",
      enRevisionCop: "10000000",
      recibidoCop: "10000000",
    });
    expect(revision.fracciones[0].estado).toBe("asignado");
    expect(liberada.totales).toMatchObject({
      facturadoCop: "10000000",
      enRevisionCop: "0",
    });
    expect(liberada.fracciones[0].estado).toBe("recibido");
    expect(anulada).toEqual(liberada);
    expect(
      estadoDe({
        asignadoCop: "10",
        facturadoCop: "10",
        recibidoCop: "10",
        pagadoCop: "10",
      }),
    ).toBe("pagado");
  });

  test("quién se nombra lo decide la ontología: constancia, Vista Ciudadana y flujo coinciden", async () => {
    // Ocho tipos, declarados y malformados. La base no admite los
    // malformados, así que en este esquema de prueba se quita el check.
    const NOMBRE = "Entidad de Prueba de Tipos";
    const espacio = await base.crearWorkspace("Emergencia de prueba de tipos");
    const { actorId } = await accion(
      espacio,
      "actor.registrar",
      "coordinador",
      {
        nombre: NOMBRE,
        tipo: "ong",
        nit: nit("901999055"),
      },
    );
    await accion(espacio, "presupuesto.comprometer", "coordinador", {
      actorId,
      montoCop: "5000000",
      soporte: "Soporte de prueba de tipos",
    });
    // Todo atado al esquema de esta prueba, no al que esté vigente en el proceso.
    const actoresDePrueba = `"${base.esquema}".actores`;
    const check = await conTransaccion(async (tx) => {
      const { rows } = await tx.query<{ nombre: string; definicion: string }>(
        `select c.conname as nombre, pg_get_constraintdef(c.oid) as definicion
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where n.nspname = $1 and t.relname = 'actores'
            and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%tipo%'`,
        [base.esquema],
      );
      return { confirmar: false, valor: rows };
    });
    expect(check).toHaveLength(1);
    const [{ nombre: restriccion, definicion }] = check;
    const tipos = [
      "publico",
      "ong",
      "cooperante",
      "privado",
      "",
      "PUBLICO",
      " ong",
      "persona_juridica",
    ];
    const decisiones: boolean[] = [];
    await sql(
      `alter table ${actoresDePrueba} drop constraint "${restriccion}"`,
      [],
    );
    try {
      for (const tipo of tipos) {
        await sql(`update ${actoresDePrueba} set tipo = $2 where id = $1`, [
          actorId,
          tipo,
        ]);
        const ontologia = nombrePublicable({
          clase: "aportante",
          id: actorId,
          nombre: NOMBRE,
          tipo,
        });
        decisiones.push(ontologia);
        const flujo = await flujoDelFondo(espacio);
        expect({
          tipo,
          pagina: (await leerPaginaDelAporte(espacio, actorId, AHORA)) !== null,
          seguimiento:
            (await leerSeguimientoPublico(espacio, actorId, AHORA)) !== null,
          verificar:
            (await verificarConstancia(espacio, actorId, "x")) !== null,
          vistaCiudadana: (await leerAportantes(espacio)).some(
            (a) => a.actorId === actorId,
          ),
          flujo:
            flujo?.nodos.some(
              (n) => n.capa === "aportante" && n.etiqueta === NOMBRE,
            ) ?? false,
        }).toEqual({
          tipo,
          pagina: ontologia,
          seguimiento: ontologia,
          verificar: ontologia,
          vistaCiudadana: ontologia,
          flujo: ontologia,
        });
      }
    } finally {
      await sql(`update ${actoresDePrueba} set tipo = 'ong' where id = $1`, [
        actorId,
      ]);
      await sql(
        `alter table ${actoresDePrueba} add constraint "${restriccion}" ${definicion}`,
        [],
      );
    }
    expect(decisiones).toEqual(tipos.map(() => true));
  });

  test("facturado y en revisión son los del tablero (regla compartida)", async () => {
    // Cada espacio tiene un solo aportante con asignaciones: sus totales son
    // los del espacio. ws4 tiene una factura retenida, así que en revisión
    // no es cero.
    for (const [espacio, actorId] of [
      [ws, empresa],
      [ws2, aportante],
      [ws4, libre],
    ]) {
      const s = await seguimiento(espacio, actorId);
      expect([s.totales.facturadoCop, s.totales.enRevisionCop]).toEqual(
        await totalesDelTablero(espacio),
      );
    }
    expect((await seguimiento(ws4, libre)).totales).toMatchObject({
      facturadoCop: "30000000",
      enRevisionCop: "10000000",
    });
  });

  test("caso 1 del revisor: sin compromiso vigente no hay constancia en ninguna parte", async () => {
    expect(foto3.sinAporte).toBeNull();
    const pagina = await leerPaginaDelAporte(ws3, entrego, AHORA);
    expect(pagina?.tipo).toBe("seguimiento");
    // El título de la ruta y el HTML no se presentan como constancia.
    expect(tituloDe(pagina)).toBe("Seguimiento del aporte · Control Vivo");
    const html = htmlSeguimiento(seg3SinAporte);
    expect(html).toContain("Seguimiento del aporte");
    expect(html).toContain("Informativo. No es una constancia.");
    expect(html).not.toContain("Constancia");
    expect(html).not.toMatch(/certificad/i);
    expect(html).not.toMatch(/CV-[0-9A-F]{4}/);
    expect(seg3SinAporte.hayConstancia).toBe(false);
    expect(seg3SinAporte.totales).toMatchObject({
      comprometidoCop: "0",
      retiradoCop: "51000000",
    });
    // Ningún código responde vigente; el viejo, desactualizada.
    const v = await verificarConstancia(
      ws3,
      entrego,
      foto3.inicial?.codigo as string,
    );
    expect(v).toMatchObject({
      resultado: "desactualizada",
      codigoVigente: null,
      numeroVigente: null,
    });
    const aportantes = await leerAportantes(ws3);
    expect(aportantes.find((a) => a.actorId === entrego)?.hayConstancia).toBe(
      false,
    );
    // Con constancia, la ruta sí se titula así.
    expect(tituloDe(await leerPaginaDelAporte(ws, empresa))).toBe(
      "Constancia de aporte · Control Vivo",
    );
  });

  test("caso 2 del revisor: verificaciones externas no tocan la constancia ni el seguimiento", () => {
    expect(foto3.noDisponible?.codigo).toBe(foto3.inicial?.codigo as string);
    expect(foto3.encontrado?.codigo).toBe(foto3.inicial?.codigo as string);
    for (const html of [
      htmlConstancia(foto3.encontrado as ConstanciaPublica),
      htmlSeguimiento(seg3AntesAjeno),
    ]) {
      expect(html).not.toMatch(/RUES|DIAN|en línea|simulad/);
    }
    expect(seg3AntesAjeno.fracciones).toEqual([]);
  });

  test("cambiar en SQL un dato mostrado cambia el código; restaurarlo lo devuelve", () => {
    const base3 = foto3.inicial?.codigo;
    for (const nombre of ["monto", "soporte", "fecha", "nombre"]) {
      expect([nombre, foto3[nombre]?.codigo === base3]).toEqual([
        nombre,
        false,
      ]);
    }
    expect(foto3.restaurada?.codigo).toBe(base3 as string);
  });

  test("el payload de un evento de otro actor no cambia nada de este aportante", async () => {
    // Los campos plantados (declarados o no) sí quedaron en la espina.
    const plantados = await conTransaccion(async (tx) => {
      const { rows } = await tx.query<{ n: number }>(
        `select count(*)::int as n from spine_events
          where workspace_id = $1 and payload::text like $2
            and (payload->>'compromisoId' is not null or payload->>'actorId' = $3)`,
        [ws3, `%${CENTINELA}-payload-ajeno%`, entrego],
      );
      return { confirmar: false, valor: rows[0].n };
    });
    expect(plantados).toBe(2);
    expect(foto3.despuesAjeno).toEqual(foto3.restaurada);
    expect(seg3DespuesAjeno).toEqual(seg3AntesAjeno);
    const texto = JSON.stringify([foto3.despuesAjeno, seg3DespuesAjeno]);
    expect(texto).not.toContain(CENTINELA);
  });

  test("identidad: un UUID en mayúsculas retira el compromiso y se lee igual", () => {
    const c = foto3.retiroMayusculas;
    expect(c?.actor.actorId).toBe(entrego);
    expect(c?.totalCop).toBe("50000000");
    expect(c?.compromisos).toHaveLength(1);
    expect(c?.codigo).not.toBe(foto3.restaurada?.codigo as string);
  });

  test("verificar: vigente solo con el código de hoy; sin Number en el análisis", async () => {
    const c = await constancia(ws, empresa);
    const v = (codigo: string) =>
      verificarConstancia(ws, empresa, codigo).then((r) => r?.resultado);
    expect(await v((c?.codigo as string).toLowerCase())).toBe("vigente");
    expect(await v("CV-0000-0000-0000-0000")).toBe("desactualizada");
    expect(await v("CA-9007199254740993")).toBe("desconocida");
    expect(await v("CV-9007199254740993-0000-0000-0000")).toBe("desconocida");
    expect(await v(c?.numero as string)).toBe("desconocida");
    expect(await v("")).toBe("desconocida");
  });

  test("solo los nombres registrados se publican del texto libre", async () => {
    const c = (await constancia(ws4, libre)) as ConstanciaPublica;
    const s = await seguimiento(ws4, libre);
    const html = htmlConstancia(c) + htmlSeguimiento(s);
    expect(html).toContain("Fundación del Texto Libre de Prueba");
    expect(c.compromisos).toHaveLength(2);
    expect(s.fracciones.length).toBeGreaterThan(0);
    for (const texto of [html, JSON.stringify([c, s])]) {
      expect(texto).toContain(`${CENTINELA}-razon-`);
      expect(
        texto.replaceAll(/Zq7Centinela-razon-90199910[78]/g, ""),
      ).not.toContain(CENTINELA);
    }
    // Y sí estuvo en la base.
    expect(JSON.stringify(await leerConstancia(ws4, libre))).toContain(
      CENTINELA,
    );
    expect(new Set(c.compromisos.map((k) => k.soporteRef)).size).toBe(2);
    expect(html).toContain(c.compromisos[0].soporteRef);
  });

  test("las fracciones se agrupan por rubro, municipio, proveedor y aprobación", async () => {
    const s = await seguimiento(ws4, libre);
    expect(
      s.fracciones.map((f) => [
        f.proveedor,
        f.municipio,
        f.pendiente,
        f.pendiente ? f.apartadoCop : f.contratadoCop,
      ]),
    ).toEqual([
      [
        `${CENTINELA}-razon-901999107`,
        "Municipio no catalogado",
        true,
        "10000000",
      ],
      [
        `${CENTINELA}-razon-901999107`,
        "Municipio no catalogado",
        false,
        "20000000",
      ],
      [
        `${CENTINELA}-razon-901999108`,
        "Municipio no catalogado",
        false,
        "10000000",
      ],
      [
        `${CENTINELA}-razon-901999107`,
        "MEDELLÍN, ANTIOQUIA",
        false,
        "10000000",
      ],
    ]);
    expect(new Set(s.fracciones.map((f) => f.rubro))).toEqual(
      new Set(["Rubro definido por la coordinación 1"]),
    );
    expect((await seguimiento(ws, empresa)).fracciones[0]).toMatchObject({
      rubro: "Agua y saneamiento",
      municipio: "Municipio no catalogado",
      proveedor: "razon-901999101 de Prueba",
      estado: "pagado",
      contratadoCop: "0",
      pagadoCop: "10000000",
    });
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
  });

  test("el listado enlaza constancia solo a quien la tiene", async () => {
    expect(
      (await leerAportantes(ws2))
        .map((a) => [a.nombre, a.comprometidoCop, a.hayConstancia])
        .sort(),
    ).toEqual(
      [
        ["Fundación Validada de Prueba", "100000000", true],
        ["Fundación Que Retiró de Prueba", "0", false],
      ].sort(),
    );
  });
});
