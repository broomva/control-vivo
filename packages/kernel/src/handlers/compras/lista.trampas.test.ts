/**
 * Caso T11 del carril de QA (docs/casos/resultados-esperados.md): a un
 * proveedor que figura en la lista restrictiva (control SIMULADO y rotulado)
 * no se le asigna dinero. Se prueban tres puertas: la inscripción, las
 * variantes de escritura del NIT listado y un proveedor que ya estaba
 * precalificado y queda marcado en la lista después de inscribirse.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { Modo, Rol } from "@control-vivo/ontology";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  flujoDelFondo,
  leerTablero,
  listarAsignaciones,
  listarFacturas,
  listarPagos,
  listarRecibidos,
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

const NIT_LISTADO = "999999999999999-2";

function accion(
  workspaceId: string,
  actionId: string,
  payload: unknown,
  rol: Rol = "ordenador",
  mode: Modo = "commit",
) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id: rol },
    mode,
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

const inscripcion = (nit: string) => ({
  nit,
  razonSocial: "Suministros de la Niebla S.A.S.",
  actividadCiiu: "4690",
  fechaConstitucion: "2016-03-01",
  representanteLegal: "Persona Ficticia",
  beneficiariosFinales: ["Persona Ficticia"],
  contratosPrevios: 3,
  tipoPersona: "juridica",
});

async function proveedoresDe(workspaceId: string) {
  return conTransaccion(async (tx) => {
    const { rows } = await tx.query<{ nit: string }>(
      "select nit from proveedores where workspace_id = $1",
      [workspaceId],
    );
    return { confirmar: false, valor: rows };
  });
}

test(
  "T11: el NIT listado se bloquea al inscribir y no queda proveedor",
  async () => {
    const ws = await base.crearWorkspace();
    const alta = await accion(
      ws,
      "proveedor.inscribir",
      inscripcion(NIT_LISTADO),
    );
    expect(alta.decision).toBe("bloqueado");
    expect(alta.alertas.map((a) => a.codigo)).toContain(
      "PROVEEDOR_LISTA_RESTRICTIVA",
    );
    expect(await proveedoresDe(ws)).toEqual([]);
  },
  espera,
);

test(
  "T11: ninguna variante de escritura del NIT listado logra inscribirse",
  async () => {
    const variantes = [
      " 999999999999999-2 ",
      "999.999.999.999.999-2",
      "999999999999999 - 2",
      "9999999999999992",
      "999999999999999",
      "0999999999999999-2",
    ];
    for (const nit of variantes) {
      const ws = await base.crearWorkspace();
      const alta = await accion(ws, "proveedor.inscribir", inscripcion(nit));
      expect({ nit, decision: alta.decision }).toEqual({
        nit,
        decision: "bloqueado",
      });
      expect(await proveedoresDe(ws)).toEqual([]);
    }
  },
  espera,
);

async function prepararCompra() {
  const workspaceId = await base.crearWorkspace();
  const ids = await conTransaccion(async (tx) => {
    const {
      rows: [fila],
    } = await tx.query<{
      actorId: string;
      rubroId: string;
      proveedorId: string;
    }>(
      `with actor as (
           insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo de la Niebla','publico','900123455-0') returning id
         ), rubro as (
           insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
           values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
         ), proveedor as (
           insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop,verificacion)
           values ($1,'900123456-8','Construcciones de la Niebla S.A.S.','2015-01-01','4111','precalificado',500000000,
                   '{"tipoPersona":"juridica","enListaRestrictiva":false,"listaRestrictivaSimulada":true}'::jsonb) returning id
         )
         select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila };
  });
  const aporte = await accion(workspaceId, "presupuesto.comprometer", {
    actorId: ids.actorId,
    montoCop: "1000000",
    soporte: "Acta del fondo",
  });
  expect(aporte.decision).toBe("permitido");
  const solicitud = {
    rubroId: ids.rubroId,
    actorId: ids.actorId,
    proveedorId: ids.proveedorId,
    concepto: "Módulos de vivienda temporal",
    municipio: "La Niebla",
    montoCop: "100000",
  };
  async function incluirEnLista() {
    await conTransaccion(async (tx) => {
      const cambio = await tx.query(
        `update proveedores set verificacion = verificacion || '{"enListaRestrictiva": true}'::jsonb
           where workspace_id = $1 and id = $2 and estado = 'precalificado'`,
        [workspaceId, ids.proveedorId],
      );
      expect(cambio.rowCount).toBe(1);
      return { confirmar: true, valor: null };
    });
  }
  return { workspaceId, solicitud, incluirEnLista };
}

interface Paso {
  accion: string;
  payload: unknown;
  rol?: Rol;
}

async function prepararPaso(
  workspaceId: string,
  solicitud: unknown,
  objetivo: string,
): Promise<Paso> {
  const crear = { accion: "asignacion.crear", payload: solicitud };
  if (objetivo === crear.accion) return crear;
  const reserva = await accion(workspaceId, crear.accion, solicitud);
  expect(reserva.decision).toBe("permitido");
  const asignacionId = reserva.datos.asignacionId;
  const aprobar: Paso = {
    accion: "asignacion.aprobar",
    payload: { asignacionId },
    rol: "aprobador",
  };
  if (objetivo === aprobar.accion) return aprobar;
  expect(
    (await accion(workspaceId, aprobar.accion, aprobar.payload, aprobar.rol))
      .decision,
  ).toBe("permitido");
  const factura = {
    asignacionId,
    nitEmisor: "900123456-8",
    numero: "FV-1",
    cufe: "a".repeat(96),
    montoCop: "25000",
    fecha: "2026-03-01",
  };
  if (objetivo === "factura.registrar")
    return { accion: objetivo, payload: factura };
  const recibir: Paso = {
    accion: "recibido.registrar",
    payload: {
      asignacionId,
      cantidadEsperada: 1,
      cantidadRecibida: 1,
      receptor: "Receptor ficticio",
      canal: "web",
      evidencia: { acta: "Entrega" },
    },
    rol: "receptor",
  };
  if (objetivo === recibir.accion) return recibir;
  const registrada = await accion(workspaceId, "factura.registrar", factura);
  expect(registrada.decision).toBe("permitido");
  if (objetivo === "factura.resolver") {
    const retenida = await accion(workspaceId, "factura.registrar", {
      ...factura,
      numero: "FV-2",
      cufe: "b".repeat(96),
    });
    expect(retenida.decision).toBe("revision");
    return {
      accion: objetivo,
      rol: "aprobador",
      payload: {
        facturaId: retenida.datos.facturaId,
        decision: "liberar",
        motivo: "Soportes cotejados",
      },
    };
  }
  expect(
    (await accion(workspaceId, recibir.accion, recibir.payload, recibir.rol))
      .decision,
  ).toBe("permitido");
  return {
    accion: "pago.girar",
    rol: "aprobador",
    payload: { facturaId: registrada.datos.facturaId },
  };
}

async function estadoDeCompra(ws: string) {
  return Promise.all([
    leerTablero(ws).then((tablero) => tablero?.rubros),
    listarAsignaciones(ws),
    listarFacturas(ws),
    listarRecibidos(ws),
    listarPagos(ws),
  ]);
}

test.each([
  "asignacion.crear",
  "asignacion.aprobar",
  "factura.registrar",
  "factura.resolver",
  "recibido.registrar",
  "pago.girar",
])(
  "T11: %s bloquea al proveedor precalificado que después aparece en la lista y deja evidencia",
  async (objetivo) => {
    const { workspaceId, solicitud, incluirEnLista } = await prepararCompra();
    const paso = await prepararPaso(workspaceId, solicitud, objetivo);
    expect(paso.accion).toBe(objetivo);
    expect(
      (await accion(workspaceId, objetivo, paso.payload, paso.rol, "simulate"))
        .decision,
    ).toBe("permitido");
    await incluirEnLista();
    const anterior = await estadoDeCompra(workspaceId);
    const intento = await accion(workspaceId, objetivo, paso.payload, paso.rol);
    expect(intento.decision).toBe("bloqueado");
    expect(intento.alertas).toMatchObject([
      { nivel: "bloqueo", codigo: "PROVEEDOR_LISTA_RESTRICTIVA" },
    ]);
    expect(await estadoDeCompra(workspaceId)).toEqual(anterior);
    const evento = await conLectura((tx) =>
      tx.query(
        `select e.action_id, e.decision, a.codigo from spine_events e
       join alertas a on a.evento_id = e.id and a.workspace_id = e.workspace_id
       where e.workspace_id = $1 and e.id = $2`,
        [workspaceId, intento.eventoId],
      ),
    );
    expect(evento.rows).toEqual([
      {
        action_id: objetivo,
        decision: "bloqueado",
        codigo: "PROVEEDOR_LISTA_RESTRICTIVA",
      },
    ]);
    expect(
      (await conLectura((tx) => verificarEspina(tx, workspaceId))).integra,
    ).toBe(true);
  },
  espera,
);

test(
  "T11: el flujo y el kernel coinciden cuando el proveedor de una reserva vigente entra en la lista",
  async () => {
    const { workspaceId, solicitud, incluirEnLista } = await prepararCompra();
    const reserva = await accion(workspaceId, "asignacion.crear", solicitud);
    expect(reserva.decision).toBe("permitido");
    const tramo = {
      origen: "proveedor:construcciones-de-la-niebla-s-a-s",
      valorCop: solicitud.montoCop,
      contratos: 1,
    };
    expect((await flujoDelFondo(workspaceId))?.enlaces).toContainEqual({
      ...tramo,
      destino: "etapa:asignado",
    });
    await incluirEnLista();
    const aprobacion = await accion(
      workspaceId,
      "asignacion.aprobar",
      { asignacionId: reserva.datos.asignacionId },
      "aprobador",
    );
    expect(aprobacion).toMatchObject({
      decision: "bloqueado",
      alertas: [{ codigo: "PROVEEDOR_LISTA_RESTRICTIVA" }],
    });
    expect((await flujoDelFondo(workspaceId))?.enlaces).toContainEqual({
      ...tramo,
      destino: "etapa:bloqueado",
    });
  },
  espera,
);
