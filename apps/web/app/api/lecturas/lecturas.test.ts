import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  verificarEspina,
} from "@control-vivo/kernel";
import { ROLES } from "@control-vivo/ontology";
import { leerNotasAgente } from "@/lib/lecturas";
import { type LeerSesionReal, sesionDesdeCabeceras } from "@/lib/sesion";
import { usarPausaDeInstantaneaEnPruebas } from "../../../../../packages/kernel/src/db";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../../packages/kernel/src/pruebas";
import { construirCabeceras } from "../../../../agente/agent/lib/cliente";
import { GET as getAcciones } from "./acciones/route";
import { GET as getAlertas } from "./alertas/route";
import { usarResolvedorSesionEnPruebas } from "./compartido";
import { GET as getPendientes } from "./pendientes/route";
import { GET as getProveedores } from "./proveedores/route";
import { GET as getTablero } from "./tablero/route";

const sinCookieNavegador: LeerSesionReal = async () => null;
const nombreSoloDigitos = "0".repeat(10);

/**
 * La identidad de servicio solo sale del token, nunca de `x-demo-rol`. En
 * estas pruebas el token de servicio de prueba trae su espacio en
 * `x-workspace-id`, como si el agente estuviera configurado para ese espacio.
 */
const credencialServicio = randomBytes(24).toString("hex");
const resolvedorDePrueba = (solicitud: Request) => {
  const deServicio =
    solicitud.headers.get("authorization") === `Bearer ${credencialServicio}`;
  return sesionDesdeCabeceras(
    solicitud.headers,
    sinCookieNavegador,
    deServicio
      ? {
          ...process.env,
          CONTROL_VIVO_AGENTE_TOKEN: credencialServicio,
          CONTROL_VIVO_AGENTE_WORKSPACE:
            solicitud.headers.get("x-workspace-id") ?? undefined,
        }
      : process.env,
  );
};
const cabecerasDeSesion = (
  rol: string,
  wsId: string,
): Record<string, string> =>
  rol === "service_agent"
    ? { authorization: `Bearer ${credencialServicio}`, "x-workspace-id": wsId }
    : { "x-demo-rol": rol, "x-workspace-id": wsId };

let base: BaseDePrueba;
let workspaceId: string;
let otroWorkspaceId: string;
let marcaIntermediaIso: string;

function solicitudConSesion(
  ruta: string,
  rol = "service_agent",
  wsId = workspaceId,
): Request {
  return new Request(`http://localhost${ruta}`, {
    headers: cabecerasDeSesion(rol, wsId),
  });
}

beforeAll(async () => {
  usarResolvedorSesionEnPruebas(resolvedorDePrueba);
  base = await prepararBaseDePrueba();
  workspaceId = await base.crearWorkspace("Emergencia Lecturas Demo");
  otroWorkspaceId = await base.crearWorkspace("Otro Espacio Aislado");

  await conTransaccion(async (tx) => {
    await tx.query(
      "update workspaces set total_comprometido_cop = $1 where id = $2",
      ["1000000000", workspaceId],
    );
    await tx.query(
      "update workspaces set total_comprometido_cop = $1 where id = $2",
      ["500000000", otroWorkspaceId],
    );

    const actor = await tx.query<{ id: string }>(
      `insert into actores (workspace_id, nombre, tipo, nit)
       values ($1, 'Fondo Territorial Ficticio', 'publico', '900111222-3')
       returning id`,
      [workspaceId],
    );
    const actorB = await tx.query<{ id: string }>(
      `insert into actores (workspace_id, nombre, tipo, nit)
       values ($1, 'Actor Otro Workspace', 'privado', '900999888-1')
       returning id`,
      [otroWorkspaceId],
    );

    const rubro = await tx.query<{ id: string }>(
      `insert into rubros
         (workspace_id, codigo, nombre, frente, urgencia, es_reserva, tope_bps, piso_bps, apartada_cop, contratada_cop, pagada_cop)
       values
         ($1, 'AGU-01', 'Agua y saneamiento ficticio', 'Humanitario', 1, false, 4000, 1000, 50000000, 120000000, 30000000)
       returning id`,
      [workspaceId],
    );
    const rubroB = await tx.query<{ id: string }>(
      `insert into rubros
         (workspace_id, codigo, nombre, frente, urgencia, es_reserva, tope_bps, piso_bps, apartada_cop, contratada_cop, pagada_cop)
       values
         ($1, 'SAL-02', 'Salud Otro Espacio', 'Salud', 1, false, 5000, 1000, 10000000, 0, 0)
       returning id`,
      [otroWorkspaceId],
    );

    const prov1 = await tx.query<{ id: string }>(
      `insert into proveedores
         (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
       values
         ($1, '901234567-8', 'Suministros Andinos Ficticios SAS', '2018-04-12', '4690', 'precalificado', 500000000,
          '{"simulado":true,"tipoPersona":"juridica","fuente":"RUES_SIMULADO","estadoRues":"activo","matriculaActiva":true,"representanteLegal":"Persona Ficticia Privada","beneficiariosFinales":["Propietario Oculto Uno"],"propietarios":[{"nombre":"Socio Secreto"}]}'::jsonb)
       returning id`,
      [workspaceId],
    );

    const prov2 = await tx.query<{ id: string }>(
      `insert into proveedores
         (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
       values
         ($1, '909876543-1', 'Comercializadora Nueva Ficticia SAS', '2026-10-01', '4711', 'nuevo_en_revision', 80000000,
          '{"simulado":true,"estadoRues":"en_revision","alerta":"reciente","representanteLegal":"Otro Nombre Privado"}'::jsonb)
       returning id`,
      [workspaceId],
    );

    const provB = await tx.query<{ id: string }>(
      `insert into proveedores
         (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
       values
         ($1, '908888777-2', $2, '2019-01-01', '4690', 'precalificado', 200000000, '{"simulado":true,"tipoPersona":"juridica"}'::jsonb)
       returning id`,
      [otroWorkspaceId, nombreSoloDigitos],
    );

    const asigAbierta = await tx.query<{ id: string }>(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, cantidad, unidad, precio_unitario_cop, monto_cop, pagado_cop, estado, solicitada_por, aprobada_por)
       values
         ($1, $2, $3, $4, 'Plantas potabilizadoras portátiles', 'Mocoa', 10, 'unidad', 12000000, 120000000, 20000000, 'contratada', 'demo-ordenador', 'demo-aprobador')
       returning id`,
      [workspaceId, rubro.rows[0].id, actor.rows[0].id, prov1.rows[0].id],
    );

    const asigOtro = await tx.query<{ id: string }>(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, pagado_cop, estado, solicitada_por)
       values
         ($1, $2, $3, $4, 'Concepto confidencial otro workspace', 'Pasto', 40000000, 0, 'apartada', 'demo-ordenador')
       returning id`,
      [otroWorkspaceId, rubroB.rows[0].id, actorB.rows[0].id, provB.rows[0].id],
    );

    // Fila cruzada intencional para probar que los joins exigen el mismo workspace_id:
    // una asignación en workspaceId apuntando a un proveedor de otroWorkspaceId,
    // y una factura en workspaceId apuntando a una asignación de otroWorkspaceId.
    await tx.query(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, pagado_cop, estado, solicitada_por)
       values
         ($1, $2, $3, $4, 'Asignación con proveedor cruzado', 'Mocoa', 10000000, 0, 'apartada', 'demo-ordenador')`,
      [workspaceId, rubro.rows[0].id, actor.rows[0].id, provB.rows[0].id],
    );

    await tx.query(
      `insert into asignaciones
         (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, pagado_cop, estado, solicitada_por)
       values
         ($1, $2, $3, $4, 'Asignación ya pagada', 'Mocoa', 30000000, 30000000, 'pagada', 'demo-ordenador'),
         ($1, $2, $3, $5, 'Asignación anulada', 'Mocoa', 15000000, 0, 'anulada', 'demo-ordenador')`,
      [
        workspaceId,
        rubro.rows[0].id,
        actor.rows[0].id,
        prov1.rows[0].id,
        prov2.rows[0].id,
      ],
    );

    await tx.query(
      `insert into facturas
         (workspace_id, asignacion_id, nit_emisor, numero, tipo, cufe, monto_cop, fecha, verificacion_dian, estado)
       values
         ($1, $2, '901234567-8', 'FE-1001', 'venta', 'cufe-simulado-1001', 60000000, '2026-12-10', '{"simulado":true,"valido":true}'::jsonb, 'en_revision'),
         ($1, $2, '901234567-8', 'FE-1000', 'venta', 'cufe-simulado-1000', 20000000, '2026-12-08', '{"simulado":true,"valido":true}'::jsonb, 'pagada'),
         ($1, $3, '908888777-2', 'FE-CRUZADA', 'venta', 'cufe-simulado-cruz', 5000000, '2026-12-11', '{"simulado":true}'::jsonb, 'registrada')`,
      [workspaceId, asigAbierta.rows[0].id, asigOtro.rows[0].id],
    );

    // Evento en otroWorkspaceId referenciado por una alerta en workspaceId (join cruzado)
    const eventoOtro = await tx.query<{ id: string }>(
      `insert into spine_events
         (workspace_id, action_id, usuario_id, rol, decision, payload, resultado, prev_hash, hash)
       values
         ($1, 'accion.secreta.otro', 'usuario-otro', 'coordinador', 'permitido', '{}'::jsonb, '{}'::jsonb, null, 'hash-prueba-otro')
       returning id`,
      [otroWorkspaceId],
    );

    await tx.query(
      `insert into alertas (workspace_id, evento_id, nivel, codigo, mensaje, datos, estado, creado_en)
       values
         ($1, $2, 'aviso', 'ALERTA_ANTERIOR', 'Alerta antigua abierta', '{}'::jsonb, 'abierta', '2026-12-12T10:00:00Z'),
         ($1, null, 'revision', 'ALERTA_RESUELTA', 'Alerta cerrada', '{}'::jsonb, 'resuelta', '2026-12-12T12:00:00Z'),
         ($1, null, 'bloqueo', 'FACTURA_DUPLICADA', 'Intento de factura duplicada', '{"numero":"FE-1001"}'::jsonb, 'abierta', '2026-12-12T12:30:00Z')`,
      [workspaceId, eventoOtro.rows[0].id],
    );

    await tx.query(
      `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
       values ($1, 'bloqueo', 'ALERTA_OTRO_WS', 'No debe filtrarse', '{}'::jsonb, 'abierta', '2026-12-12T12:45:00Z')`,
      [otroWorkspaceId],
    );

    marcaIntermediaIso = "2026-12-12T11:00:00Z";
    return { confirmar: true, valor: undefined };
  });
}, 30_000);

afterAll(async () => {
  usarResolvedorSesionEnPruebas();
  await base.cerrar();
}, 30_000);

describe("acción agente.nota (hallazgo 6)", () => {
  test("solo service_agent puede ejecutarla; todos los demás roles son rechazados", async () => {
    const rolesProhibidos = ROLES.filter((rol) => rol !== "service_agent");
    expect(rolesProhibidos.length).toBeGreaterThanOrEqual(5);

    for (const rol of rolesProhibidos) {
      const res = await ejecutar({
        workspaceId,
        actionId: "agente.nota",
        payload: {
          resumen: `Intento de ${rol}`,
          referencias: [],
        },
        mode: "commit",
        idempotencyKey: llaveDePrueba(`agente-nota-prohibido-${rol}`),
        usuario: { id: `demo-${rol}`, rol },
      });
      expect(res.ok).toBe(false);
      expect(res.error?.codigo).toBe("ROL_NO_AUTORIZADO");
    }
  });

  test("acepta {resumen, referencias} acotados y emite una alerta aviso AGENTE_NOTA", async () => {
    const solicitud = {
      workspaceId,
      actionId: "agente.nota",
      payload: {
        resumen: "Ronda detectó una alerta nueva por factura duplicada.",
        referencias: ["origen:ronda-control", "alerta:FACTURA_DUPLICADA"],
      },
      mode: "commit" as const,
      idempotencyKey: llaveDePrueba("agente-nota-commit-v2"),
      usuario: { id: "demo-service_agent", rol: "service_agent" as const },
    };

    const primera = await ejecutar(solicitud);
    expect(primera.ok).toBe(true);
    expect(primera.decision).toBe("permitido");
    expect(primera.eventoId).not.toBeNull();
    expect(primera.alertas).toHaveLength(1);
    expect(primera.alertas[0].nivel).toBe("aviso");
    expect(primera.alertas[0].codigo).toBe("AGENTE_NOTA");
    expect(primera.alertas[0].mensaje).toBe(
      "Ronda detectó una alerta nueva por factura duplicada.",
    );

    const demasiadoLarga = await ejecutar({
      ...solicitud,
      payload: {
        resumen: "x".repeat(601),
        referencias: [],
      },
      idempotencyKey: llaveDePrueba("agente-nota-larga"),
    });
    expect(demasiadoLarga.ok).toBe(false);
    expect(demasiadoLarga.error?.codigo).toBe("ENTRADA_INVALIDA");

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
  });
});

describe("aislamiento por workspace y lista blanca (hallazgo 5)", () => {
  test("GET /api/lecturas/alertas no filtra eventos de otro workspace y excluye AGENTE_NOTA con ?excluirCodigo=", async () => {
    const resp = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?excluirCodigo=AGENTE_NOTA"),
    );
    expect(resp.status).toBe(200);
    const cuerpo = await resp.json();
    // Debe excluir ALERTA_OTRO_WS (otro workspace) y AGENTE_NOTA
    expect(cuerpo.alertas.map((a: { codigo: string }) => a.codigo)).toEqual([
      "FACTURA_DUPLICADA",
      "ALERTA_ANTERIOR",
    ]);
    // La alerta con evento_id de otro workspace NO debe filtrar actionId ni usuarioId del otro workspace
    const antigua = cuerpo.alertas.find(
      (a: { codigo: string }) => a.codigo === "ALERTA_ANTERIOR",
    );
    expect(antigua.actionId).toBeNull();
    expect(antigua.usuarioId).toBeNull();
    // Debe devolver el cursor de la última nota del agente en este workspace
    expect(cuerpo.ultimaNotaAgente).toEqual(
      (await leerNotasAgente(workspaceId))[0],
    );
    expect(cuerpo.ultimaNotaAgente.resumen).toContain("factura duplicada");
  });

  test("GET /api/lecturas/pendientes exige el mismo workspace_id en todos los joins y aplica partePublica sin documentos", async () => {
    const resp = await getPendientes(
      solicitudConSesion("/api/lecturas/pendientes"),
    );
    expect(resp.status).toBe(200);
    const texto = await resp.text();
    const cuerpo = JSON.parse(texto);
    // Solo la asignación cuyos rubro, actor y proveedor pertenecen al mismo workspace
    expect(cuerpo.asignacionesAbiertas).toHaveLength(1);
    expect(cuerpo.asignacionesAbiertas[0].actorEsPersonaJuridica).toBe(true);
    expect(cuerpo.asignacionesAbiertas[0].proveedorEsPersonaJuridica).toBe(
      true,
    );
    expect(cuerpo.asignacionesAbiertas[0].proveedorNombre).toBe(
      "Suministros Andinos Ficticios SAS",
    );
    expect(cuerpo.asignacionesAbiertas[0].proveedorNit).toBeUndefined();
    expect(texto).not.toContain("901234567-8");
    // Solo la factura cuya asignación pertenece al mismo workspace (sin nitEmisor)
    expect(cuerpo.facturasPendientes).toHaveLength(1);
    expect(cuerpo.facturasPendientes[0].numero).toBe("FE-1001");
    expect(cuerpo.facturasPendientes[0].nitEmisor).toBeUndefined();
  });

  test("pendientes y proveedores omiten un nombre numérico aunque el proveedor sea jurídico", async () => {
    const solicitud = (ruta: string) =>
      solicitudConSesion(ruta, "service_agent", otroWorkspaceId);
    const pendientes = await getPendientes(
      solicitud("/api/lecturas/pendientes"),
    );
    const proveedores = await getProveedores(
      solicitud("/api/lecturas/proveedores"),
    );
    expect(pendientes.status).toBe(200);
    expect(proveedores.status).toBe(200);
    const textoPendientes = await pendientes.text();
    const textoProveedores = await proveedores.text();
    expect(textoPendientes).not.toContain(JSON.stringify(nombreSoloDigitos));
    expect(textoProveedores).not.toContain(JSON.stringify(nombreSoloDigitos));
    expect(JSON.parse(textoPendientes).asignacionesAbiertas).toMatchObject([
      {
        actorEsPersonaJuridica: false,
        actorNombre: "Actor Otro Workspace",
        proveedorEsPersonaJuridica: true,
        proveedorNombre: "",
        proveedorRazonSocial: null,
      },
    ]);
    expect(JSON.parse(textoProveedores).proveedores).toMatchObject([
      {
        esPersonaJuridica: true,
        nombre: "",
        razonSocial: null,
      },
    ]);
  });

  test("Class D: /api/lecturas/pendientes, /api/lecturas/proveedores y el formateador WhatsApp aplican partePublica a los 3 casos (jurídica, natural, sin declaración) sin números de documento", async () => {
    const fixtureJuridica = {
      nit: "900777001-1",
      nombre: "Hidraulica Andina Ficticia SAS",
      verificacion: { tipoPersona: "juridica", simulado: true },
    };
    const fixtureNatural = {
      nit: "1012777002",
      nombre: "Pedro Natural Ficticio",
      verificacion: { tipoPersona: "natural", simulado: true },
    };
    const fixtureSinDeclaracion = {
      nit: "900777003-3",
      nombre: "Proveedor Sin Declaracion Ficticio",
      verificacion: { simulado: true },
    };

    const ids: string[] = [];
    await conTransaccion(async (tx) => {
      const rubro = await tx.query<{ id: string }>(
        "select id from rubros where workspace_id = $1 limit 1",
        [workspaceId],
      );
      const actor = await tx.query<{ id: string }>(
        "select id from actores where workspace_id = $1 limit 1",
        [workspaceId],
      );
      for (const f of [
        fixtureJuridica,
        fixtureNatural,
        fixtureSinDeclaracion,
      ]) {
        const prov = await tx.query<{ id: string }>(
          `insert into proveedores
             (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
           values ($1, $2, $3, '2020-01-01', '4690', 'precalificado', 50000000, $4::jsonb)
           returning id`,
          [workspaceId, f.nit, f.nombre, JSON.stringify(f.verificacion)],
        );
        ids.push(prov.rows[0].id);
        await tx.query(
          `insert into asignaciones
             (workspace_id, rubro_id, actor_id, proveedor_id, concepto, municipio, monto_cop, estado, solicitada_por)
           values ($1, $2, $3, $4, $5, 'Pereira', 1000000, 'apartada', 'demo-ord')`,
          [
            workspaceId,
            rubro.rows[0].id,
            actor.rows[0].id,
            prov.rows[0].id,
            "Compra prueba clase D",
          ],
        );
      }
      return { confirmar: true, valor: undefined };
    });

    const respPendientes = await getPendientes(
      solicitudConSesion("/api/lecturas/pendientes"),
    );
    expect(respPendientes.status).toBe(200);
    const cuerpoPendientes = await respPendientes.json();
    const filasPendientes = cuerpoPendientes.asignacionesAbiertas.filter(
      (a: { proveedorId: string }) => ids.includes(a.proveedorId),
    );
    expect(filasPendientes).toHaveLength(3);
    for (const fila of filasPendientes) {
      expect(fila.proveedorEsPersonaJuridica).toBe(
        fila.proveedorNombre === fixtureJuridica.nombre,
      );
    }

    const textoPendientes = JSON.stringify(filasPendientes);
    expect(textoPendientes).toContain(fixtureJuridica.nombre);
    expect(textoPendientes).toContain(fixtureNatural.nombre);
    expect(textoPendientes).toContain(fixtureSinDeclaracion.nombre);
    expect(textoPendientes).not.toContain(fixtureJuridica.nit);
    expect(textoPendientes).not.toContain(fixtureNatural.nit);
    expect(textoPendientes).not.toContain(fixtureSinDeclaracion.nit);

    const respProv = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores"),
    );
    expect(respProv.status).toBe(200);
    const cuerpoProv = await respProv.json();
    const filasProv = cuerpoProv.proveedores.filter((p: { id: string }) =>
      ids.includes(p.id),
    );
    const textoProv = JSON.stringify(filasProv);
    expect(textoProv).toContain(fixtureJuridica.nombre);
    expect(textoProv).toContain(fixtureNatural.nombre);
    expect(textoProv).toContain(fixtureSinDeclaracion.nombre);
    expect(textoProv).not.toContain(fixtureJuridica.nit);
    expect(textoProv).not.toContain(fixtureNatural.nit);
    expect(textoProv).not.toContain(fixtureSinDeclaracion.nit);
  });

  test("GET /api/lecturas/proveedores aplica lista blanca a verificacion sin nombres de representantes ni propietarios ni NIT", async () => {
    const resp = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores?nit=901234567-8"),
    );
    expect(resp.status).toBe(200);
    const textoCrudo = await resp.text();
    expect(textoCrudo).not.toContain("Persona Ficticia Privada");
    expect(textoCrudo).not.toContain("Propietario Oculto Uno");
    expect(textoCrudo).not.toContain("Socio Secreto");
    expect(textoCrudo).not.toContain("representanteLegal");
    expect(textoCrudo).not.toContain("beneficiariosFinales");
    expect(textoCrudo).not.toContain("propietarios");
    expect(textoCrudo).not.toContain("901234567-8");

    const cuerpo = JSON.parse(textoCrudo);
    expect(cuerpo.proveedores[0].esPersonaJuridica).toBe(true);
    expect(cuerpo.proveedores[0].razonSocial).toBe(
      "Suministros Andinos Ficticios SAS",
    );
    expect(cuerpo.proveedores[0].nit).toBeUndefined();
    expect(cuerpo.proveedores[0].verificacion.simulado).toBe(true);
    expect(cuerpo.proveedores[0].verificacion.estadoRues).toBe("activo");
  });

  test("Class A3: GET /api/lecturas/proveedores conserva el nombre sin afirmar una clasificación jurídica dudosa", async () => {
    const casosSinTipoJuridico = [
      {
        nit: "900000001-1",
        nombre: "Proveedor Sin Tipo Ficticio",
        verificacion: { simulado: true, estadoRues: "activo" },
      },
      {
        nit: "900000002-2",
        nombre: "Proveedor Objeto Vacio Ficticio",
        verificacion: {},
      },
      {
        nit: "900000003-3",
        nombre: "Proveedor Mayusculas Ficticio",
        verificacion: { tipoPersona: "JURIDICA" },
      },
      {
        nit: "900000004-4",
        nombre: "Proveedor Espacio Final Ficticio",
        verificacion: { tipoPersona: "juridica " },
      },
    ];

    await conTransaccion(async (tx) => {
      for (const caso of casosSinTipoJuridico) {
        await tx.query(
          `insert into proveedores
             (workspace_id, nit, razon_social, fecha_constitucion, actividad_ciiu, estado, monto_maximo_cop, verificacion)
           values ($1, $2, $3, '2020-01-01', '4690', 'precalificado', 50000000, $4::jsonb)`,
          [
            workspaceId,
            caso.nit,
            caso.nombre,
            JSON.stringify(caso.verificacion),
          ],
        );
      }
      return { confirmar: true, valor: undefined };
    });

    for (const caso of casosSinTipoJuridico) {
      const resp = await getProveedores(
        solicitudConSesion(
          `/api/lecturas/proveedores?nit=${encodeURIComponent(caso.nit)}`,
        ),
      );
      expect(resp.status).toBe(200);
      const textoCrudo = await resp.text();
      expect(textoCrudo).toContain(caso.nombre);
      expect(textoCrudo).not.toContain(caso.nit);
      const cuerpo = JSON.parse(textoCrudo);
      expect(cuerpo.proveedores).toHaveLength(1);
      expect(cuerpo.proveedores[0].esPersonaJuridica).toBe(false);
      expect(cuerpo.proveedores[0].nombre).toBe(caso.nombre);
      expect(cuerpo.proveedores[0].razonSocial).toBe(caso.nombre);
      expect(cuerpo.proveedores[0].nit).toBeUndefined();
    }
  });

  test("GET /api/lecturas/tablero mantiene aislados ambos workspaces", async () => {
    const respA = await getTablero(solicitudConSesion("/api/lecturas/tablero"));
    const respB = await getTablero(
      solicitudConSesion(
        "/api/lecturas/tablero",
        "service_agent",
        otroWorkspaceId,
      ),
    );
    expect(respA.status).toBe(200);
    expect(respB.status).toBe(200);
    const a = await respA.json();
    const b = await respB.json();
    expect(a.totalComprometidoCop).toBe("1000000000");
    expect(b.totalComprometidoCop).toBe("500000000");
    expect(a.rubros.map((r: { codigo: string }) => r.codigo)).toEqual([
      "AGU-01",
    ]);
    expect(b.rubros.map((r: { codigo: string }) => r.codigo)).toEqual([
      "SAL-02",
    ]);
  });

  test("todos los endpoints de /api/lecturas responden 401 sin sesión (hallazgo 1)", async () => {
    const llamadas = [
      () => getTablero(new Request("http://localhost/api/lecturas/tablero")),
      () => getAlertas(new Request("http://localhost/api/lecturas/alertas")),
      () =>
        getPendientes(new Request("http://localhost/api/lecturas/pendientes")),
      () =>
        getProveedores(
          new Request("http://localhost/api/lecturas/proveedores"),
        ),
      () => getAcciones(new Request("http://localhost/api/lecturas/acciones")),
    ];

    for (const llamada of llamadas) {
      const resp = await llamada();
      expect(resp.status).toBe(401);
      const cuerpo = await resp.json();
      expect(cuerpo.error.codigo).toBe("SIN_SESION");
    }
  });

  test("GET /api/lecturas/acciones descubre acciones permitidas por rol con su esquema JSON (hallazgo 7)", async () => {
    const respAgente = await getAcciones(
      solicitudConSesion("/api/lecturas/acciones", "service_agent"),
    );
    expect(respAgente.status).toBe(200);
    const cuerpoAgente = await respAgente.json();
    const idsAgente = cuerpoAgente.acciones.map((a: { id: string }) => a.id);
    expect(idsAgente).toContain("agente.nota");
    expect(idsAgente).toContain("sistema.ping");
    const defNota = cuerpoAgente.acciones.find(
      (a: { id: string }) => a.id === "agente.nota",
    );
    expect(defNota.entradaSchema.type).toBe("object");
    expect(defNota.entradaSchema.properties.resumen).toBeDefined();
    expect(defNota.entradaSchema.properties.referencias).toBeDefined();

    const respCoord = await getAcciones(
      solicitudConSesion("/api/lecturas/acciones", "coordinador"),
    );
    expect(respCoord.status).toBe(200);
    const cuerpoCoord = await respCoord.json();
    const idsCoord = cuerpoCoord.acciones.map((a: { id: string }) => a.id);
    expect(idsCoord).not.toContain("agente.nota");
    expect(idsCoord).toContain("sistema.ping");
  });

  test("GET /api/lecturas/alertas soporta ?desde= y rechaza parámetros inválidos", async () => {
    const soloNuevas = await getAlertas(
      solicitudConSesion(
        `/api/lecturas/alertas?desde=${encodeURIComponent(marcaIntermediaIso)}&excluirCodigo=AGENTE_NOTA`,
      ),
    );
    expect(soloNuevas.status).toBe(200);
    const cuerpo = await soloNuevas.json();
    expect(cuerpo.alertas.map((a: { codigo: string }) => a.codigo)).toEqual([
      "FACTURA_DUPLICADA",
    ]);
    expect(cuerpo.total).toBe(1);
    expect(cuerpo.devueltas).toBe(1);
    expect(cuerpo.truncado).toBe(false);

    const paginada = await getAlertas(
      solicitudConSesion(
        "/api/lecturas/alertas?excluirCodigo=AGENTE_NOTA&limite=1",
      ),
    );
    expect(paginada.status).toBe(200);
    const cuerpoPaginada = await paginada.json();
    expect(cuerpoPaginada.alertas).toHaveLength(1);
    expect(cuerpoPaginada.devueltas).toBe(1);
    expect(cuerpoPaginada.limite).toBe(1);
    expect(cuerpoPaginada.total).toBe(2);
    expect(cuerpoPaginada.truncado).toBe(true);
    expect(cuerpoPaginada.ultimaNotaAgente).toBeDefined();

    const completa = await getAlertas(
      solicitudConSesion(
        "/api/lecturas/alertas?excluirCodigo=AGENTE_NOTA&limite=10",
      ),
    );
    expect(completa.status).toBe(200);
    const cuerpoCompleta = await completa.json();
    expect(cuerpoCompleta.alertas).toHaveLength(2);
    expect(cuerpoCompleta.devueltas).toBe(2);
    expect(cuerpoCompleta.limite).toBe(10);
    expect(cuerpoCompleta.total).toBe(2);
    expect(cuerpoCompleta.truncado).toBe(false);

    const soloBloqueo = await getAlertas(
      solicitudConSesion(
        "/api/lecturas/alertas?nivel=bloqueo&excluirCodigo=AGENTE_NOTA",
      ),
    );
    expect(soloBloqueo.status).toBe(200);
    const cuerpoBloqueo = await soloBloqueo.json();
    expect(cuerpoBloqueo.nivel).toBe("bloqueo");
    expect(
      cuerpoBloqueo.alertas.map((a: { codigo: string }) => a.codigo),
    ).toEqual(["FACTURA_DUPLICADA"]);
    expect(cuerpoBloqueo.total).toBe(1);
    expect(cuerpoBloqueo.devueltas).toBe(1);
    expect(cuerpoBloqueo.truncado).toBe(false);

    const soloAvisoPaginado = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?nivel=aviso&limite=1"),
    );
    expect(soloAvisoPaginado.status).toBe(200);
    const cuerpoAvisoPaginado = await soloAvisoPaginado.json();
    expect(cuerpoAvisoPaginado.nivel).toBe("aviso");
    expect(cuerpoAvisoPaginado.alertas).toHaveLength(1);
    expect(cuerpoAvisoPaginado.alertas[0].nivel).toBe("aviso");
    expect(cuerpoAvisoPaginado.devueltas).toBe(1);
    expect(cuerpoAvisoPaginado.total).toBe(2);
    expect(cuerpoAvisoPaginado.truncado).toBe(true);

    const soloAvisoOperativas = await getAlertas(
      solicitudConSesion(
        "/api/lecturas/alertas?nivel=aviso&excluirCodigo=AGENTE_NOTA",
      ),
    );
    expect(soloAvisoOperativas.status).toBe(200);
    const cuerpoAvisoOperativas = await soloAvisoOperativas.json();
    expect(
      cuerpoAvisoOperativas.alertas.map((a: { codigo: string }) => a.codigo),
    ).toEqual(["ALERTA_ANTERIOR"]);
    expect(cuerpoAvisoOperativas.total).toBe(1);
    expect(cuerpoAvisoOperativas.devueltas).toBe(1);
    expect(cuerpoAvisoOperativas.truncado).toBe(false);

    const soloRevisionAbiertas = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?nivel=revision"),
    );
    expect(soloRevisionAbiertas.status).toBe(200);
    const cuerpoRevisionAbiertas = await soloRevisionAbiertas.json();
    expect(cuerpoRevisionAbiertas.alertas).toEqual([]);
    expect(cuerpoRevisionAbiertas.total).toBe(0);
    expect(cuerpoRevisionAbiertas.devueltas).toBe(0);
    expect(cuerpoRevisionAbiertas.truncado).toBe(false);

    const nivelInvalido = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?nivel=critico"),
    );
    expect(nivelInvalido.status).toBe(400);

    const nivelEnBlanco = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?nivel=%20"),
    );
    expect(nivelEnBlanco.status).toBe(400);

    const nivelVacio = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?nivel="),
    );
    expect(nivelVacio.status).toBe(400);

    const invalida = await getAlertas(
      solicitudConSesion("/api/lecturas/alertas?desde=no-es-fecha"),
    );
    expect(invalida.status).toBe(400);

    const estadoInvalido = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores?estado=desconocido"),
    );
    expect(estadoInvalido.status).toBe(400);

    const wsInexistente = await getTablero(
      solicitudConSesion(
        "/api/lecturas/tablero",
        "service_agent",
        "00000000-0000-4000-8000-000000000000",
      ),
    );
    expect(wsInexistente.status).toBe(404);
  });

  test("GET /api/lecturas/alertas cuenta el total en la misma instantánea que las filas", async () => {
    // Otra conexión confirma una alerta nueva justo después de la consulta de
    // filas. Con una lectura en instantánea, el conteo no la ve y la respuesta
    // queda coherente: devueltas = total y truncado = false.
    let insertada: string | undefined;
    usarPausaDeInstantaneaEnPruebas(async (consultas) => {
      if (consultas !== 1 || insertada) return;
      insertada = await conTransaccion(async (tx) => {
        const fila = await tx.query<{ id: string }>(
          `insert into alertas (workspace_id, nivel, codigo, mensaje, datos, estado, creado_en)
           values ($1, 'aviso', 'ALERTA_CONCURRENTE', 'Alerta escrita a mitad de la lectura', '{}'::jsonb, 'abierta', '2026-12-12T13:00:00Z')
           returning id`,
          [workspaceId],
        );
        return { confirmar: true, valor: fila.rows[0].id };
      });
    });
    try {
      const respuesta = await getAlertas(
        solicitudConSesion(
          "/api/lecturas/alertas?excluirCodigo=AGENTE_NOTA&limite=10",
        ),
      );
      expect(respuesta.status).toBe(200);
      const cuerpo = await respuesta.json();
      expect(insertada).toBeDefined();
      expect(cuerpo.devueltas).toBe(cuerpo.alertas.length);
      expect(cuerpo.total).toBe(cuerpo.devueltas);
      expect(cuerpo.truncado).toBe(false);
    } finally {
      usarPausaDeInstantaneaEnPruebas(undefined);
      if (insertada) {
        await conTransaccion(async (tx) => {
          await tx.query("delete from alertas where id = $1", [insertada]);
          return { confirmar: true, valor: undefined };
        });
      }
    }
  });

  test("agente.nota rechaza campos extra y referencias fuera de límite", async () => {
    const demasiadasRefs = await ejecutar({
      workspaceId,
      actionId: "agente.nota",
      payload: {
        resumen: "Prueba de límites",
        referencias: Array.from({ length: 21 }, (_, i) => `ref-${i}`),
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-nota-muchas-refs"),
      usuario: { id: "demo-service_agent", rol: "service_agent" },
    });
    expect(demasiadasRefs.ok).toBe(false);
    expect(demasiadasRefs.error?.codigo).toBe("ENTRADA_INVALIDA");

    const campoExtra = await ejecutar({
      workspaceId,
      actionId: "agente.nota",
      payload: {
        resumen: "Prueba estricta",
        referencias: [],
        origen: "forjado",
      },
      mode: "simulate",
      idempotencyKey: llaveDePrueba("agente-nota-campo-extra"),
      usuario: { id: "demo-service_agent", rol: "service_agent" },
    });
    expect(campoExtra.ok).toBe(false);
    expect(campoExtra.error?.codigo).toBe("ENTRADA_INVALIDA");
  });
});

describe("integración real cliente del agente → sesionDesdeCabeceras (Bearer)", () => {
  test("las cabeceras reales de construirCabeceras autentican como service_agent en lib/sesion.ts y rechazan token malo, corto o ausente", async () => {
    const tokenAnterior = process.env.CONTROL_VIVO_AGENTE_TOKEN;
    const wsAnterior = process.env.CONTROL_VIVO_AGENTE_WORKSPACE;

    const tokenValido = randomBytes(24).toString("hex"); // 48 chars (>= 32), sin espacios
    const tokenEquivocado = randomBytes(24).toString("hex");
    const tokenCorto = randomBytes(10).toString("hex"); // 20 chars (< 32)

    try {
      process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenValido;
      process.env.CONTROL_VIVO_AGENTE_WORKSPACE = workspaceId;

      // 1. Token válido construido por el cliente real → sesionDesdeCabeceras real devuelve service_agent + workspace del agente (incluso con NODE_ENV=production)
      const cabecerasValidas = construirCabeceras(process.env, false);
      expect(cabecerasValidas.ok).toBe(true);
      if (!cabecerasValidas.ok) {
        throw new Error("cabecerasValidas debe ser ok");
      }
      const reqValida = new Request("http://localhost/api/lecturas/tablero", {
        headers: cabecerasValidas.cabeceras,
      });
      const sesionValida = await sesionDesdeCabeceras(
        reqValida.headers,
        sinCookieNavegador,
        {
          NODE_ENV: "production",
          CONTROL_VIVO_AGENTE_TOKEN: tokenValido,
          CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
        },
      );
      expect(sesionValida).toEqual({
        usuario: { id: "agente", rol: "service_agent" },
        workspaceId: workspaceId.toLowerCase(),
        nombre: "Agente de Control Vivo",
        procedencia: "token",
      });

      // Además, esa misma petición real sirve GET /api/lecturas/tablero con 200
      const respTablero = await getTablero(reqValida);
      expect(respTablero.status).toBe(200);
      const tablero = await respTablero.json();
      expect(tablero.workspaceId).toBe(workspaceId.toLowerCase());

      // 2. Token equivocado construido por el cliente real → sin sesión
      const cabecerasMalas = construirCabeceras(
        { CONTROL_VIVO_AGENTE_TOKEN: tokenEquivocado },
        false,
      );
      expect(cabecerasMalas.ok).toBe(true);
      if (cabecerasMalas.ok) {
        const sesionMala = await sesionDesdeCabeceras(
          new Headers(cabecerasMalas.cabeceras),
          sinCookieNavegador,
          {
            NODE_ENV: "production",
            CONTROL_VIVO_AGENTE_TOKEN: tokenValido,
            CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
          },
        );
        expect(sesionMala).toBeUndefined();
      }

      // 3. Token corto (< 32 caracteres) en servidor y cliente → sin sesión
      process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenCorto;
      const cabecerasCortas = construirCabeceras(process.env, false);
      expect(cabecerasCortas.ok).toBe(true);
      if (cabecerasCortas.ok) {
        const sesionCorta = await sesionDesdeCabeceras(
          new Headers(cabecerasCortas.cabeceras),
          sinCookieNavegador,
          {
            NODE_ENV: "production",
            CONTROL_VIVO_AGENTE_TOKEN: tokenCorto,
            CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
          },
        );
        expect(sesionCorta).toBeUndefined();
      }

      // 4. Sin cabecera Authorization → sin sesión
      process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenValido;
      const sesionSinCabecera = await sesionDesdeCabeceras(
        new Headers(),
        sinCookieNavegador,
        {
          NODE_ENV: "production",
          CONTROL_VIVO_AGENTE_TOKEN: tokenValido,
          CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
        },
      );
      expect(sesionSinCabecera).toBeUndefined();
    } finally {
      if (tokenAnterior === undefined) {
        delete process.env.CONTROL_VIVO_AGENTE_TOKEN;
      } else {
        process.env.CONTROL_VIVO_AGENTE_TOKEN = tokenAnterior;
      }
      if (wsAnterior === undefined) {
        delete process.env.CONTROL_VIVO_AGENTE_WORKSPACE;
      } else {
        process.env.CONTROL_VIVO_AGENTE_WORKSPACE = wsAnterior;
      }
    }
  });
});

test("proveedores reconoce el alta histórica SECOP y rechaza un documento personal aun con nombre societario", async () => {
  const ws = await base.crearWorkspace();
  const nit = "900123456-8";
  const razonSocial = "Red Ficticia de Acueductos S.A. E.S.P.";
  const alta = await ejecutar({
    workspaceId: ws,
    actionId: "proveedor.inscribir",
    usuario: { id: "reproduccion-coordinador", rol: "coordinador" },
    mode: "commit",
    idempotencyKey: `reproduccion:v1:proveedor:${nit}`,
    payload: {
      nit,
      razonSocial,
      fechaConstitucion: "2015-05-01",
      actividadCiiu: "3600",
      representanteLegal: "No disponible",
      beneficiariosFinales: [],
      contratosPrevios: 0,
    },
  });
  expect(alta.ok).toBe(true);
  await conTransaccion(async (tx) => {
    await tx.query(
      `with actor as (
      insert into actores (workspace_id,nombre,tipo,nit)
      values ($1,'Fondo de prueba','publico','900111222-3') returning id
    ), rubro as (
      insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps)
      values ($1,'AGU-01','Agua','Humanitario',1,4000) returning id
    )
    insert into asignaciones (workspace_id,rubro_id,actor_id,proveedor_id,concepto,municipio,monto_cop,estado,solicitada_por)
    select $1,rubro.id,actor.id,$2,'Suministros de prueba','Pereira',1000000,'apartada','prueba'
    from rubro cross join actor`,
      [ws, alta.datos.proveedorId],
    );
    return { confirmar: true, valor: null };
  });
  const consultar = async () => {
    const resp = await getProveedores(
      solicitudConSesion("/api/lecturas/proveedores", "service_agent", ws),
    );
    expect(resp.status).toBe(200);
    const datos = await resp.json();
    expect(JSON.stringify(datos)).not.toContain(nit);
    const pendientes = await getPendientes(
      solicitudConSesion("/api/lecturas/pendientes", "service_agent", ws),
    );
    expect(pendientes.status).toBe(200);
    const { asignacionesAbiertas } = await pendientes.json();
    expect(asignacionesAbiertas[0]).toMatchObject({
      proveedorId: alta.datos.proveedorId,
      proveedorEsPersonaJuridica: datos.proveedores[0].esPersonaJuridica,
    });
    expect(JSON.stringify(asignacionesAbiertas)).not.toContain(nit);
    return datos.proveedores[0];
  };
  expect(await consultar()).toMatchObject({
    nombre: razonSocial,
    esPersonaJuridica: true,
  });
  await conTransaccion(async (tx) => {
    await tx.query(
      `update proveedores set verificacion=verificacion || '{"tipoDocumento":"CC"}'::jsonb where workspace_id=$1`,
      [ws],
    );
    return { confirmar: true, valor: null };
  });
  expect(await consultar()).toMatchObject({
    nombre: razonSocial,
    esPersonaJuridica: false,
  });
});
