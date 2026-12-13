import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { estadoCupo } from "@control-vivo/ontology";
import { renderToStaticMarkup } from "react-dom/server";
import { instantanea } from "@/lib/atlas/instantanea";
import type { Sismo } from "@/lib/atlas/sismo";
import { formatearCop, formatearPorcentaje } from "@/lib/formato";
import { leerVistaCiudadana, type VistaCiudadana } from "@/lib/vista";
import { WORKSPACE_DEMO } from "../../../../packages/kernel/scripts/seed";
import { prepararBaseDePrueba } from "../../../../packages/kernel/src/pruebas";
import { correrEscenario } from "../../../../scripts/demo/escenario";
import { consultarAlojamiento, ensayarRetiro, resumirCorte } from "./datos";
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

function html(datos: Sismo | null, demo?: VistaCiudadana) {
  return renderToStaticMarkup(
    <Relato
      corte={resumirCorte(datos)}
      retiro={ensayarRetiro(demo)}
      alojamiento={consultarAlojamiento(demo)}
    />,
  );
}

// Excluye atributos (geometría, rutas, clases) y la versión de la licencia.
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
  expect(cifras(salida)).toEqual([
    fecha,
    fecha,
    porcentaje,
    cantidad,
    pesos,
    fecha,
    fecha,
    cantidad,
    pesos,
  ]);
  expect(salida).toContain(
    datos.meta.fuentes.find((f) => f.id === "jbjy-vk9h")?.url ??
      "falta la fuente",
  );
  return salida;
}

test("todas las cifras públicas y las de la conversación siguen al lector, incluso si cambia el corte", async () => {
  const datos = await publicado();
  const antes = esperarSecop(datos);
  const fila = datos.contratos[0];
  datos.meta.corteDatos = "2031-02-03";
  datos.contratos = [
    "Contratación directa",
    "Contratación Directa (con ofertas)",
    "Otra",
  ].map((modalidad, i) => ({
    ...fila,
    modalidad,
    valorCop: String(9007199254740993n + BigInt(i)),
  }));
  expect(esperarSecop(datos)).not.toBe(antes);
});

test("ningún dato del proveedor natural llega al HTML ni al mapa", async () => {
  const datos = await publicado();
  const nombre = "Persona Centinela";
  const documento = "99123456780";
  datos.contratos[0].proveedor = { tipo: "natural", nombre, id: documento };
  for (const texto of [html(datos), JSON.stringify(resumirCorte(datos))]) {
    expect(texto).not.toContain(nombre);
    expect(texto).not.toContain(documento);
  }
});

test("la invitación a escribir está apagada y el relato se lee sin animación ni datos", () => {
  const texto = html(null);
  expect(WHATSAPP).toBeNull();
  expect(texto).not.toMatch(/wa\.me|whatsapp\.com|Consultar por WhatsApp/);
  expect(cifras(texto)).toEqual([]);
  for (const parte of [
    "Comprar hoy",
    "mis nietos",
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

test("el retiro usa saldos públicos y estadoCupo, sin filtrar personas ni inventar entregas", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const semilla = Bun.spawn(["bun", "packages/kernel/scripts/seed.ts"], {
      cwd: join(import.meta.dir, "../../../.."),
      env: { ...process.env, CONTROL_VIVO_SCHEMA: base.esquema },
      stdout: "pipe",
      stderr: "pipe",
    });
    expect(await semilla.exited).toBe(0);
    expect((await correrEscenario({ hoy: "2026-12-12" })).ok).toBe(true);
    const demo = await leerVistaCiudadana(WORKSPACE_DEMO, {});
    if (!demo) throw new Error("Sin Vista Ciudadana");
    const compra = demo.compras.find(
      (c) => c.rubroNombre === "Alojamiento temporal",
    );
    if (!compra) throw new Error("Sin alojamiento");
    expect(html(null, demo)).toContain(`#compra-${compra.compraId}`);
    expect(html(null, demo)).toContain("aún no está registrada");
    compra.entrega = "recibido";
    expect(html(null, demo)).toContain("Ya hay un recibido");
    const r = demo.tablero.rubros.find((r) => r.nombre === "Educación");
    if (!r) throw new Error("Sin rubro para el ensayo");
    const aporte = demo.vista.opciones.aportantes.find((a) => a.tipo === "ong");
    if (!aporte) throw new Error("Sin aporte público");
    for (const monto of [aporte.comprometidoCop, "240123456"]) {
      aporte.comprometidoCop = monto;
      const total = BigInt(demo.tablero.totalComprometidoCop);
      const nuevo = total - BigInt(monto);
      const calculo = estadoCupo(nuevo, {
        topeBps: r.topeBps,
        apartadaCop: BigInt(r.apartadaCop),
        contratadaCop: BigInt(r.contratadaCop),
        pagadaCop: BigInt(r.pagadaCop),
      });
      const fecha = new Intl.DateTimeFormat("es-CO", {
        timeZone: "America/Bogota",
        dateStyle: "medium",
      }).format(new Date(demo.tablero.actualizadoEn));
      const pesos = [
        monto,
        total,
        nuevo,
        r.topeCop,
        calculo.topeCop,
        calculo.usadoCop,
        calculo.sinRespaldoCop,
      ].map((v) => formatearCop(String(v)));
      expect(cifras(html(null, demo))).toEqual(
        cifras([fecha, formatearPorcentaje(r.topeBps), ...pesos].join(" ")),
      );
    }
  } finally {
    await base.cerrar();
  }
}, 30000);
