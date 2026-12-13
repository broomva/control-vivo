import { createHash } from "node:crypto";
import {
  copATexto,
  copDesdeTexto,
  esPersonaJuridica,
  partePublica,
  type RegistroParte,
} from "@control-vivo/ontology";
import { conInstantanea, type Tx } from "../db";
import { ITEMS_REFERENCIA, normalizarItem } from "../precios/catalogo";
import { facturaCuentaComoFacturada } from "./facturado";

interface Compra {
  id: string;
  estado: "apartada" | "contratada" | "pagada" | "anulada";
  rubro: string;
  concepto: string;
  monto_cop: string;
  actor_id: string;
  proveedor_id: string;
  creado_en: Date;
}

interface Movimiento {
  asignacion_id: string;
  id: string;
  creado_en: Date;
  monto_cop: string | null;
  clase: "factura" | "recibido" | "pago";
}

const ESPACIO_HASH_PARTE = "control-vivo:ocds:parte:v1";

function idParteMesa(
  rol: "buyer" | "supplier",
  workspaceId: string,
  parteId: string,
): string {
  const resumen = createHash("sha256")
    .update(`${ESPACIO_HASH_PARTE}|${rol}|mesa|${workspaceId}|${parteId}`)
    .digest("hex")
    .slice(0, 16);
  return `CO-HASH-${resumen}`;
}

// OCDS exige números JSON. Bun y Node 24 permiten escribir los dígitos
// directamente, incluso por encima del máximo entero seguro de Number.
function valor(monto: string) {
  const json = JSON as JSON & { rawJSON(texto: string): { rawJSON: string } };
  return {
    amount: json.rawJSON(copATexto(copDesdeTexto(monto))),
    currency: "COP",
  };
}

async function cargarPartes(tx: Tx, workspaceId: string) {
  const { rows } = await tx.query<RegistroParte>(
    `select 'aportante' as clase, id, nombre, tipo, null::jsonb as verificacion
       from actores where workspace_id = $1
     union all
     select 'proveedor', id, razon_social, null, verificacion
       from proveedores where workspace_id = $1`,
    [workspaceId],
  );
  return new Map(
    rows.map((r) => [
      `${r.clase}:${r.id}`,
      { ...partePublica(r), juridica: esPersonaJuridica(r) },
    ]),
  );
}

/** La clave identifica al registro, incluso si comparte documento con otra parte.
 * Devuelve `{}` cuando el nombre no es publicable (por ejemplo un documento). */
export async function leerPartes(tx: Tx, workspaceId: string) {
  const partes = await cargarPartes(tx, workspaceId);
  return (clase: RegistroParte["clase"], id: string) => {
    const parte = partes.get(`${clase}:${id}`);
    return parte?.publica ? { name: parte.nombre } : {};
  };
}

/** Solo para exportación OCDS: sustituye nombres rechazados por una etiqueta neutra. */
async function leerPartesOcds(tx: Tx, workspaceId: string) {
  const partes = await cargarPartes(tx, workspaceId);
  return (clase: RegistroParte["clase"], id: string) => {
    const parte = partes.get(`${clase}:${id}`);
    if (!parte) return {};
    if (parte.publica) return { name: parte.nombre };
    return {
      name:
        clase === "proveedor" && !parte.juridica
          ? "Persona natural"
          : "Nombre reservado",
    };
  };
}

function ejecucion(movimientos: Movimiento[], payee: { id: string }) {
  const milestones = [];
  const transactions = [];
  for (const fila of movimientos) {
    const fecha = fila.creado_en.toISOString();
    if (fila.clase === "pago") {
      if (fila.monto_cop === null) throw new Error("Pago sin monto");
      transactions.push({
        id: fila.id,
        date: fecha,
        value: valor(fila.monto_cop),
        payee,
      });
    } else {
      milestones.push({
        id: fila.id,
        title:
          fila.clase === "factura"
            ? "Registro de factura"
            : "Registro de recibido",
        dateMet: fecha,
        status: "met",
      });
    }
  }
  return {
    milestones: milestones.length ? milestones : undefined,
    transactions: transactions.length ? transactions : undefined,
  };
}

/** Una entrega por asignación. Sin compras no hay paquete válido en OCDS 1.1. */
export function leerPaqueteOcds(workspaceId: string, uri: string) {
  return conInstantanea(async (tx) => {
    const { rows: compras } = await tx.query<Compra>(
      `select a.id, a.estado, r.nombre as rubro, a.concepto, a.monto_cop,
              a.actor_id, a.proveedor_id, a.creado_en
         from asignaciones a
         join rubros r on r.workspace_id = a.workspace_id and r.id = a.rubro_id
        where a.workspace_id = $1 order by a.creado_en, a.id`,
      [workspaceId],
    );
    if (!compras.length) return undefined;
    const nombre = await leerPartesOcds(tx, workspaceId);
    // Una fila por hecho, sin multiplicar los pagos por el número de recibidos.
    const { rows } = await tx.query<Movimiento>(
      `select 'factura' as clase, f.asignacion_id, f.id, f.creado_en, null::bigint as monto_cop
         from facturas f
         join asignaciones a on a.workspace_id = f.workspace_id and a.id = f.asignacion_id
        where f.workspace_id = $1 and ${facturaCuentaComoFacturada()}
       union all
       select 'recibido', asignacion_id, id, creado_en, null
         from recibidos where workspace_id = $1
       union all
       select 'pago', asignacion_id, id, creado_en, monto_cop
         from pagos where workspace_id = $1
       order by creado_en, id`,
      [workspaceId],
    );
    const porCompra = Map.groupBy(rows, (fila) => fila.asignacion_id);
    // Fechar el corte, no la petición. Dos descargas del mismo corte
    // conservan los identificadores de entrega.
    const {
      rows: [ultimo],
    } = await tx.query<{ creado_en: Date }>(
      `select creado_en from spine_events
        where workspace_id = $1 and decision <> 'bloqueado'
        order by seq desc limit 1`,
      [workspaceId],
    );
    const publishedDate = (
      ultimo ?? compras[compras.length - 1]
    ).creado_en.toISOString();
    const releases = compras.map((a) => {
      const ocid = `ocds-provisional-${a.id}`;
      // Identificadores estables por parte con hash determinista, sin exponer documentos ni UUID.
      const buyer = { id: idParteMesa("buyer", workspaceId, a.actor_id) };
      const supplier = {
        id: idParteMesa("supplier", workspaceId, a.proveedor_id),
      };
      const clave = normalizarItem(a.concepto);
      const item = ITEMS_REFERENCIA.find((i) => i.clave === clave);
      const items = item
        ? [{ id: item.clave, description: item.nombre }]
        : undefined;
      const value = valor(a.monto_cop);
      const contratada = a.estado === "contratada" || a.estado === "pagada";
      const anulada = a.estado === "anulada";
      const movimientos = porCompra.get(a.id);
      const tag = [anulada ? "awardCancellation" : "award"];
      if (contratada) tag.push("contract");
      if (contratada && movimientos) tag.push("implementation");
      return {
        ocid,
        id: `${ocid}/${publishedDate}`,
        date: publishedDate,
        tag,
        initiationType: "tender",
        language: "es",
        parties: [
          { ...buyer, roles: ["buyer"], ...nombre("aportante", a.actor_id) },
          {
            ...supplier,
            roles: ["supplier"],
            ...nombre("proveedor", a.proveedor_id),
          },
        ],
        buyer,
        planning: { budget: { description: a.rubro } },
        awards: [
          {
            id: a.id,
            status: anulada ? "cancelled" : contratada ? "active" : "pending",
            suppliers: [supplier],
            value,
            items,
          },
        ],
        contracts: contratada
          ? [
              {
                id: a.id,
                awardID: a.id,
                value,
                items,
                implementation: movimientos
                  ? ejecucion(movimientos, supplier)
                  : undefined,
              },
            ]
          : undefined,
      };
    });
    return {
      uri,
      version: "1.1",
      publisher: { name: "Control Vivo" },
      publishedDate,
      releases,
    };
  });
}
