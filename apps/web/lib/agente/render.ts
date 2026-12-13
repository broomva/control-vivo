/**
 * El cuerpo de una respuesta es una lista de segmentos con tipo: un literal
 * de `LITERALES` por su id, o un hecho calculado por el servidor. El cuerpo
 * es la unión de sus segmentos y nada más; la prueba lo comprueba sobre la
 * estructura, no sobre el texto.
 */
import { formatearCop, formatearPorcentaje } from "@/lib/formato";
import { type EnlaceAgente, urlDeEnlace } from "./enlaces";
import { type IdLiteral, LITERALES } from "./plantillas";

/** Largo máximo del cuerpo: cabe en una o dos pantallas de un teléfono. */
export const LARGO_MAXIMO = 1200;

/** Largo máximo de un dato de texto publicado (nombre de rubro, municipio). */
const LARGO_DATO = 60;

export type Hecho =
  | { tipo: "cop"; valor: string }
  | { tipo: "entero"; valor: number }
  | { tipo: "porcentaje"; bps: number }
  /** Un nombre que ya pasó por `partePublica` (`leerPartes`). */
  | { tipo: "parte"; nombre: string }
  /** Un dato publicado: nombre de rubro, municipio, modalidad o código de regla. */
  | {
      tipo: "dato";
      origen: "rubro" | "municipio" | "departamento" | "modalidad" | "regla";
      texto: string;
    }
  /** Una fecha publicada, AAAA-MM-DD. */
  | { tipo: "fecha"; iso: string }
  | { tipo: "enlace"; enlace: EnlaceAgente };

export type Segmento =
  | { tipo: "literal"; id: IdLiteral }
  | { tipo: "hecho"; hecho: Hecho };

export type Linea = readonly Segmento[];

export interface Composicion {
  /** Líneas del contenido; si no caben, se recortan desde el final. */
  lineas: Linea[];
  /** Líneas que siempre van al final (enlaces). */
  pie: Linea[];
}

export const lit = (id: IdLiteral): Segmento => ({ tipo: "literal", id });
export const hecho = (h: Hecho): Segmento => ({ tipo: "hecho", hecho: h });
export const cop = (valor: string) => hecho({ tipo: "cop", valor });
export const entero = (valor: number) => hecho({ tipo: "entero", valor });
export const porcentaje = (bps: number) => hecho({ tipo: "porcentaje", bps });

const ENTERO = /^\d+$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function formatearEntero(valor: number): string {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new Error("Un conteo del agente debe ser un entero no negativo.");
  }
  return String(valor).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function dato(texto: string): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  return limpio.length > LARGO_DATO
    ? `${limpio.slice(0, LARGO_DATO - 1)}…`
    : limpio;
}

export function renderizarHecho(h: Hecho, urlBase: string): string {
  switch (h.tipo) {
    case "cop":
      if (!ENTERO.test(h.valor)) throw new Error("Monto inválido.");
      return formatearCop(h.valor);
    case "entero":
      return formatearEntero(h.valor);
    case "porcentaje":
      return formatearPorcentaje(h.bps);
    case "parte":
      return dato(h.nombre);
    case "dato":
      return dato(h.texto);
    case "fecha":
      if (!FECHA.test(h.iso)) throw new Error("Fecha inválida.");
      return h.iso;
    case "enlace":
      return urlDeEnlace(urlBase, h.enlace);
  }
}

export function renderizarSegmento(s: Segmento, urlBase: string): string {
  return s.tipo === "literal"
    ? LITERALES[s.id]
    : renderizarHecho(s.hecho, urlBase);
}

const linea = (l: Linea, urlBase: string) =>
  l.map((s) => renderizarSegmento(s, urlBase)).join("");

/**
 * Las líneas que de verdad se envían: el contenido que cabe, el aviso de
 * recorte si hizo falta, y el pie. Lo que no cabe no se envía a medias.
 */
export function lineasEnviadas(c: Composicion, urlBase: string): Linea[] {
  const largo = (ls: Linea[]) =>
    ls.reduce((n, l, i) => n + linea(l, urlBase).length + (i ? 1 : 0), 0);
  const todas = [...c.lineas, ...c.pie];
  if (largo(todas) <= LARGO_MAXIMO) return todas;
  const aviso: Linea = [lit("recorte")];
  const fijo = largo([aviso, ...c.pie]) + 1;
  const caben: Linea[] = [];
  for (const l of c.lineas) {
    if (largo([...caben, l]) + fijo > LARGO_MAXIMO) break;
    caben.push(l);
  }
  return [...caben, aviso, ...c.pie];
}

/**
 * Un segmento enviado, tal como lo recibe quien llama: el id de un literal de
 * `LITERALES`, o el índice de un hecho en `hechos` con su tipo. Con
 * `LITERALES`, la secuencia y `hechos` el cuerpo se reconstruye exacto
 * (`cuerpoDeTraza`).
 */
export type SegmentoEnviado =
  | { literal: IdLiteral }
  | { hecho: number; tipo: Hecho["tipo"] };

/** El cuerpo que determina una traza: la única forma de armarlo. */
export function cuerpoDeTraza(
  segmentos: readonly (readonly SegmentoEnviado[])[],
  hechos: readonly string[],
): string {
  return segmentos
    .map((l) =>
      l
        .map((s) => ("literal" in s ? LITERALES[s.literal] : hechos[s.hecho]))
        .join(""),
    )
    .join("\n");
}

export function renderizar(
  c: Composicion,
  urlBase: string,
): {
  cuerpo: string;
  segmentos: SegmentoEnviado[][];
  hechos: string[];
  enlaces: EnlaceAgente[];
} {
  const hechos: string[] = [];
  const enlaces: EnlaceAgente[] = [];
  const segmentos = lineasEnviadas(c, urlBase).map((l) =>
    l.map((s): SegmentoEnviado => {
      if (s.tipo === "literal") return { literal: s.id };
      if (s.hecho.tipo === "enlace") enlaces.push(s.hecho.enlace);
      hechos.push(renderizarHecho(s.hecho, urlBase));
      return { hecho: hechos.length - 1, tipo: s.hecho.tipo };
    }),
  );
  const cuerpo = cuerpoDeTraza(segmentos, hechos);
  if (cuerpo.length > LARGO_MAXIMO) {
    throw new Error("El pie de la respuesta no cabe en el largo máximo.");
  }
  return { cuerpo, segmentos, hechos, enlaces };
}
