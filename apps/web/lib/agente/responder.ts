/**
 * El lado del servidor del agente de WhatsApp. El modelo solo elige un `Plan`
 * del catálogo cerrado; aquí se leen los hechos, se nombra a cada parte con
 * la única decisión de privacidad (`leerPartes`, que usa `partePublica`) y se
 * compone la respuesta con literales y hechos. Ningún texto escrito por un
 * modelo o por una persona llega al cuerpo, a los enlaces ni a `hechos`.
 *
 * Sin estado y sin escrituras: solo lecturas, y todas las de un turno en una
 * sola instantánea de base de datos (`conInstantanea`), así un total y sus
 * partes salen del mismo momento.
 */
import {
  clavesDeRubros,
  conInstantanea,
  leerPaginaPublicaEn,
  leerPartes,
  type PaginaPublica,
  rubroDeClave,
  type Tx,
} from "@control-vivo/kernel";
import {
  bloqueoPorEstadoProveedor,
  ETIQUETA_PERSONAS_NATURALES,
  pagableDeFactura,
  type TableroRubro,
  usadoCop,
} from "@control-vivo/ontology";
import { instantanea } from "@/lib/atlas/instantanea";
import type { Sismo } from "@/lib/atlas/sismo";
import { codigoConocido, REGLA_NO_CATALOGADA } from "@/lib/vista";
import {
  armarCatalogo,
  type Catalogo,
  type ClavesServidor,
  DEFINICIONES,
  definicionesParaRol,
  esRolOficial,
  type Plan,
  type PlanValido,
  type RolOficial,
  type RolWa,
  rolEfectivo,
  validarPlan,
} from "./catalogo";
import type { EnlaceAgente } from "./enlaces";
import {
  type Composicion,
  cop,
  entero,
  hecho,
  type Linea,
  lit,
  porcentaje,
  renderizar,
  type Segmento,
  type SegmentoEnviado,
} from "./render";

export interface ContextoAgente {
  /** URL base configurada del servidor; los enlaces se arman sobre ella. */
  urlBase: string;
  /** El corte publicado de SECOP. Por omisión, el de `public/datos/sismo`. */
  atlas?: () => Promise<Sismo | null>;
}

export interface RespuestaAgente {
  cuerpo: string;
  intencionEfectiva: string;
  plantilla: string;
  version: string;
  /**
   * La traza que determina el cuerpo: por línea, el id de cada literal o el
   * índice de cada hecho en `hechos`. `cuerpoDeTraza(segmentos, hechos)`
   * reconstruye `cuerpo` exacto.
   */
  segmentos: SegmentoEnviado[][];
  hechos: string[];
  enlaces: EnlaceAgente[];
}

/** Cuántas filas de una lista se muestran antes de «Y otros N más». */
const FILAS = 6;
/** Las reglas con alertas abiertas caben en una pantalla; el resto se cuenta. */
const FILAS_ALERTAS = 20;

const demo: Linea = [lit("demo")];
const ver = (enlace: EnlaceAgente): Linea[] => [
  [lit("ver"), hecho({ tipo: "enlace", enlace })],
];
const dato = (
  origen: "rubro" | "municipio" | "departamento" | "modalidad" | "regla",
  texto: string,
): Segmento => hecho({ tipo: "dato", origen, texto });
const parte = (nombre: string): Segmento => hecho({ tipo: "parte", nombre });

function lista<T>(
  filas: readonly T[],
  linea: (f: T) => Linea,
  maximo = FILAS,
): Linea[] {
  const lineas = filas.slice(0, maximo).map(linea);
  if (filas.length > maximo) {
    lineas.push([lit("y_mas"), entero(filas.length - maximo), lit("mas_fin")]);
  }
  return lineas;
}

const suma = (valores: readonly string[]) =>
  valores.reduce((s, v) => s + BigInt(v), 0n);

/**
 * Lecturas compartidas de un turno, hechas una sola vez y a pedido, todas en
 * la instantánea `tx` del turno.
 */
class Lecturas {
  private pagina?: Promise<PaginaPublica | undefined>;
  private corte?: Promise<Sismo | null>;
  constructor(
    readonly ctx: ContextoAgente,
    readonly workspaceId: string,
    private readonly tx: Tx,
  ) {}
  leer<T>(trabajo: (tx: Tx) => Promise<T>): Promise<T> {
    return trabajo(this.tx);
  }
  leerPagina() {
    this.pagina ??= leerPaginaPublicaEn(this.tx, this.workspaceId);
    return this.pagina;
  }
  leerAtlas() {
    this.corte ??= (this.ctx.atlas ?? instantanea)();
    return this.corte;
  }
  /** Rubros con su clave pública y su nombre publicado (el de la Vista). */
  async rubros() {
    const pagina = await this.leerPagina();
    if (!pagina) return [];
    const claves = clavesDeRubros(
      pagina.tablero.rubros.map((r) => ({ id: r.rubroId, nombre: r.nombre })),
    );
    const nombres = new Map(
      pagina.vista.opciones.rubros.map((r) => [r.clave, r.nombre]),
    );
    return pagina.tablero.rubros.flatMap((r) => {
      const clave = claves.get(r.rubroId);
      const nombre = clave ? nombres.get(clave) : undefined;
      return clave && nombre ? [{ clave, nombre, rubro: r }] : [];
    });
  }
  async claves(): Promise<ClavesServidor> {
    const [rubros, atlas] = await Promise.all([
      this.rubros(),
      this.leerAtlas(),
    ]);
    return {
      rubros: rubros.map((r) => ({ clave: r.clave, etiqueta: r.nombre })),
      municipios: (atlas?.territorio ?? []).map((l) => ({
        clave: l.divipola,
        etiqueta: `${l.municipio}, ${l.departamento}`,
      })),
    };
  }
  async rubro(clave: string) {
    const rubros = await this.rubros();
    const id = rubroDeClave(
      clave,
      rubros.map((r) => ({ id: r.rubro.rubroId })),
    );
    return rubros.find((r) => r.rubro.rubroId === id);
  }
}

async function catalogoDe(l: Lecturas, rol: RolWa): Promise<Catalogo> {
  return armarCatalogo(rol, await l.claves());
}

/** Un turno: todas sus lecturas en una sola instantánea. */
function enTurno<T>(
  ctx: ContextoAgente,
  workspaceId: string,
  trabajo: (l: Lecturas) => Promise<T>,
): Promise<T> {
  return conInstantanea((tx) => trabajo(new Lecturas(ctx, workspaceId, tx)));
}

/**
 * El catálogo del rol, con las claves vigentes del espacio. Un rol fuera de
 * `ROLES_AGENTE` recibe el catálogo público.
 */
export async function catalogoAgente(
  ctx: ContextoAgente,
  entrada: { workspaceId: string; rol: RolWa },
): Promise<Catalogo> {
  return enTurno(ctx, entrada.workspaceId, (l) =>
    catalogoDe(l, rolEfectivo(entrada.rol)),
  );
}

function ayuda(rol: RolWa): Composicion {
  return {
    lineas: [
      [lit("ayuda")],
      ...definicionesParaRol(rol).flatMap((d) =>
        d.menu !== null && d.etiquetaMenu
          ? [[entero(d.menu), lit("menu_punto"), lit(d.etiquetaMenu)]]
          : [],
      ),
    ],
    pie: [],
  };
}

/** Lo usado de un rubro, con la misma función que el cupo del kernel. */
const usado = (r: TableroRubro) =>
  usadoCop({
    topeBps: r.topeBps,
    apartadaCop: BigInt(r.apartadaCop),
    contratadaCop: BigInt(r.contratadaCop),
    pagadaCop: BigInt(r.pagadaCop),
  }).toString();

async function resumen(l: Lecturas): Promise<Composicion | null> {
  const pagina = await l.leerPagina();
  if (!pagina) return null;
  const rubros = await l.rubros();
  const aportantes = await l.leer(async (tx) => {
    const nombre = await leerPartes(tx, l.workspaceId);
    const { rows } = await tx.query<{ id: string; monto: string }>(
      `select c.actor_id as id, sum(c.monto_cop)::text as monto
         from compromisos_presupuesto c
        where c.workspace_id = $1 and c.estado = 'vigente'
        group by c.actor_id
       having sum(c.monto_cop) > 0`,
      [l.workspaceId],
    );
    const publicos = new Map<string, bigint>();
    let anonimos = 0n;
    for (const r of rows) {
      const n = nombre("aportante", r.id).name;
      if (n) publicos.set(n, (publicos.get(n) ?? 0n) + BigInt(r.monto));
      else anonimos += BigInt(r.monto);
    }
    const filas = [...publicos].map(([n, m]) => ({ nombre: n, monto: m }));
    filas.sort((a, b) =>
      a.monto === b.monto ? 0 : a.monto > b.monto ? -1 : 1,
    );
    if (anonimos > 0n) {
      filas.push({ nombre: ETIQUETA_PERSONAS_NATURALES, monto: anonimos });
    }
    return filas;
  });
  return {
    lineas: [
      demo,
      [lit("resumen_total"), cop(pagina.tablero.totalComprometidoCop)],
      [lit("resumen_rubros")],
      ...lista(rubros, ({ nombre, rubro }) => [
        dato("rubro", nombre),
        lit("resumen_tope"),
        cop(rubro.topeCop),
        lit("resumen_disponible"),
        cop(rubro.disponibleCop),
        ...(rubro.congelado ? [lit("congelado")] : []),
      ]),
      [lit("resumen_aportantes")],
      ...lista(aportantes, (a) => [
        parte(a.nombre),
        lit("separador"),
        cop(a.monto.toString()),
      ]),
      [
        lit("resumen_sin_respaldo"),
        cop(
          suma(pagina.tablero.rubros.map((r) => r.sinRespaldoCop)).toString(),
        ),
      ],
    ],
    pie: ver({ kind: "vista", key: null }),
  };
}

async function rubroPublico(
  l: Lecturas,
  clave: string,
): Promise<Composicion | null> {
  const elegido = await l.rubro(clave);
  const pagina = await l.leerPagina();
  if (!elegido || !pagina) return null;
  const { rubro, nombre } = elegido;
  const grupo = pagina.vista.porRubro.find((g) => g.rubroId === rubro.rubroId);
  return {
    lineas: [
      demo,
      [dato("rubro", nombre), ...(rubro.congelado ? [lit("congelado")] : [])],
      [
        lit("rubro_tope"),
        porcentaje(rubro.topeBps),
        lit("rubro_del_total"),
        cop(rubro.topeCop),
      ],
      [lit("rubro_usado"), cop(usado(rubro))],
      [lit("rubro_disponible"), cop(rubro.disponibleCop)],
      [
        lit("rubro_compras"),
        entero(grupo?.compras ?? 0),
        lit("rubro_asignado"),
        cop(grupo?.asignadoCop ?? "0"),
      ],
    ],
    pie: ver({ kind: "vista_rubro", key: elegido.clave }),
  };
}

async function rubroEstado(
  l: Lecturas,
  clave: string,
): Promise<Composicion | null> {
  const elegido = await l.rubro(clave);
  if (!elegido) return null;
  const { rubro, nombre } = elegido;
  return {
    lineas: [
      demo,
      [dato("rubro", nombre), ...(rubro.congelado ? [lit("congelado")] : [])],
      [
        lit("rubro_tope"),
        porcentaje(rubro.topeBps),
        lit("rubro_del_total"),
        cop(rubro.topeCop),
      ],
      [lit("estado_apartada"), cop(rubro.apartadaCop)],
      [lit("estado_contratada"), cop(rubro.contratadaCop)],
      [lit("estado_pagada"), cop(rubro.pagadaCop)],
      [lit("rubro_disponible"), cop(rubro.disponibleCop)],
      [lit("estado_sin_respaldo"), cop(rubro.sinRespaldoCop)],
    ],
    pie: ver({ kind: "mesa", key: null }),
  };
}

const corte = (atlas: Sismo): Linea => [
  lit("secop"),
  hecho({ tipo: "fecha", iso: atlas.meta.corteDatos.slice(0, 10) }),
  lit("punto"),
];

async function contratosSismo(l: Lecturas): Promise<Composicion | null> {
  const atlas = await l.leerAtlas();
  if (!atlas) return null;
  const t = atlas.meta.totales;
  const porModalidad = new Map<string, { contratos: number; valor: bigint }>();
  let total = 0n;
  for (const c of atlas.contratos) {
    const actual = porModalidad.get(c.modalidad) ?? { contratos: 0, valor: 0n };
    actual.contratos += 1;
    actual.valor += BigInt(c.valorCop);
    porModalidad.set(c.modalidad, actual);
    total += BigInt(c.valorCop);
  }
  const filas = [...porModalidad]
    .map(([modalidad, m]) => ({ modalidad, ...m }))
    .sort((a, b) => (a.valor === b.valor ? 0 : a.valor > b.valor ? -1 : 1));
  const bps = (v: bigint) => (total > 0n ? Number((v * 10_000n) / total) : 0);
  const visibles = filas.slice(0, 4);
  const resto = filas.slice(4).reduce((s, f) => s + f.valor, 0n);
  return {
    lineas: [
      corte(atlas),
      [lit("sismo_contratos"), entero(t.contratos)],
      [lit("sismo_valor"), cop(t.valorCop)],
      [lit("sismo_pagado"), cop(t.pagadoCop)],
      [lit("sismo_entidades"), entero(t.entidades)],
      [lit("sismo_municipios"), entero(t.municipios)],
      [lit("sismo_modalidades")],
      ...visibles.map((f) => [
        dato("modalidad", f.modalidad),
        lit("separador"),
        entero(f.contratos),
        lit("sismo_contratos_de"),
        porcentaje(bps(f.valor)),
      ]),
      ...(filas.length > 4
        ? [[lit("sismo_otras"), porcentaje(bps(resto))]]
        : []),
    ],
    pie: ver({ kind: "atlas", key: null }),
  };
}

async function municipio(
  l: Lecturas,
  divipola: string,
): Promise<Composicion | null> {
  const atlas = await l.leerAtlas();
  const lugar = atlas?.territorio.find((t) => t.divipola === divipola);
  if (!atlas || !lugar) return null;
  return {
    lineas: [
      corte(atlas),
      [
        dato("municipio", lugar.municipio),
        lit("coma"),
        dato("departamento", lugar.departamento),
      ],
      [lit("sismo_contratos"), entero(lugar.contratos)],
      [lit("sismo_valor"), cop(lugar.valorCop)],
      [lit("sismo_pagado"), cop(lugar.pagadoCop)],
      [lit("sismo_entidades"), entero(lugar.entidades)],
      [lit("municipio_proveedores"), entero(lugar.proveedores)],
    ],
    pie: ver({ kind: "atlas_territorio", key: null }),
  };
}

/** Sin tildes y en minúsculas, para comparar nombres. */
const normal = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

async function proveedor(l: Lecturas, consulta: string): Promise<Composicion> {
  const buscada = normal(consulta);
  const coinciden = await l.leer(async (tx) => {
    const nombre = await leerPartes(tx, l.workspaceId);
    const { rows } = await tx.query<{
      id: string;
      compras: number;
      asignado: string;
    }>(
      `select p.id, count(a.id)::int as compras,
              coalesce(sum(a.monto_cop), 0)::text as asignado
         from proveedores p
         left join asignaciones a
           on a.proveedor_id = p.id and a.workspace_id = p.workspace_id
          and a.estado <> 'anulada'
        where p.workspace_id = $1
        group by p.id`,
      [l.workspaceId],
    );
    return rows.flatMap((r) => {
      const n = nombre("proveedor", r.id).name;
      // Solo nombres publicables; uno oculto nunca coincide ni se cuenta.
      return n && normal(n).includes(buscada) ? [{ nombre: n, ...r }] : [];
    });
  });
  coinciden.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return {
    lineas: coinciden.length
      ? [
          demo,
          [lit("proveedor_hay"), entero(coinciden.length)],
          ...lista(coinciden, (p) => [
            parte(p.nombre),
            lit("separador"),
            entero(p.compras),
            lit("proveedor_compras"),
            cop(p.asignado),
            lit("proveedor_asignados"),
          ]),
        ]
      : [demo, [lit("proveedor_ninguno")]],
    pie: ver({ kind: "vista", key: null }),
  };
}

async function metrica(l: Lecturas): Promise<Composicion | null> {
  const pagina = await l.leerPagina();
  if (!pagina) return null;
  const m = pagina.vista.metrica;
  const causas: [Parameters<typeof lit>[0], string][] = [
    ["causa_sin_factura", m.faltante.sinFacturaCop],
    ["causa_compra_revision", m.faltante.compraEnRevisionCop],
    ["causa_factura_revision", m.faltante.facturaEnRevisionCop],
    ["causa_sin_recibido", m.faltante.sinRecibidoCop],
    ["causa_proveedor", m.faltante.proveedorNoValidadoCop],
    ["causa_rubro", m.faltante.rubroCongeladoCop],
  ];
  const conMonto = causas.filter(([, v]) => BigInt(v) > 0n);
  return {
    lineas: [
      demo,
      [lit("metrica_titulo")],
      m.porcentajeBps === null
        ? [lit("metrica_sin_gasto")]
        : [
            porcentaje(m.porcentajeBps),
            lit("menu_punto"),
            cop(m.vinculadoCop),
            lit("metrica_de"),
            cop(m.asignadoCop),
            lit("metrica_asignados"),
          ],
      ...(conMonto.length
        ? [
            [lit("metrica_falta")] as Linea,
            ...conMonto.map(([id, v]) => [lit(id), cop(v)]),
          ]
        : []),
      [lit("metrica_limite")],
    ],
    pie: ver({ kind: "vista", key: null }),
  };
}

async function alertas(l: Lecturas): Promise<Composicion | null> {
  const pagina = await l.leerPagina();
  if (!pagina) return null;
  const filas = await l.leer(async (tx) => {
    const { rows } = await tx.query<{ codigo: string; n: number }>(
      `select codigo, count(*)::int as n from alertas
        where workspace_id = $1 and estado = 'abierta'
        group by codigo`,
      [l.workspaceId],
    );
    // El código se publica solo si es una regla conocida.
    const porRegla = new Map<string, number>();
    for (const r of rows) {
      const regla = codigoConocido(r.codigo) ?? REGLA_NO_CATALOGADA;
      porRegla.set(regla, (porRegla.get(regla) ?? 0) + r.n);
    }
    return [...porRegla]
      .map(([regla, n]) => ({ regla, n }))
      .sort((a, b) => b.n - a.n || a.regla.localeCompare(b.regla));
  });
  // El total es el del tablero, en la misma instantánea que el desglose.
  const total = pagina.tablero.alertasAbiertas;
  return {
    lineas: total
      ? [
          demo,
          [lit("alertas_total"), entero(total)],
          ...lista(
            filas,
            (f) => [dato("regla", f.regla), lit("separador"), entero(f.n)],
            FILAS_ALERTAS,
          ),
        ]
      : [demo, [lit("alertas_ninguna")]],
    pie: ver({ kind: "mesa_alertas", key: null }),
  };
}

/** Lo que el rol debe atender, leído de los registros y de sus acciones. */
async function misPendientes(
  l: Lecturas,
  rol: RolOficial,
): Promise<Composicion> {
  if (rol === "auditor") {
    return {
      lineas: [demo, [lit("pendientes_auditor")]],
      pie: ver({ kind: "mesa", key: null }),
    };
  }
  if (rol === "coordinador") {
    const rubros = (await l.rubros()).filter((r) => r.rubro.congelado);
    return {
      lineas: [
        demo,
        [lit("pendientes_congelados"), entero(rubros.length)],
        ...lista(rubros, (r) => [dato("rubro", r.nombre)]),
      ],
      pie: ver({ kind: "mesa_acciones", key: null }),
    };
  }
  const lineas = await l.leer(async (tx): Promise<Linea[]> => {
    const conteo = (
      id: Parameters<typeof lit>[0],
      n: number,
      monto: bigint,
    ) => [lit(id), entero(n), lit("pendientes_por"), cop(monto.toString())];
    if (rol === "aprobador") {
      const {
        rows: [apartadas],
      } = await tx.query<{ n: number; monto: string }>(
        `select count(*)::int as n, coalesce(sum(monto_cop), 0)::text as monto
           from asignaciones where workspace_id = $1 and estado = 'apartada'`,
        [l.workspaceId],
      );
      // Las mismas comprobaciones de `pago.girar` (handlers/compras/entregas.ts)
      // que no dependen de quién gira: factura registrada, asignación
      // contratada, proveedor sin bloqueo, recibido, saldo pagable, recibido
      // que no supera lo esperado, y giro dentro de lo asignado y de lo
      // contratado del rubro. Queda fuera la segregación de funciones, que
      // depende de la persona.
      const { rows: facturas } = await tx.query<{
        monto: string;
        esperada: string | null;
        recibida: string | null;
        pagado: string;
        asignado: string;
        pagado_asignacion: string;
        contratada_rubro: string;
        estado_proveedor: string | null;
        en_lista_restrictiva: boolean | null;
      }>(
        `select f.monto_cop::text as monto,
                (select (max(r.cantidad_esperada) * 1000)::bigint::text from recibidos r
                  where r.workspace_id = f.workspace_id and r.asignacion_id = f.asignacion_id) as esperada,
                (select (sum(r.cantidad_recibida) * 1000)::bigint::text from recibidos r
                  where r.workspace_id = f.workspace_id and r.asignacion_id = f.asignacion_id) as recibida,
                (select coalesce(sum(p.monto_cop), 0)::text from pagos p
                  where p.workspace_id = f.workspace_id and p.factura_id = f.id) as pagado,
                a.monto_cop::text as asignado, a.pagado_cop::text as pagado_asignacion,
                ru.contratada_cop::text as contratada_rubro,
                pr.estado as estado_proveedor, pr.en_lista_restrictiva
           from facturas f
           join asignaciones a on a.id = f.asignacion_id and a.workspace_id = f.workspace_id
           join rubros ru on ru.id = a.rubro_id and ru.workspace_id = a.workspace_id
           left join proveedores pr on pr.id = a.proveedor_id and pr.workspace_id = a.workspace_id
          where f.workspace_id = $1 and f.estado = 'registrada' and a.estado = 'contratada'`,
        [l.workspaceId],
      );
      let n = 0;
      let saldo = 0n;
      for (const f of facturas) {
        if (
          bloqueoPorEstadoProveedor(f.estado_proveedor, f.en_lista_restrictiva)
        ) {
          continue;
        }
        if (!f.esperada) continue;
        const monto = BigInt(f.monto);
        const acumulado = pagableDeFactura(
          monto,
          BigInt(f.recibida ?? "0"),
          BigInt(f.esperada),
        );
        const giro = acumulado - BigInt(f.pagado);
        if (giro <= 0n || monto - acumulado < 0n) continue;
        if (giro > BigInt(f.asignado) - BigInt(f.pagado_asignacion)) continue;
        if (giro > BigInt(f.contratada_rubro)) continue;
        n += 1;
        saldo += giro;
      }
      return [
        conteo("pendientes_aprobar", apartadas.n, BigInt(apartadas.monto)),
        conteo("pendientes_girar", n, saldo),
      ];
    }
    if (rol === "receptor") {
      const {
        rows: [r],
      } = await tx.query<{ n: number; monto: string }>(
        `select count(*)::int as n, coalesce(sum(a.monto_cop), 0)::text as monto
           from asignaciones a
          where a.workspace_id = $1 and a.estado = 'contratada'
            and coalesce((select sum(r.cantidad_recibida) from recibidos r
                           where r.workspace_id = a.workspace_id and r.asignacion_id = a.id), 0)
              < coalesce((select max(r.cantidad_esperada) from recibidos r
                           where r.workspace_id = a.workspace_id and r.asignacion_id = a.id), 1)`,
        [l.workspaceId],
      );
      return [conteo("pendientes_recibir", r.n, BigInt(r.monto))];
    }
    // ordenador: lo contratado que aún no tiene factura que lo cubra.
    const {
      rows: [r],
    } = await tx.query<{ n: number; monto: string }>(
      `with c as (
         select a.monto_cop - coalesce((select sum(f.monto_cop) from facturas f
                  where f.workspace_id = a.workspace_id and f.asignacion_id = a.id
                    and f.estado in ('registrada', 'pagada', 'en_revision')), 0) as falta
           from asignaciones a
          where a.workspace_id = $1 and a.estado = 'contratada')
       select count(*)::int as n, coalesce(sum(falta), 0)::text as monto
         from c where falta > 0`,
      [l.workspaceId],
    );
    return [conteo("pendientes_facturar", r.n, BigInt(r.monto))];
  });
  return {
    lineas: [demo, ...lineas],
    pie: ver({ kind: "mesa_acciones", key: null }),
  };
}

/** Las intenciones de un rol oficial. El público nunca llega aquí. */
async function componerOficial(
  l: Lecturas,
  rol: RolOficial,
  plan: PlanValido,
): Promise<Composicion | null> {
  switch (plan.intencion) {
    case "rubro_estado":
      return rubroEstado(l, plan.rubro);
    case "alertas":
      return alertas(l);
    case "mis_pendientes":
      return misPendientes(l, rol);
    default:
      return null;
  }
}

async function componerPublico(
  l: Lecturas,
  rol: RolWa,
  plan: PlanValido,
): Promise<Composicion | null> {
  switch (plan.intencion) {
    case "ayuda":
      return ayuda(rol);
    case "fuera_de_alcance":
      return { lineas: [[lit("fuera_de_alcance")]], pie: [] };
    case "resumen":
      return resumen(l);
    case "rubro":
      return rubroPublico(l, plan.rubro);
    case "contratos_sismo":
      return contratosSismo(l);
    case "municipio":
      return municipio(l, plan.municipio);
    case "proveedor":
      return proveedor(l, plan.consulta);
    case "metrica":
      return metrica(l);
    default:
      return null;
  }
}

/**
 * Segunda guarda de rol, detrás del catálogo: una intención marcada como
 * oficial solo se compone para un rol de la lista permitida, aunque un plan
 * llegue sin pasar por el catálogo de su rol.
 */
async function componerValido(
  l: Lecturas,
  rol: RolWa,
  plan: PlanValido,
): Promise<Composicion | null> {
  const definicion = DEFINICIONES.find((d) => d.id === plan.intencion);
  if (!definicion) return null;
  if (definicion.oficial) {
    return esRolOficial(rol) ? componerOficial(l, rol, plan) : null;
  }
  return componerPublico(l, rol, plan);
}

/**
 * Compone un plan ya validado sin pasar por el catálogo. Solo para probar la
 * segunda guarda de rol; las rutas y el agente usan `responderAgente`.
 */
export function componerSinCatalogo(
  ctx: ContextoAgente,
  entrada: { workspaceId: string; rol: RolWa; plan: PlanValido },
): Promise<Composicion | null> {
  return enTurno(ctx, entrada.workspaceId, (l) =>
    componerValido(l, entrada.rol, entrada.plan),
  );
}

/** La composición de la respuesta y la intención que de verdad se atendió. */
async function componerRespuesta(
  l: Lecturas,
  rol: RolWa,
  planRecibido: Plan | unknown,
): Promise<{ composicion: Composicion; intencion: string; version: string }> {
  const catalogo = await catalogoDe(l, rol);
  const plan = validarPlan(planRecibido, catalogo);
  const composicion = plan ? await componerValido(l, rol, plan) : null;
  return composicion && plan
    ? { composicion, intencion: plan.intencion, version: catalogo.version }
    : {
        composicion: ayuda(rol),
        intencion: "ayuda",
        version: catalogo.version,
      };
}

/**
 * La respuesta lista para enviar. Nunca lanza por un plan inválido; un rol
 * fuera de `ROLES_AGENTE` se atiende como público.
 */
export async function responderAgente(
  ctx: ContextoAgente,
  entrada: { workspaceId: string; rol: RolWa; plan: Plan | unknown },
): Promise<RespuestaAgente> {
  const rol = rolEfectivo(entrada.rol);
  const { composicion, intencion, version } = await enTurno(
    ctx,
    entrada.workspaceId,
    (l) => componerRespuesta(l, rol, entrada.plan),
  );
  const { cuerpo, segmentos, hechos, enlaces } = renderizar(
    composicion,
    ctx.urlBase,
  );
  return {
    cuerpo,
    intencionEfectiva: intencion,
    plantilla: intencion,
    version,
    segmentos,
    hechos,
    enlaces,
  };
}
