# Tablero vivo: what the data is and how to show it (orchestrator analysis, Sun 01:45 COT)

All the numbers below come from `apps/web/public/datos/sismo/*.json` at main 963e122 (corte 2026-12-12). The UI computes every number from the files and hard-codes none of them.

## 1. Data inventory → question it answers → best form

| Data (file) | Size | Question it answers | Form |
|---|---|---|---|
| `meta.json` totales | value 237,978,857,557 · invoiced 27,443,916,214 · paid 20,177,191,226 COP; 979 contracts, 123 entities, 74 municipalities, 143 legal-entity suppliers | How far has the money moved from signature to payment? | **Hero KPI strip + horizontal funnel bar** (signed → invoiced → paid), with the computed % shown directly on the bar |
| `flujo.json` | 6 layers (fuente→orden→entidad→modalidad→tipo→estado), 43 nodes, 97 links | Where does the money come from and where does it go? | **Sankey**, full width. Label the nodes; links are tinted by source layer; hover shows the COP value and the number of contracts |
| `semanas.json` | 17 weeks | How fast is it moving? | **Weekly columns/area** of signed vs invoiced vs paid, on a shared axis, with the week of the earthquake marked |
| `reproduccion.json` porSemana / totales | 979 contracts: 13 blocked, 30 in review, 936 not evaluated (761 natural persons, 124 without a rubro mapping, 38 incomplete records, 13 with zero amount) | What would Control Vivo have done on real contracts, and how much could it see? | **Stacked bar of decisions by week**, plus a **coverage waffle or stacked bar** that shows "not evaluated" honestly by reason. Coverage is a feature, not something to hide |
| `reglas.json` | 6 rules, evaluated vs flagged | Which checks fire, and on how much? | **Small multiples**: one row per rule showing evaluated, flagged, the description and an example link |
| `territorio.json` + `necesidad.json` | 74 municipalities with spend; 477 with IPM, households, housing without water or power | Does the money go where the need is? | **Map** (existing `mapa.tsx`) + **scatter**: need (IPM or affected housing) against value per household, labelled points for the top municipalities. State it as a fact, never as an accusation |
| `proveedores.json` | 143 suppliers with value, paid, signals and RUES state | Who receives it? Is it concentrated? | **Ranked bar** (top 15) with neutral signal badges + a **concentration curve** (share held by the top-N suppliers) |
| `reproduccion.json` porEntidad | 123 entities | Who buys? | Ranked bar, linked to the graph |
| `competencia.json` | 968 processes: offers received, modality | How much competition was there? | **Histogram of offers per process** + modality split |
| `adiciones` / `suspensiones` / `garantias` / `entregas` / `cdp` / `facturas` / `pagos` | 979 / 13 / 72 / 33 / 953 / 813 / 590 | Is execution on track? | **Lifecycle strip**: per stage, records found vs contracts (CDP in SIIF → garantía → entrega → factura → pago), plus additions and suspensions as counts |
| `inversion.json` | 127 BPIN projects | Which projects are being funded? | Bar by sector, linked to contracts |
| Mesa workspace (`leerTablero`, alertas, acciones, espina) | live Postgres | What does my team have to decide right now? | Cupo-by-rubro stacked bars (keep their semantics) + **decision cards** |
| Agent (`agente_mensajes` metadata) | live | What did the always-on agent do? | Small activity sparkline by hour, plus counts by kind. No phone numbers, hashes or message text |
| Ontology (all of the above) | — | Who is connected to whom, and how does the money move? | **Actors graph** (L12): typed nodes, edges carrying COP, follow-the-money path |

## 2. Dashboard structure (`/mesa`), narrative order like the landing

0. **Header:** the workspace name, the data cut date, a sources chip (SECOP II, RUES, DANE…, from `meta.fuentes`), and Refrescar.
1. **Estado:** the KPI strip and the signed → invoiced → paid funnel.
2. **Lo que decide la Mesa** (operational, first for a logged-in official): cupo by rubro on the left (8/12) and decision cards on the right (4/12): open alerts, pending actions, items in review.
3. **Ruta del dinero:** the Sankey, full width.
4. **Territorio:** the map (7/12) beside the need-vs-spend scatter (5/12).
5. **Actores:** L12's graph, full width, at least 520 px tall.
6. **Control:** coverage on the left, the rules small multiples on the right, and the weekly decisions timeline below.
7. **Ejecución y competencia:** the lifecycle strip and the offers histogram.
8. **Agente:** the activity panel.

Each panel carries one big number, a muted label and a source line with a "Ver detalle" link to the matching `/mesa/atlas?vista=…` deep view. That is progressive disclosure: the dashboard summarises and the Atlas deep views stay available.

## 3. Visual rules

- **Liquid glass, from `components/landing/relato.css`:** translucent panels (backdrop-filter blur and saturate), soft 1 px light borders, layered depth over a subtle gradient field. Glass is for containers only; never put text on busy glass.
- **Colour has meaning.** One hue per entity type (shared with L12: fuente, entidad, contrato, proveedor, municipio, factura/pago). The decision states keep the existing tokens: pagada, contratada, apartada, libre, sin respaldo. Signals use one neutral attention colour, never red-alarm styling.
- **Charts:**
  - Label values and series directly instead of using legends where possible.
  - Value axes on bars start at zero.
  - Format COP compactly (e.g. "$237,9 mil M") and show the full value in the tooltip.
  - Use tabular numerals.
  - No 3D, no pie charts beyond 3 slices.
- **Motion:** the flow animates only on hover or focus; `prefers-reduced-motion` turns it off.
- **Layout:** a 12-column grid at 1440 and a single column at 390 with 44 px targets. Every chart has a text alternative (a summary sentence or a table toggle).
- **Copy:** Spanish, neutral, with no "demo" label. Names appear as the source publishes them; a digits-only name is blanked via `partePublica`.
