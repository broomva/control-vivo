import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  flujoDelFondo,
  leerTablero,
  verificarEspina,
} from "@control-vivo/kernel";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
import { leerDetalle } from "@/lib/atlas/datos";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../packages/kernel/src/pruebas";
import {
  type Corrida,
  correrEscenario,
  llave,
  type OpcionesEscenario,
  pasosDelEscenario,
  principal,
  SALIDA,
  tablasDelEspacio,
  WORKSPACE_DEMO,
} from "./escenario";

const RAIZ = join(import.meta.dir, "..", "..");

/** Los 46 pasos, en orden. Quitar, agregar o mover uno rompe esta lista. */
const IDS_ESPERADOS = [
  "actor-fondo",
  "actor-donante",
  "actor-cooperante",
  "aporte-fondo",
  "aporte-donante",
  "aporte-cooperante",
  "prov-aguas",
  "prov-viveres",
  "prov-aula",
  "prov-papeleria",
  "prov-ladera",
  "prov-restringido",
  "asig-agua",
  "aprobar-asig-agua",
  "asig-mercados",
  "aprobar-asig-mercados",
  "asig-kits",
  "aprobar-asig-kits",
  "asig-kits-extra",
  "asig-botiquines",
  "aprobar-asig-botiquines",
  "asig-modulos",
  "resolver-ladera",
  "aprobar-asig-modulos",
  "retiro-cooperante",
  "asig-kits-congelado",
  "reasignar-educacion",
  "asig-transporte-kits",
  "aprobar-asig-transporte-kits",
  "fac-agua",
  "fac-agua-repetida",
  "fac-agua-mismo-cufe",
  "fac-agua-otro-emisor",
  "fac-mercados",
  "fac-kits-inflada",
  "fac-kits",
  "fac-botiquines",
  "rec-agua",
  "rec-mercados",
  "pago-agua",
  "pago-mercados",
  "pago-kits",
  "pago-botiquines-retenido",
  "liberar-botiquines",
  "rec-botiquines",
  "pago-botiquines",
];

const BLOQUEOS_ESPERADOS: Record<string, string> = {
  "prov-restringido": "PROVEEDOR_LISTA_RESTRICTIVA",
  "asig-kits-extra": "CUPO_EXCEDIDO",
  "asig-kits-congelado": "RUBRO_CONGELADO",
  "fac-agua-repetida": "FACTURA_DUPLICADA",
  "fac-agua-mismo-cufe": "FACTURA_DUPLICADA",
  "fac-agua-otro-emisor": "EMISOR_NO_COINCIDE",
  "fac-kits-inflada": "FACTURADO_SUPERA_ASIGNADO",
  "pago-kits": "SIN_RECIBIDO",
  "pago-botiquines-retenido": "FACTURA_NO_LIBERADA",
};

/** El estado final que cuenta el escenario, en pesos enteros. */
const FINAL_ESPERADO = {
  totalComprometidoCop: "850000000",
  apartadaCop: "0",
  contratadaCop: "108500000",
  pagadaCop: "154000000",
  facturadoCop: "230000000",
};

/** Corre la semilla real (`bun run db:seed`) sobre el esquema de prueba. */
async function sembrar(esquema: string) {
  const proceso = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
    cwd: RAIZ,
    env: { ...process.env, CONTROL_VIVO_SCHEMA: esquema },
    stdout: "pipe",
    stderr: "pipe",
  });
  if ((await proceso.exited) !== 0) {
    throw new Error(await new Response(proceso.stderr).text());
  }
}

/** Un esquema de prueba recién sembrado, para una sola prueba. */
async function conEspacio<T>(trabajo: (base: BaseDePrueba) => Promise<T>) {
  const base = await prepararBaseDePrueba();
  try {
    await sembrar(base.esquema);
    return await trabajo(base);
  } finally {
    await base.cerrar();
  }
}

async function correr(opciones: OpcionesEscenario = {}) {
  const lineas: string[] = [];
  const codigo = await principal({
    ...opciones,
    imprimir: (linea) => lineas.push(linea),
  });
  return { codigo, salida: lineas.join("\n") };
}

/** Todo lo que el escenario puede cambiar, sin identificadores aleatorios. */
async function resumen() {
  const tablero = await leerTablero(WORKSPACE_DEMO);
  if (!tablero) {
    throw new Error("sin tablero");
  }
  const suma = (campo: "apartadaCop" | "contratadaCop" | "pagadaCop") =>
    tablero.rubros.reduce((t, r) => t + BigInt(r[campo]), 0n).toString();
  const conteos = await conLectura(async (tx) => {
    const salida: Record<string, string> = {};
    for (const tabla of [
      "actores",
      "compromisos_presupuesto",
      "proveedores",
      "asignaciones",
      "facturas",
      "recibidos",
      "pagos",
      "cambios_tope",
      "spine_events",
      "alertas",
      "idempotency_keys",
    ]) {
      const fila = await tx.query<{ n: string }>(
        `select count(*)::text as n from ${tabla} where workspace_id = $1`,
        [WORKSPACE_DEMO],
      );
      salida[tabla] = fila.rows[0].n;
    }
    return salida;
  });
  return {
    totalComprometidoCop: tablero.totalComprometidoCop,
    apartadaCop: suma("apartadaCop"),
    contratadaCop: suma("contratadaCop"),
    pagadaCop: suma("pagadaCop"),
    facturadoCop: tablero.facturadoCop,
    alertasAbiertas: tablero.alertasAbiertas,
    rubros: tablero.rubros.map((r) => ({
      codigo: r.codigo,
      topeBps: r.topeBps,
      topeCop: r.topeCop,
      apartadaCop: r.apartadaCop,
      contratadaCop: r.contratadaCop,
      pagadaCop: r.pagadaCop,
      disponibleCop: r.disponibleCop,
      congelado: r.congelado,
    })),
    conteos,
  };
}

async function eventos(): Promise<number> {
  return conLectura(async (tx) => {
    const fila = await tx.query<{ n: string }>(
      "select count(*)::text as n from spine_events where workspace_id = $1",
      [WORKSPACE_DEMO],
    );
    return Number(fila.rows[0].n);
  });
}

async function sql(texto: string, valores: unknown[] = []) {
  await conTransaccion(async (tx) => {
    await tx.query(texto, valores);
    return { confirmar: true, valor: undefined };
  });
}

/** Una acción por el ejecutor, con la llave que se le dé. */
async function accion(
  actionId: string,
  rol: Rol,
  payload: unknown,
  idempotencyKey: string,
) {
  const resultado = await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId,
    payload,
    mode: "commit",
    idempotencyKey,
    usuario: { id: `prueba-${rol}`, rol },
  });
  expect([idempotencyKey, resultado.error]).toEqual([
    idempotencyKey,
    undefined,
  ]);
  return resultado.datos;
}

/**
 * Prepara una diferencia sobre la semilla y exige que la corrida se niegue
 * con el código 2, nombrando cada hallazgo, sin escribir nada.
 */
async function seNiega(
  preparar: () => Promise<unknown>,
  hallazgos: string[],
): Promise<string> {
  return conEspacio(async () => {
    await preparar();
    const antes = await resumen();
    const { codigo, salida } = await correr();
    expect(salida).toStartWith("SE NIEGA: ");
    for (const hallazgo of hallazgos) {
      expect(salida).toContain(hallazgo);
    }
    expect(codigo).toBe(SALIDA.seNiega);
    expect(await resumen()).toEqual(antes);
    return salida;
  });
}

describe("escenario de demostración, corrida limpia", () => {
  let base: BaseDePrueba;
  let primera: Corrida;
  let despuesDePrimera: Awaited<ReturnType<typeof resumen>>;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    await sembrar(base.esquema);
    primera = await correrEscenario();
    despuesDePrimera = await resumen();
  });

  afterAll(async () => {
    await base.cerrar();
  });

  test("corre los 46 pasos, en este orden exacto, sin detenerse", () => {
    expect(pasosDelEscenario("2026-12-12").map((p) => p.id)).toEqual(
      IDS_ESPERADOS,
    );
    expect(primera.detenido).toBeUndefined();
    expect(primera.ok).toBe(true);
    expect(primera.pasos.map((p) => p.id)).toEqual(IDS_ESPERADOS);
    expect(primera.pasos.some((p) => p.repetido)).toBe(false);
  });

  test("los pasos bloqueados son los esperados, con su código", () => {
    const bloqueados = Object.fromEntries(
      primera.pasos
        .filter((p) => p.decision === "bloqueado")
        .map((p) => [p.id, p.codigos]),
    );
    expect(Object.keys(bloqueados).sort()).toEqual(
      Object.keys(BLOQUEOS_ESPERADOS).sort(),
    );
    for (const [id, codigo] of Object.entries(BLOQUEOS_ESPERADOS)) {
      expect([id, bloqueados[id]]).toEqual([id, [codigo]]);
    }
  });

  test("montos exactos del tablero y Educación en su tope", () => {
    expect(despuesDePrimera).toMatchObject(FINAL_ESPERADO);
    const educacion = despuesDePrimera.rubros.find(
      (r) => r.codigo === "EDUCACION",
    );
    expect(educacion).toMatchObject({
      topeCop: "42500000",
      contratadaCop: "42500000",
      disponibleCop: "0",
      congelado: false,
    });
  });

  test("la espina es una cadena íntegra de 46 eventos", async () => {
    expect(primera.espina).toEqual({
      eventos: 46,
      integra: true,
      rotaEnSeq: null,
    });
    expect(
      await conLectura((tx) => verificarEspina(tx, WORKSPACE_DEMO)),
    ).toMatchObject({ eventos: 46, integra: true });
  });

  test("los eventos del escenario se proyectan en el flujo de fondos", async () => {
    const flujo = await flujoDelFondo(WORKSPACE_DEMO);
    const ultimo = await conLectura(async (tx) => {
      const fila = await tx.query<{ seq: string }>(
        "select max(seq)::text as seq from spine_events where workspace_id = $1",
        [WORKSPACE_DEMO],
      );
      return fila.rows[0].seq;
    });
    expect(flujo?.ultimoEvento).toBe(ultimo);
    const etiquetas = (flujo?.nodos ?? [])
      .filter((n) => n.capa === "aportante")
      .map((n) => n.etiqueta);
    expect(etiquetas).toContain("Fondo Público de Emergencias (demo)");
    expect(etiquetas).toContain("Fundación Manos Solidarias (demo)");
    const pagado = flujo?.nodos.find((n) => n.id === "etapa:pagado");
    expect(pagado?.valorCop).toBe(FINAL_ESPERADO.pagadaCop);
  });

  test("una segunda corrida dice ya cargado, sale con 3 y no escribe nada", async () => {
    const { codigo, salida } = await correr();
    expect(salida).toStartWith("YA CARGADO: ");
    expect(salida).toContain("sus 46 pasos están registrados");
    expect(codigo).toBe(SALIDA.yaCargado);
    expect(await resumen()).toEqual(despuesDePrimera);
  });

  test("se niega a correr sobre otro espacio", async () => {
    const otro = await base.crearWorkspace();
    const { codigo, salida } = await correr({ workspaceId: otro });
    expect(codigo).toBe(SALIDA.seNiega);
    expect(salida).toContain("solo corre sobre el espacio de demostración");
  });

  test("revisa todas las tablas que cuelgan de un espacio, salvo los rubros", async () => {
    const tablas = await conLectura((tx) => tablasDelEspacio(tx));
    expect(tablas).not.toContain("rubros");
    expect(tablas).not.toContain("workspaces");
    for (const tabla of [
      "actores",
      "alertas",
      "asignaciones",
      "cambios_tope",
      "compromisos_presupuesto",
      "facturas",
      "idempotency_keys",
      "pagos",
      "proveedores",
      "recibidos",
      "spine_events",
    ]) {
      expect(tablas).toContain(tabla);
    }
  });
});

// Fuera de "corrida limpia": conEspacio cambia CONTROL_VIVO_SCHEMA y borra
// su esquema al final, lo que dejaría sin esquema a las pruebas siguientes.
describe("principal()", () => {
  test("principal() devuelve 0 sobre una semilla limpia", async () => {
    await conEspacio(async () => {
      const { codigo, salida } = await correr();
      expect(salida).toContain("Espina: 46 eventos, íntegra.");
      expect(codigo).toBe(SALIDA.completa);
    });
  });
});

/**
 * Que public tenga las tablas que el kernel buscaría ahí (en CI public está
 * vacío). Crea solo las que falten y borra solo esas.
 */
async function conTablasEnPublic(
  esquema: string,
  trabajo: () => Promise<void>,
) {
  const faltan = await conLectura(async (tx) => {
    const filas = await tx.query<{ tabla: string }>(
      `select c.table_name as tabla
         from information_schema.columns c
         join information_schema.tables t
           on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema = $1 and c.column_name = 'workspace_id'
          and t.table_type = 'BASE TABLE'
          and not exists (select 1 from information_schema.tables p
                           where p.table_schema = 'public' and p.table_name = c.table_name)`,
      [esquema],
    );
    return filas.rows.map((f) => f.tabla);
  });
  for (const tabla of faltan) {
    await sql(`create table public."${tabla}" (like "${esquema}"."${tabla}")`);
  }
  try {
    await trabajo();
  } finally {
    for (const tabla of faltan) {
      await sql(`drop table public."${tabla}"`);
    }
  }
}

/** Corre con CONTROL_VIVO_SCHEMA apuntando a otro esquema; luego lo restaura. */
async function correrEnEsquema(otro: string) {
  const propio = process.env.CONTROL_VIVO_SCHEMA;
  process.env.CONTROL_VIVO_SCHEMA = otro;
  try {
    return await correr();
  } finally {
    process.env.CONTROL_VIVO_SCHEMA = propio;
  }
}

describe("solo en el esquema pedido", () => {
  test("un esquema vacío se niega aunque public tenga tablas", async () => {
    await conEspacio(async (base) => {
      const vacio = `${base.esquema}_vacio`;
      await sql(`create schema "${vacio}"`);
      try {
        const antes = await resumen();
        const { codigo, salida } = await correrEnEsquema(vacio);
        expect(salida).toStartWith("SE NIEGA: ");
        expect(salida).toContain(
          `El esquema ${vacio} no es donde se escribiría`,
        );
        expect(codigo).toBe(SALIDA.seNiega);
        expect(await resumen()).toEqual(antes);
      } finally {
        await sql(`drop schema "${vacio}" cascade`);
      }
    });
  });

  test("un esquema parcial (workspaces y auditoría, sin rubros ni dominio) se niega", async () => {
    await conEspacio(async (base) => {
      const parcial = `${base.esquema}_parcial`;
      await sql(`create schema "${parcial}"`);
      await sql(
        `create table "${parcial}".workspaces as select * from "${base.esquema}".workspaces`,
      );
      for (const tabla of ["spine_events", "idempotency_keys", "alertas"]) {
        await sql(
          `create table "${parcial}"."${tabla}" (like "${base.esquema}"."${tabla}")`,
        );
      }
      try {
        await conTablasEnPublic(base.esquema, async () => {
          const { codigo, salida } = await correrEnEsquema(parcial);
          expect(salida).toStartWith("SE NIEGA: ");
          expect(salida).toContain(`El esquema ${parcial} no tiene`);
          expect(salida).toContain("rubros");
          expect(salida).toContain("actores");
          expect(salida).not.toContain("spine_events");
          expect(codigo).toBe(SALIDA.seNiega);
        });
      } finally {
        await sql(`drop schema "${parcial}" cascade`);
      }
    });
  });

  test("un esquema que no existe se niega", async () => {
    await conEspacio(async (base) => {
      const falta = `${base.esquema}_falta`;
      const antes = await resumen();
      const { codigo, salida } = await correrEnEsquema(falta);
      expect(salida).toStartWith("SE NIEGA: ");
      expect(salida).toContain(`El esquema ${falta} no es donde se escribiría`);
      expect(codigo).toBe(SALIDA.seNiega);
      expect(await resumen()).toEqual(antes);
    });
  });
});

describe("solo sobre la semilla exacta: cada diferencia se niega sin escribir", () => {
  test("una semilla más vieja que la inscripción ordinaria", async () => {
    await seNiega(
      () =>
        sql(
          "update workspaces set creado_en = now() - interval '9 days' where id = $1",
          [WORKSPACE_DEMO],
        ),
      ["más que los 7 de inscripción ordinaria", "siembra un espacio nuevo"],
    );
  });

  test("otro nombre de espacio", async () => {
    await seNiega(
      () =>
        sql("update workspaces set nombre = 'Otra emergencia' where id = $1", [
          WORKSPACE_DEMO,
        ]),
      ["no es el espacio de demostración de la semilla"],
    );
  });

  test("otro perfil", async () => {
    await seNiega(
      () =>
        sql("update workspaces set perfil = 'pnud_popp' where id = $1", [
          WORKSPACE_DEMO,
        ]),
      ["perfil pnud_popp en vez de fondo_milagro"],
    );
  });

  test("un total comprometido distinto de cero", async () => {
    await seNiega(
      () =>
        sql("update workspaces set total_comprometido_cop = 1 where id = $1", [
          WORKSPACE_DEMO,
        ]),
      ["total comprometido 1"],
    );
  });

  test("un evento en la espina, aunque sea un ping sin llave", async () => {
    await seNiega(async () => {
      await accion(
        "sistema.ping",
        "coordinador",
        { nota: "despliegue" },
        llaveDePrueba("ping"),
      );
      await sql("delete from idempotency_keys where workspace_id = $1", [
        WORKSPACE_DEMO,
      ]);
    }, ["spine_events (1)"]);
  });

  test("un ping que lleva una llave del escenario", async () => {
    await seNiega(
      () =>
        accion(
          "sistema.ping",
          "coordinador",
          { nota: "despliegue" },
          llave("actor-fondo"),
        ),
      ["spine_events (1)", "idempotency_keys (1)"],
    );
  });

  test("una llave del escenario usada con otro payload", async () => {
    await seNiega(
      () =>
        accion(
          "actor.registrar",
          "coordinador",
          { nombre: "Otro actor (prueba)", tipo: "ong", nit: "1-1" },
          llave("actor-fondo"),
        ),
      ["actores (1)", "spine_events (1)", "idempotency_keys (1)"],
    );
  });

  test("una llave de idempotencia huérfana, sin evento ni fila", async () => {
    const salida = await seNiega(
      () =>
        sql(
          `insert into idempotency_keys (workspace_id, key, action_id, resultado)
           values ($1, $2, 'actor.registrar', '{"decision": "permitido", "alertas": [], "datos": {}}'::jsonb)`,
          [WORKSPACE_DEMO, llave("actor-fondo")],
        ),
      ["idempotency_keys (1)"],
    );
    expect(salida).not.toContain("spine_events");
  });

  test("una alerta huérfana", async () => {
    await seNiega(
      () =>
        sql(
          `insert into alertas (workspace_id, nivel, codigo, mensaje)
           values ($1, 'aviso', 'PRUEBA', 'Alerta suelta (prueba)')`,
          [WORKSPACE_DEMO],
        ),
      ["alertas (1)"],
    );
  });

  test("un actor escrito sin pasar por el ejecutor", async () => {
    await seNiega(
      () =>
        sql(
          `insert into actores (workspace_id, nombre, tipo, nit)
           values ($1, 'Actor suelto (prueba)', 'ong', '1-1')`,
          [WORKSPACE_DEMO],
        ),
      ["actores (1)"],
    );
  });

  test("un compromiso ajeno por el ejecutor", async () => {
    await seNiega(async () => {
      const { actorId } = await accion(
        "actor.registrar",
        "coordinador",
        { nombre: "Actor ajeno (prueba)", tipo: "ong", nit: "1-1" },
        llaveDePrueba("actor-ajeno"),
      );
      await accion(
        "presupuesto.comprometer",
        "coordinador",
        { actorId, montoCop: "1000", soporte: "Aporte ajeno (prueba)" },
        llaveDePrueba("aporte-ajeno"),
      );
    }, ["total comprometido 1000", "compromisos_presupuesto (1)"]);
  });

  test("un cambio manual de topes aunque no haya ningún movimiento", async () => {
    await seNiega(
      () =>
        sql(
          `update rubros set tope_bps = tope_bps + case codigo when 'EDUCACION' then 100 else -100 end
            where workspace_id = $1 and codigo in ('EDUCACION', 'RESERVA')`,
          [WORKSPACE_DEMO],
        ),
      ["el rubro EDUCACION", "el rubro RESERVA"],
    );
  });

  test("dinero usado en un rubro", async () => {
    await seNiega(
      () =>
        sql(
          "update rubros set apartada_cop = 1 where workspace_id = $1 and codigo = 'AGUA'",
          [WORKSPACE_DEMO],
        ),
      ["el rubro AGUA no está como en la semilla", "usado 1"],
    );
  });

  test("un rubro de más", async () => {
    await seNiega(
      () =>
        sql(
          `insert into rubros (workspace_id, codigo, nombre, frente, urgencia, tope_bps)
           values ($1, 'EXTRA', 'Rubro extra (prueba)', 'prueba', 9, 0)`,
          [WORKSPACE_DEMO],
        ),
      ["rubro adicional EXTRA"],
    );
  });

  test("un rubro de menos", async () => {
    await seNiega(
      () =>
        sql(
          "delete from rubros where workspace_id = $1 and codigo = 'RESERVA'",
          [WORKSPACE_DEMO],
        ),
      ["falta el rubro RESERVA"],
    );
  });
});

describe("una corrida que no termina deja de ser la semilla", () => {
  test("cortada a la mitad: la siguiente corrida se niega y dice cómo volver", async () => {
    await conEspacio(async () => {
      await expect(
        correrEscenario({
          antesDelPaso: async (id) => {
            if (id === "asig-kits-extra") {
              throw new Error("corte simulado");
            }
          },
        }),
      ).rejects.toThrow("corte simulado");
      expect(await eventos()).toBe(18);
      const antes = await resumen();
      const { codigo, salida } = await correr();
      expect(codigo).toBe(SALIDA.seNiega);
      expect(salida).toContain("spine_events (18)");
      expect(salida).toContain("idempotency_keys (18)");
      expect(salida).toContain("No hay regreso seguro a la semilla");
      expect(await resumen()).toEqual(antes);
    });
  });

  test("un tope cambiado a mitad de corrida la detiene con 1, y la siguiente se niega", async () => {
    await conEspacio(async () => {
      const primera = await correr({
        antesDelPaso: async (id) => {
          if (id === "asig-kits-extra") {
            // Alguien mueve 1 % de la Reserva a Educación por fuera del ejecutor.
            await sql(
              `update rubros set tope_bps = tope_bps + case codigo when 'EDUCACION' then 100 else -100 end
                where workspace_id = $1 and codigo in ('EDUCACION', 'RESERVA')`,
              [WORKSPACE_DEMO],
            );
          }
        },
      });
      expect(primera.codigo).toBe(SALIDA.fallida);
      expect(primera.salida).toContain(
        "DETENIDO en el paso asig-kits-extra: se esperaba bloqueado [CUPO_EXCEDIDO], llegó permitido []",
      );
      // Nada después del paso 19.
      expect(await eventos()).toBe(19);
      const antes = await resumen();
      const otra = await correr();
      expect(otra.codigo).toBe(SALIDA.seNiega);
      expect(await resumen()).toEqual(antes);
    });
  });

  test("una llave que otra corrida registró a la vez detiene la corrida", async () => {
    await conEspacio(async () => {
      const { codigo, salida } = await correr({
        antesDelPaso: async (id) => {
          if (id === "aporte-fondo") {
            await sql(
              `insert into idempotency_keys (workspace_id, key, action_id, resultado)
               values ($1, $2, 'presupuesto.comprometer', '{"decision": "permitido", "alertas": [], "datos": {}}'::jsonb)`,
              [WORKSPACE_DEMO, llave("aporte-fondo")],
            );
          }
        },
      });
      expect(codigo).toBe(SALIDA.fallida);
      expect(salida).toContain(
        "DETENIDO en el paso aporte-fondo: su llave ya estaba registrada por otra corrida",
      );
      expect(await eventos()).toBe(3);
    });
  });

  test("el paso 46 con otra decisión no cuenta como ya cargado", async () => {
    await conEspacio(async () => {
      const primera = await correr({
        antesDelPaso: async (id) => {
          if (id === "pago-botiquines") {
            await sql("delete from recibidos where workspace_id = $1", [
              WORKSPACE_DEMO,
            ]);
          }
        },
      });
      expect(primera.codigo).toBe(SALIDA.fallida);
      expect(primera.salida).toContain(
        "DETENIDO en el paso pago-botiquines: se esperaba permitido [], llegó bloqueado [SIN_RECIBIDO]",
      );
      const antes = await resumen();
      expect(antes.conteos.idempotency_keys).toBe("46");
      const otra = await correr();
      expect(otra.salida).toStartWith("SE NIEGA: ");
      expect(otra.codigo).toBe(SALIDA.seNiega);
      expect(await resumen()).toEqual(antes);
    });
  });

  test("un evento ajeno entre pasos hace fallar la corrida", async () => {
    await conEspacio(async () => {
      const { codigo, salida } = await correr({
        antesDelPaso: async (id) => {
          if (id === "fac-agua") {
            await accion(
              "sistema.ping",
              "coordinador",
              { nota: "a la vez" },
              llaveDePrueba("ping-ajeno"),
            );
          }
        },
      });
      expect(salida).toContain(
        "la espina tiene 47 eventos y la corrida escribió 46",
      );
      expect(codigo).toBe(SALIDA.fallida);
      // Las 46 llaves con un evento ajeno de más no son "ya cargado".
      const antes = await resumen();
      const otra = await correr();
      expect(otra.salida).toStartWith("SE NIEGA: ");
      expect(otra.codigo).toBe(SALIDA.seNiega);
      expect(await resumen()).toEqual(antes);
    });
  });

  test("46 llaves huérfanas con lo esperado y sin espina no son ya cargado", async () => {
    await conEspacio(async () => {
      for (const paso of pasosDelEscenario("2026-12-12")) {
        await sql(
          `insert into idempotency_keys (workspace_id, key, action_id, resultado)
           values ($1, $2, $3, $4::jsonb)`,
          [
            WORKSPACE_DEMO,
            llave(paso.id),
            paso.accion,
            JSON.stringify({
              decision: paso.espera,
              alertas: (paso.codigos ?? []).map((codigo) => ({ codigo })),
              datos: {},
            }),
          ],
        );
      }
      const antes = await resumen();
      const { codigo, salida } = await correr();
      expect(salida).toStartWith("SE NIEGA: ");
      expect(salida).toContain("idempotency_keys (46)");
      expect(codigo).toBe(SALIDA.seNiega);
      expect(await resumen()).toEqual(antes);
    });
  });

  test("una espina rota al terminar es una corrida fallida", async () => {
    await conEspacio(async () => {
      const { codigo, salida } = await correr({
        antesDelPaso: async (id) => {
          if (id === "pago-botiquines") {
            await sql(
              `update spine_events set payload = '{"alterado": true}'::jsonb
                where workspace_id = $1 and seq = (select min(seq) from spine_events where workspace_id = $1)`,
              [WORKSPACE_DEMO],
            );
          }
        },
      });
      expect(codigo).toBe(SALIDA.fallida);
      expect(salida).toContain("ROTA en");
      // 46 llaves con la espina rota tampoco es "ya cargado".
      expect((await correr()).codigo).toBe(SALIDA.seNiega);
    });
  });
});

describe("escenario de demostración: quién aparece con nombre", () => {
  let base: BaseDePrueba;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    await sembrar(base.esquema);
    await correrEscenario();
  });

  afterAll(async () => {
    await base.cerrar();
  });

  test("las partes del escenario se nombran; un aportante privado agregado encima, en ningún lado", async () => {
    const APORTANTES = [
      "Fondo Público de Emergencias (demo)",
      "Fundación Manos Solidarias (demo)",
      "Agencia de Cooperación Horizonte (demo)",
    ];
    const registrados = await conLectura(async (tx) => {
      const { rows } = await tx.query<{ razon_social: string }>(
        "select razon_social from proveedores where workspace_id = $1 order by razon_social",
        [WORKSPACE_DEMO],
      );
      return rows.map((r) => r.razon_social);
    });
    // Sombra se bloquea al inscribirse: los otros cinco quedan registrados.
    expect(registrados).toHaveLength(5);

    const flujo = await flujoDelFondo(WORKSPACE_DEMO);
    const etiquetas = (capa: string) =>
      (flujo?.nodos ?? [])
        .filter((n) => n.capa === capa && !n.id.endsWith(":_disponible"))
        .map((n) => n.etiqueta)
        .sort();
    // La cooperante retira su aporte en el escenario: sin compromiso vigente,
    // no tiene nodo en el flujo. Ninguno queda anónimo.
    expect(etiquetas("aportante")).toEqual(
      [APORTANTES[0], APORTANTES[1]].sort(),
    );
    expect(flujo?.nodos.some((n) => n.id.endsWith(":personas-naturales"))).toBe(
      false,
    );
    expect(etiquetas("proveedor").length).toBeGreaterThan(0);
    for (const etiqueta of etiquetas("proveedor")) {
      expect(registrados).toContain(etiqueta);
    }
    const mesa = await leerDetalle(WORKSPACE_DEMO, true);
    expect(mesa.actores.map((a) => a.nombre).sort()).toEqual(
      [...APORTANTES].sort(),
    );
    expect(mesa.proveedores.map((p) => p.nombre).sort()).toEqual(registrados);

    // Encima: un aportante privado con documento de empresa y una compra que
    // cubre una necesidad del municipio. Debe quedar anónimo en todo.
    const llaveNueva = () => llaveDePrueba(crypto.randomUUID());
    const documento = `900700950-${digitoVerificacionNit("900700950")}`;
    const bruma = await accion(
      "actor.registrar",
      "coordinador",
      { nombre: "Ficción Persona Bruma", tipo: "privado", nit: documento },
      llaveNueva(),
    );
    await accion(
      "presupuesto.comprometer",
      "coordinador",
      { actorId: bruma.actorId, montoCop: "5000000", soporte: "Aporte" },
      llaveNueva(),
    );
    // Y un proveedor que se declara persona natural, con NIT en forma de
    // empresa: las filas reales traen el NIT, y aun así no se nombra.
    const proveedoraNatural = await accion(
      "proveedor.inscribir",
      "ordenador",
      {
        nit: `900700951-${digitoVerificacionNit("900700951")}`,
        tipoPersona: "natural",
        razonSocial: "Ficción Proveedora Bruma",
        fechaConstitucion: "2015-05-02",
        actividadCiiu: "4761",
        representanteLegal: "Representante ficticio",
        beneficiariosFinales: ["Beneficiario ficticio"],
        contratosPrevios: 3,
      },
      llaveNueva(),
    );
    const proveedoraNaturalId = proveedoraNatural.proveedorId as string;
    expect(proveedoraNaturalId).toBeString();
    const compra = {
      municipio: "Medellín",
      concepto: "Lonas impermeables de prueba",
      cantidad: "10",
      unidad: "Unidad",
    };
    const necesidad = await accion(
      "necesidad.registrar",
      "coordinador",
      { municipioCodigo: "05001", ...compra, prioridad: 1 },
      llaveNueva(),
    );
    expect(necesidad.necesidadId).toBeString();
    const tablero = await leerTablero(WORKSPACE_DEMO);
    const rubro = [...(tablero?.rubros ?? [])]
      .filter((r) => !r.congelado)
      .sort((a, b) =>
        BigInt(b.disponibleCop) > BigInt(a.disponibleCop) ? 1 : -1,
      )[0];
    const aguas = await conLectura(async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        "select id from proveedores where workspace_id = $1 and razon_social like 'Aguas Claras%'",
        [WORKSPACE_DEMO],
      );
      return rows[0].id;
    });
    const creada = await accion(
      "asignacion.crear",
      "ordenador",
      {
        ...compra,
        rubroId: rubro.rubroId,
        actorId: bruma.actorId,
        proveedorId: aguas,
        montoCop: "1000000",
      },
      llaveNueva(),
    );

    expect(creada.asignacionId).toBeString();
    const flujoDespues = await flujoDelFondo(WORKSPACE_DEMO);
    expect(
      flujoDespues?.nodos.find((n) => n.id === "aportante:personas-naturales")
        ?.valorCop,
    ).toBe("5000000");
    const mesaDespues = await leerDetalle(WORKSPACE_DEMO, true);
    expect(
      mesaDespues.proveedores.find(
        (p) => p.proveedorId === proveedoraNaturalId,
      ),
    ).toEqual({
      proveedorId: proveedoraNaturalId,
      natural: true,
      nombre: "Personas naturales",
    });
    // El selector y las etiquetas de la Mesa leen `actores`.
    expect(
      mesaDespues.actores.find((a) => a.actorId === bruma.actorId)?.nombre,
    ).toBe("Personas naturales");
    const cubiertas = (mesaDespues.necesidades ?? []).filter((n) =>
      n.actores.some((a) => a.actorId === bruma.actorId),
    );
    expect(cubiertas).toHaveLength(1);
    for (const n of cubiertas) {
      for (const a of n.actores) {
        if (a.actorId === bruma.actorId) {
          expect(a.nombre).toBe("Personas naturales");
        }
      }
    }
    for (const texto of [
      JSON.stringify(flujoDespues),
      JSON.stringify(mesaDespues),
    ]) {
      expect(texto).not.toContain("Bruma");
      expect(texto).not.toContain("900700950");
      expect(texto).not.toContain("900700951");
    }
  });
});
