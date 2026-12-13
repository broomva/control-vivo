import { expect, test } from "bun:test";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { fondos } from "@/lib/atlas/fondos";
import { instantanea } from "@/lib/atlas/instantanea";
import { conFactura, conPago, proveedor, type Sismo } from "@/lib/atlas/sismo";
import { formatearCop } from "@/lib/formato";
import { resumirCorte } from "./datos";
import { leerReglas, ROTULO_REGLAS } from "./reglas";
import { enlaceWhatsApp, Relato, WHATSAPP } from "./relato";
import { Resultados } from "./resultados";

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
  expect(
    salida.split(
      `${cantidad} contratos que mencionan «sismo» o «terremoto» en SECOP`,
    ),
  ).toHaveLength(3);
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
    cantidad,
    porcentaje,
    cantidad,
    pesos,
    fecha,
    ...fuentes,
    ...(albergue ? [...cifras(albergue.entidad.nombre), monto, fecha] : []),
    fecha,
    ...(albergue
      ? [
          ...cifras(albergue.entidad.nombre),
          fecha,
          ...cifras(proveedor(albergue)),
          ...fuentes,
          ...cifras(albergue.modalidad),
          ...cifras(albergue.justificacion),
          albergue.firmadoEn.slice(0, 10),
          ...cifras(albergue.id),
          monto,
          fecha,
        ]
      : []),
    fecha,
    fecha,
    ...(registros.length ? [String(registros.length)] : []),
    cantidad,
    fecha,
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
    fecha,
    ...(albergue ? [albergue.firmadoEn.slice(0, 10), fecha] : []),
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
  expect(corte?.albergue?.id).toBe(c.id);
  expect(corte?.albergue?.modalidad).toBe(c.modalidad);
  expect(corte?.albergue?.justificacion).toBe(c.justificacion);
  const empresa = datos.proveedores.find((p) => p.nit === c.proveedor.id);
  if (empresa?.estadoMatricula === "ACTIVA") {
    expect(html(datos)).toContain("Matrícula activa");
    expect(html(datos)).toContain(`RUES · corte del ${datos.meta.corteDatos}`);
    empresa.estadoMatricula = null;
    expect(html(datos)).not.toContain("Matrícula activa");
  }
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

test("el agente ofrece una consulta pública por WhatsApp con y sin corte", async () => {
  const destino = new URL(enlaceWhatsApp());
  expect(destino.origin).toBe("https://wa.me");
  expect(destino.pathname).toBe("/12053515343");
  expect([...destino.searchParams]).toEqual([
    ["text", "Hola, quisiera consultar el gasto de la emergencia"],
  ]);
  for (const datos of [await publicado(), null]) {
    const marcado = html(datos);
    const enlaces = marcado
      .match(/<a\b[^>]*>/g)
      ?.filter((a) => a.includes(`href="${WHATSAPP}"`));
    expect(enlaces).toHaveLength(2);
    for (const enlace of enlaces ?? []) {
      expect(enlace).toContain('target="_blank"');
      expect(enlace).toContain('rel="noopener noreferrer"');
    }
    const inicio = marcado.split("</section>")[0];
    expect(inicio).toContain("Pregúntale al agente por WhatsApp");
    for (const url of [WHATSAPP, "/entrar", "/atlas", "/vista"])
      expect(inicio).toContain(`href="${url}"`);

    expect(marcado).toContain(
      'Consultar por WhatsApp <span aria-hidden="true">↗</span>',
    );
    expect(marcado).not.toContain("WhatsApp aún no está disponible");
  }
});

test("sin corte se mantienen la explicación y los controles, sin atribuir cifras o datos de muestra", () => {
  const texto = html(null);
  expect(texto).not.toMatch(/demo|fictici|ejemplo|generada con IA/i);
  expect(cifras(texto)).toEqual([]);
  for (const parte of [
    "Hola, soy el agente de Control Vivo.",
    "Antes de que los funcionarios paguen",
    "sismo de Calima",
    "el proveedor, el presupuesto y lo que se entregó",
    "Soy Ema.",
    "mis nietos y yo dormimos donde mi hermana",
    "quién revisó",
    "el gobierno y los donantes",
    "Límite después del retiro",
    "registros públicos de SECOP y RUES",
    "Factura duplicada",
    "levanta la alerta",
    "Consulta el contrato, las facturas publicadas y el total pagado.",
    "Control Vivo. Control previo, a tiempo y para la gente.",
    "Cuándo entregan",
  ])
    expect(texto).toContain(parte);
});

test("distingue la identidad fiscal de las coincidencias en las filas revisadas", async () => {
  const datos = await publicado();
  const base = {
    regla: "FACTURA_DUPLICADA",
    nombre: "Identidad de la factura",
    descripcion: "Coinciden números en distintas fechas.",
    evaluados: 0,
    marcados: 0,
    motivo: "Falta el CUFE.",
    ejemplos: [],
  };
  const render = async (cambios: object) => {
    const reglas = await leerReglas(datos, async () =>
      JSON.stringify({
        rotulo: ROTULO_REGLAS,
        corteDatos: datos.meta.corteDatos,
        reglas: [{ ...base, ...cambios }],
      }),
    );
    return renderToStaticMarkup(
      <Resultados reglas={reglas} corte={datos.meta.corteDatos} />,
    );
  };
  const sinIdentidad = await render({});
  expect(sinIdentidad).toContain(ROTULO_REGLAS);
  expect(sinIdentidad).toContain(base.descripcion);
  expect(sinIdentidad).toContain(base.motivo);
  expect(sinIdentidad).toContain("El corte no trae el campo");
  expect(sinIdentidad).not.toMatch(
    /sin hallazgos|duplicados comprobados|filas revisadas/i,
  );
  const revisadas = await render({
    revisados: 37,
    motivoCorto: "Falta identidad fiscal.",
  });
  expect(revisadas).toContain("Falta identidad fiscal.");
  expect(revisadas).not.toContain(base.motivo);
  expect(revisadas).toContain("Filas revisadas · 37");
  expect(revisadas).not.toContain("Duplicados comprobados");
  const conIdentidad = await render({
    evaluados: 12,
    marcados: 2,
    revisados: 37,
    motivo: undefined,
  });
  expect(conIdentidad).toContain("Duplicados comprobados · 2");
  expect(conIdentidad).not.toContain("Falta información");
  expect(await render({ motivo: undefined })).not.toContain(ROTULO_REGLAS);
  expect(await render({ regla: "SOBRECOSTO", revisados: 37 })).not.toContain(
    "Filas revisadas",
  );
});

test("las marcas, los pesos y las dos fuentes pertenecen al mismo corte", async () => {
  const datos = await publicado();
  const c = datos.contratos[0];
  const conjunto = "jbjy-vk9h";
  const ejemplo = {
    contrato: c.id,
    fecha: c.firmadoEn,
    valor: c.valorCop,
    entidad: c.entidad.nombre,
    proveedor: "Nombre no publicado",
    hecho: "Diferencia de financiación",
    conjunto,
    fuente: { conjunto, url: "https://www.datos.gov.co/d/jbjy-vk9h" },
    fuente_url: c.url,
  };
  const base = {
    regla: "COBERTURA_FUENTES",
    nombre: "Cobertura de la financiación",
    descripcion: "Compara el valor del contrato y sus fuentes.",
    evaluados: 14,
    marcados: 2,
    ejemplos: [ejemplo],
  };
  const cargar = (cambios: object, corteDatos = datos.meta.corteDatos) =>
    leerReglas(datos, async () =>
      JSON.stringify({
        rotulo: ROTULO_REGLAS,
        corteDatos,
        reglas: [{ ...base, ...cambios }],
      }),
    );
  const render = async (cambios: object) =>
    renderToStaticMarkup(
      <Resultados
        reglas={await cargar(cambios)}
        corte={datos.meta.corteDatos}
      />,
    );
  const resultado = await render({});
  expect(resultado).toContain("2 de 14 para revisión");
  expect(resultado).toContain(c.url.replaceAll("&", "&amp;"));
  expect(resultado).toContain(ejemplo.fuente.url);
  expect(resultado).toContain(ejemplo.hecho);
  expect(
    await render({ ejemplos: [{ ...ejemplo, hechoCorto: "Hecho breve" }] }),
  ).toContain("Hecho breve");
  expect(resultado).toContain(formatearCop(c.valorCop));
  expect(resultado).toContain(proveedor(c));
  expect(resultado).not.toContain(ejemplo.proveedor);
  expect(await render({ marcados: 1, evaluados: 30 })).toContain(
    "1 de 30 para revisión",
  );
  expect(await render({ marcados: 0, ejemplos: [] })).not.toContain(
    "para revisión",
  );
  for (const regla of [
    "EMPRESA_RECIENTE",
    "PROVEEDOR_ACTIVIDAD_AJENA",
    "CUPO_EXCEDIDO",
    "ENTREGA_PARCIAL",
  ]) {
    expect(await cargar({ regla })).toHaveLength(1);
  }
  for (const cambio of [
    { marcados: 0 },
    { marcados: 15 },
    { evaluados: -2 },
    { marcados: 0.5 },
    { regla: "OTRA" },
    ...[
      { fuente_url: "javascript:alert(1)" },
      { fuente_url: datos.contratos[1].url },
      { contrato: "ausente" },
      { valor: "1.2" },
      { fecha: "1999-01-01" },
      { fuente: { conjunto, url: "https://example.org" } },
    ].map((campos) => ({ ejemplos: [{ ...ejemplo, ...campos }] })),
  ])
    expect(await cargar(cambio)).toEqual([]);
  expect(await cargar({}, "1999-01-01")).toEqual([]);
  expect(await leerReglas(datos, async () => "{")).toEqual([]);
  expect(
    await leerReglas(datos, async () => {
      throw Object.assign(new Error("sin archivo"), { code: "ENOENT" });
    }),
  ).toEqual([]);
  expect(await leerReglas(null)).toEqual([]);
});

test("los llamados a la acción y controles usan tiempo presente acorde con el código actual", async () => {
  const rutasInternas = new Set<string>();
  for (const datos of [await publicado(), null]) {
    const marcado = html(datos);
    expect(marcado).not.toMatch(
      /\b(podrá|mostrará|permitirá|estará|ofrecerá|próximamente)\b|WhatsApp aún no está disponible/i,
    );
    expect(marcado).not.toMatch(/[\u2013\u2014]/);
    expect(marcado).toContain("Levanta la alerta si se repite");
    expect(marcado).toContain("Respondo con datos públicos");
    expect(marcado).toContain("Consultas DIAN y RUES simuladas");
    for (const [, href] of marcado.matchAll(/href="(\/[a-z0-9/-]+)"/g)) {
      rutasInternas.add(href);
    }
  }
  expect([...rutasInternas].sort()).toEqual(["/atlas", "/entrar", "/vista"]);
  for (const ruta of rutasInternas) {
    await access(join(import.meta.dir, "../../app", ruta.slice(1), "page.tsx"));
  }
});

test("cada enlace a SECOP o datos.gov.co abre en nueva pestaña con rel noopener y muestra fuente y corte", async () => {
  const datos = await publicado();
  const reglas = await leerReglas(datos);
  const corte = resumirCorte(datos);
  const marcado = renderToStaticMarkup(
    <Relato corte={corte} reglas={reglas} />,
  );
  const enlaces = [...marcado.matchAll(/<a\b([^>]*)>/g)].map((m) => m[1]);
  const secop = enlaces.filter((attrs) =>
    /href="https:\/\/(?:community\.secop\.gov\.co|www\.datos\.gov\.co)/.test(
      attrs,
    ),
  );
  expect(secop.length).toBeGreaterThan(0);
  for (const attrs of secop) {
    expect(attrs).toContain(`target="_blank"`);
    expect(attrs).toMatch(/rel="[^"]*\bnoopener\b[^"]*"/);
  }
  expect(marcado).toContain(`SECOP II · corte ${datos.meta.corteDatos}`);
  expect(marcado).toContain(`Fuente: SECOP II, corte ${datos.meta.corteDatos}`);
  expect(marcado).toContain(`(SECOP II, corte ${datos.meta.corteDatos})`);
  expect(marcado).toContain(`SECOP II, corte ${datos.meta.corteDatos}`);
  const creditos = marcado.match(
    /<aside class="cv-creditos">([\s\S]*?)<\/aside>/,
  )?.[1];
  expect(creditos).toBeDefined();
  expect(creditos).toContain(`href="https://www.datos.gov.co/d/gdxc-w37w"`);
  expect(creditos).toContain(
    `DANE DIVIPOLA</a> (datos.gov.co, corte ${datos.meta.corteDatos};`,
  );
});

test("WhatsApp acepta el número configurado con o sin prefijo internacional", () => {
  expect(enlaceWhatsApp("+57 300 123 4567")).toBe(
    enlaceWhatsApp("573001234567"),
  );
  expect(new URL(enlaceWhatsApp("3001234567")).pathname).toBe("/573001234567");
  expect(new URL(enlaceWhatsApp("12053515343")).pathname).toBe("/12053515343");
  expect(new URL(enlaceWhatsApp("12025550123")).pathname).toBe("/12025550123");
  expect(enlaceWhatsApp("invalido")).toBe(enlaceWhatsApp());
});

test("la ilustración permite cambiar el retiro sin desplazar la página", () => {
  const seccion = html(null).split('id="cupo"')[1].split("</section>")[0];
  expect(seccion).toContain('type="range"');
  expect(seccion).toContain("Dinero que retira el donante");
  expect(seccion).toContain(
    'aria-valuetext="Retira 100 % del aporte. El límite ya no cubre lo contratado."',
  );
  expect(seccion).toContain('aria-live="polite">Las rayas rojas');
  expect(seccion).not.toContain("El límite alcanza para cubrir lo contratado.");
  expect(seccion).toContain("Valor de los contratos firmados");
  expect(seccion).not.toContain("data-accion");
});

test("los controles explican que se levanta la alerta para la entidad competente y el compromiso de privados", () => {
  const marcado = renderToStaticMarkup(<Relato corte={null} />);
  expect(marcado).toContain("Levanta la alerta si se repite");
  expect(marcado).not.toMatch(/\bBloquear? si se repite\b/);
  expect(marcado).toContain(
    "levanta la alerta para que la entidad competente actúe (Contraloría, Procuraduría, acción popular o medida cautelar, según el caso)",
  );
  expect(marcado).toContain(
    "Las organizaciones privadas que se adhieren se comprometen a no pagar con una alerta abierta y a pagar solo lo recibido.",
  );
});
