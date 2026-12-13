import { formatearCop, sumarCop } from "@/lib/formato";

export type Caso = {
  id: string;
  origen: "SECOP I" | "SECOP II" | "Mesa";
  entidad: string;
  proveedor: string;
  municipio: string;
  departamento?: string;
  rubro?: string;
  concepto: string;
  fecha?: string;
  url?: string;
  valor: string;
  fuentes: { nombre: string; valor: string }[];
  facturas: { estado?: string; valor: string | null }[];
  entregas: string[];
  pagos: { fecha: string; valor: string }[];
  pagado: string | null;
  plan?: { estado: string; fecha: string | null; valor: string | null }[];
  senales: { tipo: "proveedor" | "contrato"; texto: string; url?: string }[];
};

export const tipos = {
  fuente: "Fuente",
  entidad: "Entidad",
  rubro: "Rubro",
  contrato: "Contrato",
  proveedor: "Proveedor",
  municipio: "Municipio",
  factura: "Factura",
  recibido: "Entrega",
  pago: "Pago",
} as const;
export type Tipo = keyof typeof tipos;
export type Nodo = {
  id: string;
  tipo: Tipo;
  titulo: string;
  nombre: string;
  hechos: string[];
  url?: string;
};
export type Enlace = {
  de: string;
  a: string;
  accion:
    | "asigna"
    | "contrata"
    | "factura"
    | "recibe"
    | "paga"
    | "sede"
    | "clasifica"
    | "adjudica"
    | "reporta";
  valor: string | null;
  ruta: boolean;
};

export function compacto(cop: string) {
  const n = BigInt(cop);
  const unidad =
    n >= 1_000_000_000n ? 1_000_000_000n : n >= 1_000_000n ? 1_000_000n : 0n;
  if (!unidad) return formatearCop(cop);
  const centesimas = (n * 100n + unidad / 2n) / unidad;
  return `$ ${centesimas / 100n}${String(centesimas % 100n)
    .padStart(2, "0")
    .replace(/0+$/, "")
    .replace(/^(.+)$/, ",$1")} ${unidad === 1_000_000n ? "M" : "mil M"}`;
}

// El logaritmo se aplica solo al grosor visual, nunca a las operaciones en COP.
export function grosor(valor: string | null) {
  if (!valor || valor === "0") return 1.5;
  const log =
    valor.length - 1 + Math.log10(Number(`${valor[0]}.${valor.slice(1, 4)}`));
  return Math.max(2, Math.min(10, (log - 4) * 1.45));
}

export function rastreable(c: Caso) {
  return (
    c.pagado !== null &&
    BigInt(c.pagado) > 0n &&
    c.fuentes.some((f) => BigInt(f.valor) > 0n)
  );
}

const pesos = (valor: string | null) =>
  valor === null ? "Sin monto informado" : formatearCop(valor);
export function red(c: Caso) {
  const nodos: Nodo[] = [];
  const enlaces: Enlace[] = [];
  const mesa = c.origen === "Mesa";
  const ruta = rastreable(c);
  function nodo(
    tipo: Tipo,
    nombre: string,
    hechos: string[],
    titulo: string = tipos[tipo],
    id: string = tipo,
    url?: string,
  ) {
    nodos.push({ id, tipo, nombre, titulo, hechos, url });
  }
  function unir(
    de: string,
    a: string,
    accion: Enlace["accion"],
    valor: string | null = null,
    seguir = false,
  ) {
    enlaces.push({ de, a, accion, valor, ruta: seguir && ruta });
  }
  for (const [i, f] of c.fuentes.entries()) {
    const id = `fuente-${i}`;
    nodo(
      "fuente",
      f.nombre,
      [
        mesa
          ? "Monto asignado en esta compra."
          : "Financiación declarada para este contrato.",
        pesos(f.valor),
      ],
      mesa ? "Aportante" : "Fuente",
      id,
    );
    unir(id, "entidad", "asigna", f.valor, true);
  }
  nodo(
    "entidad",
    c.entidad,
    [c.municipio, c.departamento ?? ""].filter(Boolean),
    mesa ? "Fondo" : "Entidad",
  );
  nodo(
    "contrato",
    mesa ? c.concepto : c.id,
    [
      mesa ? c.id : c.concepto,
      c.fecha ? `Firma del ${c.fecha}` : "",
      `${mesa ? "Asignado" : "Contratado"} · ${pesos(c.valor)}`,
    ].filter(Boolean),
    mesa ? "Asignación" : "Contrato",
  );
  unir("entidad", "contrato", mesa ? "asigna" : "contrata", c.valor, true);
  if (c.rubro) {
    nodo(
      "rubro",
      c.rubro,
      [
        mesa
          ? "Rubro de la asignación."
          : "Estimación de Control Vivo según la clasificación o el tipo de contrato. El corte no incluye el rubro presupuestal oficial.",
      ],
      mesa ? "Rubro" : "Rubro estimado",
    );
    unir("contrato", "rubro", "clasifica");
  }
  if (c.municipio) {
    nodo(
      "municipio",
      c.municipio,
      [
        c.departamento ?? "",
        mesa
          ? "Municipio de la asignación."
          : "Sede de la entidad. Puede diferir del lugar de ejecución.",
      ].filter(Boolean),
      mesa ? "Municipio" : "Municipio sede",
      "municipio",
      mesa ? undefined : "https://www.datos.gov.co/d/gdxc-w37w",
    );
    unir(mesa ? "contrato" : "entidad", "municipio", mesa ? "reporta" : "sede");
  }
  nodo("proveedor", c.proveedor || "Sin nombre publicado", [
    mesa
      ? "Proveedor de la asignación."
      : `Proveedor adjudicado en ${c.origen}.`,
  ]);
  unir("contrato", "proveedor", mesa ? "asigna" : "adjudica", c.valor);
  if (c.facturas.length) {
    const valor = c.facturas.some((f) => f.valor === null)
      ? null
      : sumarCop(...c.facturas.map((f) => f.valor ?? "0"));
    nodo(
      "factura",
      `${c.facturas.length} ${c.facturas.length === 1 ? "factura" : "facturas"}`,
      c.facturas.map((f) =>
        [pesos(f.valor), f.estado].filter(Boolean).join(" · "),
      ),
      "Facturación",
      "factura",
      mesa ? undefined : "https://www.datos.gov.co/d/ibyt-yi2f",
    );
    unir("contrato", "factura", "factura", valor);
  }
  if (c.entregas.length) {
    nodo(
      "recibido",
      `${c.entregas.length} ${c.entregas.length === 1 ? "registro" : "registros"}`,
      [
        ...c.entregas,
        ...(mesa
          ? []
          : [
              "Las fechas de ejecución no certifican el recibo a satisfacción.",
            ]),
      ],
      mesa ? "Recibido" : "Ejecución",
      "recibido",
      mesa ? undefined : "https://www.datos.gov.co/d/mfmm-jqmq",
    );
    unir("contrato", "recibido", mesa ? "recibe" : "reporta");
  }
  if (c.pagado !== null) {
    nodo(
      "pago",
      compacto(c.pagado),
      [
        `Valor pagado · ${pesos(c.pagado)}`,
        ...c.pagos.map((p) => `${p.fecha} · ${pesos(p.valor)}`),
        ...(c.plan?.length
          ? [
              "Plan de pagos (se consulta por separado)",
              ...c.plan.map((p) =>
                [p.estado, p.fecha, pesos(p.valor)].filter(Boolean).join(" · "),
              ),
            ]
          : []),
      ],
      c.pagado === "0" ? "Valor pagado" : "Pago registrado",
      "pago",
      c.plan?.length ? "https://www.datos.gov.co/d/uymx-8p3j" : undefined,
    );
    unir("contrato", "pago", "paga", c.pagado, true);
  }
  return { nodos, enlaces };
}
