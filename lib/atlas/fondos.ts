import { sumarCop } from "@/lib/formato";
import type {
  Capa,
  ContratoSecop,
  Enlace,
  NodoFondo,
  RedFondos,
} from "./sismo";

export const titulos: Record<Capa, string> = {
  fuente: "Fuente",
  orden: "Orden",
  entidad: "Entidad",
  modalidad: "Modalidad",
  tipo: "Tipo de contrato",
  estado: "Estado",
  decision: "Con Control Vivo",
  aportante: "Aportante",
  fondo: "Fondo",
  rubro: "Rubro",
  proveedor: "Proveedor",
  etapa: "Etapa",
};
const normal = (s: string) =>
  s
    .normalize("NFD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
export function semanaIso(fecha: string) {
  const dia = new Date(`${fecha.slice(0, 10)}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + 4 - (dia.getUTCDay() || 7));
  const anio = dia.getUTCFullYear();
  const semana = Math.ceil(
    ((dia.getTime() - Date.UTC(anio, 0, 1)) / 86400000 + 1) / 7,
  );
  return `${anio}-W${String(semana).padStart(2, "0")}`;
}
const menor = (a: bigint, b: bigint) => (a < b ? a : b);
export function tramos(c: ContratoSecop) {
  const total = BigInt(c.valorCop);
  const pago = menor(total, BigInt(c.pagadoCop));
  const saldo = total - pago;
  const pendiente = menor(
    saldo,
    BigInt(c.facturadoCop) > pago ? BigInt(c.facturadoCop) - pago : 0n,
  );
  let resto = total;
  const origenes: Record<string, bigint> = {};
  for (const clave of [
    "pgn",
    "sgp",
    "sgr",
    "propiosTerritoriales",
    "credito",
    "propios",
  ] as const) {
    const valor = BigInt(c.fuentes[clave]);
    const monto = menor(resto, valor > 0n ? valor : 0n);
    if (monto > 0n) origenes[clave] = monto;
    resto -= monto;
  }
  if (resto > 0n) origenes.sin_desagregar = resto;
  return {
    origenes,
    estados: {
      pagado: pago,
      facturado_sin_pagar: pendiente,
      sin_facturar: saldo - pendiente,
    },
  };
}

export function claveEstado(n: NodoFondo) {
  const clave = normal(n.etiqueta);
  if (clave.includes("sinfacturar") || clave.includes("nofacturado"))
    return "sin_facturar";
  if (clave.includes("sinpagar") || clave.includes("pendiente"))
    return "facturado_sin_pagar";
  return "pagado";
}

function claveFuente(n: NodoFondo) {
  const nombre = normal(n.etiqueta);
  const clave = normal(n.id);
  if (nombre.includes("desagreg") || clave.includes("desagreg"))
    return "sin_desagregar";
  if (
    nombre.includes("territorial") ||
    nombre.includes("alcaldia") ||
    clave.includes("territorial")
  )
    return "propiosTerritoriales";
  if (nombre.includes("credito") || clave.includes("credito")) return "credito";
  if (nombre.includes("generaldeparticip") || clave.endsWith("sgp"))
    return "sgp";
  if (nombre.includes("regalia") || clave.endsWith("sgr")) return "sgr";
  if (nombre.includes("nacion") || clave.endsWith("pgn")) return "pgn";
  return "propios";
}
export type Paso = Enlace & {
  pagadoCop: string;
  ids: Set<string>;
  cambio?: boolean;
};
// Las capas agregadas no identifican un contrato individual. Reconstruimos
// sus recorridos para filtrar por semana, resaltar conexiones y abrir la ficha.
export function recorridos(red: RedFondos, contratos: ContratoSecop[]) {
  const indice = new Map<string, string>();
  let otras = "";
  for (const n of red.nodos) {
    if (n.capa === "entidad" && normal(n.etiqueta).startsWith("otras"))
      otras = n.id;
    const clave =
      n.capa === "fuente"
        ? claveFuente(n)
        : n.capa === "estado"
          ? claveEstado(n)
          : n.etiqueta;
    indice.set(n.capa + normal(clave), n.id);
    indice.set(n.capa + normal(n.id.split(":").at(-1) ?? ""), n.id);
  }
  const enlaces = new Map<string, Paso>();
  const porNodo = new Map<string, Set<string>>();
  const encontrar = (capa: Capa, valor: string) =>
    indice.get(capa + normal(valor));
  for (const c of contratos) {
    const orden = encontrar("orden", c.entidad.orden);
    const entidad =
      encontrar("entidad", c.entidad.nombre) ??
      encontrar("entidad", c.entidad.nit) ??
      otras;
    const modalidad = encontrar("modalidad", c.modalidad);
    const tipo = encontrar("tipo", c.tipoContrato);
    const { origenes, estados } = tramos(c);
    const total = BigInt(c.valorCop);
    function unir(
      origen: string | undefined,
      destino: string | undefined,
      valor: bigint,
      pago: bigint,
    ) {
      if (!origen || !destino || valor <= 0n) return;
      const clave = JSON.stringify([origen, destino]);
      const tramo = enlaces.get(clave) ?? {
        origen,
        destino,
        valorCop: "0",
        pagadoCop: "0",
        contratos: 0,
        ids: new Set<string>(),
      };
      tramo.valorCop = sumarCop(tramo.valorCop, String(valor));
      tramo.pagadoCop = sumarCop(tramo.pagadoCop, String(pago));
      tramo.ids.add(c.id);
      tramo.contratos = tramo.ids.size;
      enlaces.set(clave, tramo);
      for (const id of [origen, destino]) {
        const ids = porNodo.get(id) ?? new Set<string>();
        ids.add(c.id);
        porNodo.set(id, ids);
      }
    }
    // SECOP informa pagos por contrato, sin atribución por fuente. El
    // prorrateo solo anima la velocidad, nunca se presenta como pago observado.
    for (const [k, valor] of Object.entries(origenes))
      unir(
        encontrar("fuente", k),
        orden,
        valor,
        total ? (valor * estados.pagado) / total : 0n,
      );
    unir(orden, entidad, total, estados.pagado);
    unir(entidad, modalidad, total, estados.pagado);
    unir(modalidad, tipo, total, estados.pagado);
    for (const [k, valor] of Object.entries(estados))
      unir(tipo, encontrar("estado", k), valor, k === "pagado" ? valor : 0n);
  }
  return { enlaces, porNodo };
}
export function fondos(
  red: RedFondos,
  contratos: ContratoSecop[],
  completo: boolean,
) {
  const { enlaces, porNodo } = recorridos(red, contratos);
  const pasos: Paso[] = completo
    ? red.enlaces.map((e) => {
        const calculado = enlaces.get(JSON.stringify([e.origen, e.destino]));
        return {
          ...e,
          pagadoCop: calculado?.pagadoCop ?? "0",
          ids: calculado?.ids ?? new Set<string>(),
        };
      })
    : [...enlaces.values()];
  const nodos = red.nodos.map((n) => ({
    ...n,
    etiqueta:
      n.capa === "estado"
        ? n.etiqueta.charAt(0).toUpperCase() + n.etiqueta.slice(1)
        : n.etiqueta,
    valorCop: completo
      ? n.valorCop
      : sumarCop(
          ...pasos
            .filter(
              (p) => (n.capa === "estado" ? p.destino : p.origen) === n.id,
            )
            .map((p) => p.valorCop),
        ),
  }));
  return { nodos, pasos, porNodo };
}

// Pliega la cola de cada columna solo para dibujar. El selector conserva
// todos los nodos del archivo y permite separar cualquiera de ellos.
export function compactar(
  datos: ReturnType<typeof fondos>,
  capas: Capa[],
  seleccion: string,
  maximo: number,
) {
  const alias = new Map<string, string>();
  const columnas = capas.map((capa) => {
    const todos = datos.nodos
      .filter(
        (n) =>
          n.capa === capa && (BigInt(n.valorCop) > 0n || n.capa === "decision"),
      )
      .sort((a, b) =>
        BigInt(a.valorCop) > BigInt(b.valorCop)
          ? -1
          : BigInt(a.valorCop) < BigInt(b.valorCop)
            ? 1
            : 0,
      );
    if (todos.length <= maximo || capa === capas.at(-1)) return todos;
    const pos = todos.findIndex((n) => n.id === seleccion);
    if (pos >= maximo - 1) todos.splice(maximo - 2, 0, ...todos.splice(pos, 1));
    const resto = todos.splice(maximo - 1);
    const id = `grupo:${capa}`;
    for (const n of resto) alias.set(n.id, id);
    return [
      ...todos,
      {
        id,
        capa,
        etiqueta: `Otros (${resto.length})`,
        valorCop: sumarCop(...resto.map((r) => r.valorCop)),
      },
    ];
  });
  const pasos = new Map<string, Paso>();
  const porNodo = new Map(datos.porNodo);
  for (const tramo of datos.pasos) {
    const origen = alias.get(tramo.origen) ?? tramo.origen;
    const destino = alias.get(tramo.destino) ?? tramo.destino;
    const clave = JSON.stringify([origen, destino]);
    const previo = pasos.get(clave);
    if (!previo)
      pasos.set(clave, { ...tramo, origen, destino, ids: new Set(tramo.ids) });
    else {
      previo.valorCop = sumarCop(previo.valorCop, tramo.valorCop);
      previo.pagadoCop = sumarCop(previo.pagadoCop, tramo.pagadoCop);
      for (const id of tramo.ids) previo.ids.add(id);
      previo.contratos = previo.ids.size || previo.contratos + tramo.contratos;
      previo.cambio ||= tramo.cambio;
    }
    for (const n of [origen, destino])
      if (n.startsWith("grupo:")) {
        const ids = porNodo.get(n) ?? new Set<string>();
        for (const id of tramo.ids) ids.add(id);
        porNodo.set(n, ids);
      }
  }
  return { columnas, pasos: [...pasos.values()], porNodo };
}
