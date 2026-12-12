import { corte, dinero, filas, fuente, publicar } from "./fuentes";

type Vinculo = {
  id_contracto: string;
  codigo_bpin: string;
  validacion_bpin: string;
};
type Proyecto = {
  bpin: string;
  estadoproyecto: string;
  sector: string;
  tipoproyecto: string;
  valortotalproyecto: string;
};
type Ejecucion = {
  bpin: string;
  vigencia: string;
  valorvigente: string;
  valorcomprometido: string;
  valorobligado: string;
  valorpagado: string;
};

export function inversion(
  ids: string[],
  vinculos: Vinculo[],
  proyectos: Proyecto[],
  ejecuciones: Ejecucion[],
  corteDatos: string,
) {
  const permitidos = new Set(ids);
  const porCodigo = Object.groupBy(vinculos, (v) => v.codigo_bpin);
  const fichas = new Map(proyectos.map((p) => [p.bpin, p]));
  const finanzas = Object.groupBy(ejecuciones, (e) => e.bpin);
  if (
    vinculos.some(
      (v) =>
        !permitidos.has(v.id_contracto) ||
        v.validacion_bpin !== "Validado" ||
        !/^\d+$/.test(v.codigo_bpin),
    ) ||
    fichas.size !== proyectos.length ||
    proyectos.some((p) => !porCodigo[p.bpin]) ||
    ejecuciones.some((e) => !fichas.has(e.bpin))
  )
    throw new Error("Cruce BPIN inválido.");
  return {
    fuente: fuente(corteDatos, {
      "d9na-abhe": "BPIN por proceso",
      "cf9k-55fw": "DNP · Proyectos de inversión",
      "v4ap-cvae": "DNP · Ejecución financiera",
    }),
    limites: [
      "Los valores del DNP corresponden al proyecto completo y pueden incluir otros contratos y vigencias. No miden el gasto por el sismo.",
      "Un contrato puede estar asociado a varios proyectos. Cada ficha se publica una sola vez y conserva las filas financieras por vigencia sin sumarlas.",
      "Un código BPIN validado no acredita financiación por regalías.",
    ],
    proyectos: Object.keys(porCodigo)
      .sort()
      .map((bpin) => {
        const p = fichas.get(bpin);
        if (!p) throw new Error("Falta ficha DNP.");
        const contratos = [
          ...new Set(porCodigo[bpin]?.map((v) => v.id_contracto)),
        ].sort();
        const ejecucion = (finanzas[bpin] ?? [])
          .map((e) => ({
            vigencia: e.vigencia,
            vigenteCop: dinero(e.valorvigente),
            comprometidoCop: dinero(e.valorcomprometido),
            obligadoCop: dinero(e.valorobligado),
            pagadoCop: dinero(e.valorpagado),
          }))
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        return {
          bpin,
          contratos,
          estado: p.estadoproyecto,
          sector: p.sector,
          tipo: p.tipoproyecto,
          valorProyectoCop: dinero(p.valortotalproyecto),
          ejecucion,
        };
      }),
  };
}

if (import.meta.main) {
  const { ids, corteDatos } = await corte();
  const vinculos = await filas<Vinculo>("d9na-abhe", "id_contracto", ids, [
    "codigo_bpin",
    "validacion_bpin",
  ]);
  const codigos = vinculos.map((v) => v.codigo_bpin);
  const [proyectos, ejecuciones] = await Promise.all([
    filas<Proyecto>("cf9k-55fw", "bpin", codigos, [
      "estadoproyecto",
      "sector",
      "tipoproyecto",
      "valortotalproyecto",
    ]),
    filas<Ejecucion>("v4ap-cvae", "bpin", codigos, [
      "vigencia",
      "valorvigente",
      "valorcomprometido",
      "valorobligado",
      "valorpagado",
    ]),
  ]);
  const datos = inversion(ids, vinculos, proyectos, ejecuciones, corteDatos);
  await publicar("inversion", datos);
  console.log({
    vinculos: vinculos.length,
    proyectos: proyectos.length,
    ejecuciones: ejecuciones.length,
  });
}
