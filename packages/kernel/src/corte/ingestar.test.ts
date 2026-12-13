import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { conLectura, verificarEspina } from "../index";
import { type BaseDePrueba, prepararBaseDePrueba } from "../pruebas";
import { sincronizarCorteSecop } from "./ingestar";
import { leerUltimaSincronizacionSecop } from "./recibos";
import type { ResultadoConsultaSecop } from "./socrata";

let base: BaseDePrueba;

beforeAll(async () => {
  base = await prepararBaseDePrueba();
});

afterAll(async () => {
  await base.cerrar();
});

async function contarTablas(workspaceId: string) {
  return conLectura(async (tx) => {
    const r = await tx.query<{
      eventos: string;
      alertas: string;
      facturas: string;
      pagos: string;
      contratos: string;
    }>(
      `select (select count(*) from spine_events where workspace_id = $1)::text as eventos,
              (select count(*) from alertas where workspace_id = $1)::text as alertas,
              (select count(*) from secop_facturas where workspace_id = $1)::text as facturas,
              (select count(*) from secop_pagos where workspace_id = $1)::text as pagos,
              (select count(*) from reproduccion_contratos where workspace_id = $1)::text as contratos`,
      [workspaceId],
    );
    return {
      eventos: Number(r.rows[0].eventos),
      alertas: Number(r.rows[0].alertas),
      facturas: Number(r.rows[0].facturas),
      pagos: Number(r.rows[0].pagos),
      contratos: Number(r.rows[0].contratos),
    };
  });
}

function loteBase(): ResultadoConsultaSecop {
  return {
    contratos: [
      {
        id: "CO1.PCCNTR.9901",
        firmadoEn: "2026-08-20",
        finEn: "2026-12-31",
        entidadNombre: "ALCALDIA MUNICIPAL DE CALIMA",
        entidadNit: "891900123",
        departamento: "Valle del Cauca",
        municipio: "Calima",
        tipoDocumentoProveedor: "NIT",
        documentoProveedor: "900123456",
        proveedorNombre: "SUMINISTROS MEDICOS DEL VALLE S.A.S.",
        tipoContrato: "Suministro",
        unspsc: "V1.42141500",
        objeto: "Suministro medico por emergencia sismo",
        valorCop: "100000000",
        actualizadoEn: "2026-12-12T10:00:00.000Z",
      },
    ],
    facturas: [
      {
        secopId: "CO1.PCCNTR.9901:1",
        contratoId: "CO1.PCCNTR.9901",
        idPago: "1",
        fechaFactura: "2026-08-25",
        estado: "Aprobada",
        valorTotalCop: "40000000",
        pagoConfirmado: false,
        actualizadoEn: "2026-12-12T10:05:00.000Z",
      },
    ],
    pagos: [
      {
        secopId: "CO1.PCCNTR.9901:1",
        contratoId: "CO1.PCCNTR.9901",
        idPago: "1",
        estado: "Planeado",
        valorAPagarCop: "60000000",
        fechaReal: null,
        actualizadoEn: "2026-12-12T10:10:00.000Z",
      },
    ],
    marcasAguaNuevas: {
      contratos: "2026-12-12T10:00:00.000Z",
      facturas: "2026-12-12T10:05:00.000Z",
      pagos: "2026-12-12T10:10:00.000Z",
    },
    topeAlcanzado: false,
    truncado: { contratos: false, facturas: false, pagos: false },
    paginasConsultadas: 3,
  };
}

describe("ingesta incremental idempotente de SECOP II", () => {
  test("es idempotente: correr dos veces con el mismo lote no agrega eventos ni alertas", async () => {
    const workspaceId = await base.crearWorkspace("Corte vivo idempotencia");
    const lote = loteBase();

    const primera = await sincronizarCorteSecop({
      workspaceId,
      origen: "manual",
      consultar: async () => lote,
    });

    expect(primera.estado).toBe("completada");
    expect(primera.filasVistas).toBe(3);
    expect(primera.filasNuevas).toBe(3);
    expect(primera.filasCambiadas).toBe(0);
    expect(primera.eventosNuevos).toBeGreaterThan(0);
    expect(primera.marcaAguaNueva).toBe("2026-12-12T10:10:00.000Z");

    const despuesPrimera = await contarTablas(workspaceId);
    expect(despuesPrimera.contratos).toBe(1);
    expect(despuesPrimera.facturas).toBe(1);
    expect(despuesPrimera.pagos).toBe(1);

    const segunda = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async () => lote,
    });

    expect(segunda.estado).toBe("completada");
    expect(segunda.filasVistas).toBe(3);
    expect(segunda.filasNuevas).toBe(0);
    expect(segunda.filasCambiadas).toBe(0);
    expect(segunda.eventosNuevos).toBe(0);
    expect(segunda.alertasProducidas).toBe(0);

    const despuesSegunda = await contarTablas(workspaceId);
    expect(despuesSegunda).toEqual(despuesPrimera);

    const ultimo = await leerUltimaSincronizacionSecop(workspaceId);
    expect(ultimo?.id).toBe(segunda.id);
    expect(ultimo?.terminadoEn).not.toBeNull();

    const espina = await conLectura((tx) => verificarEspina(tx, workspaceId));
    expect(espina.integra).toBe(true);
  });

  test("un pago modificado que supera lo facturado produce nuevo movimiento y alerta PAGADO_SUPERA_FACTURADO", async () => {
    const workspaceId = await base.crearWorkspace("Corte vivo cambio pago");

    // 1. Primera corrida: pago planeado sin fecha real (sin alertas de pago)
    const primera = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async () => loteBase(),
    });
    expect(primera.alertasProducidas).toBe(0);
    const antes = await contarTablas(workspaceId);

    // 2. Segunda corrida: el mismo pago pasa a Pagado con fecha real por 60M (> 40M facturados)
    const marcasRecibidasPagos: (string | null)[] = [];
    const segunda = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async (op) => {
        marcasRecibidasPagos.push(op.marcasAgua.pagos);
        return {
          contratos: [],
          facturas: [],
          pagos: [
            {
              secopId: "CO1.PCCNTR.9901:1",
              contratoId: "CO1.PCCNTR.9901",
              idPago: "1",
              estado: "Pagado",
              valorAPagarCop: "60000000",
              fechaReal: "2026-08-26",
              actualizadoEn: "2026-12-12T11:30:00.000Z",
            },
          ],
          marcasAguaNuevas: {
            contratos: op.marcasAgua.contratos,
            facturas: op.marcasAgua.facturas,
            pagos: "2026-12-12T11:30:00.000Z",
          },
          topeAlcanzado: false,
          truncado: { contratos: false, facturas: false, pagos: false },
          paginasConsultadas: 1,
        };
      },
    });

    expect(marcasRecibidasPagos).toEqual(["2026-12-12T10:10:00.000Z"]);
    expect(segunda.filasVistas).toBe(1);
    expect(segunda.filasNuevas).toBe(0);
    expect(segunda.filasCambiadas).toBe(1);
    expect(segunda.eventosNuevos).toBe(1);
    expect(segunda.alertasProducidas).toBe(1);
    expect(segunda.marcaAguaNueva).toBe("2026-12-12T11:30:00.000Z");

    const despues = await contarTablas(workspaceId);
    expect(despues.eventos).toBe(antes.eventos + 1);
    expect(despues.pagos).toBe(antes.pagos + 1);
    expect(despues.alertas).toBe(antes.alertas + 1);

    const codigos = await conLectura(async (tx) => {
      const r = await tx.query<{ codigo: string }>(
        "select codigo from alertas where workspace_id = $1",
        [workspaceId],
      );
      return r.rows.map((x) => x.codigo);
    });
    expect(codigos).toContain("PAGADO_SUPERA_FACTURADO");

    // 3. Tercera corrida con el mismo pago cambiado: vuelve a ser idempotente
    const tercera = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async (op) => ({
        contratos: [],
        facturas: [],
        pagos: [
          {
            secopId: "CO1.PCCNTR.9901:1",
            contratoId: "CO1.PCCNTR.9901",
            idPago: "1",
            estado: "Pagado",
            valorAPagarCop: "60000000",
            fechaReal: "2026-08-26",
            actualizadoEn: "2026-12-12T11:30:00.000Z",
          },
        ],
        marcasAguaNuevas: op.marcasAgua,
        topeAlcanzado: false,
        truncado: { contratos: false, facturas: false, pagos: false },
        paginasConsultadas: 1,
      }),
    });
    expect(tercera.filasCambiadas).toBe(0);
    expect(tercera.eventosNuevos).toBe(0);
    expect(tercera.alertasProducidas).toBe(0);
  });

  test("registra recibo de error sin avanzar la marca de agua cuando falla la consulta", async () => {
    const workspaceId = await base.crearWorkspace("Corte vivo error");
    const inicial = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async () => loteBase(),
    });

    await expect(
      sincronizarCorteSecop({
        workspaceId,
        origen: "cron",
        consultar: async () => {
          throw new Error("Socrata HTTP 503");
        },
      }),
    ).rejects.toThrow("Socrata HTTP 503");

    const ultimoExitoso = await leerUltimaSincronizacionSecop(workspaceId);
    expect(ultimoExitoso?.id).toBe(inicial.id);
    expect(ultimoExitoso?.marcaAguaNueva).toBe("2026-12-12T10:10:00.000Z");

    const errores = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string; error: string | null }>(
        "select estado, error from secop_sincronizaciones where workspace_id = $1 and estado = 'error'",
        [workspaceId],
      );
      return r.rows;
    });
    expect(errores.length).toBe(1);
    expect(errores[0].error).toContain("503");
  });

  test("un pago que cambia solo de estado con misma fecha y monto dispara movimiento y alerta PAGO_SIN_FACTURA", async () => {
    const workspaceId = await base.crearWorkspace(
      "Corte vivo pago sin factura",
    );
    const baseSinFactura: ResultadoConsultaSecop = {
      contratos: loteBase().contratos,
      facturas: [],
      pagos: [
        {
          secopId: "CO1.PCCNTR.9901:2",
          contratoId: "CO1.PCCNTR.9901",
          idPago: "2",
          estado: "Enviado Por Proveedor",
          valorAPagarCop: "30000000",
          fechaReal: "2026-08-22",
          actualizadoEn: "2026-12-12T10:15:00.000Z",
        },
      ],
      marcasAguaNuevas: {
        contratos: "2026-12-12T10:00:00.000Z",
        facturas: null,
        pagos: "2026-12-12T10:15:00.000Z",
      },
      topeAlcanzado: false,
      truncado: { contratos: false, facturas: false, pagos: false },
      paginasConsultadas: 2,
    };

    const r1 = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async () => baseSinFactura,
    });
    expect(r1.alertasProducidas).toBe(0);

    const r2 = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async (op) => ({
        contratos: [],
        facturas: [],
        pagos: [
          {
            secopId: "CO1.PCCNTR.9901:2",
            contratoId: "CO1.PCCNTR.9901",
            idPago: "2",
            estado: "Pagado",
            valorAPagarCop: "30000000",
            fechaReal: "2026-08-22",
            actualizadoEn: "2026-12-12T12:00:00.000Z",
          },
        ],
        marcasAguaNuevas: {
          ...op.marcasAgua,
          pagos: "2026-12-12T12:00:00.000Z",
        },
        topeAlcanzado: false,
        truncado: { contratos: false, facturas: false, pagos: false },
        paginasConsultadas: 1,
      }),
    });

    expect(r2.filasCambiadas).toBe(1);
    expect(r2.eventosNuevos).toBe(1);
    expect(r2.alertasProducidas).toBe(1);

    const codigos = await conLectura(async (tx) => {
      const r = await tx.query<{ codigo: string }>(
        "select codigo from alertas where workspace_id = $1",
        [workspaceId],
      );
      return r.rows.map((x) => x.codigo);
    });
    expect(codigos).toContain("PAGO_SIN_FACTURA");
  });

  test("una corrida truncada guarda estado parcial, no avanza la marca global y reanuda el historial de contratos nuevos", async () => {
    const workspaceId = await base.crearWorkspace("Corte vivo truncado");

    // Corrida 1: llega un contrato nuevo pero se trunca antes de leer sus facturas/pagos.
    const r1 = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async () => ({
        contratos: loteBase().contratos,
        facturas: [],
        pagos: [],
        marcasAguaNuevas: {
          contratos: "2026-12-12T10:00:00.000Z",
          facturas: null,
          pagos: null,
        },
        topeAlcanzado: true,
        truncado: { contratos: false, facturas: true, pagos: true },
        paginasConsultadas: 1,
      }),
    });

    expect(r1.estado).toBe("parcial");
    expect(r1.topeAlcanzado).toBe(true);
    expect(r1.marcaAguaNueva).toBeNull();
    // Un recibo parcial no se expone como última sincronización completada.
    expect(await leerUltimaSincronizacionSecop(workspaceId)).toBeNull();

    // Corrida 2: debe recibir el contrato en contratosPendientesHistorial y completar su historial.
    const pendientesRecibidos: string[][] = [];
    const r2 = await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async (op) => {
        pendientesRecibidos.push([...(op.contratosPendientesHistorial ?? [])]);
        expect(op.marcasAgua.facturas).toBeNull();
        expect(op.marcasAgua.pagos).toBeNull();
        return {
          contratos: [],
          facturas: loteBase().facturas,
          pagos: [
            {
              secopId: "CO1.PCCNTR.9901:1",
              contratoId: "CO1.PCCNTR.9901",
              idPago: "1",
              estado: "Pagado",
              valorAPagarCop: "60000000",
              fechaReal: "2026-08-26",
              actualizadoEn: "2026-12-12T10:10:00.000Z",
            },
          ],
          marcasAguaNuevas: {
            contratos: op.marcasAgua.contratos,
            facturas: "2026-12-12T10:05:00.000Z",
            pagos: "2026-12-12T10:10:00.000Z",
          },
          topeAlcanzado: false,
          truncado: { contratos: false, facturas: false, pagos: false },
          paginasConsultadas: 2,
        };
      },
    });

    expect(pendientesRecibidos).toEqual([["CO1.PCCNTR.9901"]]);
    expect(r2.estado).toBe("completada");
    expect(r2.alertasProducidas).toBe(1);
    expect(r2.marcaAguaNueva).toBe("2026-12-12T10:10:00.000Z");
    expect((await leerUltimaSincronizacionSecop(workspaceId))?.id).toBe(r2.id);

    // Corrida 3: ya no quedan contratos pendientes de historial.
    const pendientesDespues: string[][] = [];
    await sincronizarCorteSecop({
      workspaceId,
      origen: "cron",
      consultar: async (op) => {
        pendientesDespues.push([...(op.contratosPendientesHistorial ?? [])]);
        return {
          contratos: [],
          facturas: [],
          pagos: [],
          marcasAguaNuevas: op.marcasAgua,
          topeAlcanzado: false,
          truncado: { contratos: false, facturas: false, pagos: false },
          paginasConsultadas: 1,
        };
      },
    });
    expect(pendientesDespues).toEqual([[]]);
  });

  test("leerUltimaSincronizacionSecop exige workspaceId y devuelve null cuando falta", async () => {
    const wsA = await base.crearWorkspace("Corte vivo ws A");
    const wsB = await base.crearWorkspace("Corte vivo ws B");
    await sincronizarCorteSecop({
      workspaceId: wsA,
      origen: "manual",
      consultar: async () => loteBase(),
    });

    expect(await leerUltimaSincronizacionSecop(wsA)).not.toBeNull();
    expect(await leerUltimaSincronizacionSecop(wsB)).toBeNull();
    expect(await leerUltimaSincronizacionSecop(undefined)).toBeNull();
    expect(await leerUltimaSincronizacionSecop("")).toBeNull();
  });
});
