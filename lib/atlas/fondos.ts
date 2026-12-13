import { avanceBps, sumarCop } from "@/lib/formato";
import type {
  Capa,
  ContratoSecop,
  Enlace,
  NodoFondo,
  RedFondos,
} from "./sismo";
import { type Cobertura, conFactura, conPago } from "./sismo";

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
// Un pago informado en cero sí cuenta. Un dato ausente tampoco debe
// aportar al denominador del avance.
export function pagosInformados(filas: ContratoSecop[]) {
  const reportados = filas.filter(conPago);
  const base = sumarCop(...reportados.map((c) => c.valorCop));
  const pagado = reportados.length
    ? sumarCop(...reportados.map((c) => c.pagadoCop))
    : null;
  return {
    cantidad: reportados.length,
    pagado,
    avance: pagado === null ? null : avanceBps(pagado, base),
  };
}

// Las semanas del control son acumuladas. Contamos la misma selección que
// alimenta los importes, incluidos los contratos con valor cero.
export function cobertura(filas: ContratoSecop[], corte?: Cobertura) {
  const total = filas.length;
  // El corte antiguo, sin indicadores ni conteos publicados, no lleva leyenda.
  // Si se publica un conteo, hacen falta indicadores por fila para corroborarlo.
  const indicaPago = filas.some((c) => typeof c.pagoDisponible === "boolean");
  const indicaFactura = filas.some(
    (c) => typeof c.facturacionDisponible === "boolean",
  );
  if (
    !indicaPago &&
    !indicaFactura &&
    corte?.contratosConPagoReportado === undefined &&
    corte?.contratosConFacturacionReportada === undefined &&
    filas.every((c) => conPago(c) && conFactura(c))
  )
    return;
  return {
    total,
    pagos: indicaPago ? filas.filter(conPago).length : null,
    facturas: indicaFactura ? filas.filter(conFactura).length : null,
  };
}

export function textoCobertura(pagos: number | null, total: number) {
  return pagos === null
    ? "Cobertura de pago desconocida"
    : `${pagos} de ${total} contratos con pago reportado`;
}

export function tramos(c: ContratoSecop) {
  const total = BigInt(c.valorCop);
  const pago = conPago(c) ? menor(total, BigInt(c.pagadoCop)) : null;
  const estados: Record<string, bigint> = {};
  if (pago === null) estados.sin_informacion = total;
  else {
    estados.pagado = pago;
    const saldo = total - pago;
    if (!conFactura(c)) estados.sin_informacion = saldo;
    else {
      const factura = BigInt(c.facturadoCop);
      const pendiente = menor(saldo, factura > pago ? factura - pago : 0n);
      estados.facturado_sin_pagar = pendiente;
      estados.sin_facturar = saldo - pendiente;
    }
  }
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
  return { origenes, estados, pago };
}

export function claveEstado(n: NodoFondo) {
  const clave = normal(n.etiqueta);
  if (clave.includes("sininformacion") || n.id === "estado:sin_informacion")
    return "sin_informacion";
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
  pagadoCop: string | null;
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
      (c.entidad.nitDisponible !== false && c.entidad.nit.trim()
        ? encontrar("entidad", c.entidad.nit)
        : undefined) ??
      otras;
    const modalidad = encontrar("modalidad", c.modalidad);
    const tipo = encontrar("tipo", c.tipoContrato);
    const { origenes, estados, pago } = tramos(c);
    const total = BigInt(c.valorCop);
    function unir(
      origen: string | undefined,
      destino: string | undefined,
      valor: bigint,
      informado: bigint | null,
    ) {
      if (!origen || !destino || valor <= 0n) return;
      const clave = JSON.stringify([origen, destino]);
      const tramo: Paso = enlaces.get(clave) ?? {
        origen,
        destino,
        valorCop: "0",
        pagadoCop: "0",
        contratos: 0,
        ids: new Set<string>(),
      };
      tramo.valorCop = sumarCop(tramo.valorCop, String(valor));
      tramo.pagadoCop =
        informado === null || tramo.pagadoCop === null
          ? null
          : sumarCop(tramo.pagadoCop, String(informado));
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
        pago === null ? null : (valor * pago) / total,
      );
    unir(orden, entidad, total, pago);
    unir(entidad, modalidad, total, pago);
    unir(modalidad, tipo, total, pago);
    for (const [k, valor] of Object.entries(estados))
      unir(
        tipo,
        encontrar("estado", k),
        valor,
        k === "sin_informacion" ? null : k === "pagado" ? valor : 0n,
      );
  }
  return { enlaces, porNodo };
}
export function fondos(
  red: RedFondos,
  contratos: ContratoSecop[],
  completo: boolean,
) {
  // En un corte mixto un flujo anterior puede omitir este estado. En ese
  // caso se reconstruyen también los enlaces y montos del corte completo.
  const faltaEstado =
    !red.nodos.some(
      (n) => n.capa === "estado" && claveEstado(n) === "sin_informacion",
    ) &&
    contratos.some(
      (c) =>
        (!conPago(c) || !conFactura(c)) &&
        tramos(c).estados.sin_informacion > 0n,
    );
  const base = faltaEstado
    ? [
        ...red.nodos,
        {
          capa: "estado",
          id: "estado:sin_informacion",
          etiqueta: "Sin información",
          valorCop: "0",
        } satisfies NodoFondo,
      ]
    : red.nodos;
  const usarCorte = completo && !faltaEstado;
  const { enlaces, porNodo } = recorridos({ ...red, nodos: base }, contratos);
  const pasos: Paso[] = usarCorte
    ? red.enlaces.map((e) => {
        const calculado = enlaces.get(JSON.stringify([e.origen, e.destino]));
        return {
          ...e,
          pagadoCop: calculado?.pagadoCop ?? null,
          ids: calculado?.ids ?? new Set<string>(),
        };
      })
    : [...enlaces.values()];
  const nodos = base.map((n) => ({
    ...n,
    etiqueta:
      n.capa === "estado"
        ? claveEstado(n) === "sin_informacion"
          ? "Sin información"
          : n.etiqueta.charAt(0).toUpperCase() + n.etiqueta.slice(1)
        : n.etiqueta,
    valorCop: usarCorte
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
  const porNodo = new Map(datos.porNodo);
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
    // El corte ya agrupa entidades. Reservar el último lugar para esa
    // misma bolsa evita crear un segundo nodo al reducir el diagrama.
    const indice = todos.findIndex(
      (n) => capa === "entidad" && normal(n.etiqueta) === "otrasentidades",
    );
    const grupo = indice < 0 ? undefined : todos.splice(indice, 1)[0];
    const pos = todos.findIndex((n) => n.id === seleccion);
    if (pos >= maximo - 1) todos.splice(maximo - 2, 0, ...todos.splice(pos, 1));
    const resto = todos.splice(maximo - 1);
    if (grupo) resto.push(grupo);
    const id = grupo?.id ?? `grupo:${capa}`;
    porNodo.set(
      id,
      new Set(resto.flatMap((n) => [...(datos.porNodo.get(n.id) ?? [])])),
    );
    for (const n of resto) alias.set(n.id, id);
    return [
      ...todos,
      {
        id,
        capa,
        etiqueta: grupo?.etiqueta ?? `Otros (${resto.length})`,
        valorCop: sumarCop(...resto.map((r) => r.valorCop)),
      },
    ];
  });
  const pasos = new Map<string, Paso>();
  for (const tramo of datos.pasos) {
    const origen = alias.get(tramo.origen) ?? tramo.origen;
    const destino = alias.get(tramo.destino) ?? tramo.destino;
    const clave = JSON.stringify([origen, destino]);
    const previo = pasos.get(clave);
    if (!previo)
      pasos.set(clave, { ...tramo, origen, destino, ids: new Set(tramo.ids) });
    else {
      previo.valorCop = sumarCop(previo.valorCop, tramo.valorCop);
      previo.pagadoCop =
        previo.pagadoCop === null || tramo.pagadoCop === null
          ? null
          : sumarCop(previo.pagadoCop, tramo.pagadoCop);
      for (const id of tramo.ids) previo.ids.add(id);
      previo.contratos = previo.ids.size || previo.contratos + tramo.contratos;
      previo.cambio ||= tramo.cambio;
    }
  }
  return { columnas, pasos: [...pasos.values()], porNodo };
}
