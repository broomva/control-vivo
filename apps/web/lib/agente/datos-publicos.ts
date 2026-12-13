/**
 * Lecturas públicas en el servidor para las herramientas del agente
 * conversacional de WhatsApp.
 *
 * - Solo lee datos públicos reales (corte SECOP/RUES en `public/datos/sismo/`,
 *   `reglas.json` de #60 y, si hay espacio operativo real, la vista pública del
 *   espacio respetando la guarda `soloSecop` de L10).
 * - Todo nombre de proveedor/aportante pasa por `partePublica` (`@control-vivo/ontology`).
 * - Nunca expone números de documento (NIT o cédula) ni códigos internos de rubro.
 * - Todos los enlaces se arman exclusivamente con `urlDeEnlace` y los tipos cerrados.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  clavesDeRubros,
  conInstantanea,
  leerPaginaPublicaEn,
  leerPartes,
} from "@control-vivo/kernel";
import { partePublica } from "@control-vivo/ontology";
import { soloSecop } from "@/lib/agente-publico";
import { instantanea } from "@/lib/atlas/instantanea";
import type { Sismo } from "@/lib/atlas/sismo";
import { type EnlaceAgente, urlDeEnlace } from "./enlaces";

export const SECCIONES_DATOS_PUBLICOS = [
  "resumen",
  "contratos",
  "proveedores",
  "municipios",
  "reglas",
] as const;

export type SeccionDatosPublicos = (typeof SECCIONES_DATOS_PUBLICOS)[number];

export interface ContextoDatosPublicos {
  urlBase: string;
  atlas?: () => Promise<Sismo | null>;
  leerReglas?: () => Promise<unknown>;
}

function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

function acotarLimite(
  valor: number | undefined,
  defecto = 8,
  max = 15,
): number {
  if (typeof valor !== "number" || !Number.isFinite(valor)) return defecto;
  return Math.min(Math.max(Math.trunc(valor), 1), max);
}

function enlacesCerrados(
  urlBase: string,
  pares: readonly EnlaceAgente[],
): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const par of pares) {
    salida[par.key ? `${par.kind}:${par.key}` : par.kind] = urlDeEnlace(
      urlBase,
      par,
    );
  }
  return salida;
}

function nombreProveedorPublico(proveedor: {
  id?: string;
  nombre?: string | null;
  tipo?: unknown;
}): string {
  const nombre =
    typeof proveedor.nombre === "string" ? proveedor.nombre.trim() : "";
  const tipo = proveedor.tipo === "juridica" ? "juridica" : proveedor.tipo;
  const res = partePublica({
    clase: "proveedor",
    id: proveedor.id ?? "",
    nombre,
    verificacion: { tipoPersona: tipo },
  });
  return res.nombre;
}

async function leerReglasArchivo(): Promise<unknown> {
  const ruta = join(process.cwd(), "public", "datos", "sismo", "reglas.json");
  try {
    return JSON.parse(await readFile(ruta, "utf8")) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function leerResumenPublicoAgente(
  ctx: ContextoDatosPublicos,
  workspaceId: string,
) {
  const atlas = await (ctx.atlas ?? instantanea)();
  const esSoloSecop = await soloSecop(workspaceId);

  let espacioPublico: Record<string, unknown> | null = null;
  if (!esSoloSecop) {
    espacioPublico = await conInstantanea(async (tx) => {
      const pagina = await leerPaginaPublicaEn(tx, workspaceId);
      if (!pagina) return null;
      const claves = clavesDeRubros(
        pagina.tablero.rubros.map((r) => ({
          id: r.rubroId,
          nombre: r.nombre,
        })),
      );
      return {
        nombre: pagina.tablero.nombre,
        totalComprometidoCop: pagina.tablero.totalComprometidoCop,
        rubros: pagina.tablero.rubros.map((r) => {
          const clave = claves.get(r.rubroId) ?? null;
          return {
            nombre: r.nombre,
            topeBps: r.topeBps,
            topeCop: r.topeCop,
            pagadaCop: r.pagadaCop,
            contratadaCop: r.contratadaCop,
            apartadaCop: r.apartadaCop,
            disponibleCop: r.disponibleCop,
            congelado: r.congelado,
            enlace: clave
              ? urlDeEnlace(ctx.urlBase, { kind: "vista_rubro", key: clave })
              : urlDeEnlace(ctx.urlBase, { kind: "vista", key: null }),
          };
        }),
        alertasAbiertas: pagina.tablero.alertasAbiertas,
      };
    });
  }

  return {
    seccion: "resumen" as const,
    soloSecop: esSoloSecop,
    secop: atlas
      ? {
          corteDatos: atlas.meta.corteDatos.slice(0, 10),
          filtro: atlas.meta.filtro,
          totales: atlas.meta.totales,
          advertencias: atlas.meta.advertencias,
        }
      : null,
    espacio: espacioPublico,
    enlaces: enlacesCerrados(ctx.urlBase, [
      { kind: "vista", key: null },
      { kind: "atlas", key: null },
      { kind: "atlas_territorio", key: null },
    ]),
  };
}

export async function leerContratosPublicosAgente(
  ctx: ContextoDatosPublicos,
  filtros: {
    municipio?: string;
    entidad?: string;
    proveedor?: string;
    modalidad?: string;
    limite?: number;
  } = {},
) {
  const atlas = await (ctx.atlas ?? instantanea)();
  const enlaces = enlacesCerrados(ctx.urlBase, [
    { kind: "atlas", key: null },
    { kind: "atlas_territorio", key: null },
  ]);
  if (!atlas) {
    return {
      seccion: "contratos" as const,
      corteDatos: null,
      totalCoincidencias: 0,
      mostrados: 0,
      contratos: [],
      enlaces,
    };
  }

  const fMuni = filtros.municipio ? normalizar(filtros.municipio) : null;
  const fEnt = filtros.entidad ? normalizar(filtros.entidad) : null;
  const fProv = filtros.proveedor ? normalizar(filtros.proveedor) : null;
  const fMod = filtros.modalidad ? normalizar(filtros.modalidad) : null;
  const limite = acotarLimite(filtros.limite, 8, 15);

  const coincidencias = atlas.contratos.filter((c) => {
    if (
      fMuni &&
      !normalizar(c.entidad.municipio).includes(fMuni) &&
      !normalizar(c.entidad.departamento).includes(fMuni) &&
      c.entidad.divipola !== filtros.municipio?.trim()
    ) {
      return false;
    }
    if (fEnt && !normalizar(c.entidad.nombre).includes(fEnt)) {
      return false;
    }
    if (fProv) {
      const nom = nombreProveedorPublico(c.proveedor);
      if (!normalizar(nom).includes(fProv)) return false;
    }
    if (fMod && !normalizar(c.modalidad).includes(fMod)) {
      return false;
    }
    return true;
  });

  const ordenados = [...coincidencias].sort((a, b) => {
    const diff = BigInt(b.valorCop) - BigInt(a.valorCop);
    return diff > 0n ? 1 : diff < 0n ? -1 : 0;
  });

  const totalValorCop = coincidencias
    .reduce((acc, c) => acc + BigInt(c.valorCop), 0n)
    .toString();

  return {
    seccion: "contratos" as const,
    corteDatos: atlas.meta.corteDatos.slice(0, 10),
    totalCoincidencias: coincidencias.length,
    valorTotalCoincidenciasCop: totalValorCop,
    mostrados: Math.min(ordenados.length, limite),
    contratos: ordenados.slice(0, limite).map((c) => ({
      id: c.id,
      firmadoEn: c.firmadoEn.slice(0, 10),
      entidad: c.entidad.nombre,
      municipio: c.entidad.municipio,
      departamento: c.entidad.departamento,
      proveedor: nombreProveedorPublico(c.proveedor),
      modalidad: c.modalidad,
      tipoContrato: c.tipoContrato,
      objeto: c.objeto ? c.objeto.slice(0, 160) : null,
      valorCop: c.valorCop,
      pagadoCop: c.pagoDisponible === false ? null : (c.pagadoCop ?? null),
      facturadoCop:
        c.facturacionDisponible === false ? null : (c.facturadoCop ?? null),
    })),
    enlaces,
  };
}

export async function leerProveedoresPublicosAgente(
  ctx: ContextoDatosPublicos,
  workspaceId: string,
  filtros: { consulta?: string; limite?: number } = {},
) {
  const atlas = await (ctx.atlas ?? instantanea)();
  const esSoloSecop = await soloSecop(workspaceId);
  const fConsulta = filtros.consulta ? normalizar(filtros.consulta) : null;
  const limite = acotarLimite(filtros.limite, 8, 15);
  const enlaces = enlacesCerrados(ctx.urlBase, [{ kind: "atlas", key: null }]);

  // 1. Proveedores del corte público SECOP (agregados desde contratos saneados por partePublica)
  const agrupados = new Map<
    string,
    { nombre: string; contratos: number; valorCop: bigint }
  >();
  for (const c of atlas?.contratos ?? []) {
    const nombre = nombreProveedorPublico(c.proveedor);
    if (fConsulta && !normalizar(nombre).includes(fConsulta)) continue;
    const clave = normalizar(nombre);
    const actual = agrupados.get(clave) ?? {
      nombre,
      contratos: 0,
      valorCop: 0n,
    };
    actual.contratos += 1;
    actual.valorCop += BigInt(c.valorCop);
    agrupados.set(clave, actual);
  }

  const proveedoresSecop = [...agrupados.values()]
    .sort((a, b) =>
      b.valorCop > a.valorCop ? 1 : b.valorCop < a.valorCop ? -1 : 0,
    )
    .slice(0, limite)
    .map((p) => ({
      nombre: p.nombre,
      contratos: p.contratos,
      valorCop: p.valorCop.toString(),
    }));

  // 2. Si existe espacio operativo real (no DEMO), incluye también proveedores inscritos vía partePublica (sin NIT)
  let proveedoresPlataforma: Array<{ nombre: string; estado: string }> = [];
  if (!esSoloSecop) {
    proveedoresPlataforma = await conInstantanea(async (tx) => {
      const partes = await leerPartes(tx, workspaceId);
      const { rows } = await tx.query<{ id: string; estado: string }>(
        "select id, estado from proveedores where workspace_id = $1",
        [workspaceId],
      );
      return rows
        .map((r) => ({
          nombre: partes("proveedor", r.id).name ?? "Personas naturales",
          estado: r.estado,
        }))
        .filter((p) => !fConsulta || normalizar(p.nombre).includes(fConsulta))
        .slice(0, limite);
    });
  }

  return {
    seccion: "proveedores" as const,
    corteDatos: atlas?.meta.corteDatos.slice(0, 10) ?? null,
    totalSecopCoincidencias: agrupados.size,
    proveedoresSecop,
    proveedoresPlataforma,
    enlaces,
  };
}

export async function leerMunicipiosPublicosAgente(
  ctx: ContextoDatosPublicos,
  filtros: { consulta?: string; divipola?: string; limite?: number } = {},
) {
  const atlas = await (ctx.atlas ?? instantanea)();
  const enlaces = enlacesCerrados(ctx.urlBase, [
    { kind: "atlas_territorio", key: null },
    { kind: "atlas", key: null },
  ]);
  if (!atlas) {
    return {
      seccion: "municipios" as const,
      corteDatos: null,
      totalCoincidencias: 0,
      municipios: [],
      enlaces,
    };
  }

  const fConsulta = filtros.consulta ? normalizar(filtros.consulta) : null;
  const fDivipola = filtros.divipola?.trim() || null;
  const limite = acotarLimite(filtros.limite, 8, 15);

  const coincidencias = atlas.territorio.filter((t) => {
    if (fDivipola && t.divipola !== fDivipola) return false;
    if (
      fConsulta &&
      !normalizar(t.municipio).includes(fConsulta) &&
      !normalizar(t.departamento).includes(fConsulta) &&
      t.divipola !== fConsulta
    ) {
      return false;
    }
    return true;
  });

  const ordenados = [...coincidencias].sort((a, b) => {
    const diff = BigInt(b.valorCop) - BigInt(a.valorCop);
    return diff > 0n ? 1 : diff < 0n ? -1 : 0;
  });

  const necesidadPorCodigo = new Map(
    (atlas.necesidad?.municipios ?? []).map((m) => [m.codigo, m]),
  );

  return {
    seccion: "municipios" as const,
    corteDatos: atlas.meta.corteDatos.slice(0, 10),
    totalCoincidencias: coincidencias.length,
    municipios: ordenados.slice(0, limite).map((t) => {
      const nec = necesidadPorCodigo.get(t.divipola);
      return {
        divipola: t.divipola,
        municipio: t.municipio,
        departamento: t.departamento,
        contratos: t.contratos,
        valorCop: t.valorCop,
        pagadoCop: t.pagadoCop,
        entidades: t.entidades,
        proveedores: t.proveedores,
        ...(nec
          ? {
              contextoNecesidad: {
                poblacion: nec.poblacion ?? null,
                ipm: nec.ipm ?? null,
                hogares: nec.hogares ?? null,
                viviendasSinAcueducto: nec.viviendasSinAcueducto ?? null,
              },
            }
          : {}),
      };
    }),
    enlaces,
  };
}

interface ReglaJsonEjemplo {
  contrato?: string;
  entidad?: string;
  proveedor?: string;
  valor?: string;
  hecho?: string;
  hechoCorto?: string;
  fecha?: string;
}

interface ReglaJsonItem {
  regla?: string;
  nombre?: string;
  descripcion?: string;
  evaluados?: number;
  marcados?: number;
  revisados?: number;
  motivoCorto?: string;
  ejemplos?: ReglaJsonEjemplo[];
}

export async function leerReglasPublicasAgente(ctx: ContextoDatosPublicos) {
  const crudo = (await (ctx.leerReglas ?? leerReglasArchivo)()) as {
    rotulo?: string;
    corteDatos?: string;
    reglas?: ReglaJsonItem[];
  } | null;

  const enlaces = enlacesCerrados(ctx.urlBase, [{ kind: "atlas", key: null }]);
  if (!crudo || !Array.isArray(crudo.reglas)) {
    return {
      seccion: "reglas" as const,
      corteDatos: null,
      nota: "Las señales describen únicamente hechos verificables en fuentes públicas; no constituyen acusaciones.",
      reglas: [],
      enlaces,
    };
  }

  return {
    seccion: "reglas" as const,
    rotulo: crudo.rotulo ?? null,
    corteDatos: crudo.corteDatos ?? null,
    nota: "Cada señal describe únicamente un hecho verificable en SECOP/RUES; nunca implica delito ni irregularidad confirmada.",
    reglas: crudo.reglas.map((r) => ({
      regla: r.regla ?? null,
      nombre: r.nombre ?? null,
      descripcion: r.descripcion ?? null,
      evaluados: r.evaluados ?? 0,
      marcados: r.marcados ?? 0,
      revisados: r.revisados ?? null,
      motivoCorto: r.motivoCorto ?? null,
      ejemplos: (r.ejemplos ?? []).slice(0, 5).map((e) => ({
        contrato: e.contrato ?? null,
        entidad: e.entidad ?? null,
        proveedor: e.proveedor
          ? partePublica({
              clase: "proveedor",
              id: e.contrato ?? "",
              nombre: e.proveedor,
              verificacion: { tipoPersona: "juridica" },
            }).nombre
          : null,
        valorCop: e.valor ?? null,
        hecho: e.hechoCorto ?? e.hecho ?? null,
        fecha: e.fecha ?? null,
      })),
    })),
    enlaces,
  };
}
