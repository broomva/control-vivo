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

interface Campos {
  concepto: string;
  montoCop: string;
  cantidad?: string;
  unidad?: string;
  precioUnitarioCop?: string;
}

/** Campos en blanco = ausentes del payload, como los omite el formulario. */
function crear(
  espacio: Espacio,
  campos: Campos,
  mode: "commit" | "simulate" = "commit",
) {
  return accion(
    espacio,
    "asignacion.crear",
    {
      rubroId: espacio.rubroId,
      actorId: espacio.actorId,
      proveedorId: espacio.proveedorId,
      municipio: "La Colina",
      ...campos,
    },
    mode,
  );
}

function asignar(
  espacio: Espacio,
  concepto: string,
  precioUnitarioCop: string,
  mode: "commit" | "simulate" = "commit",
  unidad: string | null = "Unidad",
) {
  return crear(
    espacio,
    {
      concepto,
      montoCop: precioUnitarioCop,
      cantidad: "1",
      unidad: unidad ?? undefined,
      precioUnitarioCop,
    },
    mode,
  );
}

/** Códigos del evento confirmado en la espina y de sus filas en `alertas`. */
async function codigosConfirmados(workspaceId: string, eventoId: string) {
  return conLectura(async (tx) => {
    const evento = await tx.query<{
      decision: string;
      codigos: string[];
    }>(
      `select decision, coalesce((select array_agg(a->>'codigo' order by a->>'codigo')
                from jsonb_array_elements(resultado->'alertas') a), '{}') as codigos
         from spine_events where workspace_id = $1 and id = $2`,
      [workspaceId, eventoId],
    );
    const filas = await tx.query<{ codigo: string }>(
      "select codigo from alertas where workspace_id = $1 and evento_id = $2 order by codigo",
      [workspaceId, eventoId],
    );
    return {
      decision: evento.rows[0]?.decision,
      enEspina: evento.rows[0]?.codigos ?? [],
      enAlertas: filas.rows.map((f) => f.codigo),
    };
  });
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
    "un ítem de la tabla sin banda no se bloquea, pero lleva PRECIO_SIN_COMPARAR",
    async () => {
      const r = await asignar(espacio, BOTIQUIN_B, "900000");
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].datos?.motivo).toBe("SIN_BANDA");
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
    "una banda con menos de 30 compras no compara y lo dice con PRECIO_SIN_COMPARAR",
    async () => {
      const r = await asignar(espacio, BOTIQUIN_A, "900000");
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].datos?.motivo).toBe("POCAS_FILAS");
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
    "simulación y confirmación dan las alertas esperadas, y la confirmación las guarda",
    async () => {
      const casos: [Campos, string, string][] = [
        [
          { concepto: KIT, montoCop: "25000", cantidad: "1", unidad: "Unidad" },
          "bloqueado",
          "SOBRECOSTO",
        ],
        [
          { concepto: KIT, montoCop: "15000", cantidad: "1", unidad: "Unidad" },
          "revision",
          "PRECIO_SOBRE_REFERENCIA",
        ],
        [
          { concepto: KIT, montoCop: "15000", cantidad: "1" },
          "revision",
          "PRECIO_SIN_COMPARAR",
        ],
      ];
      for (const [campos, decision, codigo] of casos) {
        const simulada = await crear(espacio, campos, "simulate");
        const confirmada = await crear(espacio, campos, "commit");
        for (const r of [simulada, confirmada]) {
          expect([codigo, r.decision, codigos(r)]).toEqual([
            codigo,
            decision,
            [codigo],
          ]);
        }
        expect(simulada.alertas.map((a) => a.mensaje)).toEqual(
          confirmada.alertas.map((a) => a.mensaje),
        );
        expect(confirmada.eventoId).toBeString();
        expect(
          await codigosConfirmados(
            espacio.workspaceId,
            confirmada.eventoId as string,
          ),
        ).toEqual({ decision, enEspina: [codigo], enAlertas: [codigo] });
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

describe("regla: un ítem listado siempre se compara o dice por qué no", () => {
  test(
    "caso de la revisión: precio en blanco, se deriva del monto y la cantidad, y se bloquea",
    async () => {
      const r = await crear(espacio, {
        concepto: "GSF01 - KIT DE ASEO HOMBRE",
        cantidad: "1",
        unidad: "Unidad",
        montoCop: "25000",
      });
      expect(r.decision).toBe("bloqueado");
      expect(codigos(r)).toEqual(["SOBRECOSTO"]);
      expect(r.alertas[0].datos).toMatchObject({
        precioUnitarioCop: "25000",
        precioDerivado: true,
      });
    },
    espera,
  );

  test(
    "precio derivado en cada umbral, con piso entero: monto / cantidad",
    async () => {
      const casos: [string, string, string, string][] = [
        // [monto, cantidad, precio derivado, decisión]
        ["13200", "1", "13200", "permitido"],
        ["13201", "1", "13201", "revision"],
        ["20000", "1", "20000", "revision"],
        ["20001", "1", "20001", "bloqueado"],
        ["39602", "3", "13200", "permitido"],
        ["39603", "3", "13201", "revision"],
        ["60003", "3", "20001", "bloqueado"],
      ];
      for (const [montoCop, cantidad, precio, decision] of casos) {
        const r = await crear(
          espacio,
          { concepto: KIT, montoCop, cantidad, unidad: "Unidad" },
          "simulate",
        );
        expect([montoCop, cantidad, r.decision]).toEqual([
          montoCop,
          cantidad,
          decision,
        ]);
        if (r.alertas.length > 0) {
          expect(r.alertas[0].datos).toMatchObject({
            precioUnitarioCop: precio,
            precioDerivado: true,
          });
        }
      }
    },
    espera,
  );

  test(
    "una cantidad no entera deriva bien: 37.500 / 2,5 = 15.000",
    async () => {
      const r = await crear(
        espacio,
        { concepto: KIT, montoCop: "37500", cantidad: "2.5", unidad: "Unidad" },
        "simulate",
      );
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SOBRE_REFERENCIA"]);
      expect(r.alertas[0].datos).toMatchObject({
        precioUnitarioCop: "15000",
        precioDerivado: true,
      });
      const piso = await crear(
        espacio,
        { concepto: KIT, montoCop: "33001", cantidad: "2.5", unidad: "Unidad" },
        "simulate",
      );
      // 33.001 / 2,5 = 13.200,4 → 13.200: dentro.
      expect(piso.decision).toBe("permitido");
      expect(piso.alertas).toEqual([]);
    },
    espera,
  );

  test(
    "ítem listado con la unidad en blanco: no se bloquea y queda PRECIO_SIN_COMPARAR",
    async () => {
      const r = await crear(espacio, {
        concepto: KIT,
        montoCop: "90000",
        cantidad: "1",
        precioUnitarioCop: "90000",
      });
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].mensaje).toContain("falta la unidad");
      expect(r.datos.asignacionId).toBeString();
    },
    espera,
  );

  test(
    "ítem listado con una unidad desconocida: igual",
    async () => {
      const r = await crear(espacio, {
        concepto: KIT,
        montoCop: "90000",
        cantidad: "1",
        unidad: "galón",
      });
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].mensaje).toContain("«galón»");
    },
    espera,
  );

  test(
    "ítem listado sin precio ni cantidad: igual",
    async () => {
      const r = await crear(espacio, {
        concepto: KIT,
        montoCop: "90000",
        unidad: "Unidad",
      });
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].mensaje).toContain("falta la cantidad");
    },
    espera,
  );

  test(
    "revisión 2: sin cantidad, un precio declarado no se cree; queda PRECIO_SIN_COMPARAR",
    async () => {
      // Espacio propio: el monto de la revisión (9 000 000) cabe en su cupo.
      const r = await crear(await prepararEspacio(), {
        concepto: KIT,
        montoCop: "9000000",
        unidad: "Unidad",
        precioUnitarioCop: "10000",
      });
      expect(r.decision).toBe("revision");
      expect(codigos(r)).toEqual(["PRECIO_SIN_COMPARAR"]);
      expect(r.alertas[0].mensaje).toContain("falta la cantidad");
    },
    espera,
  );

  test(
    "revisión 2: un precio unitario cero se rechaza en el contrato",
    async () => {
      // Espacio propio: el monto de la revisión (9 000 000) cabe en su cupo.
      const r = await crear(await prepararEspacio(), {
        concepto: KIT,
        montoCop: "9000000",
        unidad: "Unidad",
        precioUnitarioCop: "0",
      });
      expect(r.decision).toBe("bloqueado");
      expect(r.decision).not.toBe("permitido");
      expect(r.error?.codigo).toBe("ENTRADA_INVALIDA");
    },
    espera,
  );

  test(
    "revisión 2: precio declarado bajo con cantidad y monto inflado no cuadra y se bloquea",
    async () => {
      // Espacio propio: el monto de la revisión (9 000 000) cabe en su cupo.
      const r = await crear(await prepararEspacio(), {
        concepto: KIT,
        montoCop: "9000000",
        cantidad: "1",
        unidad: "Unidad",
        precioUnitarioCop: "10000",
      });
      expect(r.decision).toBe("bloqueado");
      expect(codigos(r)).toEqual(["MONTO_NO_CUADRA"]);
    },
    espera,
  );

  test(
    "un concepto fuera de la tabla con todo en blanco no lleva alerta",
    async () => {
      const r = await crear(espacio, {
        concepto: "Kit de aseo personal",
        montoCop: "90000",
      });
      expect(r.decision).toBe("permitido");
      expect(r.alertas).toEqual([]);
    },
    espera,
  );
});
