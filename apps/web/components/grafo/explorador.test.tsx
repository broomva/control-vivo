import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { red } from "@/lib/grafo/modelo";
import { casosSecop, corte as corteSecop } from "@/lib/grafo/secop";
import { Explorador, Ficha } from "./explorador";

test("cada enlace SECOP en el explorador abre en nueva pestaña con noopener y muestra fuente y corte", () => {
  const corte = corteSecop;
  const caso = casosSecop().find((c) => c.url?.includes("secop.gov.co"));
  if (!caso) throw new Error("Falta un contrato con enlace a SECOP");
  const { nodos } = red(caso);
  const nodoContrato = nodos.find((n) => n.id === "contrato") ?? nodos[0];

  const fichaHtml = renderToStaticMarkup(
    <Ficha caso={caso} n={nodoContrato} corte={corte} buscar={() => {}} />,
  );
  const enlaces = [...fichaHtml.matchAll(/<a\b([^>]*)>/g)].map((m) => m[1]);
  const externos = enlaces.filter((attrs) =>
    /href="https:\/\/(?:community\.secop\.gov\.co|www\.datos\.gov\.co)/.test(
      attrs,
    ),
  );
  expect(externos.length).toBeGreaterThan(0);
  for (const attrs of externos) {
    expect(attrs).toContain('target="_blank"');
    expect(attrs).toMatch(/rel="[^"]*\bnoopener\b[^"]*"/);
  }
  expect(fichaHtml).toContain(`Fuente: ${caso.origen} · corte ${corte}`);

  const vistaHtml = renderToStaticMarkup(
    <Explorador
      inicial={caso}
      posicion={0}
      cantidad={1}
      corte={corte}
      mesa={[]}
      cargarPublicos={async () => [caso]}
    />,
  );
  expect(vistaHtml).toContain(
    `${caso.origen} · <time dateTime="${corte}" class="font-mono">${corte}</time>`,
  );
});
