import { randomUUID } from "node:crypto";
import { z } from "zod";
import { validarEntradaMemoria } from "./memoria-privacidad";
import type { AlertaMaterial } from "./proactivo";
import { temaDeAlerta } from "./relevancia";

const HORIZONTE_MS = 90 * 24 * 60 * 60_000;
const MAX_COMPROMISOS = 12;
const fecha = z.iso.datetime({ offset: true });
const temas = z.enum(["cupo", "compra", "factura", "entrega", "pago"]);
const disparadores = z.enum(["fecha", "evento", "ambos"]);

// Un objeto raíz para proveedores que no admiten oneOf en herramientas.
export const entradaCompromisos = z.strictObject({
  accion: z.enum(["crear", "listar", "aplazar", "cancelar"]),
  id: z.uuid().optional(),
  tema: temas.optional(),
  motivo: z
    .string()
    .trim()
    .min(4)
    .max(160)
    .refine((t) => validarEntradaMemoria(t).ok)
    .optional(),
  contrato: z
    .string()
    .trim()
    .regex(/^(?=.*[a-zA-Z])(?=.*\d)[a-zA-Z0-9._-]{4,23}$/)
    .refine((t) =>
      validarEntradaMemoria(t).motivos.every((m) => m === "CIFRA_SIN_RESPALDO"),
    )
    .optional(),
  disparador: disparadores.optional(),
  desde: fecha.optional(),
  vence: fecha.optional(),
  revisiones: z.int().min(1).max(30).optional(),
  cadaMinutos: z
    .int()
    .min(60)
    .max(90 * 24 * 60)
    .optional(),
});

type Entrada = z.infer<typeof entradaCompromisos>;
const compromisoGuardado = z
  .strictObject({
    id: z.uuid(),
    tema: temas,
    motivo: entradaCompromisos.shape.motivo.unwrap(),
    contrato: entradaCompromisos.shape.contrato,
    disparador: disparadores,
    inicio: fecha,
    desde: fecha,
    vence: fecha,
    cadaMinutos: entradaCompromisos.shape.cadaMinutos,
    restantes: z.int().min(0).max(30),
    ultima: z
      .strictObject({ en: fecha, coincidencias: z.int().nonnegative() })
      .optional(),
  })
  .refine((c) => {
    const inicio = Date.parse(c.inicio),
      vence = Date.parse(c.vence);
    return (
      inicio < vence &&
      vence - inicio <= HORIZONTE_MS &&
      Date.parse(c.desde) >= inicio &&
      (c.disparador === "evento"
        ? !c.cadaMinutos
        : c.restantes <= 1 || !!c.cadaMinutos)
    );
  });
export const agendaGuardada = z
  .array(compromisoGuardado)
  .max(MAX_COMPROMISOS)
  .refine((lista) => new Set(lista.map((c) => c.id)).size === lista.length);
export type Compromiso = z.infer<typeof compromisoGuardado>;

type Agenda = {
  modo: "reactivo" | "delegado" | "iniciativa";
  compromisos: Compromiso[];
};

function activo(c: Compromiso, ahora: number) {
  return c.restantes > 0 && ahora < Date.parse(c.vence);
}

function error(mensaje: string) {
  return { ok: false as const, mensaje };
}

export function operarCompromisos(e: Agenda, entrada: Entrada, ahora: number) {
  const validacion = entradaCompromisos.safeParse(entrada);
  if (!validacion.success)
    return error(
      "Revisa los campos. Usa fechas con zona horaria y un motivo sin cifras ni datos sensibles.",
    );
  const {
    accion,
    id,
    motivo,
    tema,
    disparador,
    desde,
    vence,
    contrato,
    cadaMinutos,
    revisiones = 1,
  } = validacion.data;
  const lista = e.compromisos;
  if (accion === "listar")
    return {
      ok: true as const,
      modo: e.modo,
      compromisos: lista.map((c) => ({
        ...c,
        activo: e.modo !== "reactivo" && activo(c, ahora),
      })),
    };
  if (accion !== "crear") {
    const i = lista.findIndex((c) => c.id === id);
    if (i < 0) return error("No encontré ese compromiso.");
    if (accion === "cancelar") {
      lista.splice(i, 1);
      return { ok: true as const, cancelado: id };
    }
    const c = lista[i];
    if (
      e.modo === "reactivo" ||
      !activo(c, ahora) ||
      !desde ||
      Date.parse(desde) <= Math.max(ahora, Date.parse(c.desde)) ||
      Date.parse(desde) >= Date.parse(c.vence)
    ) {
      return error(
        "Solo puedes aplazar un compromiso activo a una fecha posterior y anterior a su vencimiento.",
      );
    }
    c.desde = desde;
    c.inicio = desde;
    return { ok: true as const, compromiso: c };
  }
  if (e.modo === "reactivo")
    return error("El modo reactivo no permite iniciar seguimientos.");
  if (!motivo || !tema || !disparador || !vence || id)
    return error("Indica motivo, tema, disparador y vencimiento al crear.");
  const inicio = new Date(ahora).toISOString();
  const primera = desde ?? inicio;
  if (
    Date.parse(vence) > ahora + HORIZONTE_MS ||
    Date.parse(vence) <= Date.parse(primera) ||
    Date.parse(primera) < ahora ||
    (disparador !== "evento" && !desde)
  ) {
    return error(
      "Indica una primera revisión futura y un vencimiento posterior dentro de los próximos noventa días.",
    );
  }
  if (Boolean(cadaMinutos) !== (disparador !== "evento" && revisiones > 1))
    return error(
      "Usa cadaMinutos solo para revisiones con fecha que se repiten.",
    );
  const existente = lista.find(
    (c) =>
      activo(c, ahora) &&
      c.tema === tema &&
      c.contrato === contrato &&
      c.disparador === disparador &&
      c.motivo === motivo,
  );
  if (existente) {
    if (
      existente.cadaMinutos !== cadaMinutos ||
      existente.restantes !== revisiones ||
      Date.parse(existente.vence) !== Date.parse(vence) ||
      (desde && Date.parse(existente.desde) !== Date.parse(desde))
    )
      return error(
        "Ya hay un seguimiento activo con otro plazo o frecuencia. Consúltalo antes de modificarlo.",
      );
    return { ok: true as const, compromiso: existente, existente: true };
  }
  if (lista.length >= MAX_COMPROMISOS) {
    const terminado = lista.findIndex((c) => !activo(c, ahora));
    if (terminado < 0)
      return error("Cancela un seguimiento antes de agregar otro.");
    lista.splice(terminado, 1);
  }
  const compromiso: Compromiso = {
    id: randomUUID(),
    motivo,
    tema,
    contrato,
    disparador,
    inicio: disparador === "evento" ? primera : inicio,
    desde: primera,
    vence,
    cadaMinutos,
    restantes: revisiones,
  };
  lista.push(compromiso);
  return { ok: true as const, compromiso };
}

/** Consume exclusivamente materiales autorizados por rol e intereses. El llamador
 * persiste el avance antes de ejecutar trabajos o intentar entregas externas. */
export function revisarCompromisos(
  compromisos: Compromiso[],
  materiales: readonly AlertaMaterial[],
  ahora: number,
  alRevisar?: (c: Compromiso, coincidencias: AlertaMaterial[]) => void,
): AlertaMaterial[] {
  const seleccion = new Map<string, AlertaMaterial>();
  for (const c of compromisos) {
    if (!activo(c, ahora) || ahora < Date.parse(c.inicio)) continue;
    const fechaObjetivo = Date.parse(c.desde);
    const porFecha = c.disparador !== "evento" && ahora >= fechaObjetivo;
    if (!porFecha && c.disparador === "fecha") continue;
    const corte = Math.max(
      Date.parse(c.inicio),
      c.ultima ? Date.parse(c.ultima.en) : 0,
    );
    const coincidencias = materiales.filter(
      ({ alerta, referenciaContrato }) => {
        if (
          alerta.estado === "resuelta" ||
          temaDeAlerta(alerta.codigo) !== c.tema ||
          (c.contrato && c.contrato !== referenciaContrato)
        )
          return false;
        const creada = Date.parse(alerta.creadoEn);
        return creada > corte && creada <= ahora;
      },
    );
    if (!porFecha && !coincidencias.length) continue;
    c.ultima = {
      en: new Date(ahora).toISOString(),
      coincidencias: coincidencias.length,
    };
    c.restantes--;
    if (c.restantes > 0 && c.cadaMinutos && porFecha) {
      // Mantener la hora elegida sin reproducir todos los intervalos perdidos.
      const intervalo = c.cadaMinutos * 60_000;
      const proxima =
        fechaObjetivo +
        (Math.floor((ahora - fechaObjetivo) / intervalo) + 1) * intervalo;
      c.desde = new Date(proxima).toISOString();
      if (proxima >= Date.parse(c.vence) && c.disparador === "fecha")
        c.restantes = 0;
    }
    for (const m of coincidencias) seleccion.set(m.alerta.id, m);
    alRevisar?.(c, coincidencias);
  }
  return [...seleccion.values()];
}
