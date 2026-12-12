import { corte, filas, fuente, publicar } from "./fuentes";
import { extraerUrlProceso } from "./transformar";

interface Proceso {
  id_del_portafolio: string;
  id_del_proceso: string;
  id_contrato?: string;
  urlproceso?: string | { url: string };
  proveedores_invitados?: string;
  modalidad_de_contratacion: string;
}

function aviso(url: string | null) {
  return url?.match(/CO1\.NTC\.\d+/)?.[0];
}

export function enlazar(
  contratos: { id: string; url: string | null }[],
  puente: { id_contrato: string; proceso_de_compra: string }[],
  candidatos: Proceso[],
) {
  const portafolios = new Map(
    puente.map((p) => [p.id_contrato, p.proceso_de_compra]),
  );
  if (portafolios.size !== puente.length || puente.length !== contratos.length)
    throw new Error("Puente de portafolios incompleto o duplicado.");
  const grupos = Object.groupBy(candidatos, (p) => p.id_del_portafolio);
  const procesos = new Map<
    string,
    { proceso: Proceso; contratos: string[]; unico: boolean }
  >();
  for (const { id, url } of contratos) {
    const lista = grupos[portafolios.get(id) ?? ""] ?? [];
    const exacto = lista.filter((p) => p.id_contrato === id);
    const uid = aviso(url);
    const avisos = lista.filter(
      (p) => uid && aviso(extraerUrlProceso(p.urlproceso)) === uid,
    );
    const proceso =
      exacto.length === 1
        ? exacto[0]
        : avisos.length === 1
          ? avisos[0]
          : lista.length === 1
            ? lista[0]
            : null;
    if (!proceso?.id_del_proceso) throw new Error("Proceso ausente o ambiguo.");
    const grupo = procesos.get(proceso.id_del_proceso) ?? {
      proceso,
      contratos: [],
      unico: lista.length === 1,
    };
    if (grupo.proceso !== proceso) throw new Error("Proceso duplicado.");
    grupo.contratos.push(id);
    procesos.set(proceso.id_del_proceso, grupo);
  }
  return procesos;
}

interface Oferta {
  id_del_proceso_de_compra: string;
  identificador_de_la_oferta: string;
}
export function competencia(
  enlaces: ReturnType<typeof enlazar>,
  ofertas: Oferta[],
  proponentes: { id_procedimiento: string }[],
  corteDatos: string,
) {
  const porPortafolio = Object.groupBy(
    ofertas,
    (o) => o.id_del_proceso_de_compra,
  );
  const porProceso = Object.groupBy(proponentes, (p) => p.id_procedimiento);
  const procesos = [...enlaces.keys()].sort().map((id) => {
    const grupo = enlaces.get(id);
    if (!grupo) throw new Error("Falta proceso.");
    const { proceso, contratos, unico } = grupo;
    const portafolio = proceso.id_del_portafolio;
    const invitaciones = proceso.proveedores_invitados;
    const ids = new Set(
      (porPortafolio[portafolio] ?? []).map(
        (o) => o.identificador_de_la_oferta,
      ),
    );
    if ([...ids].some((i) => !i)) throw new Error("Oferta sin identificador.");
    if (invitaciones != null && !/^\d+$/.test(invitaciones))
      throw new Error("Conteo de invitaciones inválido.");
    return {
      id,
      portafolio,
      contratos: contratos.toSorted(),
      modalidad: proceso.modalidad_de_contratacion,
      proveedoresInvitados: invitaciones == null ? null : Number(invitaciones),
      ofertasPortafolio: ids.size,
      ofertasRecibidas: unico ? ids.size : null,
      registrosProponentes: porProceso[id]?.length ?? 0,
    };
  });
  return {
    fuente: fuente(corteDatos, {
      "jbjy-vk9h": "Contratos electrónicos",
      "p6dx-8zbt": "Procesos de contratación",
      "wi7w-2nvm": "Ofertas por proceso 2025 y 2026",
      "hgi6-6wh3": "Proponentes por proceso",
    }),
    limites: [
      "Dentro del portafolio se enlaza por contrato, luego por aviso y finalmente por proceso único. Varios contratos pueden compartir proceso.",
      "Se cuentan identificadores de oferta distintos por portafolio. Si hay varios procesos candidatos, ofertasRecibidas queda nulo porque la fuente no permite repartirlas.",
      "Los registros de proponentes y las invitaciones son medidas distintas de las ofertas. Cero registros no prueba ausencia de competencia.",
    ],
    procesos,
  };
}

if (import.meta.main) {
  const { ids, contratos, corteDatos } = await corte();
  const puente = await filas<{
    id_contrato: string;
    proceso_de_compra: string;
  }>("jbjy-vk9h", "id_contrato", ids, ["proceso_de_compra"]);
  const portafolios = puente.map((p) => p.proceso_de_compra);
  const [candidatos, ofertas] = await Promise.all([
    filas<Proceso>("p6dx-8zbt", "id_del_portafolio", portafolios, [
      "id_del_proceso",
      "id_contrato",
      "urlproceso",
      "proveedores_invitados",
      "modalidad_de_contratacion",
    ]),
    filas<Oferta>("wi7w-2nvm", "id_del_proceso_de_compra", portafolios, [
      "identificador_de_la_oferta",
    ]),
  ]);
  const enlaces = enlazar(contratos, puente, candidatos);
  const proponentes = await filas<{ id_procedimiento: string }>(
    "hgi6-6wh3",
    "id_procedimiento",
    [...enlaces.keys()],
    [],
  );
  const datos = competencia(enlaces, ofertas, proponentes, corteDatos);
  await publicar("competencia", datos);
  console.log({
    procesos: enlaces.size,
    filasOfertas: ofertas.length,
    ofertas: new Set(ofertas.map((o) => o.identificador_de_la_oferta)).size,
    proponentes: proponentes.length,
  });
}
