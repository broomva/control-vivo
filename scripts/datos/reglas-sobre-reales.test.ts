import { expect, test } from "bun:test";
import { leerPublicado } from "./publicar";
import { generar, leerCorte } from "./reglas-sobre-reales";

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
    "CUPO_EXCEDIDO",
    "PROVEEDOR_ACTIVIDAD_AJENA",
  ]);
  const porId = new Map(datos.contratos.map((c) => [c.id, c]));
  for (const r of informe.reglas) {
    expect(r.nombre.trim()).toBeTruthy();
    expect(r.marcados).toBeLessThanOrEqual(r.evaluados);
    expect(r.ejemplos).toHaveLength(Math.min(3, r.marcados));
    if (!r.evaluados) expect("motivo" in r && Boolean(r.motivo)).toBe(true);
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
      expect(e.hecho).not.toMatch(
        /\b(fraude|corrupción|culpable|delito|ilegal|demo)\b/i,
      );
    }
  }
});

test("la coincidencia parcial de números no confirma duplicados y el total del contrato no es precio unitario", async () => {
  const d = await leerCorte();
  const { reglas } = await generar(d);
  const factura = reglas.find((r) => r.regla === "FACTURA_DUPLICADA");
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

test("mutación del corte en memoria: al retirar el desglose de financiación cambia el conteo de cupo", async () => {
  const d = await leerCorte();
  const cupo = async () => {
    const r = (await generar(d)).reglas.find(
      (r) => r.regla === "CUPO_EXCEDIDO",
    );
    if (!r) throw new Error("Falta la regla de cupo");
    return r;
  };
  const previo = await cupo();
  const id = previo.ejemplos[0].contrato;
  const c = d.contratos.find((c) => c.id === id);
  if (!c) throw new Error("Falta contrato marcado");
  // Conservar todas las filas para verificar también el cruce de facturas.
  // Retirar solo el desglose evita confundir ausencia de datos con saldo cero.
  for (const key of Object.keys(c.fuentes) as (keyof typeof c.fuentes)[])
    c.fuentes[key] = "0";
  const posterior = await cupo();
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
