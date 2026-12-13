/**
 * Escenario de demostración: una emergencia ficticia jugada de punta a punta
 * POR EL EJECUTOR (`ejecutar` del kernel), una acción a la vez, cada una con
 * el usuario de demostración del rol que corresponde y una llave de
 * idempotencia estable.
 *
 * Todo es inventado y lleva la marca "(demo)": actores, proveedores, NIT,
 * municipios y montos. Las verificaciones de DIAN, RUES y lista restrictiva
 * son SIEMPRE las simuladas del kernel: cada paso pasa el verificador
 * `simulado` al ejecutor, aunque la aplicación tenga una llave de Croma, y la
 * línea de comandos fija además CONTROL_VIVO_VERIFICADOR=simulado.
 *
 * Una sola invariante: corre solo sobre un espacio que es EXACTAMENTE la
 * semilla, y nunca continúa una corrida anterior.
 *
 *   - Antes de escribir, `verificarSemilla` exige: el espacio de la semilla,
 *     perfil `fondo_milagro`, total cero, los rubros de la semilla con sus
 *     topes, pisos y urgencias y sin dinero usado, y CERO filas del espacio en
 *     todas las demás tablas que cuelgan de él (espina, llaves de idempotencia,
 *     alertas, actores, proveedores...), pings incluidos. Cualquier diferencia:
 *     se niega sin escribir y la nombra.
 *   - Si los 46 pasos ya están registrados, se niega con "ya cargado".
 *   - El primer paso cuyo resultado no es el esperado detiene la corrida.
 *
 * No bloquea a otros escritores entre un paso y el siguiente: si alguien
 * escribe en el espacio durante la corrida, la espina termina con más eventos
 * que pasos y la corrida falla (código 1).
 *
 * El ejecutor confirma cada acción en su propia transacción, así que una
 * corrida cortada a la mitad deja escritos sus primeros pasos. Ese espacio ya
 * no es la semilla y toda corrida posterior se niega. No hay regreso seguro a
 * la semilla: la espina nunca se borra y `bun run db:seed` no deshace
 * movimientos. Para volver a correr, usa una base o un esquema nuevo
 * (`CONTROL_VIVO_SCHEMA`), migrado y sembrado.
 *
 * Nunca borra nada: solo agrega por medio de acciones.
 *
 * Códigos de salida: 0 corrida completa con la espina íntegra; 1 corrida
 * detenida o espina rota; 2 se niega (no es la semilla); 3 ya cargado.
 *
 *   bun run demo:escenario
 */
import { createHash } from "node:crypto";
import {
  conLectura,
  ejecutar,
  leerTablero,
  simulado,
  type Tx,
  type VerificacionEspina,
  verificarEspina,
} from "@control-vivo/kernel";
import {
  type Alerta,
  type Decision,
  DIAS_INSCRIPCION_ORDINARIA,
  digitoVerificacionNit,
  type Rol,
} from "@control-vivo/ontology";
import {
  NOMBRE_DEMO,
  RUBROS,
  WORKSPACE_DEMO,
} from "../../packages/kernel/scripts/seed";
import { esquema } from "../../packages/kernel/src/db";

export { WORKSPACE_DEMO };

const PREFIJO_LLAVE = "demo-escenario:v1:";
const PERFIL_DEMO = "fondo_milagro";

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
    tipo: "publico" | "privado" | "ong" | "cooperante",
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
      // Persona jurídica declarada: la misma declaración que habilita la
      // verificación en registros y permite mostrar el nombre.
      tipoPersona: "juridica",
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
      "ong",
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

export const SALIDA = {
  completa: 0,
  fallida: 1,
  seNiega: 2,
  yaCargado: 3,
} as const;

/** El espacio no es la semilla: no se escribe nada. */
export class Rechazo extends Error {}

/** Los 46 pasos ya están registrados: no se escribe nada. */
export class YaCargado extends Rechazo {}

const COMO_VOLVER =
  "No hay regreso seguro a la semilla: la espina no se borra y bun run db:seed no deshace movimientos. Para correr el escenario, usa una base o un esquema nuevo (CONTROL_VIVO_SCHEMA), con bun run db:migrate y bun run db:seed.";

/**
 * El espacio tiene exactamente el escenario terminado: la espina íntegra y un
 * evento por paso. Decide "ya cargado" y el éxito de una corrida, para que
 * los dos no puedan separarse: una espina vacía o con eventos ajenos no lo es.
 */
function escenarioCompleto(espina: VerificacionEspina, pasos: number): boolean {
  return espina.integra && espina.eventos === pasos;
}

/** Tablas del esquema vigente que cuelgan de un espacio, salvo los rubros. */
export async function tablasDelEspacio(tx: Tx): Promise<string[]> {
  const filas = await tx.query<{ tabla: string }>(
    `select c.table_name as tabla
       from information_schema.columns c
       join information_schema.tables t
         on t.table_schema = c.table_schema and t.table_name = c.table_name
      where c.table_schema = current_schema()
        and c.column_name = 'workspace_id'
        and t.table_type = 'BASE TABLE'
        and c.table_name <> 'rubros'
      order by c.table_name`,
  );
  return filas.rows.map((f) => f.tabla);
}

/**
 * Exige que el espacio sea EXACTAMENTE la semilla. No escribe nada; lanza
 * `YaCargado` si los 46 pasos ya están, o `Rechazo` con cada diferencia.
 */
async function verificarSemilla(workspaceId: string): Promise<void> {
  await conLectura(async (tx) => {
    // Sin esto, un esquema vacío o inexistente cae en `public` sin avisar.
    const esperado = esquema();
    const donde = await tx.query<{
      actual: string | null;
      tabla: string | null;
    }>(
      `select current_schema() as actual,
              (select n.nspname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                where c.oid = to_regclass('workspaces')) as tabla`,
    );
    const { actual, tabla } = donde.rows[0];
    if (actual !== esperado || tabla !== esperado) {
      throw new Rechazo(
        `El esquema ${esperado} no es donde se escribiría: el esquema vigente es ${actual ?? "ninguno"} y workspaces está en ${tabla ?? "ninguno"}. Migra y siembra ${esperado} antes. No se escribe nada.`,
      );
    }
    // El kernel busca cada tabla por nombre con search_path "<esquema>", public:
    // la que falte en el esquema pedido se resolvería en public. Toda tabla que
    // cuelga de un espacio, en public o en el esquema pedido, más workspaces,
    // tiene que estar en el esquema pedido. Se calcula del catálogo.
    const faltantes = await tx.query<{ tabla: string }>(
      `select c.table_name as tabla
         from information_schema.columns c
         join information_schema.tables t
           on t.table_schema = c.table_schema and t.table_name = c.table_name
        where c.table_schema in ('public', $1)
          and c.column_name = 'workspace_id'
          and t.table_type = 'BASE TABLE'
       union
       select 'workspaces'
       except
       select table_name from information_schema.tables
        where table_schema = $1 and table_type = 'BASE TABLE'
       order by 1`,
      [esperado],
    );
    if (faltantes.rows.length) {
      throw new Rechazo(
        `El esquema ${esperado} no tiene ${faltantes.rows.map((f) => f.tabla).join(", ")}; el kernel las buscaría en public. Migra y siembra ${esperado} antes. No se escribe nada.`,
      );
    }
    const tablas = await tablasDelEspacio(tx);

    const ws = await tx.query<{
      nombre: string;
      perfil: string;
      total: string;
      dias: number;
    }>(
      `select nombre, perfil, total_comprometido_cop::text as total,
              (now() at time zone 'America/Bogota')::date
                - (creado_en at time zone 'America/Bogota')::date as dias
         from workspaces where id = $1`,
      [workspaceId],
    );
    const espacio = ws.rows[0];
    if (!espacio || espacio.nombre !== NOMBRE_DEMO) {
      throw new Rechazo(
        `El espacio ${workspaceId} no es el espacio de demostración de la semilla. Ejecuta antes bun run db:seed.`,
      );
    }

    const lista = pasosDelEscenario(hoyEnColombia());
    const cargadas = await tx.query<{
      key: string;
      action_id: string;
      resultado: {
        decision: string;
        alertas?: Alerta[];
        error?: { codigo: string };
      };
    }>(
      "select key, action_id, resultado from idempotency_keys where workspace_id = $1 and key = any($2::text[])",
      [workspaceId, lista.map((p) => llave(p.id))],
    );
    if (cargadas.rows.length === lista.length) {
      // Ya cargado solo si cada paso dio lo esperado y la espina está íntegra.
      const porLlave = new Map(cargadas.rows.map((f) => [f.key, f]));
      const completo = lista.every((paso) => {
        const fila = porLlave.get(llave(paso.id));
        return (
          fila?.action_id === paso.accion &&
          diferencia(
            paso,
            fila.resultado.decision,
            (fila.resultado.alertas ?? []).map((a) => a.codigo),
            fila.resultado.error?.codigo,
          ) === null
        );
      });
      if (
        completo &&
        espacio.perfil === PERFIL_DEMO &&
        escenarioCompleto(await verificarEspina(tx, workspaceId), lista.length)
      ) {
        throw new YaCargado(
          `El escenario ya está cargado en ${workspaceId}: sus 46 pasos están registrados con lo esperado y la espina está íntegra. No se escribe nada. ${COMO_VOLVER}`,
        );
      }
    }

    const hallazgos: string[] = [];
    if (espacio.perfil !== PERFIL_DEMO) {
      hallazgos.push(`perfil ${espacio.perfil} en vez de ${PERFIL_DEMO}`);
    }
    if (espacio.total !== "0") {
      hallazgos.push(`total comprometido ${espacio.total}`);
    }
    if (espacio.dias > DIAS_INSCRIPCION_ORDINARIA) {
      hallazgos.push(
        `el espacio se creó hace ${espacio.dias} días, más que los ${DIAS_INSCRIPCION_ORDINARIA} de inscripción ordinaria: los proveedores tendrían el máximo tardío y el paso 13 se detendría; siembra un espacio nuevo`,
      );
    }
    for (const tabla of tablas) {
      const fila = await tx.query<{ n: string }>(
        `select count(*)::text as n from "${tabla.replaceAll('"', '""')}" where workspace_id = $1`,
        [workspaceId],
      );
      if (fila.rows[0].n !== "0") {
        hallazgos.push(`${tabla} (${fila.rows[0].n})`);
      }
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
        `El espacio de demostración no está como lo deja la semilla: ${hallazgos.join("; ")}. No se escribe nada. ${COMO_VOLVER}`,
      );
    }
  });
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
  pasos: PasoCorrido[];
  /** Regla B: el primer paso inesperado, que detuvo la corrida. */
  detenido?: { id: string; motivo: string };
  espina?: VerificacionEspina;
}

export interface OpcionesEscenario {
  workspaceId?: string;
  /** Fecha del escenario (facturas, antigüedad). Por defecto, hoy en Colombia. */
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
  // Se fija una sola vez, antes de escribir; ningún paso la vuelve a leer.
  const dia = opciones.hoy ?? hoyEnColombia();
  await verificarSemilla(workspaceId);
  imprimir(`Punto de partida: la semilla exacta. Fecha del escenario: ${dia}.`);
  const tablero = await leerTablero(workspaceId);
  const rubros = {} as Record<CodigoRubro, string>;
  for (const codigo of RUBROS_USADOS) {
    const rubro = tablero?.rubros.find((r) => r.codigo === codigo);
    if (!rubro) {
      throw new Rechazo(`Falta el rubro ${codigo} de la semilla.`);
    }
    rubros[codigo] = rubro.rubroId;
  }

  const corrida: Corrida = { ok: false, dia, pasos: [] };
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
    const resultado = await ejecutar(
      {
        workspaceId,
        actionId: paso.accion,
        payload,
        mode: "commit",
        idempotencyKey: llave(paso.id),
        usuario: { id: `demo-${paso.rol}`, rol: paso.rol },
      },
      simulado,
    );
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
    // Las llaves empezaron en cero: una repetida es otra corrida a la vez.
    const motivo = resultado.repetido
      ? "su llave ya estaba registrada por otra corrida"
      : diferencia(paso, resultado.decision, codigos, resultado.error?.codigo);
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
  corrida.ok = escenarioCompleto(corrida.espina, pasosDelEscenario(dia).length);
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
  if (corrida.espina.eventos !== corrida.pasos.length) {
    imprimir(
      `FALLIDA: la espina tiene ${corrida.espina.eventos} eventos y la corrida escribió ${corrida.pasos.length}; hubo escrituras ajenas durante la corrida.`,
    );
  }
  return corrida;
}

/** Lo que hace `bun run demo:escenario`. Devuelve el código de salida. */
export async function principal(
  opciones: OpcionesEscenario = {},
): Promise<number> {
  try {
    const corrida = await correrEscenario(opciones);
    return corrida.ok ? SALIDA.completa : SALIDA.fallida;
  } catch (error) {
    if (!(error instanceof Rechazo)) {
      throw error;
    }
    const imprimir = opciones.imprimir ?? console.error;
    if (error instanceof YaCargado) {
      imprimir(`YA CARGADO: ${error.message}`);
      return SALIDA.yaCargado;
    }
    imprimir(`SE NIEGA: ${error.message}`);
    return SALIDA.seNiega;
  }
}

if (import.meta.main) {
  // Datos ficticios: nunca se consultan servicios reales de verificación.
  process.env.CONTROL_VIVO_VERIFICADOR = "simulado";
  const { cerrarPool } = await import("../../packages/kernel/src/db");
  try {
    process.exitCode = await principal({
      workspaceId: process.env.CONTROL_VIVO_WORKSPACE ?? WORKSPACE_DEMO,
      imprimir: (linea) => console.log(linea),
    });
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = SALIDA.fallida;
  } finally {
    await cerrarPool();
  }
}
