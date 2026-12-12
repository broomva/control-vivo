import { corte, dinero, filas, fuente, publicar } from "./fuentes";
import {
  canonicalizarNitJuridico,
  variantesNitParaConsulta,
} from "./transformar";

function nit(valor: string) {
  const n = canonicalizarNitJuridico(valor);
  if (!n) throw new Error("NIT jurídico inválido.");
  return n.base9;
}

export function sujetos(
  contratos: {
    entidad: { nit: string };
    proveedor: { tipo: string; id: string };
  }[],
) {
  const proveedores = new Set<string>();
  const entidades = new Set<string>();
  for (const c of contratos) {
    entidades.add(nit(c.entidad.nit));
    if (c.proveedor.tipo === "juridica") proveedores.add(nit(c.proveedor.id));
  }
  return { proveedores, entidades };
}
type Registro = Record<string, string>;
export function multas(
  rows: Registro[],
  clave: "nit_entidad" | "documento_contratista",
  permitidos: Set<string>,
) {
  return rows
    .map((r) => {
      const base = nit(r[clave]);
      if (!permitidos.has(base)) throw new Error("NIT fuera del corte.");
      return {
        nit: base,
        firmeza: r.fecha_de_firmeza?.slice(0, 10) ?? null,
        valorCop: dinero(r.valor_sancion),
      };
    })
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

async function secopI(
  nits: Set<string>,
  clave: "nit_entidad" | "documento_contratista",
) {
  const rows = await filas<Registro>(
    "4n4q-k399",
    clave,
    [...nits].flatMap(variantesNitParaConsulta),
    ["fecha_de_firmeza", "valor_sancion"],
  );
  return multas(rows, clave, nits);
}

async function secopII(clave: string, indice: Map<string, string>) {
  const rows = await filas<Registro>(
    "it5q-hg94",
    clave,
    [...indice.keys()],
    ["tipo", "estado"],
  );
  return rows
    .map((r) => {
      const referencia = indice.get(r[clave]);
      if (!referencia) throw new Error("Registro SECOP II fuera del corte.");
      return { referencia, tipo: r.tipo, estado: r.estado };
    })
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

function indice(filas: Registro[], campo: string, nits: Map<string, string>) {
  const mapa = new Map<string, string>();
  for (const fila of filas) {
    const codigo = fila[campo];
    const base = nits.get(fila.id_contrato);
    if (!codigo || !base || (mapa.has(codigo) && mapa.get(codigo) !== base))
      throw new Error("Código sin NIT unívoco.");
    mapa.set(codigo, base);
  }
  if (new Set(filas.map((f) => f.id_contrato)).size !== nits.size)
    throw new Error("Faltan códigos SECOP.");
  return mapa;
}

if (import.meta.main) {
  const { contratos, ids, corteDatos } = await corte();
  const { proveedores, entidades } = sujetos(contratos);
  const juridicos = contratos.filter((c) => c.proveedor.tipo === "juridica");
  const [
    creadores,
    contratistas,
    registro,
    proveedoresContratistas,
    entidadesContratistas,
    entidadesEmisoras,
  ] = await Promise.all([
    filas<Registro>("jbjy-vk9h", "id_contrato", ids, ["codigo_entidad"]),
    filas<Registro>(
      "jbjy-vk9h",
      "id_contrato",
      juridicos.map((c) => c.id),
      ["codigo_proveedor"],
    ),
    filas<Registro>(
      "qmzu-gj57",
      "nit",
      [...new Set([...proveedores, ...entidades])].flatMap(
        variantesNitParaConsulta,
      ),
      ["codigo"],
    ),
    secopI(proveedores, "documento_contratista"),
    secopI(entidades, "documento_contratista"),
    secopI(entidades, "nit_entidad"),
  ]);
  const codEnt = indice(
    creadores,
    "codigo_entidad",
    new Map(contratos.map((c) => [c.id, nit(c.entidad.nit)])),
  );
  const codProv = indice(
    contratistas,
    "codigo_proveedor",
    new Map(juridicos.map((c) => [c.id, nit(c.proveedor.id)])),
  );
  const comoProveedor = new Map<string, string>();
  for (const r of registro) {
    const base = nit(r.nit);
    for (const [lista, mapa] of [
      [proveedores, codProv],
      [entidades, comoProveedor],
    ] as const) {
      if (!lista.has(base)) continue;
      if (!r.codigo || (mapa.has(r.codigo) && mapa.get(r.codigo) !== base))
        throw new Error("Código de proveedor ambiguo.");
      mapa.set(r.codigo, base);
    }
  }
  const [
    porContrato,
    porProveedor,
    porEntidadComoProveedor,
    porEntidadCreadora,
  ] = await Promise.all([
    secopII("id_contrato", new Map(ids.map((id) => [id, id]))),
    secopII("as_codigo_proveedor_objeto", codProv),
    secopII("as_codigo_proveedor_objeto", comoProveedor),
    secopII("codigo_entidad_creadora", codEnt),
  ]);
  const cobertura = {
    contratos: ids.length,
    proveedores: proveedores.size,
    entidades: entidades.size,
    entidadesConCodigoDeProveedor: new Set(comoProveedor.values()).size,
  };
  await publicar("sanciones", {
    fuente: {
      ...fuente(corteDatos, {
        "4n4q-k399": "Multas y sanciones SECOP I",
        "it5q-hg94": "Multas y sanciones SECOP II",
        "jbjy-vk9h": "Contratos electrónicos",
        "qmzu-gj57": "Proveedores registrados",
      }),
      plataforma: "SECOP I y II",
    },
    limites: [
      "Para SECOP I, meta.json cuenta filas por NIT de proveedor del corte general. Aquí se consultan también las entidades contratantes y se limita la selección de contratos a SECOP II.",
      "Historial por NIT jurídico del corte. Las filas de SECOP I no se atribuyen a contratos del sismo ni acreditan una sanción vigente.",
      "La entidad emisora registra la medida. Se distingue de la misma entidad cuando actúa como contratista.",
      "En SECOP II la referencia es el ID en porContrato y el NIT en los demás cruces. Se conserva el tipo y estado de cada registro. Los registros de tipo Comentarios positivos no son sanciones.",
      "El cruce como proveedor en SECOP II depende de los códigos disponibles. Un listado vacío no certifica ausencia de sanciones.",
    ],
    cobertura,
    secopI: {
      proveedoresContratistas,
      entidadesContratistas,
      entidadesEmisoras,
    },
    registrosSecopII: {
      porContrato,
      porProveedor,
      porEntidadComoProveedor,
      porEntidadCreadora,
    },
  });
  console.log(
    cobertura,
    proveedoresContratistas.length,
    entidadesContratistas.length,
    entidadesEmisoras.length,
    porContrato.length,
    porProveedor.length,
    porEntidadComoProveedor.length,
    porEntidadCreadora.length,
  );
}
