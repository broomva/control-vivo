import { expect, test } from "bun:test";
import { buscarContratos, proyectarSecopI } from "./croma-sismo";
import { claveActor } from "./reproducir";
import {
  canonicalizarNitJuridico,
  construirInstantanea,
  FECHA_SISMO,
  variantesNitParaConsulta,
} from "./transformar";

const compra = {
  id: "secop_i:00-0-0000-001",
  platform: "secop_i",
  sign_date: FECHA_SISMO,
  url: "https://www.contratos.gov.co/consultas/detalleProceso.do?numConstancia=00-0-0000",
  entity: "Entidad de prueba",
  entity_nit: null,
  entity_city: "El Espinal",
  entity_department: "Tolima",
  value: "10",
  provider_document_type: "Nit de Persona Natural",
};
const pagina = (results: unknown[], total = results.length, exacto = true) =>
  JSON.stringify({
    data: {
      total,
      count: results.length,
      total_pages: Math.ceil(total / 100),
      total_is_exact: exacto,
      results,
    },
  });
const aviso = {
  id: "secop_ii:CO1.PCCNTR.999",
  platform: "secop_ii",
  sign_date: FECHA_SISMO,
};

test("aplica lista de campos, NIT con dígito válido y anonimización antes de copiar el proveedor", () => {
  const natural = proyectarSecopI({
    ...compra,
    get provider() {
      throw Error("nombre no permitido");
    },
    get provider_document() {
      throw Error("documento no permitido");
    },
    get object() {
      throw Error("objeto no permitido");
    },
    get extra() {
      throw Error("campo no permitido");
    },
  });
  expect(natural.documento_proveedor).toBeNull();
  expect(natural.proveedor_adjudicado).toBeNull();
  const [base, dv] = variantesNitParaConsulta("900000002");
  const juridica = {
    ...compra,
    provider_document_type: "Nit de Persona Jurídica",
    provider_document: dv,
    provider: "Sociedad de prueba",
  };
  expect(proyectarSecopI(juridica)).toMatchObject({
    documento_proveedor: base,
    proveedor_adjudicado: "Sociedad de prueba",
  });
  const invalido = base + ((Number(dv.at(-1)) + 1) % 10);
  expect(canonicalizarNitJuridico(invalido)).toBeNull();
  expect(
    proyectarSecopI({ ...juridica, provider_document: invalido }),
  ).toMatchObject({ documento_proveedor: null, proveedor_adjudicado: null });
  const datos = construirInstantanea({
    extraidoEn: FECHA_SISMO,
    corteDatos: FECHA_SISMO,
    fuentes: [],
    contratosCrudos: [natural],
    proveedoresSecop: [],
    registrosRues: [],
    sanciones: [],
  });
  expect(datos.contratos[0]).toMatchObject({
    plataforma: "secop_i",
    proveedor: { id: "pn-0001", nombre: null },
    objeto: null,
    entidad: { nit: "", divipola: "73268" },
    pagoDisponible: false,
    facturacionDisponible: false,
  });
  expect(datos.flujo.nodos.find((n) => n.capa === "estado")?.id).toBe(
    "estado:sin_informacion",
  );
  expect(claveActor({ nit: "", nombre: "Uno" })).not.toEqual(
    claveActor({ nit: "", nombre: "Dos" }),
  );
});

test("parte un intervalo truncado en días disjuntos, deduplica por ID y conserva decimales exactos", async () => {
  const fin = "2026-08-11";
  const r = await buscarContratos(async (f) => {
    if (f.platform === "secop_ii") return pagina([aviso]);
    if (f.query === "sismo" && f.from_date !== f.to_date)
      return pagina([], 1000, false);
    if (f.from_date === fin) return pagina([]);
    return pagina([compra]).replace(
      '"value":"10"',
      '"value":9007199254740993.51',
    );
  }, fin);
  expect(r.llamadas).toBe(6);
  expect(r.contratos).toHaveLength(1);
  expect(r.contratos[0].valor_del_contrato).toBe("9007199254740993.51");
  expect([...r.segunda]).toEqual(["CO1.PCCNTR.999"]);
});
test("rechaza filtros ignorados, páginas parciales y truncamiento irresoluble", async () => {
  for (const respuesta of [
    pagina([aviso]),
    pagina([compra, compra]),
    pagina([compra], 2),
    pagina([], 1000, false),
    pagina([{ ...compra, sign_date: "2026-08-09" }]),
  ]) {
    await expect(
      buscarContratos(async () => respuesta, FECHA_SISMO),
    ).rejects.toThrow();
  }
});
test("el límite de 80 solicitudes incluye las ventanas truncadas", async () => {
  let n = 0;
  await expect(
    buscarContratos(async (f) => {
      n++;
      return f.from_date === f.to_date ? pagina([]) : pagina([], 1000, false);
    }, "2026-12-01"),
  ).rejects.toThrow("Límite");
  expect(n).toBe(80);
});

test("distingue un cero informado de ejecución ausente en todas las agrupaciones", () => {
  const i = proyectarSecopI({
    ...compra,
    provider_document_type: "Nit de Persona Jurídica",
    provider_document: "900000002",
    provider: "Sociedad de prueba",
  });
  const ii = {
    ...i,
    id_contrato: "CO1.PCCNTR.999",
    plataforma: "secop_ii" as const,
    valor_facturado: "4",
    valor_pagado: "0",
  };
  const datos = construirInstantanea({
    extraidoEn: FECHA_SISMO,
    corteDatos: FECHA_SISMO,
    fuentes: [],
    contratosCrudos: [i, ii],
    proveedoresSecop: [],
    registrosRues: [],
    sanciones: [],
  });
  for (const total of [
    datos.meta.totales,
    datos.semanas[0],
    datos.territorio[0],
    datos.proveedores[0],
  ]) {
    expect(total).toMatchObject({
      contratos: 2,
      contratosConPagoReportado: 1,
      pagadoCop: "0",
      valorCop: "20",
    });
  }
  for (const total of [datos.meta.totales, datos.semanas[0]]) {
    expect(total).toMatchObject({
      contratosConFacturacionReportada: 1,
      facturadoCop: "4",
    });
  }
  expect(
    datos.flujo.nodos.find((n) => n.id === "estado:sin_informacion")?.valorCop,
  ).toBe("10");
  expect(
    datos.flujo.nodos.find((n) => n.id === "estado:sin_facturar")?.valorCop,
  ).toBe("6");
  expect(
    datos.contratos.find((c) => c.plataforma === "secop_i")?.entidad
      .nitDisponible,
  ).toBe(false);
});

test("la segunda página no duplica la primera ni descarta la última fila", async () => {
  const items = Array.from({ length: 101 }, (_, n) => ({
    ...aviso,
    id: `secop_ii:CO1.PCCNTR.${n}`,
  }));
  const datos = await buscarContratos(async (f) => {
    if (f.platform === "secop_i") return pagina([compra]);
    return pagina(f.page === 1 ? items.slice(0, 100) : items.slice(100), 101);
  }, FECHA_SISMO);
  expect(datos.segunda.size).toBe(101);
  expect(datos.llamadas).toBe(6);
  await expect(
    buscarContratos(
      async (f) =>
        f.platform === "secop_i"
          ? pagina([compra])
          : pagina(f.page === 1 ? items.slice(0, 100) : items.slice(0, 1), 101),
      FECHA_SISMO,
    ),
  ).rejects.toThrow("duplicada");
});
