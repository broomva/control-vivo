import { describe, expect, test } from "bun:test";
import {
  CONJUNTO_CONTRATOS,
  CONJUNTO_FACTURAS,
  CONJUNTO_PAGOS,
  construirWhereIncremental,
  FILTRO_EMERGENCIA_SECOP,
  obtenerCorteIncrementalSecop,
} from "./socrata";

interface Llamada {
  url: URL;
  headers: Headers;
}

function crearMockFetch(
  respuestas: (url: URL, llamada: number) => unknown[] | Response,
) {
  const llamadas: Llamada[] = [];
  const fetchMock: typeof fetch = (async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    const headers = new Headers(init?.headers);
    const indice = llamadas.length;
    llamadas.push({ url, headers });
    const salida = respuestas(url, indice);
    if (salida instanceof Response) return salida;
    return new Response(JSON.stringify(salida), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fetchMock, llamadas };
}

describe("fetcher incremental de SECOP II (Socrata)", () => {
  test("construye $where con el filtro de emergencia y marca de agua >=", () => {
    const sinMarca = construirWhereIncremental(
      FILTRO_EMERGENCIA_SECOP,
      ":updated_at",
      null,
    );
    expect(sinMarca).toBe(FILTRO_EMERGENCIA_SECOP);

    const conMarca = construirWhereIncremental(
      FILTRO_EMERGENCIA_SECOP,
      ":updated_at",
      "2026-12-12T10:00:00.000Z",
    );
    expect(conMarca).toContain("TERREMOTO");
    expect(conMarca).toContain("SISMO");
    expect(conMarca).toContain("fecha_de_firma >= '2026-08-10T00:00:00'");
    expect(conMarca).toContain(":updated_at >= '2026-12-12T10:00:00.000Z'");
  });

  test("pagina contratos, consulta facturas y pagos por los contratos del alcance y respeta el tope duro", async () => {
    const { fetchMock, llamadas } = crearMockFetch((url) => {
      const path = url.pathname;
      const offset = Number(url.searchParams.get("$offset") ?? "0");
      if (path.includes(CONJUNTO_CONTRATOS)) {
        if (offset === 0) {
          return [
            {
              id_contrato: "CO1.PCCNTR.9001",
              fecha_de_firma: "2026-08-20T00:00:00.000",
              nombre_entidad: "ALCALDIA DE CALIMA",
              nit_entidad: "891900123",
              departamento: "Valle del Cauca",
              ciudad: "Calima",
              tipodocproveedor: "NIT",
              documento_proveedor: "900123456",
              proveedor_adjudicado: "SUMINISTROS DEL VALLE S.A.S.",
              tipo_de_contrato: "Suministro",
              codigo_de_categoria_principal: "V1.42141500",
              objeto_del_contrato: "Suministro médico por emergencia sismo",
              valor_del_contrato: "100000000",
              ":updated_at": "2026-12-12T12:00:00.000Z",
            },
            {
              id_contrato: "CO1.PCCNTR.9002",
              fecha_de_firma: "2026-08-21T00:00:00.000",
              nombre_entidad: "ALCALDIA DE CALIMA",
              nit_entidad: "891900123",
              departamento: "Valle del Cauca",
              ciudad: "Calima",
              tipodocproveedor: "Cédula de Ciudadanía",
              documento_proveedor: "12345678",
              proveedor_adjudicado: "MARIA LOPEZ",
              tipo_de_contrato: "Prestación de servicios",
              codigo_de_categoria_principal: "V1.85101500",
              objeto_del_contrato: "Apoyo atención sismo",
              valor_del_contrato: "20000000",
              ":updated_at": "2026-12-12T12:05:00.000Z",
            },
          ];
        }
        return [
          {
            id_contrato: "CO1.PCCNTR.9003",
            fecha_de_firma: "2026-08-22T00:00:00.000",
            nombre_entidad: "ALCALDIA DE CALIMA",
            nit_entidad: "891900123",
            departamento: "Valle del Cauca",
            ciudad: "Calima",
            tipodocproveedor: "NIT",
            documento_proveedor: "900123456",
            proveedor_adjudicado: "SUMINISTROS DEL VALLE S.A.S.",
            tipo_de_contrato: "Suministro",
            codigo_de_categoria_principal: "V1.42141500",
            objeto_del_contrato: "Insumos sismo",
            valor_del_contrato: "50000000",
            ":updated_at": "2026-12-12T12:10:00.000Z",
          },
        ];
      }
      if (path.includes(CONJUNTO_FACTURAS)) {
        return [
          {
            id_contrato: "CO1.PCCNTR.9001",
            id_pago: "1",
            fecha_factura: "2026-08-25 00:00:00.0000000",
            estado: "Pagado",
            valor_total: "40000000",
            pago_confirmado: true,
            ":updated_at": "2026-12-12T12:15:00.000Z",
          },
        ];
      }
      if (path.includes(CONJUNTO_PAGOS)) {
        return [
          {
            id_del_contrato: "CO1.PCCNTR.9001",
            id_de_pago: "1",
            estado: "Pagado",
            valor_a_pagar: "40000000",
            fecha_real_de_pago: "2026-08-26T00:00:00.000",
            ":updated_at": "2026-12-12T12:20:00.000Z",
          },
        ];
      }
      return [];
    });

    const resultado = await obtenerCorteIncrementalSecop({
      marcasAgua: {
        contratos: "2026-12-12T11:00:00.000Z",
        facturas: "2026-12-12T11:00:00.000Z",
        pagos: "2026-12-12T11:00:00.000Z",
      },
      contratosConocidos: ["CO1.PCCNTR.8000"],
      tamanoPagina: 2,
      topeFilas: 10,
      fetchImpl: fetchMock,
      env: {},
    });

    // Verifica que las llamadas a contratos paginaron con $limit=2 y $offset=0,2
    const llamadasContratos = llamadas.filter((l) =>
      l.url.pathname.includes(CONJUNTO_CONTRATOS),
    );
    expect(llamadasContratos.length).toBe(2);
    expect(llamadasContratos[0].url.searchParams.get("$limit")).toBe("2");
    expect(llamadasContratos[0].url.searchParams.get("$offset")).toBe("0");
    expect(llamadasContratos[1].url.searchParams.get("$offset")).toBe("2");
    expect(llamadasContratos[0].url.searchParams.get("$where")).toContain(
      ":updated_at >= '2026-12-12T11:00:00.000Z'",
    );
    // Sin token no envía X-App-Token
    expect(llamadasContratos[0].headers.get("X-App-Token")).toBeNull();

    // Verifica que facturas y pagos consultan tanto contratos nuevos (sin marca de agua)
    // como conocidos (con marca de agua)
    const llamadasFacturas = llamadas.filter((l) =>
      l.url.pathname.includes(CONJUNTO_FACTURAS),
    );
    expect(
      llamadasFacturas.some((l) =>
        l.url.searchParams.get("$where")?.includes("CO1.PCCNTR.9001"),
      ),
    ).toBe(true);
    expect(
      llamadasFacturas.some(
        (l) =>
          l.url.searchParams.get("$where")?.includes("CO1.PCCNTR.8000") &&
          l.url.searchParams
            .get("$where")
            ?.includes(":updated_at >= '2026-12-12T11:00:00.000Z'"),
      ),
    ).toBe(true);

    const llamadasPagos = llamadas.filter((l) =>
      l.url.pathname.includes(CONJUNTO_PAGOS),
    );
    expect(
      llamadasPagos.some((l) =>
        l.url.searchParams.get("$where")?.includes("id_del_contrato in"),
      ),
    ).toBe(true);

    // Respeta nombres exactos de persona natural como SECOP los publica
    const natural = resultado.contratos.find((c) => c.id === "CO1.PCCNTR.9002");
    expect(natural?.proveedorNombre).toBe("MARIA LOPEZ");

    expect(resultado.contratos.length).toBe(3);
    expect(resultado.marcasAguaNuevas.contratos).toBe(
      "2026-12-12T12:10:00.000Z",
    );
    expect(resultado.marcasAguaNuevas.facturas).toBe(
      "2026-12-12T12:15:00.000Z",
    );
    expect(resultado.marcasAguaNuevas.pagos).toBe("2026-12-12T12:20:00.000Z");
    expect(resultado.topeAlcanzado).toBe(false);
  });

  test("envía X-App-Token si SOCRATA_APP_TOKEN existe y corta al alcanzar topeFilas", async () => {
    const { fetchMock, llamadas } = crearMockFetch((url) => {
      if (url.pathname.includes(CONJUNTO_CONTRATOS)) {
        const limit = Number(url.searchParams.get("$limit") ?? "2");
        return Array.from({ length: limit }, (_, i) => ({
          id_contrato: `CO1.PCCNTR.${9100 + i}`,
          fecha_de_firma: "2026-08-20T00:00:00.000",
          nombre_entidad: "ENTIDAD TEST",
          nit_entidad: "891900123",
          proveedor_adjudicado: "PROVEEDOR TEST S.A.S.",
          documento_proveedor: "900123456",
          tipodocproveedor: "NIT",
          valor_del_contrato: "1000000",
          ":updated_at": `2026-12-12T13:0${i}:00.000Z`,
        }));
      }
      return [];
    });

    const resultado = await obtenerCorteIncrementalSecop({
      marcasAgua: { contratos: null, facturas: null, pagos: null },
      contratosConocidos: [],
      tamanoPagina: 5,
      topeFilas: 3,
      fetchImpl: fetchMock,
      env: { SOCRATA_APP_TOKEN: "token-prueba-no-secreto" },
    });

    expect(llamadas[0].url.searchParams.get("$limit")).toBe("3");
    expect(llamadas[0].headers.get("X-App-Token")).toBe(
      "token-prueba-no-secreto",
    );
    expect(resultado.contratos.length).toBe(3);
    expect(resultado.topeAlcanzado).toBe(true);
  });

  test("al truncar por topeFilas no avanza la marca de agua del conjunto truncado y consulta contratos pendientes sin marca de agua", async () => {
    const marcaInicial = {
      contratos: "2026-12-12T10:00:00.000Z",
      facturas: "2026-12-12T10:00:00.000Z",
      pagos: "2026-12-12T10:00:00.000Z",
    };
    const { fetchMock, llamadas } = crearMockFetch((url) => {
      if (url.pathname.includes(CONJUNTO_CONTRATOS)) {
        return [
          {
            id_contrato: "CO1.PCCNTR.9501",
            fecha_de_firma: "2026-08-20T00:00:00.000",
            nombre_entidad: "ENTIDAD TEST",
            nit_entidad: "891900123",
            proveedor_adjudicado: "PROVEEDOR TEST S.A.S.",
            documento_proveedor: "900123456",
            tipodocproveedor: "NIT",
            valor_del_contrato: "1000000",
            ":updated_at": "2026-12-12T14:00:00.000Z",
          },
          {
            id_contrato: "CO1.PCCNTR.9502",
            fecha_de_firma: "2026-08-21T00:00:00.000",
            nombre_entidad: "ENTIDAD TEST",
            nit_entidad: "891900123",
            proveedor_adjudicado: "PROVEEDOR TEST S.A.S.",
            documento_proveedor: "900123456",
            tipodocproveedor: "NIT",
            valor_del_contrato: "2000000",
            ":updated_at": "2026-12-12T14:05:00.000Z",
          },
        ];
      }
      if (url.pathname.includes(CONJUNTO_FACTURAS)) {
        return [
          {
            id_contrato: "CO1.PCCNTR.9501",
            id_pago: "1",
            fecha_factura: "2026-08-25 00:00:00.0000000",
            estado: "Pagado",
            valor_total: "500000",
            pago_confirmado: true,
            ":updated_at": "2026-12-12T14:10:00.000Z",
          },
        ];
      }
      return [];
    });

    // Tope = 3 filas: 2 contratos + 1 factura llenan el tope -> facturas y pagos quedan truncados.
    const truncado = await obtenerCorteIncrementalSecop({
      marcasAgua: marcaInicial,
      contratosConocidos: ["CO1.PCCNTR.8000"],
      contratosPendientesHistorial: ["CO1.PCCNTR.7777"],
      tamanoPagina: 5,
      topeFilas: 3,
      fetchImpl: fetchMock,
      env: {},
    });

    expect(truncado.topeAlcanzado).toBe(true);
    expect(truncado.truncado).toEqual({
      contratos: false,
      facturas: true,
      pagos: true,
    });
    // Contratos no se truncó -> avanza; facturas y pagos se truncaron -> NO avanzan.
    expect(truncado.marcasAguaNuevas.contratos).toBe(
      "2026-12-12T14:05:00.000Z",
    );
    expect(truncado.marcasAguaNuevas.facturas).toBe(marcaInicial.facturas);
    expect(truncado.marcasAguaNuevas.pagos).toBe(marcaInicial.pagos);

    // El contrato pendiente de historial se consulta junto con los nuevos SIN filtro :updated_at.
    const primeraFacturas = llamadas.find((l) =>
      l.url.pathname.includes(CONJUNTO_FACTURAS),
    );
    expect(primeraFacturas?.url.searchParams.get("$where")).toContain(
      "CO1.PCCNTR.7777",
    );
    expect(primeraFacturas?.url.searchParams.get("$where")).not.toContain(
      ":updated_at",
    );
  });

  test("si contratos alcanza topeFilas tampoco avanza la marca de agua de contratos", async () => {
    const { fetchMock } = crearMockFetch((url) => {
      if (url.pathname.includes(CONJUNTO_CONTRATOS)) {
        return [
          {
            id_contrato: "CO1.PCCNTR.9601",
            fecha_de_firma: "2026-08-20T00:00:00.000",
            nombre_entidad: "ENTIDAD TEST",
            nit_entidad: "891900123",
            proveedor_adjudicado: "PROVEEDOR TEST S.A.S.",
            documento_proveedor: "900123456",
            tipodocproveedor: "NIT",
            valor_del_contrato: "1000000",
            ":updated_at": "2026-12-12T15:00:00.000Z",
          },
          {
            id_contrato: "CO1.PCCNTR.9602",
            fecha_de_firma: "2026-08-20T00:00:00.000",
            nombre_entidad: "ENTIDAD TEST",
            nit_entidad: "891900123",
            proveedor_adjudicado: "PROVEEDOR TEST S.A.S.",
            documento_proveedor: "900123456",
            tipodocproveedor: "NIT",
            valor_del_contrato: "1000000",
            ":updated_at": "2026-12-12T15:05:00.000Z",
          },
        ];
      }
      return [];
    });

    const resultado = await obtenerCorteIncrementalSecop({
      marcasAgua: {
        contratos: "2026-12-12T10:00:00.000Z",
        facturas: "2026-12-12T10:00:00.000Z",
        pagos: "2026-12-12T10:00:00.000Z",
      },
      contratosConocidos: [],
      tamanoPagina: 5,
      topeFilas: 2,
      fetchImpl: fetchMock,
      env: {},
    });

    expect(resultado.topeAlcanzado).toBe(true);
    expect(resultado.truncado.contratos).toBe(true);
    expect(resultado.marcasAguaNuevas.contratos).toBe(
      "2026-12-12T10:00:00.000Z",
    );
  });
});
