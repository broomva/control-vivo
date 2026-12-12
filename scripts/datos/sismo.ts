import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { DIVIPOLA } from "@control-vivo/ontology";
import { consultarCroma, URL_CROMA } from "./croma-sismo";
import {
  consultarConteo,
  consultarPaginado,
  consultarPorLista,
  obtenerMetadatosVista,
} from "./socrata";
import {
  type ContratoCrudo,
  canonicalizarNitJuridico,
  construirInstantanea,
  FILTRO_CORE,
  type FuenteMeta,
  type ProveedorSecopCrudo,
  pesosDesdeDecimal,
  type RegistroRuesCrudo,
  type SancionCruda,
  serializarDeterminista,
  variantesNitParaConsulta,
} from "./transformar";

const SALIDA_DIR = join(process.cwd(), "public", "datos", "sismo");

// Selección explícita de columnas: nunca se consultan cuentas bancarias,
// representantes legales, ordenadores, supervisores, teléfonos, correos ni direcciones.
const COLUMNAS_CONTRATOS = [
  "id_contrato",
  "urlproceso",
  "fecha_de_firma",
  "nombre_entidad",
  "nit_entidad",
  "orden",
  "departamento",
  "ciudad",
  "tipodocproveedor",
  "documento_proveedor",
  "proveedor_adjudicado",
  "codigo_proveedor",
  "modalidad_de_contratacion",
  "justificacion_modalidad_de",
  "tipo_de_contrato",
  "codigo_de_categoria_principal",
  "objeto_del_contrato",
  "valor_del_contrato",
  "valor_facturado",
  "valor_pagado",
  "presupuesto_general_de_la_nacion_pgn",
  "sistema_general_de_participaciones",
  "sistema_general_de_regal_as",
  "recursos_propios_alcald_as_gobernaciones_y_resguardos_ind_genas_",
  "recursos_de_credito",
  "recursos_propios",
] as const;

const COLUMNAS_SECOP_PROVEEDORES = [
  "codigo",
  "nit",
  "fecha_creacion",
  "codigo_categoria_principal",
  "descripcion_categoria_principal",
  "esta_activa",
] as const;

const COLUMNAS_RUES = [
  "codigo_camara",
  "matricula",
  "numero_identificacion",
  "nit",
  "digito_verificacion",
  "fecha_matricula",
  "cod_ciiu_act_econ_pri",
  "estado_matricula",
  "ultimo_ano_renovado",
  "organizacion_juridica",
] as const;

const COLUMNAS_RUBROS = [
  "id_contrato",
  "codigo",
  "nombre",
  "valor_actual",
] as const;
const COLUMNAS_ADICIONES = [
  "identificador",
  "id_contrato",
  "tipo",
  "fecharegistro",
] as const;
const COLUMNAS_SANCIONES = [
  "documento_contratista",
  "nombre_entidad",
  "numero_de_resolucion",
  "valor_sancion",
  "fecha_de_firmeza",
] as const;

async function main() {
  console.log("Consultando metadatos de fuentes públicas en datos.gov.co…");
  const [
    metaContratos,
    metaSecopProv,
    metaRues,
    metaRubros,
    metaAdiciones,
    metaSanciones,
    metaDivipola,
    metaMintic,
  ] = await Promise.all([
    obtenerMetadatosVista("jbjy-vk9h"),
    obtenerMetadatosVista("qmzu-gj57"),
    obtenerMetadatosVista("c82u-588k"),
    obtenerMetadatosVista("cwhv-7fnp"),
    obtenerMetadatosVista("cb9c-h8sn"),
    obtenerMetadatosVista("4n4q-k399"),
    obtenerMetadatosVista("gdxc-w37w"),
    obtenerMetadatosVista("v3tn-7h59"),
  ]);

  console.log(
    "Descargando y verificando contratos del conjunto central (jbjy-vk9h)…",
  );
  const secopII = await consultarPaginado<ContratoCrudo>({
    datasetId: "jbjy-vk9h",
    select: COLUMNAS_CONTRATOS,
    where: FILTRO_CORE,
    order: "id_contrato",
    verificarConteo: true,
    claveUnica: "id_contrato",
  });

  const idsContrato = secopII.map((c) => String(c.id_contrato).trim());

  const extraidoEn = metaContratos.actualizadoEn ?? new Date().toISOString();
  const corteDatos = extraidoEn.slice(0, 10);
  const croma = await consultarCroma(corteDatos);
  const comunes = idsContrato.filter((id) => croma.segunda.has(id)).length;
  const comparacionCroma = {
    consultas: croma.conteos,
    secopI: croma.contratos.length,
    secopII: croma.segunda.size,
    total: croma.contratos.length + croma.segunda.size,
    secopIIEnComun: comunes,
    secopIISoloCroma: croma.segunda.size - comunes,
    secopIISoloSocrata: secopII.length - comunes,
  };
  const combinados = [...secopII, ...croma.contratos];
  if (new Set(combinados.map((c) => c.id_contrato)).size !== combinados.length)
    throw new Error("Colisión de identificadores de contratos.");
  // Solo enriquecemos NIT societarios válidos (dígito de verificación verificado).
  const nitsJuridicos = [
    ...new Set(
      combinados
        .filter((c) => String(c.tipodocproveedor ?? "").trim() === "NIT")
        .map((c) => String(c.documento_proveedor ?? "").trim())
        .filter((doc) => canonicalizarNitJuridico(doc) !== null),
    ),
  ].sort();

  const codigosProveedor = [
    ...new Set(
      secopII
        .filter((c) => {
          if (String(c.tipodocproveedor ?? "").trim() !== "NIT") return false;
          return (
            canonicalizarNitJuridico(String(c.documento_proveedor ?? "")) !==
            null
          );
        })
        .map((c) => String(c.codigo_proveedor ?? "").trim())
        .filter(Boolean),
    ),
  ].sort();

  const variantesNit = [
    ...new Set(nitsJuridicos.flatMap(variantesNitParaConsulta)),
  ].sort();

  console.log(
    `Enriqueciendo ${nitsJuridicos.length} NIT societarios y ${combinados.length} contratos de ambas plataformas…`,
  );

  const [
    secopPorNit,
    secopPorCodigo,
    registrosRues,
    rubros,
    adiciones,
    sanciones,
    minticFilas,
  ] = await Promise.all([
    consultarPorLista<ProveedorSecopCrudo>(
      "qmzu-gj57",
      "nit",
      variantesNit,
      COLUMNAS_SECOP_PROVEEDORES,
      "codigo",
    ),
    consultarPorLista<ProveedorSecopCrudo>(
      "qmzu-gj57",
      "codigo",
      codigosProveedor,
      COLUMNAS_SECOP_PROVEEDORES,
      "codigo",
    ),
    consultarPorLista<RegistroRuesCrudo>(
      "c82u-588k",
      "numero_identificacion",
      variantesNit,
      COLUMNAS_RUES,
      "numero_identificacion,codigo_camara,matricula",
    ),
    consultarPorLista(
      "cwhv-7fnp",
      "id_contrato",
      idsContrato,
      COLUMNAS_RUBROS,
      "id_contrato",
    ),
    consultarPorLista(
      "cb9c-h8sn",
      "id_contrato",
      idsContrato,
      COLUMNAS_ADICIONES,
      "identificador",
    ),
    consultarPorLista<SancionCruda>(
      "4n4q-k399",
      "documento_contratista",
      variantesNit,
      COLUMNAS_SANCIONES,
      "numero_de_resolucion",
    ),
    // Solo conteo agregado de v3tn-7h59; jamás se seleccionan correo ni nombre.
    consultarConteo("v3tn-7h59"),
  ]);

  const secopUnicos = new Map<string, ProveedorSecopCrudo>();
  for (const p of [...secopPorNit, ...secopPorCodigo]) {
    const k = `${p.codigo ?? ""}|${p.nit ?? ""}`;
    if (!secopUnicos.has(k)) secopUnicos.set(k, p);
  }

  // Conjunto separado (no mezclado al núcleo): Urgencia manifiesta en departamentos afectados
  const dptosAfectados = [
    ...new Set(
      secopII
        .map((c) => String(c.departamento ?? "").trim())
        .filter((d) => d && d !== "No Definido"),
    ),
  ].sort();
  const whereUrgencia =
    `fecha_de_firma >= '2026-08-10T00:00:00' ` +
    `AND upper(justificacion_modalidad_de) like '%URGENCIA MANIFIESTA%' ` +
    `AND departamento in(${dptosAfectados.map((d) => `'${d.replace(/'/g, "''")}'`).join(",")}) ` +
    `AND NOT (upper(objeto_del_contrato) like '%TERREMOTO%' OR upper(objeto_del_contrato) like '%SISMO%' ` +
    `OR upper(descripcion_del_proceso) like '%TERREMOTO%' OR upper(descripcion_del_proceso) like '%SISMO%')`;

  const [urgenciaResumen] = await consultarPaginado<{
    n: string;
    valor: string | null;
    pagado: string | null;
  }>({
    datasetId: "jbjy-vk9h",
    select: [
      "count(*) as n",
      "sum(valor_del_contrato) as valor",
      "sum(valor_pagado) as pagado",
    ],
    where: whereUrgencia,
    verificarConteo: false,
  });

  const fuentes: FuenteMeta[] = [
    {
      id: "secop_i",
      nombre: "SECOP I · contratos vía Croma",
      publicador: "Colombia Compra Eficiente",
      url: URL_CROMA,
      filas: croma.contratos.length,
    },
    {
      id: metaContratos.id,
      nombre: metaContratos.nombre,
      publicador: metaContratos.publicador,
      url: metaContratos.url,
      filas: secopII.length,
    },
    {
      id: metaSecopProv.id,
      nombre: metaSecopProv.nombre,
      publicador: metaSecopProv.publicador,
      url: metaSecopProv.url,
      filas: secopUnicos.size,
    },
    {
      id: metaRues.id,
      nombre: metaRues.nombre,
      publicador: metaRues.publicador,
      url: metaRues.url,
      filas: registrosRues.length,
    },
    {
      id: metaRubros.id,
      nombre: metaRubros.nombre,
      publicador: metaRubros.publicador,
      url: metaRubros.url,
      filas: rubros.length,
    },
    {
      id: metaAdiciones.id,
      nombre: metaAdiciones.nombre,
      publicador: metaAdiciones.publicador,
      url: metaAdiciones.url,
      filas: adiciones.length,
    },
    {
      id: metaSanciones.id,
      nombre: metaSanciones.nombre,
      publicador: metaSanciones.publicador,
      url: metaSanciones.url,
      filas: sanciones.length,
    },
    {
      id: metaDivipola.id,
      nombre: metaDivipola.nombre,
      publicador: metaDivipola.publicador,
      url: metaDivipola.url,
      filas: DIVIPOLA.length,
    },
    {
      id: metaMintic.id,
      nombre: metaMintic.nombre,
      publicador: metaMintic.publicador,
      url: metaMintic.url,
      filas: minticFilas,
    },
  ];

  const sinNit = croma.contratos.filter((c) => !c.nit_entidad).length;
  const advertenciasExtra: string[] = [
    `SECOP II aporta ${secopII.length} contratos desde datos.gov.co. Para sismo y terremoto, Croma devuelve ${croma.segunda.size} contratos distintos de SECOP II (${comunes} IDs en común). Socrata busca subcadenas en objeto y descripción del proceso. Croma busca texto en objeto y partes. Se usa solo Socrata para SECOP II.`,
    `SECOP I aporta ${croma.contratos.length} contratos de Croma. La unión de ambas plataformas consultadas solo por Croma suma ${comparacionCroma.total}. Son candidatos textuales, no una certificación del destino del gasto.`,
    `En SECOP I hay ${sinNit} contratos sin NIT de la entidad. No se completan NIT, fuentes, orden ni UNSPSC con supuestos. Se omite el objeto libre por privacidad.`,
    "Los totales de pagos y facturas suman solo valores informados. Si pagoDisponible o facturacionDisponible es falso, el campo se muestra como Sin información. Los conteos de cobertura incluyen los ceros reportados.",
    "UNGRD Emergencias V2 (2343-nuqp) solo contiene eventos de 2025; el sismo del 10 de agosto de 2026 no figura allí y el conjunto no se mezcla en esta instantánea.",
  ];
  if (rubros.length === 0) {
    advertenciasExtra.push(
      "SECOP II Rubros Presupuestales (cwhv-7fnp) no arrojó cruces para los contratos 2026 del conjunto (su histórico abierto cubre hasta 2022).",
    );
  }
  if (adiciones.length > 0) {
    advertenciasExtra.push(
      `Se observaron ${adiciones.length} registros de adiciones/modificaciones en cb9c-h8sn para los contratos del conjunto.`,
    );
  }

  // Toda transformación y verificación termina en memoria antes de escribir un solo archivo.
  const instantanea = construirInstantanea({
    extraidoEn,
    corteDatos,
    fuentes,
    contratosCrudos: combinados,
    filtro: `SECOP II (datos.gov.co) · ${FILTRO_CORE}. SECOP I (Croma) · platform=secop_i, query=sismo o terremoto, sign_date entre 2026-08-10 y ${corteDatos} inclusive, una fila por id.`,
    proveedoresSecop: [...secopUnicos.values()],
    registrosRues,
    sanciones,
    advertenciasExtra,
  });

  await mkdir(SALIDA_DIR, { recursive: true });
  await Promise.all([
    Bun.write(
      join(SALIDA_DIR, "meta.json"),
      serializarDeterminista({ ...instantanea.meta, comparacionCroma }),
    ),
    Bun.write(
      join(SALIDA_DIR, "contratos.json"),
      serializarDeterminista(instantanea.contratos),
    ),
    Bun.write(
      join(SALIDA_DIR, "proveedores.json"),
      serializarDeterminista(instantanea.proveedores),
    ),
    Bun.write(
      join(SALIDA_DIR, "territorio.json"),
      serializarDeterminista(instantanea.territorio),
    ),
    Bun.write(
      join(SALIDA_DIR, "flujo.json"),
      serializarDeterminista(instantanea.flujo),
    ),
    Bun.write(
      join(SALIDA_DIR, "semanas.json"),
      serializarDeterminista(instantanea.semanas),
    ),
  ]);

  const conteoSenales = new Map<string, number>();
  for (const p of instantanea.proveedores) {
    for (const s of p.senales) {
      conteoSenales.set(s.codigo, (conteoSenales.get(s.codigo) ?? 0) + 1);
    }
  }

  console.log("\nInstantánea escrita en public/datos/sismo/:");
  console.log("Totales:", instantanea.meta.totales);
  console.log(
    "Señales de proveedores jurídicos:",
    Object.fromEntries(conteoSenales),
  );
  console.log(
    "Conjunto separado (NO mezclado) · Urgencia manifiesta fuera del filtro textual:",
    {
      contratos: Number.parseInt(urgenciaResumen?.n ?? "0", 10),
      valorCop: pesosDesdeDecimal(urgenciaResumen?.valor).toString(),
      pagadoCop: pesosDesdeDecimal(urgenciaResumen?.pagado).toString(),
    },
  );
}

if (import.meta.main) {
  await main();
}
