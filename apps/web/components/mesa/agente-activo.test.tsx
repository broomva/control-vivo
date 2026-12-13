import { expect, test } from "bun:test";
import {
  CRON_RONDA_AGENTE,
  RONDA_AGENTE_MINUTOS,
} from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import type { NotaAgente } from "@/lib/lecturas";
import { AgenteSiempreActivo, enlacesDeReferencias } from "./agente-activo";

const nota = (parcial: Partial<NotaAgente> = {}): NotaAgente => ({
  eventoId: "e1",
  resumen: "Se abrió una alerta por factura duplicada de $1.000.000.",
  referencias: ["origen:schedule:ronda-control", "alerta:FACTURA_DUPLICADA"],
  creadoEn: "2026-12-12T15:10:00.000Z",
  ...parcial,
});
const html = (notas: NotaAgente[], conFondo = true) =>
  renderToStaticMarkup(
    <AgenteSiempreActivo notas={notas} fuente="Mesa" conFondo={conFondo} />,
  );

test("sin notas muestra el estado vacío honesto con la cadencia compartida", () => {
  expect(RONDA_AGENTE_MINUTOS).toBe(10);
  expect(CRON_RONDA_AGENTE).toBe("*/10 * * * *");
  const resultado = html([]);
  expect(resultado).toContain("Agente siempre activo");
  expect(resultado.match(/cada 10 minutos/g)).toHaveLength(1);
  expect(resultado).toContain("Aún no hay notas en esta emergencia.");
  expect(resultado).not.toContain("<ol");
});

test("lista las notas con hora de Bogotá, resumen y enlaces a vistas existentes", () => {
  const resultado = html([
    nota(),
    nota({
      eventoId: "e2",
      resumen: "Rubro congelado sin cambios.",
      referencias: ["rubro:AGU-01", "estado:abc123"],
      creadoEn: "2026-12-12T15:00:00.000Z",
    }),
  ]);
  expect(resultado).toContain("factura duplicada");
  // 15:10 UTC es 10:10 en America/Bogota (UTC-5, sin horario de verano).
  expect(resultado).toMatch(/10:10:00/);
  expect(resultado).toContain('href="/mesa/alertas"');
  expect(resultado).toContain("Alerta FACTURA_DUPLICADA");
  expect(resultado).toContain('href="/mesa#cupos"');
  expect(resultado).toContain("Rubro AGU-01");
  expect(resultado).not.toContain("estado:abc123");
  expect(resultado).not.toContain("origen:");
  expect(resultado).not.toContain("Aún no hay notas");
});

test("muestra los canales: WhatsApp en vivo y avisos proactivos próximamente", () => {
  const resultado = html([]);
  expect(resultado).toContain("WhatsApp");
  expect(resultado).toContain("Conversación en vivo para la ciudadanía");
  expect(resultado).toContain("Avisos proactivos");
  expect(resultado).toContain("Próximamente");
});

test("el texto de una nota se escapa y las referencias raras no generan enlaces", () => {
  const resultado = html([
    nota({
      resumen: "<b>negrita</b>",
      referencias: ["alerta:../../x", "otro:esquema", "rubro:"],
    }),
  ]);
  expect(resultado).not.toContain("<b>");
  expect(resultado).toContain("&lt;b&gt;negrita");
  expect(resultado).not.toContain("/mesa/alertas");
  expect(resultado).not.toContain("/mesa#cupos");
});

test("las referencias repetidas se muestran una sola vez", () => {
  expect(
    enlacesDeReferencias(
      ["rubro:AGU-01", "rubro:AGU-01", "alerta:X1"],
      true,
    ).map((e) => e.etiqueta),
  ).toEqual(["Rubro AGU-01", "Alerta X1"]);
});

test("sin resumen no queda un renglón vacío", () => {
  for (const resumen of ["", "  \n  "]) {
    expect(html([nota({ resumen, referencias: [] })])).toContain(
      "Nota sin resumen.",
    );
  }
});

test("sin fondo enlaza al grafo de la Mesa porque no hay panel de cupos", () => {
  const resultado = html([nota({ referencias: ["rubro:AGU-01"] })], false);
  expect(resultado).toContain('href="/mesa#actores"');
  expect(resultado).not.toContain('href="/mesa#cupos"');
});
