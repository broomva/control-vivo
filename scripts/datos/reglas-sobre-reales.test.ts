import { expect, test } from "bun:test";
import {
  actividadAfinARubro,
  alertaActividadProveedor,
} from "@control-vivo/ontology";
import { leerPublicado } from "./publicar";
import { generar, leerCorte } from "./reglas-sobre-reales";
import { rubroDe } from "./rubros";

test("los contratos reales de demolición con CIIU 4290 no generan una alerta de actividad", async () => {
  const d = await leerCorte();
  const proveedores = new Map(d.proveedores.map((p) => [p.nit, p.ciiu]));
  const casos = d.contratos.filter(
    (c) =>
      proveedores.get(c.proveedor.id) === "4290" && rubroDe(c) === "ESCOMBROS",
  );
  expect(casos.length).toBeGreaterThan(0);
  for (const c of casos) {
    expect(c.objeto).toMatch(/demolici[oó]n/i);
    expect(actividadAfinARubro("4290", rubroDe(c))).toBe(true);
    expect(alertaActividadProveedor("4290", rubroDe(c))).toBeNull();
  }
});

test("regenera el archivo publicado sin red ni espacio sembrado y verifica cada ejemplo", async () => {
  const datos = await leerCorte();
  const informe = await generar(datos);
  expect(informe).toEqual(await leerPublicado("reglas.json"));
  expect(informe.corteDatos).toBe(datos.corteDatos);
  expect(informe.rotulo).toBe(
    "Reglas de Control Vivo aplicadas a registros públicos reales",
  );
  expect(informe.reglas.map((r) => r.regla)).toEqual([
    "EMPRESA_RECIENTE",
    "SOBRECOSTO",
    "FACTURA_DUPLICADA",
    "ENTREGA_PARCIAL",
    "COBERTURA_FUENTES",
    "PROVEEDOR_ACTIVIDAD_AJENA",
  ]);
  const porId = new Map(datos.contratos.map((c) => [c.id, c]));
  for (const r of informe.reglas) {
    expect(r.nombre.trim()).toBeTruthy();
    expect(r.marcados).toBeLessThanOrEqual(r.evaluados);
    expect(r.ejemplos).toHaveLength(Math.min(3, r.marcados));
    if (!r.evaluados) {
      if (!("motivo" in r) || !r.motivo) throw new Error("Falta motivo");
      const { motivoCorto, motivo }: { motivoCorto?: string; motivo: string } =
        r;
      const breve = motivoCorto ?? motivo;
      expect(breve.length).toBeGreaterThan(0);
      expect(breve.length).toBeLessThanOrEqual(90);
    }
    for (const e of r.ejemplos) {
      const c = porId.get(e.contrato);
      if (!c?.proveedor.nombre || !c.url)
        throw new Error("Ejemplo sin nombre o expediente del contrato");
      expect(e.entidad).toBe(c.entidad.nombre);
      expect(e.proveedor).toBe(c.proveedor.nombre);
      expect(/^[\d.\-\s]{6,}$/.test(e.proveedor)).toBe(false);
      expect(e.valor).toBe(c.valorCop);
      expect(e.fecha).toBe(c.firmadoEn);
      expect(e.fuente_url).toBe(c.url);
      expect(e.fuente.conjunto).toBe(e.conjunto);
      expect(e.fuente.url).toBe(`https://www.datos.gov.co/d/${e.conjunto}`);
      expect(e.hechoCorto.length).toBeGreaterThan(0);
      expect(e.hechoCorto.length).toBeLessThanOrEqual(90);
      expect(`${e.hecho} ${e.hechoCorto}`).not.toMatch(
        /\b(fraude|corrupción|culpable|delito|ilegal|demo)\b/i,
      );
    }
  }
});

test("la coincidencia parcial de números no confirma duplicados y el total del contrato no es precio unitario", async () => {
  const d = await leerCorte();
  const { reglas } = await generar(d);
  const factura = reglas.find((r) => r.regla === "FACTURA_DUPLICADA");
  expect(factura).toMatchObject({ revisados: d.facturas.length });
  expect(factura?.descripcion).toContain(
    `${d.facturas.length} filas revisadas`,
  );
  for (const codigo of ["FACTURA_DUPLICADA", "SOBRECOSTO"]) {
    expect(reglas.find((r) => r.regla === codigo)).toMatchObject({
      evaluados: 0,
      marcados: 0,
      ejemplos: [],
    });
  }
  const recibo = reglas.find((r) => r.regla === "ENTREGA_PARCIAL");
  expect(recibo?.evaluados).toBeGreaterThan(0);
  expect(recibo?.evaluados).toBeLessThan(d.entregas.length);
});

test("mutación del corte en memoria: al retirar el desglose de financiación cambia el conteo de cobertura", async () => {
  const d = await leerCorte();
  const cobertura = async () => {
    const r = (await generar(d)).reglas.find(
      (r) => r.regla === "COBERTURA_FUENTES",
    );
    if (!r) throw new Error("Falta la regla de cobertura");
    return r;
  };
  const previo = await cobertura();
  const id = previo.ejemplos[0].contrato;
  const c = d.contratos.find((c) => c.id === id);
  if (!c) throw new Error("Falta contrato marcado");
  // Conservar todas las filas para verificar también el cruce de facturas.
  // Retirar solo el desglose evita confundir ausencia de datos con saldo cero.
  for (const key of Object.keys(c.fuentes) as (keyof typeof c.fuentes)[])
    c.fuentes[key] = "0";
  const posterior = await cobertura();
  expect(posterior.marcados).toBe(previo.marcados - 1);
  expect(posterior.evaluados).toBe(previo.evaluados - 1);
  expect(posterior.ejemplos.some((e) => e.contrato === id)).toBe(false);
});

test("rechaza insumos de otra versión del corte", async () => {
  const d = await leerCorte();
  await expect(generar({ ...d, huella: "" })).rejects.toThrow(
    "Insumos de otro corte",
  );
});
