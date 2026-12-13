// Sondeo de cobertura. Nunca publica ni imprime el cuerpo de una consulta.
import { leerPublicado } from "./publicar";
import { consultarPaginado } from "./socrata";
import {
  type ContratoInstantanea,
  canonicalizarNitJuridico,
} from "./transformar";

const MAX_LLAMADAS = 80;

export function limitarSondeo(
  enviar: (
    ruta: string,
    filtros: Record<string, string | number>,
  ) => Promise<Response>,
) {
  let llamadas = 0;
  return {
    get llamadas() {
      return llamadas;
    },
    async consultar(ruta: string, filtros: Record<string, string | number>) {
      if (llamadas >= MAX_LLAMADAS)
        throw new Error("Límite de llamadas a Croma alcanzado.");
      llamadas++;
      const r = await enviar(ruta, filtros);
      if (!r.ok || r.status === 202) {
        await r.body?.cancel();
        return { estado: r.status };
      }
      const { data } = await r.json();
      return {
        estado: r.status,
        total: typeof data?.total === "number" ? data.total : undefined,
        encontrado: typeof data?.found === "boolean" ? data.found : undefined,
      };
    },
  };
}

if (import.meta.main) {
  const clave = process.env.CROMA_API_KEY;
  if (!clave) throw new Error("Falta la credencial de Croma.");
  const contratos =
    await leerPublicado<ContratoInstantanea[]>("contratos.json");
  const contrato = contratos.find(
    (c) =>
      c.proveedor.tipo === "juridica" &&
      c.url?.includes("noticeUID=") &&
      canonicalizarNitJuridico(c.proveedor.id),
  );
  const nit = canonicalizarNitJuridico(contrato?.proveedor.id)?.base9;
  if (!contrato?.url || !nit || !/^CO1\.PCCNTR\.\d+$/.test(contrato.id))
    throw new Error("Falta contrato con NIT jurídico.");
  const notice_uid = new URL(contrato.url).searchParams.get("noticeUID");
  if (!notice_uid || !/^CO1\.NTC\.\d+$/.test(notice_uid))
    throw new Error("Falta identificador de aviso.");
  const procesos = await consultarPaginado<{ id_del_proceso: string }>({
    datasetId: "p6dx-8zbt",
    select: ["id_del_proceso"],
    where: `urlproceso.url like '%${notice_uid}'`,
    order: "id_del_proceso",
  });
  const proceso = procesos[0]?.id_del_proceso;
  if (!proceso) throw new Error("Falta el enlace al proceso.");
  const cliente = limitarSondeo(async (ruta, filtros) =>
    fetch(`https://api.croma.run/co/${ruta}/v1`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(35000),
      headers: {
        Authorization: `Bearer ${clave}`,
        "Content-Type": "application/json",
        Prefer: "wait=20",
      },
      body: JSON.stringify(filtros),
    }),
  );
  const empresa = { document_number: nit };
  const juridica = { ...empresa, document_type: "NIT" };
  const consultas: [string, Record<string, string | number>][] = [
    ["rues/entity-by-nit", empresa],
    ["procuraduria/disciplinary-records", juridica],
    ["contraloria/fiscal-records", juridica],
    ["contaduria/state-delinquent-debtors", juridica],
    ["supersociedades/company", empresa],
    ["supersociedades/financial-statements", empresa],
    ["supersociedades/filing-statements", empresa],
    [
      "supersociedades/insolvency-processes-search",
      { ...empresa, per_page: 1 },
    ],
    ["supersociedades/supervised-entities-search", { ...empresa, per_page: 1 }],
    ["dian-trade/profile", empresa],
    ["secop/suppliers-search", { document: nit, per_page: 1 }],
    ["secop/profile", { document: nit }],
    ["secop/sanctions-search", { provider_document: nit, per_page: 1 }],
    ["secop/contract", { contract_id: contrato.id }],
    ["secop/contract-record", { record_id: `secop_ii:${contrato.id}` }],
    [
      "secop/modifications-search",
      { contract_id: `secop_ii:${contrato.id}`, per_page: 1 },
    ],
    ["secop/process", { notice_uid }],
    ["secop/process-record", { record_id: `secop_ii:${proceso}` }],
    [
      "secop/processes-search",
      { entity_nit: contrato.entidad.nit, platform: "secop_ii", per_page: 1 },
    ],
    ["secop/awards-search", { process_id: proceso, per_page: 1 }],
    ["secop/bidders-search", { process_id: proceso, per_page: 1 }],
  ];
  try {
    for (const [ruta, filtros] of consultas) {
      try {
        console.log(
          ruta,
          JSON.stringify(await cliente.consultar(ruta, filtros)),
        );
      } catch {
        if (cliente.llamadas >= MAX_LLAMADAS) break;
        console.log(ruta, "Sin respuesta válida");
      }
    }
  } finally {
    console.log("Llamadas a Croma", cliente.llamadas);
  }
}
