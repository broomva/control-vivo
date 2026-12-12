/**
 * Casos T7 y T8 del carril de QA (docs/casos/resultados-esperados.md): el reto
 * pide que una compra con sobrecosto se detenga antes de que el dinero se
 * mueva. La regla está en packages/ontology/src/precios.ts:
 *
 *   precio > mediana × 2          → bloqueado · SOBRECOSTO
 *   precio > p75 × 1,10           → revision  · PRECIO_SOBRE_REFERENCIA
 *   lo demás o sin referencia     → sin alerta de precio
 *
 * En ab1bf14 la regla existe, pero asignacion.crear no la llama: las pruebas
 * que esperan una alerta van con test.failing y pasan a test cuando se conecte.
 *
 * Banda ficticia de colchonetas: n 40, p25 $60.000, mediana $70.000,
 * p75 $80.000. Umbral de revisión $88.000; umbral de bloqueo $140.000.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import type { ResultadoAccion } from "@control-vivo/ontology";
import { conTransaccion, ejecutar } from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 60_000;
/** Una descripción que la tabla del catálogo clasifica como colchoneta_190cm. */
const COLCHONETA =
  "gsf01 colchoneta cremallera en l 80x190x13cm zona 3 pl ref 28019013";

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into precios_referencia
         (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
          fuente_dataset, fuente_nombre, desde, hasta)
       values ('colchoneta_190cm', 'colchoneta sencilla', 'unidad', 40, 0, 60000, 70000, 80000,
               'prueba-qa', 'Fuente ficticia de QA', '2024-01-01', '2026-11-30')
       on conflict (item_clave, unidad) do update
         set n = excluded.n, p25_cop = excluded.p25_cop,
             mediana_cop = excluded.mediana_cop, p75_cop = excluded.p75_cop`,
    );
    return { confirmar: true, valor: null };
  });
}, espera);
afterAll(async () => {
  await base.cerrar();
}, espera);

function accion(workspaceId: string, actionId: string, payload: unknown) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol: "ordenador", id: "ordenador" },
    mode: "commit",
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

/** 30 unidades al precio dado, en un rubro con cupo de sobra. */
async function asignarColchonetas(
  precioUnitario: number,
  concepto = COLCHONETA,
): Promise<ResultadoAccion> {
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
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo del Alba','publico','900123455-0') returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
         values ($1,'AYUDA_NO_ALIMENTARIA','Ayuda no alimentaria','Atención',2,10000,0) returning id
       ), proveedor as (
         insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
         values ($1,'900123456-8','Colchones del Alba S.A.S.','2015-02-10','1399','precalificado',500000000) returning id
       )
       select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila };
  });
  const aporte = await accion(workspaceId, "presupuesto.comprometer", {
    actorId: ids.actorId,
    montoCop: "100000000",
    soporte: "Acta del fondo",
  });
  expect(aporte.decision).toBe("permitido");
  return accion(workspaceId, "asignacion.crear", {
    rubroId: ids.rubroId,
    actorId: ids.actorId,
    proveedorId: ids.proveedorId,
    concepto,
    municipio: "Villa Alba",
    montoCop: String(precioUnitario * 30),
    cantidad: "30",
    unidad: "Unidades",
    precioUnitarioCop: String(precioUnitario),
  });
}

const codigos = (r: ResultadoAccion) => r.alertas.map((a) => a.codigo);
const ALERTAS_DE_PRECIO = ["SOBRECOSTO", "PRECIO_SOBRE_REFERENCIA"];

test.failing(
  "T7: colchoneta a $150.000 (más de 2 veces la mediana) se bloquea al asignar",
  async () => {
    const resultado = await asignarColchonetas(150_000);
    expect(resultado.decision).toBe("bloqueado");
    expect(codigos(resultado)).toContain("SOBRECOSTO");
  },
  espera,
);

test.failing(
  "T7: colchoneta a $95.000 (sobre el p75 más 10 %) queda en revisión al asignar",
  async () => {
    const resultado = await asignarColchonetas(95_000);
    expect(resultado.decision).toBe("revision");
    expect(codigos(resultado)).toContain("PRECIO_SOBRE_REFERENCIA");
  },
  espera,
);

test.failing(
  "T7 borde: $140.000, justo 2 veces la mediana, pide revisión y no bloquea",
  async () => {
    const resultado = await asignarColchonetas(140_000);
    expect(resultado.decision).toBe("revision");
    expect(codigos(resultado)).toContain("PRECIO_SOBRE_REFERENCIA");
    expect(codigos(resultado)).not.toContain("SOBRECOSTO");
  },
  espera,
);

test(
  "T8: $85.000 y $88.000, sobre el p75 pero dentro de la tolerancia, pasan sin alerta de precio",
  async () => {
    for (const precio of [85_000, 88_000]) {
      const resultado = await asignarColchonetas(precio);
      expect(resultado.decision).toBe("permitido");
      for (const codigo of ALERTAS_DE_PRECIO)
        expect(codigos(resultado)).not.toContain(codigo);
    }
  },
  espera,
);

test(
  "control: un concepto sin referencia en el catálogo no se juzga por precio",
  async () => {
    const resultado = await asignarColchonetas(150_000, "Colchonetas varias");
    expect(resultado.decision).not.toBe("bloqueado");
    for (const codigo of ALERTAS_DE_PRECIO)
      expect(codigos(resultado)).not.toContain(codigo);
  },
  espera,
);
