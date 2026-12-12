/**
 * Escenario de demostración: una emergencia ficticia jugada de punta a punta
 * POR EL EJECUTOR (`ejecutar` del kernel), una acción a la vez, cada una con
 * el usuario de demostración del rol que corresponde y una llave de
 * idempotencia estable. Correrlo dos veces no cambia nada: la segunda vez el
 * ejecutor devuelve el resultado guardado de cada paso.
 *
 * Todo es inventado y lleva la marca "(demo)": actores, proveedores, NIT,
 * municipios y montos. Las verificaciones de DIAN, RUES y lista restrictiva
 * son las simuladas del kernel.
 *
 * Solo corre sobre el espacio de demostración que crea `bun run db:seed`, y
 * nunca borra nada: solo agrega por medio de acciones.
 *
 *   bun run demo:escenario
 */
import { createHash } from "node:crypto";
import {
  conLectura,
  ejecutar,
  leerTablero,
  verificarEspina,
} from "@control-vivo/kernel";
import {
  type Decision,
  digitoVerificacionNit,
  type Rol,
} from "@control-vivo/ontology";

/** El mismo identificador que fija `packages/kernel/scripts/seed.ts`. */
export const WORKSPACE_DEMO = "11111111-1111-4111-8111-111111111111";
const NOMBRE_DEMO = "Emergencia de demostración";
const VERSION = "v1";

const RUBROS_USADOS = [
  "AGUA",
  "ALIMENTACION",
  "SALUD",
  "ALOJAMIENTO",
  "EDUCACION",
  "RESERVA",
] as const;
type CodigoRubro = (typeof RUBROS_USADOS)[number];

/** NIT ficticio con su dígito de verificación (módulo 11 de la DIAN). */
function nit(numero: string): string {
  return `${numero}-${digitoVerificacionNit(numero)}`;
}

/** CUFE ficticio de 96 caracteres hexadecimales: SHA-384 de una etiqueta. */
function cufe(etiqueta: string): string {
  return createHash("sha384")
    .update(`control-vivo-demo:${etiqueta}`)
    .digest("hex");
}

/** Llave de idempotencia estable por paso. */
function llave(paso: string): string {
  return ["demo-escenario", VERSION, paso].join(":");
}

const NIT = {
  fondo: nit("800100200"),
  donante: nit("900300400"),
  cooperante: nit("830500600"),
  aguas: nit("901234567"),
  viveres: nit("901345678"),
  ladera: nit("901456789"),
  papeleria: nit("901567890"),
  aula: nit("901678901"),
  restringido: "999999999999999-2",
};

/** Fecha civil de hoy en Colombia, AAAA-MM-DD. */
function hoyEnColombia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
  }).format(new Date());
}

function haceDias(hoy: string, dias: number): string {
  const fecha = new Date(`${hoy}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() - dias);
  return fecha.toISOString().slice(0, 10);
}

type Ids = Record<string, string>;

export interface Paso {
  id: string;
  titulo: string;
  rol: Rol;
  accion: string;
  payload: (ids: Ids, rubros: Record<CodigoRubro, string>) => unknown;
  /** Guarda `datos[campo]` del resultado con este nombre. */
  guardar?: [nombre: string, campo: string];
  espera: Decision;
  /** Códigos de alerta que el paso debe mostrar. */
  codigos?: string[];
}

function necesita(ids: Ids, nombre: string): string {
  const id = ids[nombre];
  if (!id) {
    throw new Error(`falta ${nombre} de un paso anterior`);
  }
  return id;
}

function pasos(hoy: string): Paso[] {
  const municipio = "San Rafael del Río (demo)";
  const proveedor = (
    id: string,
    razonSocial: string,
    nitProveedor: string,
    actividadCiiu: string,
    fechaConstitucion: string,
    contratosPrevios: number,
    espera: Decision,
    codigos?: string[],
  ): Paso => ({
    id,
    titulo: `Inscribir ${razonSocial}`,
    rol: "ordenador",
    accion: "proveedor.inscribir",
    payload: () => ({
      nit: nitProveedor,
      razonSocial,
      fechaConstitucion,
      actividadCiiu,
      representanteLegal: "Representante ficticio (demo)",
      beneficiariosFinales: ["Beneficiario ficticio (demo)"],
      contratosPrevios,
    }),
    guardar: [id, "proveedorId"],
    espera,
    codigos,
  });
  const asignar = (
    id: string,
    titulo: string,
    rubro: CodigoRubro,
    actor: string,
    prov: string,
    cantidad: string,
    unidad: string,
    precio: number,
    espera: Decision,
    codigos?: string[],
  ): Paso => ({
    id,
    titulo,
    rol: "ordenador",
    accion: "asignacion.crear",
    payload: (ids, rubros) => ({
      rubroId: rubros[rubro],
      actorId: necesita(ids, actor),
      proveedorId: necesita(ids, prov),
      concepto: `${titulo} (demo)`,
      municipio,
      montoCop: (BigInt(precio) * BigInt(cantidad)).toString(),
      cantidad,
      unidad,
      precioUnitarioCop: String(precio),
    }),
    guardar: [id, "asignacionId"],
    espera,
    codigos,
  });
  const aprobar = (asignacion: string): Paso => ({
    id: `aprobar-${asignacion}`,
    titulo: `Aprobar la asignación ${asignacion}`,
    rol: "aprobador",
    accion: "asignacion.aprobar",
    payload: (ids) => ({ asignacionId: necesita(ids, asignacion) }),
    espera: "permitido",
  });
  const facturar = (
    id: string,
    titulo: string,
    asignacion: string,
    nitEmisor: string,
    numero: string,
    etiquetaCufe: string,
    montoCop: string,
    espera: Decision,
    codigos?: string[],
  ): Paso => ({
    id,
    titulo,
    rol: "ordenador",
    accion: "factura.registrar",
    payload: (ids) => ({
      asignacionId: necesita(ids, asignacion),
      nitEmisor,
      numero,
      cufe: cufe(etiquetaCufe),
      montoCop,
      fecha: hoy,
    }),
    guardar: [id, "facturaId"],
    espera,
    codigos,
  });
  const recibir = (
    id: string,
    titulo: string,
    asignacion: string,
    esperada: string,
    recibida: string,
    espera: Decision,
    codigos?: string[],
  ): Paso => ({
    id,
    titulo,
    rol: "receptor",
    accion: "recibido.registrar",
    payload: (ids) => ({
      asignacionId: necesita(ids, asignacion),
      cantidadEsperada: esperada,
      cantidadRecibida: recibida,
      receptor: "Junta de acción comunal ficticia (demo)",
      canal: "web",
      evidencia: { acta: `Acta ficticia ${id} (demo)` },
    }),
    espera,
    codigos,
  });
  const pagar = (
    id: string,
    titulo: string,
    factura: string,
    espera: Decision,
    codigos?: string[],
  ): Paso => ({
    id,
    titulo,
    rol: "aprobador",
    accion: "pago.girar",
    payload: (ids) => ({ facturaId: necesita(ids, factura) }),
    espera,
    codigos,
  });

  return [
    // 1. Actores y presupuesto: el total del que salen todos los topes.
    ...(
      [
        [
          "actor-fondo",
          "Fondo Público de Emergencias (demo)",
          "publico",
          NIT.fondo,
        ],
        [
          "actor-donante",
          "Fundación Manos Solidarias (demo)",
          "privado",
          NIT.donante,
        ],
        [
          "actor-cooperante",
          "Agencia de Cooperación Horizonte (demo)",
          "cooperante",
          NIT.cooperante,
        ],
      ] as const
    ).map(
      ([id, nombre, tipo, nitActor]): Paso => ({
        id,
        titulo: `Registrar ${nombre}`,
        rol: "coordinador",
        accion: "actor.registrar",
        payload: () => ({ nombre, tipo, nit: nitActor }),
        guardar: [id, "actorId"],
        espera: "permitido",
      }),
    ),
    ...(
      [
        [
          "aporte-fondo",
          "actor-fondo",
          "600000000",
          "Decreto de calamidad ficticio 001 (demo)",
        ],
        [
          "aporte-donante",
          "actor-donante",
          "250000000",
          "Carta de donación ficticia (demo)",
        ],
        [
          "aporte-cooperante",
          "actor-cooperante",
          "150000000",
          "Convenio de cooperación ficticio (demo)",
        ],
      ] as const
    ).map(
      ([id, actor, montoCop, soporte]): Paso => ({
        id,
        titulo: `Comprometer ${montoCop} COP (${actor})`,
        rol: "coordinador",
        accion: "presupuesto.comprometer",
        payload: (ids) => ({
          actorId: necesita(ids, actor),
          montoCop,
          soporte,
        }),
        guardar: [id, "compromisoId"],
        espera: "permitido",
      }),
    ),

    // 2. Proveedores validados (RUES y lista restrictiva SIMULADOS).
    proveedor(
      "prov-aguas",
      "Aguas Claras del Valle S.A.S. (demo)",
      NIT.aguas,
      "3600",
      "2012-03-15",
      14,
      "permitido",
    ),
    proveedor(
      "prov-viveres",
      "Víveres La Cosecha S.A.S. (demo)",
      NIT.viveres,
      "4711",
      "2009-08-01",
      22,
      "permitido",
    ),
    proveedor(
      "prov-aula",
      "Dotaciones Escolares Aula Viva S.A.S. (demo)",
      NIT.aula,
      "4761",
      "2015-05-20",
      9,
      "permitido",
    ),
    proveedor(
      "prov-papeleria",
      "Papelería El Cuaderno S.A.S. (demo)",
      NIT.papeleria,
      "4761",
      "2016-02-10",
      6,
      "permitido",
    ),
    proveedor(
      "prov-ladera",
      "Constructora Ladera Nueva S.A.S. (demo)",
      NIT.ladera,
      "4111",
      haceDias(hoy, 60),
      0,
      "revision",
      ["EMPRESA_RECIENTE", "SIN_EXPERIENCIA"],
    ),
    proveedor(
      "prov-restringido",
      "Comercializadora Sombra S.A.S. (demo)",
      NIT.restringido,
      "4690",
      "2018-01-01",
      3,
      "bloqueado",
      ["PROVEEDOR_LISTA_RESTRICTIVA"],
    ),

    // 3. Asignaciones: el ordenador aparta, el aprobador contrata.
    asignar(
      "asig-agua",
      "Carrotanques de agua potable",
      "AGUA",
      "actor-fondo",
      "prov-aguas",
      "400",
      "viaje",
      200_000,
      "permitido",
    ),
    aprobar("asig-agua"),
    asignar(
      "asig-mercados",
      "Mercados familiares",
      "ALIMENTACION",
      "actor-donante",
      "prov-viveres",
      "2000",
      "mercado",
      45_000,
      "permitido",
    ),
    aprobar("asig-mercados"),
    asignar(
      "asig-kits",
      "Kits escolares que llenan el cupo de Educación",
      "EDUCACION",
      "actor-cooperante",
      "prov-aula",
      "800",
      "kit",
      50_000,
      "permitido",
    ),
    aprobar("asig-kits"),
    asignar(
      "asig-kits-extra",
      "Kits escolares adicionales sobre el tope",
      "EDUCACION",
      "actor-cooperante",
      "prov-aula",
      "100",
      "kit",
      50_000,
      "bloqueado",
      ["CUPO_EXCEDIDO"],
    ),
    asignar(
      "asig-botiquines",
      "Botiquines comprados a una papelería",
      "SALUD",
      "actor-fondo",
      "prov-papeleria",
      "100",
      "botiquín",
      200_000,
      "revision",
      ["PROVEEDOR_ACTIVIDAD_AJENA"],
    ),
    aprobar("asig-botiquines"),
    asignar(
      "asig-modulos",
      "Módulos de alojamiento temporal",
      "ALOJAMIENTO",
      "actor-fondo",
      "prov-ladera",
      "10",
      "módulo",
      3_000_000,
      "revision",
      ["PROVEEDOR_EN_REVISION"],
    ),
    {
      id: "resolver-ladera",
      titulo: "Precalificar la constructora tras revisar sus soportes",
      rol: "aprobador",
      accion: "proveedor.resolver",
      payload: (ids) => ({
        proveedorId: necesita(ids, "prov-ladera"),
        decision: "precalificar",
        motivo: "Soportes de experiencia revisados (demo)",
      }),
      espera: "permitido",
    },
    aprobar("asig-modulos"),

    // 4. Un retiro deja a Educación sobre su tope; el coordinador reasigna.
    {
      id: "retiro-cooperante",
      titulo: "Retirar el aporte de la cooperación",
      rol: "coordinador",
      accion: "presupuesto.retirar",
      payload: (ids) => ({
        compromisoId: necesita(ids, "aporte-cooperante"),
        motivo: "La agencia redirige su aporte a otra emergencia (demo)",
      }),
      espera: "revision",
      codigos: ["RUBRO_SOBRE_TOPE"],
    },
    asignar(
      "asig-kits-congelado",
      "Kits escolares con el rubro congelado",
      "EDUCACION",
      "actor-fondo",
      "prov-aula",
      "10",
      "kit",
      50_000,
      "bloqueado",
      ["RUBRO_CONGELADO"],
    ),
    {
      id: "reasignar-educacion",
      titulo: "Reasignar 1 % de la Reserva a Educación",
      rol: "coordinador",
      accion: "topes.reasignar",
      payload: (_ids, rubros) => ({
        desdeRubroId: rubros.RESERVA,
        haciaRubroId: rubros.EDUCACION,
        bps: 100,
        motivo: "Cubrir los kits ya contratados tras el retiro (demo)",
      }),
      espera: "permitido",
    },
    asignar(
      "asig-transporte-kits",
      "Transporte de kits hasta el tope exacto",
      "EDUCACION",
      "actor-fondo",
      "prov-aula",
      "50",
      "viaje",
      50_000,
      "permitido",
    ),
    aprobar("asig-transporte-kits"),

    // 5. Facturas: la que cuadra pasa; las que no, se detienen.
    facturar(
      "fac-agua",
      "Factura de los carrotanques",
      "asig-agua",
      NIT.aguas,
      "FE-1001",
      "fac-agua",
      "80000000",
      "permitido",
    ),
    facturar(
      "fac-agua-repetida",
      "La misma factura escrita de otra forma",
      "asig-agua",
      NIT.aguas,
      "fe 01001",
      "fac-agua-repetida",
      "80000000",
      "bloqueado",
      ["FACTURA_DUPLICADA"],
    ),
    facturar(
      "fac-agua-mismo-cufe",
      "Otra factura con el mismo CUFE",
      "asig-agua",
      NIT.aguas,
      "FE-1002",
      "fac-agua",
      "1000000",
      "bloqueado",
      ["FACTURA_DUPLICADA"],
    ),
    facturar(
      "fac-agua-otro-emisor",
      "Factura de quien no fue contratado",
      "asig-agua",
      NIT.viveres,
      "LC-77",
      "fac-agua-otro-emisor",
      "1000000",
      "bloqueado",
      ["EMISOR_NO_COINCIDE"],
    ),
    facturar(
      "fac-mercados",
      "Factura de los mercados",
      "asig-mercados",
      NIT.viveres,
      "LC-501",
      "fac-mercados",
      "90000000",
      "permitido",
    ),
    facturar(
      "fac-kits-inflada",
      "Factura de kits por encima de lo asignado",
      "asig-kits",
      NIT.aula,
      "AV-300",
      "fac-kits-inflada",
      "45000000",
      "bloqueado",
      ["FACTURADO_SUPERA_ASIGNADO"],
    ),
    facturar(
      "fac-kits",
      "Factura de kits por lo asignado",
      "asig-kits",
      NIT.aula,
      "AV-301",
      "fac-kits",
      "40000000",
      "permitido",
    ),
    facturar(
      "fac-botiquines",
      "Factura de botiquines de la papelería",
      "asig-botiquines",
      NIT.papeleria,
      "PC-88",
      "fac-botiquines",
      "20000000",
      "revision",
      ["PROVEEDOR_ACTIVIDAD_AJENA"],
    ),

    // 6. Recibidos y pagos: se paga lo recibido, el resto se retiene.
    recibir(
      "rec-agua",
      "Recibido completo de los carrotanques",
      "asig-agua",
      "400",
      "400",
      "permitido",
    ),
    recibir(
      "rec-mercados",
      "Recibido parcial de los mercados",
      "asig-mercados",
      "2000",
      "1200",
      "permitido",
      ["ENTREGA_PARCIAL"],
    ),
    pagar(
      "pago-agua",
      "Pago de los carrotanques tras el cruce",
      "fac-agua",
      "permitido",
    ),
    pagar(
      "pago-mercados",
      "Pago proporcional de los mercados",
      "fac-mercados",
      "permitido",
    ),
    pagar(
      "pago-kits",
      "Pago de kits sin constancia de recibido",
      "fac-kits",
      "bloqueado",
      ["SIN_RECIBIDO"],
    ),
    pagar(
      "pago-botiquines-retenido",
      "Pago de botiquines con la factura en revisión",
      "fac-botiquines",
      "bloqueado",
      ["FACTURA_NO_LIBERADA"],
    ),
    {
      id: "liberar-botiquines",
      titulo: "Liberar la factura de botiquines tras revisarla",
      rol: "aprobador",
      accion: "factura.resolver",
      payload: (ids) => ({
        facturaId: necesita(ids, "fac-botiquines"),
        decision: "liberar",
        motivo: "Se verificó que la papelería distribuye botiquines (demo)",
      }),
      espera: "permitido",
    },
    recibir(
      "rec-botiquines",
      "Recibido de los botiquines",
      "asig-botiquines",
      "100",
      "100",
      "permitido",
    ),
    pagar(
      "pago-botiquines",
      "Pago de los botiquines",
      "fac-botiquines",
      "permitido",
    ),
  ];
}

export interface PasoCorrido {
  id: string;
  titulo: string;
  accion: string;
  rol: Rol;
  decision: Decision | "omitido";
  codigos: string[];
  repetido: boolean;
  esperado: boolean;
  error?: string;
}

export interface Corrida {
  pasos: PasoCorrido[];
  inesperados: PasoCorrido[];
}

async function rubrosDelEspacio(
  workspaceId: string,
): Promise<Record<CodigoRubro, string>> {
  const tablero = await leerTablero(workspaceId);
  if (!tablero || tablero.nombre !== NOMBRE_DEMO) {
    throw new Error(
      `El escenario solo corre sobre el espacio de demostración (${WORKSPACE_DEMO}). Ejecuta antes bun run db:seed.`,
    );
  }
  const rubros = {} as Record<CodigoRubro, string>;
  for (const codigo of RUBROS_USADOS) {
    const rubro = tablero.rubros.find((r) => r.codigo === codigo);
    if (!rubro) {
      throw new Error(`Falta el rubro ${codigo} de la semilla.`);
    }
    rubros[codigo] = rubro.rubroId;
  }
  return rubros;
}

/**
 * Si el escenario aún no empezó, el espacio debe estar como lo deja la
 * semilla: sin actores, aportes, proveedores ni asignaciones de otro origen.
 * Así los topes y los bloqueos salen como se cuentan.
 */
async function verificarPunto(workspaceId: string, primerPaso: string) {
  const fila = await conLectura(async (tx) => {
    const r = await tx.query<{ empezado: boolean; ajenos: string }>(
      `select exists (select 1 from idempotency_keys where workspace_id = $1 and key = $2) as empezado,
              ((select count(*) from actores where workspace_id = $1)
             + (select count(*) from compromisos_presupuesto where workspace_id = $1)
             + (select count(*) from proveedores where workspace_id = $1)
             + (select count(*) from asignaciones where workspace_id = $1))::text as ajenos`,
      [workspaceId, llave(primerPaso)],
    );
    return r.rows[0];
  });
  if (!fila.empezado && fila.ajenos !== "0") {
    throw new Error(
      "El espacio de demostración ya tiene movimientos que no son de este escenario. No se toca.",
    );
  }
}

export async function correrEscenario(
  opciones: {
    workspaceId?: string;
    hoy?: string;
    imprimir?: (linea: string) => void;
  } = {},
): Promise<Corrida> {
  const workspaceId = opciones.workspaceId ?? WORKSPACE_DEMO;
  const imprimir = opciones.imprimir ?? (() => undefined);
  if (workspaceId !== WORKSPACE_DEMO) {
    throw new Error(
      `El escenario solo corre sobre el espacio de demostración ${WORKSPACE_DEMO}.`,
    );
  }
  const lista = pasos(opciones.hoy ?? hoyEnColombia());
  const rubros = await rubrosDelEspacio(workspaceId);
  await verificarPunto(workspaceId, lista[0].id);

  const ids: Ids = {};
  const corridos: PasoCorrido[] = [];
  for (const [indice, paso] of lista.entries()) {
    const base = {
      id: paso.id,
      titulo: paso.titulo,
      accion: paso.accion,
      rol: paso.rol,
    };
    let c: PasoCorrido | undefined;
    let payload: unknown;
    try {
      payload = paso.payload(ids, rubros);
    } catch (error) {
      payload = undefined;
      c = {
        ...base,
        decision: "omitido",
        codigos: [],
        repetido: false,
        esperado: false,
        error: (error as Error).message,
      };
    }
    if (!c) {
      const resultado = await ejecutar({
        workspaceId,
        actionId: paso.accion,
        payload,
        mode: "commit",
        idempotencyKey: llave(paso.id),
        usuario: { id: `demo-${paso.rol}`, rol: paso.rol },
      });
      if (paso.guardar) {
        const valor = resultado.datos[paso.guardar[1]];
        if (typeof valor === "string") {
          ids[paso.guardar[0]] = valor;
        }
      }
      const codigos = resultado.alertas.map((a) => a.codigo);
      c = {
        ...base,
        decision: resultado.decision,
        codigos,
        repetido: resultado.repetido,
        esperado:
          !resultado.error &&
          resultado.decision === paso.espera &&
          (paso.codigos ?? []).every((codigo) => codigos.includes(codigo)),
        error: resultado.error?.codigo,
      };
    }
    if (!c) {
      throw new Error("paso sin resultado");
    }
    corridos.push(c);
    imprimir(
      [
        String(indice + 1).padStart(2, "0"),
        c.accion.padEnd(22),
        c.decision.padEnd(10),
        c.codigos.join(",") || "-",
        c.repetido ? "(repetido)" : "",
        c.error ? `error=${c.error}` : "",
        c.esperado ? "" : "<< INESPERADO",
        `· ${c.titulo}`,
      ]
        .filter(Boolean)
        .join("  "),
    );
  }

  const inesperados = corridos.filter((c) => !c.esperado);
  const tablero = await leerTablero(workspaceId);
  const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
  const cuenta = (d: string) => corridos.filter((c) => c.decision === d).length;
  imprimir("");
  imprimir(
    `Pasos: ${corridos.length} · permitidos ${cuenta("permitido")} · en revisión ${cuenta("revision")} · bloqueados ${cuenta("bloqueado")} · repetidos ${corridos.filter((c) => c.repetido).length} · inesperados ${inesperados.length}`,
  );
  if (tablero) {
    const suma = (campo: "apartadaCop" | "contratadaCop" | "pagadaCop") =>
      tablero.rubros.reduce((t, r) => t + BigInt(r[campo]), 0n).toString();
    imprimir(
      `Total comprometido ${tablero.totalComprometidoCop} COP · apartado ${suma("apartadaCop")} · contratado ${suma("contratadaCop")} · pagado ${suma("pagadaCop")} · facturado ${tablero.facturadoCop} · alertas abiertas ${tablero.alertasAbiertas}`,
    );
    for (const r of tablero.rubros) {
      const usado =
        BigInt(r.apartadaCop) + BigInt(r.contratadaCop) + BigInt(r.pagadaCop);
      if (usado > 0n || r.congelado) {
        imprimir(
          `  ${r.codigo.padEnd(13)} tope ${r.topeCop} · usado ${usado} · disponible ${r.disponibleCop}${r.disponibleCop === "0" && !r.congelado ? " · EN SU TOPE" : ""}${r.congelado ? " · CONGELADO" : ""}`,
        );
      }
    }
  }
  imprimir(`Espina: ${JSON.stringify(espina)}`);
  return { pasos: corridos, inesperados };
}

if (import.meta.main) {
  const { cerrarPool } = await import("../../packages/kernel/src/db");
  try {
    const corrida = await correrEscenario({
      workspaceId: process.env.CONTROL_VIVO_WORKSPACE ?? WORKSPACE_DEMO,
      imprimir: (linea) => console.log(linea),
    });
    process.exitCode = corrida.inesperados.length ? 1 : 0;
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}
