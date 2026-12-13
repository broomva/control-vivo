/**
 * bun scripts/datos/reglas-sobre-reales.ts [--actualizar]
 * Sin red por defecto. --actualizar cruza los campos adicionales de SECOP II
 * y exige que la proyección completa coincida con el corte publicado.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import {
  actividadAfinARubro,
  actividadDeOtraSeccion,
  alertaActividadProveedor,
  BPS_TOTAL,
  copDesdeTexto,
  empresaReciente,
  evaluarAsignacion,
  facturaRegistrar,
  formatearCop,
  pagableDeFactura,
  recibidoRegistrar,
} from "@control-vivo/ontology";
import {
  normalizarItem,
  normalizarUnidad,
} from "../../packages/kernel/src/precios/catalogo";
import { ejecucion } from "./ejecucion";
import { corte, filas, publicar } from "./fuentes";
import { leerPublicado } from "./publicar";
import { PERFIL, rubroDe } from "./rubros";
import type { ContratoInstantanea, ProveedorInstantanea } from "./transformar";

type Contrato = ContratoInstantanea;
type Factura = {
  id: string;
  estado?: string;
  valorTotalCop: string | null;
  pagoConfirmado: boolean | null;
};
type Entrega = {
  id: string;
  tipo?: string;
  esperada: string | null;
  real: string | null;
};
type Archivo<T> = { fuente: { corteDatos: string }; registros: T[] };
type Insumos = {
  huella: string;
  // Una entrada por fila de facturas.json. Igual número normalizado → misma clase.
  // No se guarda el número de factura ni se deduce el emisor fiscal del proveedor.
  facturas: [id: string, clase: number | null, fecha: string | null][];
  articulos: {
    id: string;
    cantidad: string;
    recibida: string;
    item: string | null;
    unidad: string | null;
  }[];
};
const ruta = join(import.meta.dir, "insumos-reglas.json");

export async function leerCorte() {
  const { contratos, corteDatos, ids } = await corte();
  const [proveedores, facturas, entregas] = await Promise.all([
    leerPublicado<ProveedorInstantanea[]>("proveedores.json"),
    leerPublicado<Archivo<Factura>>("facturas.json"),
    leerPublicado<Archivo<Entrega>>("entregas.json"),
  ]);
  if ([facturas, entregas].some((a) => a.fuente.corteDatos !== corteDatos))
    throw new Error("Fechas de corte incompatibles.");
  const huella = createHash("sha256")
    .update(
      JSON.stringify([corteDatos, ids, facturas.registros, entregas.registros]),
    )
    .digest("hex");
  return {
    contratos,
    corteDatos,
    ids,
    proveedores,
    huella,
    facturas: facturas.registros,
    entregas: entregas.registros,
  };
}
type Corte = Awaited<ReturnType<typeof leerCorte>>;

async function actualizar(d: Corte): Promise<Insumos> {
  const [facturas, entregas] = await Promise.all([
    filas<{
      id_contrato: string;
      numero_de_factura?: string;
      fecha_factura?: string;
      estado?: string;
      valor_total?: string;
      pago_confirmado?: boolean;
    }>("ibyt-yi2f", "id_contrato", d.ids, [
      "numero_de_factura",
      "fecha_factura",
      "estado",
      "valor_total",
      "pago_confirmado",
    ]),
    filas<{
      identificadorcontrato: string;
      tipoejecucion?: string;
      fechadeentregaesperada?: string;
      fechadeentregareal?: string;
      cantidad_adjudicada?: string;
      cantidadrecibida?: string;
      descripci_n?: string;
      unidad?: string;
    }>("mfmm-jqmq", "identificadorcontrato", d.ids, [
      "tipoejecucion",
      "fechadeentregaesperada",
      "fechadeentregareal",
      "cantidad_adjudicada",
      "cantidadrecibida",
      "descripci_n",
      "unidad",
    ]),
  ]);
  if (
    !isDeepStrictEqual(
      ejecucion("facturas", facturas, d.contratos, d.corteDatos).registros,
      d.facturas,
    ) ||
    !isDeepStrictEqual(
      ejecucion("entregas", entregas, d.contratos, d.corteDatos).registros,
      d.entregas,
    )
  )
    throw new Error(
      "SECOP cambió. Regenera el corte de ejecución antes de actualizar las reglas.",
    );

  // Orden canónico independiente del orden de la respuesta. Solo importa la
  // igualdad de números dentro de cada proveedor, nunca su valor ni grafía.
  const clases = new Map<string, number>();
  const numeros: Insumos["facturas"] = [];
  const normalizados = facturas
    .map((f) => {
      const n = f.numero_de_factura?.trim();
      const numero =
        n && !/^no definido$/i.test(n)
          ? facturaRegistrar.entrada.shape.numero.parse(n)
          : "";
      return [
        f.id_contrato,
        numero,
        f.fecha_factura?.slice(0, 19) ?? "",
      ] as const;
    })
    .sort(
      ([a, n, f], [b, m, g]) =>
        a.localeCompare(b) || n.localeCompare(m) || f.localeCompare(g),
    );
  for (const [id, n, fecha] of normalizados) {
    if (n && !clases.has(n)) clases.set(n, clases.size + 1);
    numeros.push([id, clases.get(n) ?? null, fecha || null]);
  }
  const articulos = entregas
    .flatMap((e) =>
      e.tipoejecucion === "Recepción de artículos" &&
      e.fechadeentregareal &&
      e.cantidad_adjudicada &&
      e.cantidadrecibida
        ? [
            {
              id: e.identificadorcontrato,
              cantidad: e.cantidad_adjudicada,
              recibida: e.cantidadrecibida,
              item: normalizarItem(e.descripci_n ?? ""),
              unidad: normalizarUnidad(e.unidad ?? ""),
            },
          ]
        : [],
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  return { huella: d.huella, facturas: numeros, articulos };
}

type Ejemplo = {
  contrato: string;
  entidad: string;
  proveedor: string;
  valor: string;
  hecho: string;
  hechoCorto: string;
  fecha: string;
  conjunto: string;
  fuente: { conjunto: string; url: string };
  fuente_url: string;
};
function regla(regla: string, nombre: string, descripcion: string) {
  return {
    regla,
    nombre,
    descripcion,
    evaluados: 0,
    marcados: 0,
    ejemplos: [] as Ejemplo[],
  };
}
function marcar(
  r: ReturnType<typeof regla>,
  c: Contrato,
  hecho: string,
  hechoCorto: string,
  conjunto = "jbjy-vk9h",
) {
  r.marcados++;
  if (r.ejemplos.length === 3) return;
  if (!c.proveedor.nombre || !c.url)
    throw new Error("Ejemplo sin nombre o expediente de SECOP.");
  r.ejemplos.push({
    contrato: c.id,
    entidad: c.entidad.nombre,
    proveedor: c.proveedor.nombre,
    valor: c.valorCop,
    hecho,
    hechoCorto,
    fecha: c.firmadoEn,
    conjunto,
    fuente: { conjunto, url: `https://www.datos.gov.co/d/${conjunto}` },
    fuente_url: c.url,
  });
}

function proveedores(d: Corte) {
  const r = regla(
    "EMPRESA_RECIENTE",
    "Antigüedad del proveedor",
    "Compara la fecha de matrícula en RUES con la primera firma de cada proveedor en el corte. La matrícula sirve como referencia de antigüedad.",
  );
  const grupos = Map.groupBy(d.contratos, (c) => c.proveedor.id);
  for (const p of d.proveedores) {
    const c = grupos
      .get(p.nit)
      ?.sort(
        (a, b) =>
          a.firmadoEn.localeCompare(b.firmadoEn) || a.id.localeCompare(b.id),
      )[0];
    const fecha = p.ruesMatriculadoEn;
    if (!c || !fecha || fecha > c.firmadoEn) continue;
    r.evaluados++;
    if (empresaReciente(fecha, c.firmadoEn))
      marcar(
        r,
        c,
        `Matrícula en RUES del ${fecha}, menos de doce meses antes de la primera firma del corte (${c.firmadoEn}).`,
        `Matrícula en RUES del ${fecha}. Primera firma del corte el ${c.firmadoEn}.`,
        "c82u-588k",
      );
  }
  return r.evaluados
    ? r
    : {
        ...r,
        motivo: "Falta una fecha de matrícula anterior o igual a la firma.",
      };
}

function cobertura(d: Corte) {
  const r = regla(
    "COBERTURA_FUENTES",
    "Cobertura de la financiación",
    "Compara el contrato con el total desagregado de sus fuentes de financiación. Se omiten contratos sin valor positivo o sin desglose de financiación. Es una comparación de cobertura, sin inferir el tope oficial del rubro.",
  );
  for (const c of d.contratos) {
    const total = Object.values(c.fuentes).reduce(
      (s, v) => s + copDesdeTexto(v),
      0n,
    );
    const valor = copDesdeTexto(c.valorCop);
    if (!valor || !total) continue;
    // Límite superior: incluso con todas las fuentes disponibles para este
    // contrato, ¿cabe el valor completo? No se presume un reparto entre rubros.
    const decision = evaluarAsignacion(
      total,
      { topeBps: BPS_TOTAL, apartadaCop: 0n, contratadaCop: 0n, pagadaCop: 0n },
      valor,
    );
    r.evaluados++;
    if (!decision.permitido && decision.motivo === "CUPO_EXCEDIDO")
      marcar(
        r,
        c,
        `Las fuentes desagregadas en SECOP suman ${formatearCop(total)}. La diferencia con el valor contratado es de ${formatearCop(decision.faltanteCop)}.`,
        `Diferencia entre el contrato y sus fuentes declaradas en SECOP: ${formatearCop(decision.faltanteCop)}.`,
      );
  }
  return r.evaluados
    ? r
    : {
        ...r,
        motivo: "Falta valor contractual o financiación desagregada positiva.",
      };
}

function facturas(d: Corte, insumos: Insumos) {
  const porContrato = new Map(d.contratos.map((c) => [c.id, c]));
  const grupos = new Map<string, (string | null)[]>();
  const pendientes = new Map(
    [...Map.groupBy(d.facturas, (f) => f.id)].map(([id, fs]) => [
      id,
      fs.length,
    ]),
  );
  let conNumero = 0;
  for (const [id, numero, fecha] of insumos.facturas) {
    const c = porContrato.get(id);
    const n = pendientes.get(id);
    if (!c || !n) throw new Error("Factura fuera del corte.");
    pendientes.set(id, n - 1);
    if (numero === null) continue;
    conNumero++;
    const clave = JSON.stringify([c.proveedor.id, numero]);
    const fechas = grupos.get(clave) ?? [];
    fechas.push(fecha);
    grupos.set(clave, fechas);
  }
  const distintos = [...grupos.values()].filter(
    (fechas) =>
      fechas.length > 1 &&
      !fechas.includes(null) &&
      new Set(fechas).size === fechas.length,
  ).length;
  // El kernel exige CUFE o emisor, número y tipo. No tomar el
  // adjudicatario como emisor ni inventar el tipo de factura.
  return {
    ...regla(
      "FACTURA_DUPLICADA",
      "Identidad de la factura",
      `Control Vivo compara el CUFE o el emisor, número y tipo. De ${d.facturas.length} filas revisadas, ${conNumero} tienen número. En ${distintos} grupos coinciden el proveedor y el número normalizado con fechas u horas de emisión distintas.`,
    ),
    revisados: d.facturas.length,
    motivoCorto: "Faltan CUFE, emisor fiscal y tipo para confirmar duplicados.",
    motivo:
      "SECOP no informa el CUFE, el emisor fiscal ni el tipo. La coincidencia de números no confirma una factura duplicada.",
  };
}

function actividad(d: Corte) {
  const r = regla(
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "Actividad registrada del proveedor",
    "Se compara la actividad principal del RUES con el rubro estimado por Control Vivo a partir de la clasificación o tipo de contrato de SECOP. Solo se marcan actividades asociadas a otro rubro y de una sección CIIU distinta a todas las previstas para el rubro estimado. Se excluyen los casos ambiguos.",
  );
  const proveedores = new Map(d.proveedores.map((p) => [p.nit, p]));
  for (const c of d.contratos) {
    if (c.proveedor.tipo !== "juridica") continue;
    const ciiu = proveedores.get(c.proveedor.id)?.ciiu;
    const rubro = rubroDe(c);
    if (!ciiu) continue;
    const afin = actividadAfinARubro(ciiu, rubro);
    if (
      afin === "no determinable" ||
      (!afin && !actividadDeOtraSeccion(ciiu, rubro))
    )
      continue;
    r.evaluados++;
    const alerta = alertaActividadProveedor(ciiu, rubro);
    if (alerta?.codigo !== r.regla) continue;
    const nombre = PERFIL.find(([codigo]) => codigo === rubro)?.[1];
    if (!nombre) throw new Error("Falta el nombre público del rubro.");
    marcar(
      r,
      c,
      `La actividad principal CIIU ${ciiu} del RUES no figura entre las afinidades de Control Vivo para «${nombre}», rubro estimado del contrato.`,
      `CIIU ${ciiu} y rubro estimado «${nombre}» en secciones distintas.`,
      "c82u-588k",
    );
  }
  return r.evaluados
    ? r
    : { ...r, motivo: "Falta una actividad CIIU o un rubro identificable." };
}

function milesimas(texto: string) {
  const [entero, decimal = ""] = texto.split(".");
  return BigInt(entero) * 1000n + BigInt(decimal.padEnd(3, "0"));
}

function recibidos(d: Corte, insumos: Insumos) {
  const r = regla(
    "ENTREGA_PARCIAL",
    "Pago según lo recibido",
    `El pago se limita a la proporción recibida. De ${d.entregas.length} registros de ejecución solo se comparan recepciones con cantidades y una factura vinculable. El avance porcentual y la fecha no certifican el recibido.`,
  );
  const porContrato = Map.groupBy(d.facturas, (f) => f.id);
  const entregas = Map.groupBy(d.entregas, (e) => e.id);
  for (const a of insumos.articulos) {
    const fs = porContrato.get(a.id);
    const c = d.contratos.find((c) => c.id === a.id);
    if (
      !c ||
      entregas.get(a.id)?.length !== 1 ||
      fs?.length !== 1 ||
      !fs[0].valorTotalCop
    )
      continue;
    const cantidad = recibidoRegistrar.entrada.shape.cantidadEsperada.safeParse(
      a.cantidad.replace(/(\.\d{3})0+$/, "$1"),
    );
    const recibida = recibidoRegistrar.entrada.shape.cantidadRecibida.safeParse(
      a.recibida.replace(/(\.\d{3})0+$/, "$1"),
    );
    if (!cantidad.success || !recibida.success) continue;
    const valor = copDesdeTexto(fs[0].valorTotalCop);
    if (valor === 0n) continue;
    const pagable = pagableDeFactura(
      valor,
      milesimas(recibida.data),
      milesimas(cantidad.data),
    );
    r.evaluados++;
    if (pagable < valor)
      marcar(
        r,
        c,
        `SECOP registra ${recibida.data} de ${cantidad.data} unidades. La proporción recibida permitiría pagar ${formatearCop(pagable)} de ${formatearCop(valor)} facturados.`,
        `SECOP registra ${recibida.data} de ${cantidad.data} unidades recibidas.`,
      );
  }
  return r.evaluados
    ? r
    : {
        ...r,
        motivo: "Faltan cantidades de recepción vinculables a una factura.",
      };
}

export async function generar(datos?: Corte, cache?: Insumos) {
  const d = datos ?? (await leerCorte());
  const insumos: Insumos = cache ?? (await Bun.file(ruta).json());
  if (
    insumos.huella !== d.huella ||
    insumos.facturas.length !== d.facturas.length
  )
    throw new Error("Insumos de otro corte. Ejecute con --actualizar.");
  const conceptos = d.contratos.filter((c) =>
    normalizarItem(c.objeto ?? ""),
  ).length;
  const articulos = insumos.articulos.filter((a) => a.item && a.unidad).length;
  const precio = regla(
    "SOBRECOSTO",
    "Precio de referencia",
    "Control Vivo compara el precio unitario con la banda de referencia del mismo artículo y unidad.",
  );
  return {
    rotulo: "Reglas de Control Vivo aplicadas a registros públicos reales",
    corteDatos: d.corteDatos,
    reglas: [
      proveedores(d),
      {
        ...precio,
        motivoCorto:
          "Faltan precios unitarios comparables para el mismo artículo y unidad.",
        motivo: `El corte no publica precios unitarios comparables. El catálogo reconoce ${conceptos} objetos contractuales y ${articulos} recepciones con artículo y unidad.`,
      },
      facturas(d, insumos),
      recibidos(d, insumos),
      cobertura(d),
      actividad(d),
    ],
  };
}

if (import.meta.main) {
  const d = await leerCorte();
  if (process.argv.includes("--actualizar")) {
    const insumos = await actualizar(d);
    const json = execFileSync(
      join(import.meta.dir, "../../node_modules/.bin/biome"),
      ["format", "--stdin-file-path", ruta],
      { input: JSON.stringify(insumos) },
    );
    await Bun.write(ruta, json);
  }
  const resultado = await generar(d);
  await publicar("reglas", resultado);
  console.table(
    resultado.reglas.map(({ regla, evaluados, marcados }) => ({
      regla,
      evaluados,
      marcados,
    })),
  );
}
