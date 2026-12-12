/**
 * Precio de referencia en `asignacion.crear`, con bandas sembradas en el
 * esquema de prueba (sin fuente real). Banda de kit de aseo por unidad:
 * n = 40, mediana $10.000, p75 $12.000. Umbral de revisión: p75 + 10 % =
 * $13.200. Umbral de bloqueo: 2 × mediana = $20.000. Ambos inclusivos: el
 * umbral mismo todavía pasa; un peso más, no.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { conLectura, conTransaccion, ejecutar } from "../../index";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../pruebas";

let base: BaseDePrueba;
const espera = 60_000;

// Descripciones de la tabla curada (packages/kernel/src/precios/descripciones.ts).
const KIT = "GSF01 - KIT DE ASEO HOMBRE";
const BOTIQUIN_A = "GSF01 BOTIQUIN TIPO A";
const BOTIQUIN_B = "GSF01 BOTIQUIN TIPO B";

beforeAll(async () => {
  base = await prepararBaseDePrueba();
  await conTransaccion(async (tx) => {
    await tx.query(
      `insert into precios_referencia
         (item_clave, nombre, unidad, n, descartadas, p25_cop, mediana_cop, p75_cop,
          fuente_dataset, fuente_nombre, desde, hasta)
       values
         ('kit_aseo', 'kit de aseo personal', 'unidad', 40, 3, 8000, 10000, 12000,
          'prueba-1', 'Fuente de prueba', '2023-01-10', '2026-11-27'),
         ('botiquin_tipo_a', 'botiquín tipo A', 'unidad', 29, 0, 50000, 60000, 70000,
          'prueba-1', 'Fuente de prueba', '2023-01-10', '2026-11-27')`,
    );
    return { confirmar: true, valor: null };
  });
}, espera);

afterAll(async () => {
  await base.cerrar();
}, espera);

interface Espacio {
  workspaceId: string;
  actorId: string;
  rubroId: string;
  proveedorId: string;
}

async function prepararEspacio(): Promise<Espacio> {
  const workspaceId = await base.crearWorkspace();
  const ids = await conTransaccion(async (tx) => {
    const {
      rows: [fila],
    } = await tx.query<Omit<Espacio, "workspaceId">>(
      `with actor as (
         insert into actores (workspace_id,nombre,tipo,nit) values ($1,'Fondo de la Colina','publico','900123455-0') returning id
       ), rubro as (
         insert into rubros (workspace_id,codigo,nombre,frente,urgencia,tope_bps,piso_bps)
         values ($1,'ALOJAMIENTO','Alojamiento temporal','Atención',2,10000,0) returning id
       ), proveedor as (
         insert into proveedores (workspace_id,nit,razon_social,fecha_constitucion,actividad_ciiu,estado,monto_maximo_cop)
         values ($1,'900123456-8','Suministros de la Colina S.A.S.','2015-01-01','4111','precalificado',500000000) returning id
       )
       select actor.id as "actorId", rubro.id as "rubroId", proveedor.id as "proveedorId" from actor,rubro,proveedor`,
      [workspaceId],
    );
    return { confirmar: true, valor: fila };
  });
  const espacio = { workspaceId, ...ids };
  const aporte = await accion(espacio, "presupuesto.comprometer", {
    actorId: ids.actorId,
    montoCop: "10000000",
    soporte: "Acta del fondo",
  });
  expect(aporte.decision).toBe("permitido");
  return espacio;
}

function accion(
  { workspaceId }: Espacio,
  actionId: string,
  payload: unknown,
  mode: "commit" | "simulate" = "commit",
) {
  return ejecutar({
    workspaceId,
    actionId,
    payload,
    usuario: { rol: "ordenador", id: "ordenador" },
    mode,
    idempotencyKey: llaveDePrueba(crypto.randomUUID()),
  });
}

function asignar(
  espacio: Espacio,
  concepto: string,
  precioUnitarioCop: string,
  mode: "commit" | "simulate" = "commit",
  unidad: string | null = "Unidad",
) {
  return accion(
    espacio,
    "asignacion.crear",
    {
      rubroId: espacio.rubroId,
      actorId: espacio.actorId,
      proveedorId: espacio.proveedorId,
      concepto,
      municipio: "La Colina",
      montoCop: precioUnitarioCop,
      cantidad: "1",
      unidad: unidad ?? undefined,
      precioUnitarioCop,
    },
    mode,
  );
}

const codigos = (r: { alertas: { codigo: string }[] }) =>
  r.alertas.map((a) => a.codigo);

let espacio: Espacio;
beforeAll(async () => {
  espacio = await prepararEspacio();
}, espera);

describe("asignacion.crear con precio de referencia", () => {
  test(
    "bloqueo: más de 2 veces la mediana es SOBRECOSTO y la acción se bloquea",
    async () => {
      const r = await asignar(espacio, KIT, "25000");
      expect(r.decision).toBe("bloqueado");
      expect(codigos(r)).toEqual(["SOBRECOSTO"]);
      expect(r.alertas[0].nivel).toBe("bloqueo");
      expect(r.alertas[0].mensaje).toContain("Sobrecosto");
    },
    espera,
  );

  test(
    "revision: sobre p75 + 10 % la asignación se aparta con PRECIO_SOBRE_REFERENCIA",
    async () => {
      const r = await asignar(espacio, KIT, "15000");
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SOBRE_REFERENCIA"]);
      expect(r.datos.asignacionId).toBeString();
    },
    espera,
  );

  test(
    "dentro: un precio normal no agrega alertas",
    async () => {
      const r = await asignar(espacio, KIT, "10000");
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "sin_referencia: un ítem de la tabla sin banda no es alarma",
    async () => {
      const r = await asignar(espacio, BOTIQUIN_B, "900000");
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "sin_referencia: un concepto que no está en la tabla no es alarma",
    async () => {
      const r = await asignar(espacio, "Kit de aseo personal", "900000");
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "sin_referencia: una banda con menos de 30 compras no compara",
    async () => {
      const r = await asignar(espacio, BOTIQUIN_A, "900000");
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "sin unidad no hay comparación",
    async () => {
      const r = await asignar(espacio, KIT, "900000", "commit", null);
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "umbrales al peso: 13.200 dentro, 13.201 revisión, 20.000 revisión, 20.001 bloqueo",
    async () => {
      const casos: [string, string][] = [
        ["13200", "permitido"],
        ["13201", "revision"],
        ["20000", "revision"],
        ["20001", "bloqueado"],
      ];
      for (const [precio, decision] of casos) {
        const r = await asignar(espacio, KIT, precio, "simulate");
        expect([precio, r.decision]).toEqual([precio, decision]);
      }
    },
    espera,
  );

  test(
    "la simulación muestra las mismas alertas que la confirmación",
    async () => {
      for (const precio of ["25000", "15000"]) {
        const simulada = await asignar(espacio, KIT, precio, "simulate");
        const confirmada = await asignar(espacio, KIT, precio, "commit");
        expect(simulada.decision).toBe(confirmada.decision);
        expect(
          simulada.alertas.map((a) => [a.nivel, a.codigo, a.mensaje]),
        ).toEqual(
          confirmada.alertas.map((a) => [a.nivel, a.codigo, a.mensaje]),
        );
      }
    },
    espera,
  );

  test(
    "una asignación bloqueada no escribe nada: ni fila ni cupo apartado",
    async () => {
      const propio = await prepararEspacio();
      const leer = () =>
        conLectura(async (tx) => {
          const filas = await tx.query<{ n: string; apartada: string }>(
            `select (select count(*)::text from asignaciones where workspace_id = $1) as n,
                    (select apartada_cop::text from rubros where workspace_id = $1 and id = $2) as apartada`,
            [propio.workspaceId, propio.rubroId],
          );
          return filas.rows[0];
        });
      const antes = await leer();
      const r = await asignar(propio, KIT, "25000");
      expect(r.decision).toBe("bloqueado");
      expect(await leer()).toEqual(antes);
      expect(antes).toEqual({ n: "0", apartada: "0" });
    },
    espera,
  );
});
