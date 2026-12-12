/**
 * "Facturado" en el tablero: solo soporte validado sobre asignaciones vivas.
 * Las dos reproducciones de la revisión independiente (una factura retenida
 * contaba como facturada, y seguía contando tras anular la asignación) y una
 * prueba de que el tablero, el flujo y las alertas cuentan lo mismo.
 * Estado construido solo con acciones, sobre PostgreSQL real.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  digitoVerificacionNit,
  type ResultadoAccion,
  type Rol,
} from "@control-vivo/ontology";
import { conLectura, ejecutar } from "../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../pruebas";
import { leerTablero } from "../tablero";
import { flujoDelFondo } from "./flujo";

let base: BaseDePrueba;
const espera = 60_000;
beforeAll(async () => {
  base = await prepararBaseDePrueba();
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

const nit = (numero: string) => `${numero}-${digitoVerificacionNit(numero)}`;

/** Cada resultado comprometido, para contar las alertas que dejó. */
type Bitacora = ResultadoAccion[];

async function accion(
  bitacora: Bitacora,
  workspaceId: string,
  actionId: string,
  payload: unknown,
  rol: Rol,
) {
  const r = await ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol, id: rol },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
  if (r.decision === "bloqueado") {
    throw new Error(
      `${actionId} bloqueado: ${JSON.stringify(r.error ?? r.alertas)}`,
    );
  }
  bitacora.push(r);
  return r;
}

/** 100 M comprometidos, AGUA con 60 % y ALOJAMIENTO con 40 %. */
async function espacio(nombre: string) {
  const bitacora: Bitacora = [];
  const ws = await base.crearWorkspace(nombre);
  const hacer = (actionId: string, payload: unknown, rol: Rol) =>
    accion(bitacora, ws, actionId, payload, rol);
  const actor = await hacer(
    "actor.registrar",
    {
      nombre: "Gobernación del Valle Alto",
      tipo: "publico",
      nit: nit("800300400"),
    },
    "coordinador",
  );
  const actorId = actor.datos.actorId as string;
  await hacer(
    "presupuesto.comprometer",
    { actorId, montoCop: "100000000", soporte: "Decreto del Valle Alto" },
    "coordinador",
  );
  const rubro = async (codigo: string, nombreRubro: string, urgencia: number) =>
    (
      await hacer(
        "rubro.crear",
        {
          codigo,
          nombre: nombreRubro,
          frente: "Atención",
          urgencia,
          pisoBps: 0,
        },
        "coordinador",
      )
    ).datos.rubroId as string;
  const agua = await rubro("AGUA", "Agua y saneamiento", 1);
  const alojamiento = await rubro("ALOJAMIENTO", "Alojamiento temporal", 2);
  await hacer(
    "topes.definir",
    {
      reparto: [
        { rubroId: agua, bps: 6000 },
        { rubroId: alojamiento, bps: 4000 },
      ],
      motivo: "Reparto inicial",
    },
    "coordinador",
  );

  let facturas = 0;
  /** Una asignación aprobada (contratada) a un proveedor nuevo en el espacio. */
  async function contrato(
    rubroId: string,
    razonSocial: string,
    numeroNit: string,
    actividadCiiu: string,
    montoCop: string,
  ) {
    const proveedor = await hacer(
      "proveedor.inscribir",
      {
        nit: nit(numeroNit),
        razonSocial,
        actividadCiiu,
        fechaConstitucion: "2015-05-02",
        representanteLegal: "Representante de prueba",
        beneficiariosFinales: ["Beneficiario de prueba"],
        contratosPrevios: 3,
      },
      "ordenador",
    );
    const creada = await hacer(
      "asignacion.crear",
      {
        rubroId,
        actorId,
        proveedorId: proveedor.datos.proveedorId,
        concepto: "Suministros de emergencia",
        municipio: "Valle Alto",
        montoCop,
        cantidad: "30",
        unidad: "Unidad",
      },
      "ordenador",
    );
    const asignacionId = creada.datos.asignacionId as string;
    await hacer("asignacion.aprobar", { asignacionId }, "aprobador");
    return {
      asignacionId,
      facturar: async (monto: string) => {
        facturas += 1;
        const r = await hacer(
          "factura.registrar",
          {
            asignacionId,
            nitEmisor: nit(numeroNit),
            numero: `FV-${facturas}`,
            cufe: facturas.toString(16).padStart(96, "c"),
            montoCop: monto,
            fecha: "2026-03-01",
          },
          "ordenador",
        );
        return {
          facturaId: r.datos.facturaId as string,
          estado: r.datos.estado as string,
        };
      },
    };
  }

  return { ws, bitacora, hacer, agua, alojamiento, contrato };
}

async function tablero(ws: string) {
  const t = await leerTablero(ws);
  if (!t) throw new Error("espacio inexistente");
  return t;
}

async function etapas(ws: string) {
  const flujo = await flujoDelFondo(ws);
  if (!flujo) throw new Error("espacio inexistente");
  return Object.fromEntries(
    flujo.nodos
      .filter((n) => n.capa === "etapa")
      .map((n) => [n.id, BigInt(n.valorCop)]),
  );
}

describe("facturado en el tablero", () => {
  test(
    "una factura retenida de 10 M no es facturado: aparece en revisión",
    async () => {
      const { ws, alojamiento, contrato } = await espacio("Valle Retenida");
      // Actividad 3110 (muebles) no corresponde al rubro de alojamiento.
      const colchones = await contrato(
        alojamiento,
        "Muebles del Valle S.A.S.",
        "900700800",
        "3110",
        "10000000",
      );
      const factura = await colchones.facturar("10000000");
      expect(factura.estado).toBe("en_revision");

      const t = await tablero(ws);
      expect(t.facturadoCop).toBe("0");
      expect(t.facturadoEnRevisionCop).toBe("10000000");
    },
    espera,
  );

  test(
    "liberada y luego anulada la asignación, la factura deja de ser facturado",
    async () => {
      const { ws, hacer, alojamiento, contrato } =
        await espacio("Valle Anulada");
      const colchones = await contrato(
        alojamiento,
        "Muebles de la Loma S.A.S.",
        "900700801",
        "3110",
        "10000000",
      );
      const factura = await colchones.facturar("10000000");
      expect(factura.estado).toBe("en_revision");

      await hacer(
        "factura.resolver",
        {
          facturaId: factura.facturaId,
          decision: "liberar",
          motivo: "Soporte revisado",
        },
        "aprobador",
      );
      const liberada = await tablero(ws);
      expect(liberada.facturadoCop).toBe("10000000");
      expect(liberada.facturadoEnRevisionCop).toBe("0");

      await hacer(
        "asignacion.anular",
        { asignacionId: colchones.asignacionId, motivo: "Compra cancelada" },
        "coordinador",
      );
      const anulada = await tablero(ws);
      expect(anulada.facturadoCop).toBe("0");
      expect(anulada.facturadoEnRevisionCop).toBe("0");
      expect(await etapas(ws)).toEqual({ "etapa:disponible": 100000000n });
    },
    espera,
  );

  test(
    "el tablero, el flujo y las alertas cuentan lo mismo",
    async () => {
      const { ws, bitacora, hacer, agua, alojamiento, contrato } =
        await espacio("Valle Cuadrado");
      const aguas = await contrato(
        agua,
        "Aguas del Valle S.A.S.",
        "900700802",
        "3600",
        "30000000",
      );
      const validada = await aguas.facturar("12000000");
      expect(validada.estado).toBe("registrada");

      const muebles = await contrato(
        alojamiento,
        "Muebles del Río S.A.S.",
        "900700803",
        "3110",
        "20000000",
      );
      const retenida = await muebles.facturar("7000000");
      const rechazada = await muebles.facturar("5000000");
      expect([retenida.estado, rechazada.estado]).toEqual([
        "en_revision",
        "en_revision",
      ]);
      await hacer(
        "factura.resolver",
        {
          facturaId: rechazada.facturaId,
          decision: "rechazar",
          motivo: "Soporte inválido",
        },
        "aprobador",
      );

      const t = await tablero(ws);
      const e = await etapas(ws);
      // Sin recibidos ni pagos: el tramo facturado del flujo es el facturado.
      expect(t.facturadoCop).toBe("12000000");
      expect(BigInt(t.facturadoCop)).toBe(
        (e["etapa:facturado"] ?? 0n) +
          (e["etapa:recibido"] ?? 0n) +
          (e["etapa:pagado"] ?? 0n),
      );
      expect(t.facturadoEnRevisionCop).toBe("7000000");
      expect(BigInt(t.facturadoEnRevisionCop)).toBe(
        e["etapa:en-revision"] ?? 0n,
      );

      // Las alertas abiertas son las que dejaron las acciones, ni una más.
      const emitidas = bitacora.reduce((n, r) => n + r.alertas.length, 0);
      expect(t.alertasAbiertas).toBe(emitidas);

      // Y el dinero en revisión es el de las facturas con alerta abierta
      // que siguen en revisión: la rechazada no cuenta.
      const conAlerta = await conLectura(async (tx) => {
        const { rows } = await tx.query<{ total: string }>(
          `select coalesce(sum(f.monto_cop), 0)::text as total from facturas f
            where f.workspace_id = $1 and f.estado = 'en_revision'
              and exists (select 1 from alertas al
                           where al.workspace_id = f.workspace_id and al.estado = 'abierta'
                             and al.datos->>'facturaId' = f.id::text)`,
          [ws],
        );
        return rows[0].total;
      });
      expect(conAlerta).toBe(t.facturadoEnRevisionCop);
    },
    espera,
  );
});
