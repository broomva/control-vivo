import { conLectura } from "@control-vivo/kernel";
import {
  armarCatalogo,
  DEFINICIONES,
  esRolOficial,
  type Intencion,
  validarPlan,
} from "./agente/catalogo";
import { cargarInstantaneaDefault } from "./agente/datos-publicos";
import {
  type Composicion,
  cop,
  entero,
  hecho,
  type Linea,
  lit,
  renderizar,
} from "./agente/render";
import * as agente from "./agente/responder";
import type { Sismo } from "./atlas/sismo";
import { normalizarWorkspace, WORKSPACE_DEMO } from "./sesion";

function existeEspacio(id: string) {
  return conLectura(async (tx) => {
    const { rowCount } = await tx.query(
      "select 1 from workspaces where id = $1",
      [id],
    );
    return rowCount === 1;
  });
}

export async function soloSecop(id: string, existe = existeEspacio) {
  const espacio = normalizarWorkspace(id);
  if (!espacio || espacio === WORKSPACE_DEMO) return true;
  // Un UUID configurado no garantiza que exista un espacio operativo.
  try {
    return !(await existe(espacio));
  } catch {
    return true;
  }
}

const disponibles = new Set<Intencion>([
  "ayuda",
  "contratos_sismo",
  "municipio",
  "proveedor",
  "fuera_de_alcance",
]);

function catalogoSecop(atlas: Sismo | null, ciudadano: boolean) {
  return armarCatalogo(
    "publico",
    {
      rubros: [],
      municipios: (atlas?.territorio ?? []).map((t) => ({
        clave: t.divipola,
        etiqueta: `${t.municipio}, ${t.departamento}`,
      })),
    },
    ciudadano ? new Set<Intencion>([...disponibles, "resumen"]) : disponibles,
  );
}

export async function catalogoAgente(
  ...args: Parameters<typeof agente.catalogoAgente>
) {
  const [ctx, entrada] = args;
  if (esRolOficial(entrada.rol) && !(await soloSecop(entrada.workspaceId)))
    return agente.catalogoAgente(...args);
  return catalogoSecop(
    await (ctx.atlas ?? cargarInstantaneaDefault)(),
    !esRolOficial(entrada.rol),
  );
}

const normalizar = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

function proveedor(atlas: Sismo, consulta: string): Composicion {
  const clave = normalizar(consulta);
  const filas = new Map<
    string,
    { nombre: string; contratos: number; total: bigint }
  >();
  for (const c of atlas.contratos) {
    const { id, nombre } = c.proveedor;
    if (!nombre || !normalizar(nombre).includes(clave)) continue;
    const k = JSON.stringify([id, nombre]);
    const fila = filas.get(k) ?? { nombre, contratos: 0, total: 0n };
    fila.contratos++;
    fila.total += BigInt(c.valorCop);
    filas.set(k, fila);
  }
  const lineas: Linea[] = [
    [
      lit("secop"),
      hecho({ tipo: "fecha", iso: atlas.meta.corteDatos.slice(0, 10) }),
    ],
    filas.size
      ? [lit("proveedor_hay"), entero(filas.size)]
      : [lit("proveedor_ninguno")],
  ];
  for (const f of filas.values())
    lineas.push([
      hecho({ tipo: "parte", nombre: f.nombre }),
      lit("separador"),
      entero(f.contratos),
      lit(f.contratos === 1 ? "contratoProveedor" : "contratosProveedor"),
      cop(f.total.toString()),
    ]);
  return {
    lineas,
    pie: [
      [
        lit("ver"),
        hecho({ tipo: "enlace", enlace: { kind: "atlas", key: null } }),
      ],
    ],
  };
}

/** Sin espacio operativo el canal solo consulta el corte público, incluso para roles oficiales. */
export async function responderAgente(
  ...args: Parameters<typeof agente.responderAgente>
): Promise<agente.RespuestaAgente> {
  const [ctx, entrada] = args;
  if (esRolOficial(entrada.rol) && !(await soloSecop(entrada.workspaceId)))
    return agente.responderAgente(...args);
  const atlas = await (ctx.atlas ?? cargarInstantaneaDefault)();
  const catalogo = catalogoSecop(atlas, !esRolOficial(entrada.rol));
  const plan = validarPlan(entrada.plan, catalogo);
  let salida: Composicion | null = null;
  switch (plan?.intencion) {
    case "resumen":
    case "contratos_sismo":
      salida = agente.contratosSismo(atlas);
      break;
    case "municipio":
      salida = agente.municipio(atlas, plan.municipio);
      break;
    case "proveedor":
      if (atlas) salida = proveedor(atlas, plan.consulta);
      break;
    case "fuera_de_alcance":
      salida = { lineas: [[lit("fuera_de_alcance")]], pie: [] };
      break;
  }
  const id = salida && plan ? plan.intencion : "ayuda";
  const respuesta = salida ?? {
    lineas: [
      [lit("ayuda")],
      ...DEFINICIONES.flatMap((d) =>
        disponibles.has(d.id) && d.menu && d.etiquetaMenu
          ? [[entero(d.menu), lit("menu_punto"), lit(d.etiquetaMenu)]]
          : [],
      ),
    ],
    pie: [],
  };
  return {
    ...renderizar(respuesta, ctx.urlBase),
    intencionEfectiva: id,
    plantilla: id,
    version: catalogo.version,
  };
}
