import { createHash } from "node:crypto";

const temas = [
  {
    clave: "cupo",
    patron: /\b(cupos?|presupuestos?|rubros?|saldos?)\b/,
    asunto: "el presupuesto",
  },
  {
    clave: "compra",
    patron: /\b(compras?|contratos?|proveedor(?:es)?|secop)\b/,
    asunto: "las compras",
  },
  {
    clave: "factura",
    patron: /\b(facturas?|facturacion|cufe)\b/,
    asunto: "las facturas",
  },
  {
    clave: "entrega",
    patron: /\b(entregas?|recibidos?|recepcion)\b/,
    asunto: "las entregas",
  },
  {
    clave: "pago",
    patron: /\b(pagos?|desembolsos?|giros?)\b/,
    asunto: "los pagos",
  },
] as const;

type Tema = (typeof temas)[number]["clave"];
type Perfil = {
  modo: "reactivo" | "delegado" | "iniciativa";
  aprendizaje: Aprendizaje;
};

export type Aprendizaje = {
  evidencia: { huella: string; fecha: number; temas: Tema[] }[];
  descartados: Tema[];
};

export function iniciarAprendizaje(): Aprendizaje {
  return { evidencia: [], descartados: [] };
}

const ventana = 30 * 86_400_000;
const maxTurnos = 32;

function vigentes(a: Aprendizaje, ahora: number) {
  return a.evidencia.filter(
    ({ fecha }) => fecha <= ahora && fecha > ahora - ventana,
  );
}

// El canal solo llama esta función para texto directo en modo iniciativa.
// Cada turno aporta como máximo una observación por tema, sin guardar el mensaje.
export function observar(
  a: Aprendizaje,
  texto: string,
  turno: string,
  ahora: number,
): void {
  if (
    !turno.trim() ||
    !Number.isSafeInteger(ahora) ||
    texto.trimStart().startsWith("/")
  )
    return;
  a.evidencia = vigentes(a, ahora);
  const huella = createHash("sha256").update(turno).digest("hex").slice(0, 32);
  if (a.evidencia.some((e) => e.huella === huella)) return;
  const consulta = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const coincidencias = temas
    .filter(
      ({ clave, patron }) =>
        !a.descartados.includes(clave) && patron.test(consulta),
    )
    .map(({ clave }) => clave);
  if (!coincidencias.length) return;
  a.evidencia.push({ huella, fecha: ahora, temas: coincidencias });
  a.evidencia = a.evidencia.slice(-maxTurnos);
}

// Reflexión local al recuperar el contexto. No ejecuta acciones ni crea tareas.
export function resumirAprendizaje(a: Aprendizaje, ahora = Date.now()): string {
  const evidencia = vigentes(a, ahora);
  const sugerencia = temas
    .filter(({ clave }) => !a.descartados.includes(clave))
    .map((tema) => ({
      ...tema,
      turnos: evidencia.filter((e) => e.temas.includes(tema.clave)).length,
    }))
    .sort((x, y) => y.turnos - x.turnos)[0];
  if (!sugerencia || sugerencia.turnos < 3) return "";
  return `Has consultado varias veces sobre ${sugerencia.asunto}. ¿Quieres que haga seguimiento? Dime qué te interesa y por cuánto tiempo o escribe /mesa descartar ${sugerencia.clave} para omitir esta sugerencia.`;
}

const ayuda =
  "Usa /mesa estado, /mesa reactivo, /mesa delegado, /mesa iniciativa, /mesa descartar <tema> o /mesa olvidar [tema]. Puedes elegir entre " +
  temas.map((t) => t.clave).join(", ") +
  ".";

export function comandoPersonal(e: Perfil, texto: string): string | null {
  const comando = texto.trim().toLowerCase();
  if (!/^\/mesa(?:\s|$)/.test(comando)) return null;
  const a = e.aprendizaje;
  if (comando === "/mesa" || comando === "/mesa estado") {
    const sugerencia = e.modo === "iniciativa" ? resumirAprendizaje(a) : "";
    const descartados = temas
      .filter((t) => a.descartados.includes(t.clave))
      .map((t) => t.clave);
    return [
      `Modo ${e.modo}.`,
      descartados.length
        ? `Omitiré las sugerencias sobre ${descartados.join(", ")}.`
        : "",
      sugerencia,
      ayuda,
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (comando === "/mesa iniciativa") {
    e.modo = "iniciativa";
    return "Modo iniciativa. Aprenderé de tus consultas para sugerir rutinas. Puedes borrar los patrones con /mesa olvidar.";
  }
  if (comando === "/mesa delegado" || comando === "/mesa reactivo") {
    e.modo = comando === "/mesa delegado" ? "delegado" : "reactivo";
    a.evidencia = [];
    const alcance =
      e.modo === "delegado"
        ? "Solo haré los seguimientos que me pidas."
        : "Solo responderé cuando me escribas.";
    return `Modo ${e.modo}. ${alcance} Dejé de aprender de tus consultas y borré los patrones observados.`;
  }
  if (comando === "/mesa olvidar") {
    e.aprendizaje = iniciarAprendizaje();
    return "Borré los patrones de consultas y las preferencias de sugerencias. Los archivos y compromisos siguen intactos.";
  }
  const tema = temas.find(
    ({ clave }) =>
      comando === `/mesa descartar ${clave}` ||
      comando === `/mesa olvidar ${clave}`,
  );
  if (!tema) return ayuda;
  const { clave } = tema;
  a.evidencia = a.evidencia
    .map((e) => ({ ...e, temas: e.temas.filter((t) => t !== clave) }))
    .filter((e) => e.temas.length);
  a.descartados = a.descartados.filter((t) => t !== clave);
  if (comando.startsWith("/mesa descartar ")) {
    a.descartados.push(clave);
    return `Dejaré de sugerir rutinas sobre ${tema.asunto}. Para volver a considerar el tema usa /mesa olvidar ${clave}.`;
  }
  return `Borré el patrón y la preferencia de sugerencias sobre ${tema.asunto}.`;
}
