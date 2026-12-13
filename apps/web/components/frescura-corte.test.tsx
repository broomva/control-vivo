import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  formatearFrescuraSecop,
  leerUltimaSincronizacionPublica,
} from "@/lib/corte";
import { FrescuraCorte } from "./frescura-corte";

describe("frescura del corte de SECOP II", () => {
  test("formatea el tiempo transcurrido en minutos desde el último recibo", () => {
    const ahora = new Date("2026-12-12T15:30:00.000Z");
    expect(formatearFrescuraSecop("2026-12-12T15:18:00.000Z", ahora)).toBe(
      "Actualizado desde SECOP II hace 12 min",
    );
    expect(formatearFrescuraSecop("2026-12-12T15:30:00.000Z", ahora)).toBe(
      "Actualizado desde SECOP II hace 0 min",
    );
    expect(formatearFrescuraSecop("2026-12-12T14:00:00.000Z", ahora)).toBe(
      "Actualizado desde SECOP II hace 1 h 30 min",
    );
    expect(formatearFrescuraSecop("2026-12-12T13:30:00.000Z", ahora)).toBe(
      "Actualizado desde SECOP II hace 2 h",
    );
    expect(formatearFrescuraSecop("2026-12-10T15:30:00.000Z", ahora)).toBe(
      "Actualizado desde SECOP II hace 2 días",
    );
  });

  test("devuelve nulo cuando no hay recibo o la fecha es inválida", () => {
    expect(formatearFrescuraSecop(null)).toBeNull();
    expect(formatearFrescuraSecop(undefined)).toBeNull();
    expect(formatearFrescuraSecop("fecha-mala")).toBeNull();
  });

  test("FrescuraCorte muestra la actualización desde SECOP II cuando hay recibo y el respaldo cuando falta", () => {
    const ahora = new Date("2026-12-12T15:30:00.000Z");
    const conRecibo = renderToStaticMarkup(
      <FrescuraCorte
        sincronizadoEn="2026-12-12T15:23:00.000Z"
        respaldo="SECOP II · Corte del 2026-12-12"
        ahora={ahora}
      />,
    );
    expect(conRecibo).toContain("Actualizado desde SECOP II hace 7 min");
    expect(conRecibo).toContain('dateTime="2026-12-12T15:23:00.000Z"');

    const sinRecibo = renderToStaticMarkup(
      <FrescuraCorte
        sincronizadoEn={null}
        respaldo="SECOP II · Corte del 2026-12-12"
        ahora={ahora}
      />,
    );
    expect(sinRecibo).toBe("SECOP II · Corte del 2026-12-12");
  });

  test("leerUltimaSincronizacionPublica devuelve null si no hay workspace configurado", async () => {
    const prevCorte = process.env.CONTROL_VIVO_CORTE_WORKSPACE;
    const prevAgente = process.env.CONTROL_VIVO_AGENTE_WORKSPACE;
    delete process.env.CONTROL_VIVO_CORTE_WORKSPACE;
    delete process.env.CONTROL_VIVO_AGENTE_WORKSPACE;
    try {
      expect(await leerUltimaSincronizacionPublica()).toBeNull();
    } finally {
      if (prevCorte !== undefined)
        process.env.CONTROL_VIVO_CORTE_WORKSPACE = prevCorte;
      if (prevAgente !== undefined)
        process.env.CONTROL_VIVO_AGENTE_WORKSPACE = prevAgente;
    }
  });
});
