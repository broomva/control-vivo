import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import {
  conLectura,
  conTransaccion,
  ejecutar,
  leerTablero,
  verificarEspina,
} from "@control-vivo/kernel";
import { digitoVerificacionNit, type Rol } from "@control-vivo/ontology";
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

async function eventosNoPing(): Promise<number> {
  return conLectura(async (tx) => {
    const fila = await tx.query<{ n: string }>(
      "select count(*)::text as n from spine_events where workspace_id = $1 and action_id <> 'sistema.ping'",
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

/** Una acción que no es del escenario, por el ejecutor. */
async function ajena(
  actionId: string,
  rol: Rol,
  payload: unknown,
  nombre: string,
) {
  const resultado = await ejecutar({
    workspaceId: WORKSPACE_DEMO,
    actionId,
    payload,
    mode: "commit",
    idempotencyKey: llaveDePrueba(nombre),
    usuario: { id: `prueba-${rol}`, rol },
  });
  expect([nombre, resultado.error]).toEqual([nombre, undefined]);
  return resultado.datos;
}

describe("escenario de demostración, corrida limpia", () => {
  let base: BaseDePrueba;
  let primera: Corrida;
  let segunda: Corrida;
  let despuesDePrimera: Awaited<ReturnType<typeof resumen>>;
  let despuesDeSegunda: Awaited<ReturnType<typeof resumen>>;

  beforeAll(async () => {
    base = await prepararBaseDePrueba();
    await sembrar(base.esquema);
    primera = await correrEscenario();
    despuesDePrimera = await resumen();
    segunda = await correrEscenario();
    despuesDeSegunda = await resumen();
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

  test("la segunda corrida no cambia nada: todo repetido, mismo estado final", () => {
    expect(segunda.ok).toBe(true);
    expect(segunda.hechosAntes).toBe(46);
    expect(segunda.pasos.every((p) => p.repetido)).toBe(true);
    expect(segunda.pasos.map((p) => [p.id, p.decision, p.codigos])).toEqual(
      primera.pasos.map((p) => [p.id, p.decision, p.codigos]),
    );
    expect(despuesDeSegunda).toEqual(despuesDePrimera);
  });

  test("se niega a correr sobre otro espacio", async () => {
    const otro = await base.crearWorkspace();
    const { codigo, salida } = await correr({ workspaceId: otro });
    expect(codigo).not.toBe(0);
    expect(salida).toContain("solo corre sobre el espacio de demostración");
  });
});

describe("regla A: semilla exacta o prefijo del escenario", () => {
  test("rechaza un cambio manual de topes aunque no haya ningún movimiento", async () => {
    await conEspacio(async () => {
      await sql(
        `update rubros set tope_bps = tope_bps + case codigo when 'EDUCACION' then 100 else -100 end
          where workspace_id = $1 and codigo in ('EDUCACION', 'RESERVA')`,
        [WORKSPACE_DEMO],
      );
      const antes = await resumen();
      const { codigo, salida } = await correr();
      expect(codigo).not.toBe(0);
      expect(salida).toContain("no está como lo deja la semilla");
      expect(salida).toContain("el rubro EDUCACION");
      expect(salida).toContain("el rubro RESERVA");
      expect(await resumen()).toEqual(antes);
    });
  });

  test("rechaza un compromiso ajeno, nombrando la acción y la cuenta", async () => {
    await conEspacio(async () => {
      const { actorId } = await ajena(
        "actor.registrar",
        "coordinador",
        { nombre: "Actor ajeno (prueba)", tipo: "ong", nit: "1-1" },
        "actor-ajeno",
      );
      await ajena(
        "presupuesto.comprometer",
        "coordinador",
        { actorId, montoCop: "1000", soporte: "Aporte ajeno (prueba)" },
        "aporte-ajeno",
      );
      const antes = await resumen();
      const { codigo, salida } = await correr();
      expect(codigo).not.toBe(0);
      expect(salida).toContain("actor.registrar (1)");
      expect(salida).toContain("presupuesto.comprometer (1)");
      expect(await resumen()).toEqual(antes);
    });
  });

  test("rechaza una asignación ajena", async () => {
    await conEspacio(async () => {
      const { actorId } = await ajena(
        "actor.registrar",
        "coordinador",
        { nombre: "Actor ajeno (prueba)", tipo: "ong", nit: "1-1" },
        "actor-ajeno",
      );
      await ajena(
        "presupuesto.comprometer",
        "coordinador",
        { actorId, montoCop: "100000000", soporte: "Aporte ajeno (prueba)" },
        "aporte-ajeno",
      );
      const { proveedorId } = await ajena(
        "proveedor.inscribir",
        "ordenador",
        {
          nit: `990000999-${digitoVerificacionNit("990000999")}`,
          razonSocial: "Proveedor ajeno (prueba)",
          fechaConstitucion: "2010-01-01",
          actividadCiiu: "3600",
          representanteLegal: "Prueba",
          beneficiariosFinales: ["Prueba"],
          contratosPrevios: 3,
        },
        "proveedor-ajeno",
      );
      const tablero = await leerTablero(WORKSPACE_DEMO);
      await ajena(
        "asignacion.crear",
        "ordenador",
        {
          rubroId: tablero?.rubros.find((r) => r.codigo === "AGUA")?.rubroId,
          actorId,
          proveedorId,
          concepto: "Asignación ajena (prueba)",
          municipio: "Prueba",
          montoCop: "1000000",
        },
        "asignacion-ajena",
      );
      const antes = await resumen();
      const { codigo, salida } = await correr();
      expect(codigo).not.toBe(0);
      expect(salida).toContain("asignacion.crear (1)");
      expect(await resumen()).toEqual(antes);
    });
  });

  test("acepta la semilla limpia con pings y dice cuántos encontró", async () => {
    await conEspacio(async () => {
      for (const nota of ["despliegue 1", "despliegue 2"]) {
        await ajena("sistema.ping", "coordinador", { nota }, nota);
      }
      const { codigo, salida } = await correr();
      expect(salida).toContain("semilla limpia. Pings tolerados: 2");
      expect(codigo).toBe(0);
      expect(await resumen()).toMatchObject(FINAL_ESPERADO);
    });
  });

  test("acepta un prefijo genuino: una corrida cortada sigue donde quedó", async () => {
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
      expect(await eventosNoPing()).toBe(18);
      const { codigo, salida } = await correr();
      expect(salida).toContain("prefijo del escenario, 18 de 46 pasos");
      expect(codigo).toBe(0);
      expect(await resumen()).toMatchObject(FINAL_ESPERADO);
      expect(await eventosNoPing()).toBe(46);
    });
  });

  test("reanudar otro día conserva la fecha del escenario", async () => {
    await conEspacio(async () => {
      await expect(
        correrEscenario({
          antesDelPaso: async (id) => {
            if (id === "fac-agua") {
              throw new Error("corte simulado");
            }
          },
        }),
      ).rejects.toThrow("corte simulado");
      // Simula que la primera corrida fue hace tres días. `creado_en` no
      // entra en el hash de la espina, así la cadena sigue íntegra.
      await sql(
        "update spine_events set creado_en = creado_en - interval '3 days' where workspace_id = $1",
        [WORKSPACE_DEMO],
      );
      const dia = await conLectura(async (tx) => {
        const fila = await tx.query<{ dia: string }>(
          "select (min(creado_en) at time zone 'America/Bogota')::date::text as dia from spine_events where workspace_id = $1",
          [WORKSPACE_DEMO],
        );
        return fila.rows[0].dia;
      });
      const corrida = await correrEscenario({ hoy: "2030-06-01" });
      expect(corrida.ok).toBe(true);
      expect(corrida.dia).toBe(dia);
      const fechas = await conLectura(async (tx) => {
        const filas = await tx.query<{ fecha: string }>(
          "select fecha::text from facturas where workspace_id = $1",
          [WORKSPACE_DEMO],
        );
        return [...new Set(filas.rows.map((f) => f.fecha))];
      });
      expect(fechas).toEqual([dia]);
    });
  });
});

describe("regla B: se detiene en la primera sorpresa", () => {
  test("un tope cambiado a mitad de corrida detiene todo, y la siguiente corrida se niega", async () => {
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
      expect(primera.codigo).not.toBe(0);
      expect(primera.salida).toContain(
        "DETENIDO en el paso asig-kits-extra: se esperaba bloqueado [CUPO_EXCEDIDO], llegó permitido []",
      );
      // Nada después del paso 19.
      expect(await eventosNoPing()).toBe(19);
      const siguiente = await conLectura(async (tx) => {
        const fila = await tx.query(
          "select 1 from idempotency_keys where workspace_id = $1 and key = $2",
          [WORKSPACE_DEMO, llave("asig-botiquines")],
        );
        return fila.rowCount;
      });
      expect(siguiente).toBe(0);

      const otra = await correr();
      expect(otra.codigo).not.toBe(0);
      expect(otra.salida).toContain(
        "El paso asig-kits-extra quedó registrado con un resultado inesperado",
      );
      expect(await eventosNoPing()).toBe(19);
    });
  });

  test("una espina rota es una corrida fallida", async () => {
    await conEspacio(async () => {
      expect((await correr()).codigo).toBe(0);
      await sql(
        `update spine_events set payload = '{"alterado": true}'::jsonb
          where workspace_id = $1 and seq = (select min(seq) from spine_events where workspace_id = $1)`,
        [WORKSPACE_DEMO],
      );
      const { codigo, salida } = await correr();
      expect(codigo).not.toBe(0);
      expect(salida).toContain("ROTA en");
    });
  });
});
