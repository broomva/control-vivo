import {
  type ContratoCrudo,
  canonicalizarNitJuridico,
  FECHA_SISMO,
} from "./transformar";

export const URL_CROMA = "https://api.croma.run/co/secop/contracts-search/v1";
type Plataforma = "secop_i" | "secop_ii";
type Consulta = {
  platform: Plataforma;
  query: "sismo" | "terremoto";
  from_date: string;
  to_date: string;
  page: number;
  per_page: 100;
  sort: "oldest";
};
type Enviar = (filtros: Consulta) => Promise<string>;
type Fila = Record<string, unknown>;

function texto(v: unknown) {
  return typeof v === "string" ? v.trim() : "";
}

// El contrato monetario de Croma es un número JSON. Se recupera su literal
// antes de operar para no redondear a través de un number de JavaScript.
function pagina(crudo: string) {
  try {
    return JSON.parse(
      crudo,
      (k: string, v: unknown, ctx?: { source?: string }) => {
        if (
          typeof v === "number" &&
          ["value", "invoiced_value", "paid_value"].includes(k)
        ) {
          if (!ctx?.source) throw new Error();
          return ctx.source;
        }
        return v;
      },
    ).data as {
      total: number;
      total_pages: number;
      total_is_exact: boolean;
      count: number;
      results: Fila[];
    };
  } catch {
    throw new Error(
      "Respuesta de Croma inválida. Se requiere JSON con acceso al literal decimal.",
    );
  }
}

function monto(v: unknown) {
  if (typeof v !== "string" || !/^\d+(?:\.\d+)?$/.test(v))
    throw new Error("Valor SECOP I inválido.");
  return v;
}

export function proyectarSecopI(r: Fila): ContratoCrudo {
  const id = texto(r.id);
  const entidad = texto(r.entity);
  const url = texto(r.url);
  if (
    !/^secop_i:\d+(?:-\d+)+$/.test(id) ||
    !entidad ||
    !/^https?:\/\/www\.contratos\.gov\.co\/consultas\/detalleProceso\.do\?numConstancia=[\d-]+$/.test(
      url,
    )
  )
    throw new Error("Contrato SECOP I sin identidad o enlace verificable.");
  // No acceder a nombre, documento ni objeto de persona natural. El objeto
  // libre se omite también para jurídicas porque puede mencionar a terceros.
  const juridica =
    r.provider_document_type === "Nit de Persona Jurídica" ||
    r.provider_document_type === "NIT";
  const nit = juridica
    ? canonicalizarNitJuridico(texto(r.provider_document).replace(/[.\s]/g, ""))
    : null;
  return {
    plataforma: "secop_i",
    id_contrato: id,
    urlproceso: url,
    fecha_de_firma: texto(r.sign_date),
    nombre_entidad: entidad,
    nit_entidad: texto(r.entity_nit),
    departamento: texto(r.entity_department),
    ciudad: texto(r.entity_city),
    tipodocproveedor: nit ? "NIT" : "Anonimizado",
    documento_proveedor: nit?.base9 ?? null,
    proveedor_adjudicado: nit ? texto(r.provider) : null,
    modalidad_de_contratacion: texto(r.modality),
    tipo_de_contrato: texto(r.contract_type),
    valor_del_contrato: monto(r.value),
    valor_facturado: r.invoiced_value == null ? null : monto(r.invoiced_value),
    valor_pagado: r.paid_value == null ? null : monto(r.paid_value),
  };
}

const dia = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DIA = 86400000;

export async function buscarContratos(enviar: Enviar, hasta: string) {
  let llamadas = 0;
  const primera = new Map<string, ContratoCrudo>();
  const segunda = new Set<string>();
  const conteos = {
    secop_i: { sismo: 0, terremoto: 0 },
    secop_ii: { sismo: 0, terremoto: 0 },
  };
  async function ventana(
    platform: Plataforma,
    query: Consulta["query"],
    desde: string,
    fin: string,
  ): Promise<number> {
    const vistos = new Set<string>();
    let total: number | undefined;
    for (let page = 1; ; page++) {
      if (llamadas >= 80)
        throw new Error("Límite de 80 llamadas a Croma alcanzado.");
      llamadas++;
      const datos = pagina(
        await enviar({
          platform,
          query,
          from_date: desde,
          to_date: fin,
          page,
          per_page: 100,
          sort: "oldest",
        }),
      );
      if (datos?.total_is_exact === false && page === 1) {
        if (desde >= fin) throw new Error("Croma truncó un solo día.");
        const medio =
          Math.floor((Date.parse(desde) + Date.parse(fin)) / (2 * DIA)) * DIA;
        return (
          (await ventana(platform, query, desde, dia(medio))) +
          (await ventana(platform, query, dia(medio + DIA), fin))
        );
      }
      total ??= datos?.total;
      if (
        datos?.total_is_exact !== true ||
        !Number.isSafeInteger(total) ||
        total < 0 ||
        total !== datos.total ||
        !Array.isArray(datos.results) ||
        datos.count !== datos.results.length ||
        datos.count !== Math.min(100, total - vistos.size) ||
        Math.max(1, datos.total_pages) !== Math.max(1, Math.ceil(total / 100))
      )
        throw new Error("Paginación incompleta o cambiante en Croma.");
      for (const r of datos.results) {
        const fecha = texto(r.sign_date);
        const id = texto(r.id);
        if (
          r.platform !== platform ||
          !/^\d{4}-\d{2}-\d{2}$/.test(fecha) ||
          fecha < desde ||
          fecha > fin ||
          vistos.has(id)
        )
          throw new Error(
            "Croma devolvió una fila duplicada o fuera del filtro.",
          );
        vistos.add(id);
        if (platform === "secop_ii") {
          if (!/^secop_ii:CO1\.PCCNTR\.\d+$/.test(id))
            throw new Error("ID de SECOP II inválido.");
          segunda.add(id.slice("secop_ii:".length));
        } else {
          const fila = proyectarSecopI(r);
          const anterior = primera.get(id);
          if (anterior && JSON.stringify(anterior) !== JSON.stringify(fila))
            throw new Error("Versiones distintas del mismo contrato SECOP I.");
          primera.set(id, fila);
        }
      }
      if (vistos.size === total) return total;
    }
  }
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta) || hasta < FECHA_SISMO)
      throw new Error("Fecha de corte inválida.");
    for (const plataforma of ["secop_i", "secop_ii"] as const) {
      for (const palabra of ["sismo", "terremoto"] as const) {
        conteos[plataforma][palabra] = await ventana(
          plataforma,
          palabra,
          FECHA_SISMO,
          hasta,
        );
      }
    }
    return { contratos: [...primera.values()], segunda, conteos, llamadas };
  } catch (error) {
    throw new Error(
      `Croma, ${llamadas} llamadas. ${error instanceof Error ? error.message : "Consulta fallida."}`,
    );
  }
}

export async function consultarCroma(hasta: string) {
  const clave = process.env.CROMA_API_KEY;
  if (!clave) throw new Error("Falta la credencial de Croma.");
  const datos = await buscarContratos(async (filtros) => {
    const r = await fetch(URL_CROMA, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(35000),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${clave}`,
      },
      body: JSON.stringify(filtros),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status} en contracts-search.`);
    return r.text();
  }, hasta);
  console.log("Croma", datos.conteos, {
    llamadas: datos.llamadas,
    secopI: datos.contratos.length,
    secopII: datos.segunda.size,
  });
  return datos;
}
