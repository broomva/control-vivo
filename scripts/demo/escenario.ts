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
 * Dos reglas lo hacen seguro de correr una vez sobre el espacio alojado:
 *
 *   A. Antes de escribir, el espacio está EXACTAMENTE como lo deja la semilla
 *      (mismos rubros, porcentajes y pisos, sin movimientos; solo se toleran
 *      eventos `sistema.ping`) O es un prefijo de este escenario: cada evento
 *      que no es ping lleva una llave de este escenario, en su orden, con el
 *      resultado esperado. Cualquier otra cosa: se niega sin escribir.
 *   B. El primer paso cuyo resultado no es el esperado detiene la corrida con
 *      código de salida distinto de cero. Como ese resultado queda en la
 *      espina, una corrida posterior ya no ve un prefijo y se niega.
 *
 * Nunca borra nada: solo agrega por medio de acciones.
 *
 *   bun run demo:escenario
 */
import { createHash } from "node:crypto";
import {
  conLectura,
  ejecutar,
  leerTablero,
  type Tx,
  type VerificacionEspina,
  verificarEspina,
} from "@control-vivo/kernel";
import {
  type Alerta,
  type Decision,
  digitoVerificacionNit,
  type Rol,
} from "@control-vivo/ontology";
import {
  NOMBRE_DEMO,
  RUBROS,
  WORKSPACE_DEMO,
} from "../../packages/kernel/scripts/seed";

export { WORKSPACE_DEMO };

const PREFIJO_LLAVE = "demo-escenario:v1:";

/** Llave de idempotencia estable por paso. */
export function llave(paso: string): string {
  return `${PREFIJO_LLAVE}${paso}`;
}

/**
 * NIT sintético a la vista: "99" + "0000" + un correlativo de tres dígitos,
 * más el dígito de verificación del módulo 11 de la DIAN, para que pase el
 * validador. Ese patrón solo lo usa esta demo.
 */
function nitDemo(correlativo: number): string {
  const numero = `990000${String(correlativo).padStart(3, "0")}`;
  return `${numero}-${digitoVerificacionNit(numero)}`;
}

/** CUFE ficticio de 96 caracteres hexadecimales: SHA-384 de una etiqueta. */
function cufe(etiqueta: string): string {
  return createHash("sha384")
    .update(`control-vivo-demo:${etiqueta}`)
    .digest("hex");
}

const NIT = {
  fondo: nitDemo(101),
  donante: nitDemo(102),
  cooperante: nitDemo(103),
  aguas: nitDemo(201),
  viveres: nitDemo(202),
  aula: nitDemo(203),
  papeleria: nitDemo(204),
  ladera: nitDemo(205),
  // El único NIT de la lista restrictiva simulada del kernel.
  restringido: "999999999999999-2",
};

const RUBROS_USADOS = [
  "AGUA",
  "ALIMENTACION",
  "SALUD",
  "ALOJAMIENTO",
  "EDUCACION",
  "RESERVA",
] as const;
type CodigoRubro = (typeof RUBROS_USADOS)[number];

/** Fecha civil de hoy en Colombia, AAAA-MM-DD. */
function hoyEnColombia(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
  }).format(new Date());
}

function haceDias(dia: string, dias: number): string {
  const fecha = new Date(`${dia}T12:00:00Z`);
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
  /** Códigos de alerta exactos que el paso debe mostrar. */
  codigos?: string[];
}

function necesita(ids: Ids, nombre: string): string {
  const id = ids[nombre];
  if (!id) {
    throw new Error(`falta ${nombre} de un paso anterior`);
  }
  return id;
}

/** Los 46 pasos. `dia` es la fecha del escenario: facturas y antigüedad. */
export function pasosDelEscenario(dia: string): Paso[] {
  const municipio = "San Rafael del Río (demo)";
  const actor = (
    id: string,
    nombre: string,
    tipo: "publico" | "privado" | "cooperante",
    nit: string,
  ): Paso => ({
    id,
    titulo: `Registrar ${nombre}`,
    rol: "coordinador",
    accion: "actor.registrar",
    payload: () => ({ nombre, tipo, nit }),
    guardar: [id, "actorId"],
    espera: "permitido",
  });
  const aporte = (
    id: string,
    deActor: string,
    montoCop: string,
    soporte: string,
  ): Paso => ({
    id,
    titulo: `Comprometer ${montoCop} COP (${deActor})`,
    rol: "coordinador",
    accion: "presupuesto.comprometer",
    payload: (ids) => ({
      actorId: necesita(ids, deActor),
      montoCop,
      soporte,
    }),
    guardar: [id, "compromisoId"],
    espera: "permitido",
  });
  const proveedor = (
    id: string,
    razonSocial: string,
    nit: string,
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
      nit,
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
    deActor: string,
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
      actorId: necesita(ids, deActor),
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
      fecha: dia,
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
    actor(
      "actor-fondo",
      "Fondo Público de Emergencias (demo)",
      "publico",
      NIT.fondo,
    ),
    actor(
      "actor-donante",
      "Fundación Manos Solidarias (demo)",
      "privado",
      NIT.donante,
    ),
    actor(
      "actor-cooperante",
      "Agencia de Cooperación Horizonte (demo)",
      "cooperante",
      NIT.cooperante,
    ),
    aporte(
      "aporte-fondo",
      "actor-fondo",
      "600000000",
      "Decreto de calamidad ficticio 001 (demo)",
    ),
    aporte(
      "aporte-donante",
      "actor-donante",
      "250000000",
      "Carta de donación ficticia (demo)",
    ),
    aporte(
      "aporte-cooperante",
      "actor-cooperante",
      "150000000",
      "Convenio de cooperación ficticio (demo)",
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
      haceDias(dia, 60),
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

/** Lo que un paso debía dar frente a lo que dio. Sin diferencias: null. */
function diferencia(
  paso: Paso,
  decision: string,
  codigos: string[],
  error?: string,
): string | null {
  const esperados = [...(paso.codigos ?? [])].sort();
  const llegados = [...codigos].sort();
  if (
    !error &&
    decision === paso.espera &&
    esperados.join(",") === llegados.join(",")
  ) {
    return null;
  }
  return `se esperaba ${paso.espera} [${esperados.join(",")}], llegó ${decision} [${llegados.join(",")}]${error ? ` error=${error}` : ""}`;
}

export class Rechazo extends Error {}

interface PuntoDePartida {
  /** Pasos del escenario ya registrados, en orden. */
  hechos: number;
  pings: number;
  /** Fecha del escenario: la del primer evento suyo, si lo hay. */
  dia: string | null;
}

/** Regla A. No escribe nada; lanza `Rechazo` con lo que encontró. */
async function verificarPunto(
  workspaceId: string,
  dia: string,
): Promise<PuntoDePartida> {
  const lista = pasosDelEscenario(dia);
  return conLectura(async (tx) => {
    const ws = await tx.query<{ nombre: string; total: string }>(
      "select nombre, total_comprometido_cop::text as total from workspaces where id = $1",
      [workspaceId],
    );
    if (ws.rows[0]?.nombre !== NOMBRE_DEMO) {
      throw new Rechazo(
        `El espacio ${workspaceId} no es el espacio de demostración de la semilla. Ejecuta antes bun run db:seed.`,
      );
    }
    const eventos = await tx.query<{
      action_id: string;
      dia: string;
      llave: string | null;
      resultado: {
        decision: string;
        alertas?: Alerta[];
        error?: { codigo: string };
      } | null;
    }>(
      `select e.action_id, (e.creado_en at time zone 'America/Bogota')::date::text as dia,
              k.key as llave, k.resultado
         from spine_events e
         left join idempotency_keys k
           on k.workspace_id = e.workspace_id and k.resultado->>'eventoId' = e.id::text
        where e.workspace_id = $1 order by e.seq`,
      [workspaceId],
    );
    let pings = 0;
    const propios: typeof eventos.rows = [];
    const ajenos = new Map<string, number>();
    for (const evento of eventos.rows) {
      if (evento.action_id === "sistema.ping") {
        pings++;
      } else if (evento.llave?.startsWith(PREFIJO_LLAVE)) {
        propios.push(evento);
      } else {
        ajenos.set(evento.action_id, (ajenos.get(evento.action_id) ?? 0) + 1);
      }
    }
    if (ajenos.size) {
      throw new Rechazo(
        `El espacio tiene eventos que no son de este escenario: ${[...ajenos]
          .map(([accion, n]) => `${accion} (${n})`)
          .join(", ")}. No se toca.`,
      );
    }
    for (const [indice, evento] of propios.entries()) {
      const paso = lista[indice];
      if (!paso || evento.llave !== llave(paso.id)) {
        throw new Rechazo(
          `Los eventos del escenario no son un prefijo en orden: en la posición ${indice + 1} está ${evento.llave?.slice(PREFIJO_LLAVE.length)} y tocaba ${paso?.id ?? "ninguno"}. No se toca.`,
        );
      }
      const resultado = evento.resultado;
      const motivo = diferencia(
        paso,
        resultado?.decision ?? "sin resultado",
        (resultado?.alertas ?? []).map((a) => a.codigo),
        resultado?.error?.codigo,
      );
      if (evento.action_id !== paso.accion || motivo) {
        throw new Rechazo(
          `El paso ${paso.id} quedó registrado con un resultado inesperado (${motivo ?? `acción ${evento.action_id}`}). Ya no es un prefijo del escenario. No se toca.`,
        );
      }
    }
    if (propios.length === 0) {
      await verificarSemilla(tx, workspaceId, ws.rows[0].total);
    }
    return { hechos: propios.length, pings, dia: propios[0]?.dia ?? null };
  });
}

/** El espacio está exactamente como lo deja la semilla. */
async function verificarSemilla(tx: Tx, workspaceId: string, total: string) {
  const hallazgos: string[] = [];
  if (total !== "0") {
    hallazgos.push(`total comprometido ${total}`);
  }
  const conteos = await tx.query<{ tabla: string; n: string }>(
    `select tabla, n::text from (
       select 'actores' as tabla, count(*) as n from actores where workspace_id = $1
       union all select 'compromisos_presupuesto', count(*) from compromisos_presupuesto where workspace_id = $1
       union all select 'proveedores', count(*) from proveedores where workspace_id = $1
       union all select 'asignaciones', count(*) from asignaciones where workspace_id = $1
       union all select 'facturas', count(*) from facturas where workspace_id = $1
       union all select 'recibidos', count(*) from recibidos where workspace_id = $1
       union all select 'pagos', count(*) from pagos where workspace_id = $1
       union all select 'cambios_tope', count(*) from cambios_tope where workspace_id = $1
     ) c where n > 0`,
    [workspaceId],
  );
  for (const fila of conteos.rows) {
    hallazgos.push(`${fila.tabla} (${fila.n})`);
  }
  const rubros = await tx.query<{
    codigo: string;
    urgencia: number;
    es_reserva: boolean;
    tope_bps: number;
    piso_bps: number;
    usado: string;
  }>(
    `select codigo, urgencia, es_reserva, tope_bps, piso_bps,
            (apartada_cop + contratada_cop + pagada_cop)::text as usado
       from rubros where workspace_id = $1`,
    [workspaceId],
  );
  const vigentes = new Map(rubros.rows.map((r) => [r.codigo, r]));
  for (const semilla of RUBROS) {
    const rubro = vigentes.get(semilla.codigo);
    vigentes.delete(semilla.codigo);
    if (!rubro) {
      hallazgos.push(`falta el rubro ${semilla.codigo}`);
    } else if (
      rubro.tope_bps !== semilla.topeBps ||
      rubro.piso_bps !== semilla.pisoBps ||
      rubro.urgencia !== semilla.urgencia ||
      rubro.es_reserva !== (semilla.esReserva ?? false) ||
      rubro.usado !== "0"
    ) {
      hallazgos.push(
        `el rubro ${semilla.codigo} no está como en la semilla (tope ${rubro.tope_bps} de ${semilla.topeBps} pb, piso ${rubro.piso_bps} de ${semilla.pisoBps} pb, usado ${rubro.usado})`,
      );
    }
  }
  for (const codigo of vigentes.keys()) {
    hallazgos.push(`rubro adicional ${codigo}`);
  }
  if (hallazgos.length) {
    throw new Rechazo(
      `El espacio de demostración no está como lo deja la semilla: ${hallazgos.join("; ")}. No se toca.`,
    );
  }
}

export interface PasoCorrido {
  id: string;
  titulo: string;
  accion: string;
  decision: Decision | "omitido";
  codigos: string[];
  repetido: boolean;
}

export interface Corrida {
  ok: boolean;
  dia: string;
  pings: number;
  hechosAntes: number;
  pasos: PasoCorrido[];
  /** Regla B: el primer paso inesperado, que detuvo la corrida. */
  detenido?: { id: string; motivo: string };
  espina?: VerificacionEspina;
}

export interface OpcionesEscenario {
  workspaceId?: string;
  /** Fecha si el escenario aún no empezó. Por defecto, hoy en Colombia. */
  hoy?: string;
  imprimir?: (linea: string) => void;
  /** Para pruebas: corre antes de cada paso (puede cambiar el mundo o fallar). */
  antesDelPaso?: (id: string) => Promise<void>;
}

export async function correrEscenario(
  opciones: OpcionesEscenario = {},
): Promise<Corrida> {
  const workspaceId = opciones.workspaceId ?? WORKSPACE_DEMO;
  const imprimir = opciones.imprimir ?? (() => undefined);
  if (workspaceId !== WORKSPACE_DEMO) {
    throw new Rechazo(
      `El escenario solo corre sobre el espacio de demostración ${WORKSPACE_DEMO}.`,
    );
  }
  const hoy = opciones.hoy ?? hoyEnColombia();
  const punto = await verificarPunto(workspaceId, hoy);
  const dia = punto.dia ?? hoy;
  imprimir(
    punto.hechos
      ? `Punto de partida: prefijo del escenario, ${punto.hechos} de 46 pasos ya registrados. Pings tolerados: ${punto.pings}. Fecha del escenario: ${dia}.`
      : `Punto de partida: semilla limpia. Pings tolerados: ${punto.pings}. Fecha del escenario: ${dia}.`,
  );
  const tablero = await leerTablero(workspaceId);
  const rubros = {} as Record<CodigoRubro, string>;
  for (const codigo of RUBROS_USADOS) {
    const rubro = tablero?.rubros.find((r) => r.codigo === codigo);
    if (!rubro) {
      throw new Rechazo(`Falta el rubro ${codigo} de la semilla.`);
    }
    rubros[codigo] = rubro.rubroId;
  }

  const corrida: Corrida = {
    ok: false,
    dia,
    pings: punto.pings,
    hechosAntes: punto.hechos,
    pasos: [],
  };
  const ids: Ids = {};
  for (const [indice, paso] of pasosDelEscenario(dia).entries()) {
    await opciones.antesDelPaso?.(paso.id);
    let payload: unknown;
    try {
      payload = paso.payload(ids, rubros);
    } catch (error) {
      corrida.detenido = { id: paso.id, motivo: (error as Error).message };
      corrida.pasos.push({
        id: paso.id,
        titulo: paso.titulo,
        accion: paso.accion,
        decision: "omitido",
        codigos: [],
        repetido: false,
      });
      break;
    }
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
    corrida.pasos.push({
      id: paso.id,
      titulo: paso.titulo,
      accion: paso.accion,
      decision: resultado.decision,
      codigos,
      repetido: resultado.repetido,
    });
    imprimir(
      [
        String(indice + 1).padStart(2, "0"),
        paso.accion.padEnd(23),
        resultado.decision.padEnd(9),
        codigos.join(",") || "-",
        resultado.repetido ? "(repetido)" : "",
        `· ${paso.titulo}`,
      ]
        .filter(Boolean)
        .join("  "),
    );
    const motivo = diferencia(
      paso,
      resultado.decision,
      codigos,
      resultado.error?.codigo,
    );
    if (motivo) {
      // Regla B: nada más se escribe después de una sorpresa.
      corrida.detenido = { id: paso.id, motivo };
      break;
    }
  }

  if (corrida.detenido) {
    imprimir("");
    imprimir(
      `DETENIDO en el paso ${corrida.detenido.id}: ${corrida.detenido.motivo}. No se ejecutó ningún paso posterior.`,
    );
    return corrida;
  }

  corrida.espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
  corrida.ok = corrida.espina.integra;
  const final = await leerTablero(workspaceId);
  const cuenta = (d: string) =>
    corrida.pasos.filter((p) => p.decision === d).length;
  imprimir("");
  imprimir(
    `Pasos: ${corrida.pasos.length} · permitidos ${cuenta("permitido")} · en revisión ${cuenta("revision")} · bloqueados ${cuenta("bloqueado")} · repetidos ${corrida.pasos.filter((p) => p.repetido).length}`,
  );
  if (final) {
    const suma = (campo: "apartadaCop" | "contratadaCop" | "pagadaCop") =>
      final.rubros.reduce((t, r) => t + BigInt(r[campo]), 0n).toString();
    imprimir(
      `Total comprometido ${final.totalComprometidoCop} COP · apartado ${suma("apartadaCop")} · contratado ${suma("contratadaCop")} · pagado ${suma("pagadaCop")} · facturado ${final.facturadoCop} · alertas abiertas ${final.alertasAbiertas}`,
    );
    for (const r of final.rubros) {
      const usado =
        BigInt(r.apartadaCop) + BigInt(r.contratadaCop) + BigInt(r.pagadaCop);
      if (usado > 0n || r.congelado) {
        imprimir(
          `  ${r.codigo.padEnd(13)} tope ${r.topeCop} · usado ${usado} · disponible ${r.disponibleCop}${r.disponibleCop === "0" && !r.congelado ? " · EN SU TOPE" : ""}${r.congelado ? " · CONGELADO" : ""}`,
        );
      }
    }
  }
  imprimir(
    `Espina: ${corrida.espina.eventos} eventos, ${corrida.espina.integra ? "íntegra" : `ROTA en ${corrida.espina.rotaEnSeq}`}.`,
  );
  return corrida;
}

/** Lo que hace `bun run demo:escenario`. Devuelve el código de salida. */
export async function principal(
  opciones: OpcionesEscenario = {},
): Promise<number> {
  try {
    const corrida = await correrEscenario(opciones);
    return corrida.ok ? 0 : 1;
  } catch (error) {
    if (!(error instanceof Rechazo)) {
      throw error;
    }
    (opciones.imprimir ?? console.error)(`SE NIEGA: ${error.message}`);
    return 1;
  }
}

if (import.meta.main) {
  const { cerrarPool } = await import("../../packages/kernel/src/db");
  try {
    process.exitCode = await principal({
      workspaceId: process.env.CONTROL_VIVO_WORKSPACE ?? WORKSPACE_DEMO,
      imprimir: (linea) => console.log(linea),
    });
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally {
    await cerrarPool();
  }
}
