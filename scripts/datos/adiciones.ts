import { corte, dinero, filas, fuente, publicar } from "./fuentes";

type Plazo = { id_contrato: string; dias_adicionados?: string };
type Evento = {
  id_contrato: string;
  identificador: string;
  tipo: string;
  fecharegistro: string;
};
type Modificacion = {
  id_contrato: string;
  identificador_modificacion: string;
  estado_modificacion: string;
  valor_modificacion?: string;
  dias_extendidos?: string;
  fecha_de_aprobacion?: string;
};
function dias(texto?: string) {
  if (!texto) return null;
  if (!/^\d+(\.0+)?$/.test(texto) || !Number.isSafeInteger(Number(texto)))
    throw new Error("Plazo no entero");
  return Number(texto);
}

export function adiciones(
  ids: string[],
  plazos: Plazo[],
  eventos: Evento[],
  versiones: Modificacion[],
  corteDatos: string,
) {
  const porContrato = new Map(
    plazos.map((p) => [p.id_contrato, dias(p.dias_adicionados)]),
  );
  if (
    porContrato.size !== ids.length ||
    plazos.length !== ids.length ||
    ids.some((id) => !porContrato.has(id))
  )
    throw new Error("Plazos incompletos o repetidos.");
  const mods = new Map(versiones.map((v) => [v.identificador_modificacion, v]));
  const eventosPorId = new Map(
    eventos.map((e) => [e.identificador, e.id_contrato]),
  );
  if (
    mods.size !== versiones.length ||
    eventosPorId.size !== eventos.length ||
    versiones.some(
      (v) => eventosPorId.get(v.identificador_modificacion) !== v.id_contrato,
    )
  )
    throw new Error("Modificación repetida o sin evento del mismo contrato.");
  const grupos = Object.groupBy(eventos, (e) => e.id_contrato);
  const contratos = [...ids].sort().map((id) => {
    const cambios = (grupos[id] ?? [])
      .sort(
        (a, b) =>
          a.fecharegistro.localeCompare(b.fecharegistro) ||
          a.identificador.localeCompare(b.identificador),
      )
      .map((e) => {
        const v = mods.get(e.identificador);
        return {
          id: e.identificador,
          tipo: e.tipo,
          registradoEn: e.fecharegistro,
          version: v
            ? {
                estado: v.estado_modificacion,
                aprobadaEn: v.fecha_de_aprobacion ?? null,
                valorModificacionCop: dinero(v.valor_modificacion),
                diasExtendidos: dias(v.dias_extendidos),
              }
            : null,
        };
      });
    return {
      id,
      diasAdicionados: porContrato.get(id),
      adicionesEnValor: cambios.filter((e) => e.tipo === "Adicion en el valor")
        .length,
      valorAdicionadoCop: null,
      cambios,
    };
  });
  return {
    fuente: fuente(corteDatos, {
      "jbjy-vk9h": "Contratos electrónicos",
      "cb9c-h8sn": "Adiciones",
      "u8cx-r425": "Modificaciones a contratos",
    }),
    limites: [
      "Los días adicionados provienen del contrato. Los días de versiones sucesivas no se suman.",
      "Adiciones en valor cuenta eventos registrados, incluidos trámites que pueden no haberse aprobado.",
      "valorModificacionCop reproduce el valor de la versión en pesos enteros. A menudo coincide con el valor total del contrato. Nunca se suma al valor contratado. El incremento neto se desconoce y valorAdicionadoCop queda nulo.",
      "Una versión nula indica que la tabla de modificaciones no aporta detalle para ese evento.",
    ],
    contratos,
  };
}

if (import.meta.main) {
  const { ids, corteDatos } = await corte();
  const [plazos, eventos, versiones] = await Promise.all([
    filas<Plazo>("jbjy-vk9h", "id_contrato", ids, ["dias_adicionados"]),
    filas<Evento>("cb9c-h8sn", "id_contrato", ids, [
      "identificador",
      "tipo",
      "fecharegistro",
    ]),
    filas<Modificacion>("u8cx-r425", "id_contrato", ids, [
      "identificador_modificacion",
      "estado_modificacion",
      "valor_modificacion",
      "dias_extendidos",
      "fecha_de_aprobacion",
    ]),
  ]);
  const datos = adiciones(ids, plazos, eventos, versiones, corteDatos);
  await publicar("adiciones", datos);
  console.log({
    contratos: ids.length,
    eventos: eventos.length,
    versiones: versiones.length,
  });
}
