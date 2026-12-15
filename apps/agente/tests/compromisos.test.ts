import { expect, test } from "bun:test";
import {
  type Compromiso,
  operarCompromisos,
  revisarCompromisos,
} from "../agent/lib/compromisos";
import type { AlertaMaterial } from "../agent/lib/proactivo";

const ahora = Date.UTC(2026, 11, 15, 10);
const hora = 3_600_000;
const en = (horas: number) => new Date(ahora + horas * hora).toISOString();
function agenda(): Parameters<typeof operarCompromisos>[0] {
  return { modo: "delegado", compromisos: [] };
}
const crear = {
  accion: "crear",
  tema: "entrega",
  motivo: "Revisar recibido pendiente",
  disparador: "evento",
  vence: en(24),
} as const;
function material(
  id: string,
  tiempo: number,
  contrato = "CO1.PCCNTR.1234567",
): AlertaMaterial {
  return {
    alerta: {
      id,
      creadoEn: en(tiempo),
      codigo: "SIN_RECIBIDO",
      nivel: "bloqueo",
      mensaje: "Pendiente",
    },
    montoCop: null,
    referenciaContrato: contrato,
    motivoMaterial: "bloqueo",
  };
}

test("modo reactivo impide crear y aplazar, pero permite inspeccionar y cancelar", () => {
  const e = agenda();
  operarCompromisos(e, crear, ahora);
  const id = e.compromisos[0].id;
  e.modo = "reactivo";
  expect(operarCompromisos(e, crear, ahora).ok).toBe(false);
  expect(
    operarCompromisos(e, { accion: "aplazar", id, desde: en(2) }, ahora).ok,
  ).toBe(false);
  expect(operarCompromisos(e, { accion: "listar" }, ahora)).toMatchObject({
    compromisos: [{ id, activo: false }],
  });
  expect(operarCompromisos(e, { accion: "cancelar", id }, ahora).ok).toBe(true);
  expect(
    revisarCompromisos(e.compromisos, [material("a", 1)], ahora + hora),
  ).toEqual([]);
});

test("la revisión con fecha genera un resultado consultable aun sin hallazgos, sin reproducir horas perdidas", () => {
  const e = agenda();
  const pedido = {
    ...crear,
    disparador: "fecha",
    desde: en(1),
    revisiones: 2,
    cadaMinutos: 60,
  } as const;
  operarCompromisos(e, pedido, ahora);
  const visitas: Compromiso[] = [];
  const revisar = (h: number) =>
    revisarCompromisos(e.compromisos, [], ahora + h * hora, (c) =>
      visitas.push(structuredClone(c)),
    );
  revisar(0.5);
  expect(visitas.length).toBe(0);
  expect(revisar(3.5)).toEqual([]);
  revisar(3.5);
  expect(visitas).toMatchObject([
    { desde: en(4), restantes: 1, ultima: { en: en(3.5), coincidencias: 0 } },
  ]);
  revisar(4);
  revisar(5);
  expect(visitas).toHaveLength(2);
  expect(
    operarCompromisos(e, { accion: "listar" }, ahora + 5 * hora),
  ).toMatchObject({
    compromisos: [{ activo: false, ultima: { en: en(4), coincidencias: 0 } }],
  });
});

test("vigila solo el contrato y tema pedidos, sin reactivar eventos anteriores, resueltos, futuros o duplicados", () => {
  const e = agenda();
  const pedido = { ...crear, contrato: "CO1.PCCNTR.1234567", revisiones: 2 };
  operarCompromisos(e, pedido, ahora);
  expect(operarCompromisos(e, pedido, ahora + 1)).toMatchObject({
    ok: true,
    existente: true,
  });
  expect(operarCompromisos(e, { ...pedido, vence: en(48) }, ahora + 1).ok).toBe(
    false,
  );
  expect(e.compromisos.length).toBe(1);
  const resuelta = material("b", 1);
  resuelta.alerta.estado = "resuelta";
  const otra = material("c", 1);
  otra.alerta.codigo = "FACTURA_DUPLICADA";
  const hallazgo = material("a", 1);
  const eventos = [
    material("pasada", -1),
    resuelta,
    otra,
    material("distinta", 1, "CO1.PCCNTR.1234568"),
    material("futura", 3),
    hallazgo,
  ];
  expect(revisarCompromisos(e.compromisos, eventos, ahora + hora)).toEqual([
    hallazgo,
  ]);
  expect(revisarCompromisos(e.compromisos, eventos, ahora + 2 * hora)).toEqual(
    [],
  );
  expect(e.compromisos[0].restantes).toBe(1);
  expect(revisarCompromisos(e.compromisos, eventos, ahora + 24 * hora)).toEqual(
    [],
  );
});

test("aplazar pospone eventos y fecha; un evento consume la revisión de ambos y los filtros solapados no duplican envíos", () => {
  const e = agenda();
  operarCompromisos(e, { ...crear, disparador: "ambos", desde: en(2) }, ahora);
  const id = e.compromisos[0].id;
  expect(
    operarCompromisos(e, { accion: "aplazar", id, desde: en(1) }, ahora).ok,
  ).toBe(false);
  expect(
    operarCompromisos(e, { accion: "aplazar", id, desde: en(4) }, ahora).ok,
  ).toBe(true);
  expect(
    revisarCompromisos(e.compromisos, [material("a", 1)], ahora + 2 * hora),
  ).toEqual([]);
  expect(e.compromisos[0].restantes).toBe(1);
  operarCompromisos(
    e,
    {
      ...crear,
      motivo: "Control adicional del recibido",
      disparador: "ambos",
      desde: en(8),
    },
    ahora + hora,
  );
  operarCompromisos(e, crear, ahora + hora);
  expect(e.compromisos).toHaveLength(3);
  const alerta = material("nueva", 5);
  expect(revisarCompromisos(e.compromisos, [alerta], ahora + 5 * hora)).toEqual(
    [alerta],
  );
  expect(e.compromisos.every((c) => c.restantes === 0)).toBe(true);
});

test("límites, privacidad, fechas y campos no autorizados fallan cerrados", () => {
  const e = agenda();
  for (const cambio of [
    { motivo: "Averiguar documento 12345678" },
    { contrato: "AGU-01" },
    { contrato: "CO.1234567890" },
    { vence: en(91 * 24) },
    { vence: en(-1) },
    { desde: en(25) },
    { revisiones: 31 },
    { disparador: "fecha" as const },
    {
      disparador: "fecha" as const,
      desde: en(2),
      revisiones: 2,
      cadaMinutos: 59,
    },
    { destinatario: "ajeno" },
  ]) {
    expect(operarCompromisos(e, { ...crear, ...cambio }, ahora).ok).toBe(false);
  }
  expect(e.compromisos).toHaveLength(0);
  for (const letra of "abcdefghijkl") {
    expect(
      operarCompromisos(
        e,
        { ...crear, motivo: `${crear.motivo} ${letra}` },
        ahora,
      ).ok,
    ).toBe(true);
  }
  expect(operarCompromisos(e, crear, ahora).ok).toBe(false);
  revisarCompromisos(e.compromisos, [material("a", 1)], ahora + hora);
  expect(operarCompromisos(e, crear, ahora + 2 * hora).ok).toBe(true);
  expect(e.compromisos).toHaveLength(12);
});
