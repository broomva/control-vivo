import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { fondos } from "@/lib/atlas/fondos";
import { instantanea } from "@/lib/atlas/instantanea";
import { conFactura, conPago, proveedor, type Sismo } from "@/lib/atlas/sismo";
import { formatearCop } from "@/lib/formato";
import { resumirCorte } from "./datos";
import { Relato, WHATSAPP } from "./relato";

async function publicado() {
  const datos = await instantanea((archivo) =>
    readFile(
      join(import.meta.dir, "../../public/datos/sismo", `${archivo}.json`),
      "utf8",
    ),
  );
  if (!datos) throw new Error("Falta la instantánea del Atlas");
  return datos;
}

function html(datos: Sismo | null) {
  return renderToStaticMarkup(<Relato corte={resumirCorte(datos)} />);
}

// Se excluyen los atributos de geometría y rutas, y la versión de la licencia.
function cifras(marcado: string) {
  return (
    marcado
      .replace(/<aside[\s\S]*?<\/aside>/g, "")
      .replace(/<[^>]+>/g, " ")
      .match(/\d+(?:[.,/-]\d+)*/g) ?? []
  );
}
function esperarSecop(datos: Sismo) {
  const filas = datos.contratos.filter((c) => c.plataforma !== "secop_i");
  const total = filas.reduce((t, c) => t + BigInt(c.valorCop), 0n);
  const cantidad = String(filas.length);
  const directos = filas.filter((c) =>
    /^Contratación directa( \(con ofertas\))?$/i.test(c.modalidad),
  );
  const porcentaje = ((100 * directos.length) / filas.length)
    .toFixed(1)
    .replace(".", ",");
  const pesos = formatearCop(total.toString()).slice(2);
  const fecha = datos.meta.corteDatos.slice(0, 10);
  const salida = html(datos);
  const albergue = filas.find((c) =>
    c.objeto?.toLowerCase().includes("instalacion de albergue temporal"),
  );
  const monto = albergue ? formatearCop(albergue.valorCop).slice(2) : "";
  const fuentes = albergue
    ? fondos(datos.flujo, [albergue], false)
        .nodos.filter((n) => n.capa === "fuente" && n.valorCop !== "0")
        .map((n) => formatearCop(n.valorCop).slice(2))
    : [];
  const registros = datos.proveedores.filter(
    (p) =>
      p.senales.some((s) => s.codigo === "REGISTRO_SECOP_POSTERIOR") &&
      filas.some(
        (c) => c.proveedor.tipo === "juridica" && c.proveedor.id === p.nit,
      ),
  );
  expect(cifras(salida)).toEqual([
    fecha,
    fecha,
    fecha,
    porcentaje,
    cantidad,
    pesos,
    fecha,
    ...fuentes,
    ...(albergue ? [...cifras(albergue.entidad.nombre), monto] : []),
    fecha,
    ...(albergue
      ? [
          ...cifras(albergue.entidad.nombre),
          ...cifras(proveedor(albergue)),
          monto,
        ]
      : []),
    fecha,
    ...(registros.length ? [String(registros.length)] : []),
    fecha,
    ...(registros.length ? [String(registros.length)] : []),
    fecha,
    cantidad,
    pesos,
    fecha,
    ...(albergue ? [monto] : []),
    ...(albergue && conFactura(albergue)
      ? [formatearCop(albergue.facturadoCop).slice(2)]
      : []),
    ...(albergue && conPago(albergue)
      ? [formatearCop(albergue.pagadoCop).slice(2)]
      : []),
    fecha,
    ...(albergue ? [albergue.firmadoEn.slice(0, 10)] : []),
  ]);
  expect(salida).toContain('href="https://www.datos.gov.co/d/jbjy-vk9h"');
  expect(salida).not.toContain("jbjy-vk9h.json");
  expect(salida).not.toMatch(
    /demo|fictici|ejemplo|Ladera Nueva|WORKSPACE_DEMO/i,
  );
  return salida;
}

test("cada cifra sigue el corte y la selección de SECOP II", async () => {
  const datos = await publicado();
  const antes = esperarSecop(datos);
  const compra = datos.contratos.find((c) =>
    c.objeto?.includes("INSTALACION DE ALBERGUE TEMPORAL"),
  );
  if (!compra) throw new Error("Falta el contrato de albergue");
  compra.facturadoCop = "1200000";
  compra.pagadoCop = "500000";
  expect(esperarSecop(datos)).not.toBe(antes);
  compra.pagoDisponible = false;
  compra.facturacionDisponible = false;
  expect(esperarSecop(datos)).toContain("Sin reporte");
  const fila = datos.contratos[0];
  datos.meta.corteDatos = "2031-02-03";
  datos.contratos = [
    "Contratación directa",
    "Contratación Directa (con ofertas)",
    "Otra",
  ].map((modalidad, i) => ({
    ...fila,
    modalidad,
    objeto: null,
    valorCop: String(9007199254740993n + BigInt(i)),
  }));
  datos.contratos.push({ ...fila, plataforma: "secop_i" });
  expect(esperarSecop(datos)).not.toBe(antes);
});

test("el contrato usa la misma publicación de nombres y el mismo flujo que el Atlas", async () => {
  const datos = await publicado();
  const c = datos.contratos.find((c) =>
    c.objeto?.includes("INSTALACION DE ALBERGUE TEMPORAL"),
  );
  if (!c) throw new Error("No se encontró el contrato de albergue del corte");
  const corte = resumirCorte(datos);
  expect(corte?.albergue?.entidad).toBe(c.entidad.nombre);
  expect(corte?.albergue?.proveedor).toBe(proveedor(c));
  expect(corte?.albergue?.enlace).toBe(c.url);
  expect(corte?.senal?.cantidad).toBeGreaterThan(0);
  c.proveedor = {
    tipo: "natural",
    nombre: "Persona Centinela",
    id: "99123456780",
  };
  c.entidad.nombre = "ENTIDAD CENTINELA";
  const salida = html(datos);
  expect(salida).toContain(c.entidad.nombre);
  expect(salida).toContain(proveedor(c));
  expect(salida).not.toContain(c.proveedor.id);
  if (proveedor(c) !== c.proveedor.nombre)
    expect(salida).not.toContain("Persona Centinela");
  expect(JSON.stringify(resumirCorte(datos)?.sedes)).not.toContain(
    "Persona Centinela",
  );
  datos.proveedores = [];
  expect(resumirCorte(datos)?.senal).toBeNull();
  c.url = "javascript:alert(1)";
  expect(resumirCorte(datos)?.albergue).toBeNull();
});

test("sin corte se mantienen la explicación y los controles, sin atribuir cifras o datos de muestra", () => {
  const texto = html(null);
  expect(WHATSAPP).toBeNull();
  expect(texto).not.toMatch(
    /wa\.me|whatsapp\.com|Consultar por WhatsApp|demo|fictici|ejemplo/i,
  );
  expect(cifras(texto)).toEqual([]);
  for (const parte of [
    "Comprar hoy",
    "perdió su casa",
    "quién revisó",
    "aportes públicos y privados",
    "Cambia el cupo",
    "ontología",
    "Factura duplicada",
    "quien aprueba",
    "registro encadenado",
    "Cuándo entregan",
  ])
    expect(texto).toContain(parte);
});
