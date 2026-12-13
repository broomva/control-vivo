// node scripts/landing/verificar.mjs URL DIRECTORIO_TEMPORAL [RUTA_PLAYWRIGHT]
// Usa Chromium y una instalación existente de Playwright, sin modificar el proyecto.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";

const [url, salida, instalacion = "playwright"] = process.argv.slice(2);
const { chromium } = createRequire(import.meta.url)(instalacion);
await mkdir(salida, { recursive: true });
const navegador = await chromium.launch();

function medir() {
  const recursos = performance.getEntriesByType("resource");
  const bytes = (re) =>
    recursos
      .filter((r) => re.test(r.name))
      .reduce((n, r) => n + r.transferSize, 0);
  return {
    js: bytes(/\.js(\?|$)/),
    imagenes: bytes(/\.(webp|png|jpg|svg|ico)(\?|$)/),
    geo: bytes(/\/geo\//),
    secuencias: bytes(/\/(techo|umbral)\.webp$/),
  };
}

async function verificarReglas(pagina, width) {
  const respuesta = await pagina.request.get(
    new URL("/datos/sismo/reglas.json", url).href,
  );
  const abrir = pagina.locator("#controles .cv-abrir");
  if (respuesta.status() === 404) {
    assert.equal(await abrir.count(), 0);
    return;
  }
  assert.equal(respuesta.status(), 200);
  const informe = await respuesta.json();
  assert.equal(await abrir.count(), 1);
  await pagina
    .locator("#controles")
    .evaluate((el) =>
      window.scrollTo(
        0,
        el.offsetTop +
          (el.offsetHeight - el.firstElementChild.offsetHeight) / 2,
      ),
    );
  await abrir.click();
  const panel = pagina.locator("#cv-reglas");
  assert.equal(await panel.isVisible(), true);
  assert.equal(await panel.locator("h3").innerText(), informe.rotulo);
  const filas = panel.locator("details");
  assert.equal(await filas.count(), informe.reglas.length);
  await pagina.screenshot({ path: join(salida, `${width}-reglas.png`) });
  for (const [i, dato] of informe.reglas.entries()) {
    const fila = filas.nth(i);
    if (!(await fila.evaluate((el) => el.open)))
      await fila.locator("summary").click();
    const visible = await fila.innerText();
    assert.ok(visible.includes(dato.descripcion));
    if (!dato.evaluados) {
      assert.ok(visible.includes(dato.motivoCorto ?? dato.motivo));
      assert.doesNotMatch(visible, /sin hallazgos|duplicados comprobados/i);
    }
    if (dato.revisados !== undefined && dato.regla === "FACTURA_DUPLICADA")
      assert.ok(visible.includes(`Filas revisadas · ${dato.revisados}`));
    assert.equal(await fila.locator(".cv-caso").count(), dato.ejemplos.length);
    for (const ejemplo of dato.ejemplos)
      assert.ok(visible.includes(ejemplo.hechoCorto ?? ejemplo.hecho));
    assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
  }
  await pagina.keyboard.press("Escape");
  assert.equal(await panel.isVisible(), false);
}

async function verificar(width, height) {
  const pagina = await navegador.newPage({ viewport: { width, height } });
  const errores = [];
  pagina.on("pageerror", (e) => errores.push(e.message));
  pagina.on("response", (r) => {
    if (r.status() >= 400) errores.push(r.status() + r.url());
  });
  await pagina.addInitScript(() => {
    new PerformanceObserver((lista) => {
      const pintura = lista.getEntries().at(-1);
      window.pintura = {
        ms: pintura.startTime,
        elemento: pintura.element?.tagName,
      };
    }).observe({ type: "largest-contentful-paint", buffered: true });
  });
  const anterior = await pagina.request.get(
    new URL("/?estado=&estado=pagado&x=a%2Bb", url).href,
    { maxRedirects: 0 },
  );
  assert.equal(anterior.status(), 307);
  assert.equal(
    anterior.headers().location,
    "/vista?estado=&estado=pagado&x=a%2Bb",
  );
  await pagina.goto(url, { waitUntil: "networkidle" });
  await pagina.waitForFunction(
    () => document.querySelector("canvas").width !== 300,
  );
  const inicio = await pagina.evaluate(medir);
  const lcp = await pagina.evaluate(() => window.pintura);
  const mapa = () => pagina.locator("canvas").evaluate((c) => c.toDataURL());
  const globo = await mapa();
  let municipios;
  await pagina.keyboard.press("Tab");
  assert.equal(
    await pagina.evaluate(() => document.activeElement.hash),
    "#problema",
  );
  assert.equal(
    await pagina.locator('header a:not([tabindex="-1"])').count(),
    1,
  );
  await pagina.keyboard.press("Enter");
  await pagina.waitForURL("**/#problema");
  await pagina.evaluate(() =>
    history.replaceState(null, "", location.pathname),
  );
  assert.equal(inicio.secuencias, 0);
  assert.ok(lcp.ms > 0);
  const escenas = await pagina.locator("section").evaluateAll((lista) =>
    lista.map((s) => ({
      id: s.id,
      y: s.offsetTop,
      recorrido: s.offsetHeight - s.firstElementChild.offsetHeight,
    })),
  );
  assert.equal(escenas.length, 10);
  const textos = await pagina.locator("section").allInnerTexts();
  assert.doesNotMatch(textos.join(" "), /demo|fictici|ejemplo|Ladera Nueva/i);
  assert.match(textos.join(" "), /Soy Ema\./);
  assert.doesNotMatch(textos.join(" "), /generada con IA/i);
  for (const [i, { id, y, recorrido }] of escenas.entries()) {
    for (const p of [0, 0.5, 1]) {
      await pagina.evaluate(
        (top) => window.scrollTo(0, top),
        y + p * recorrido,
      );
      await pagina.waitForFunction(
        ({ id, p }) =>
          Math.abs(
            Number.parseFloat(
              document
                .querySelector(`#${id} .cv-plano`)
                .style.getPropertyValue("--p"),
            ) - p,
          ) < 0.003,
        { id, p },
      );
      if (id === "emergencia" || id === "cierre")
        await pagina.waitForLoadState("networkidle");
      await pagina.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          ),
      );
      if (id === "inicio" && p === 1) municipios = await mapa();
      if (id === "agente") {
        const consulta = pagina.getByRole("link", {
          name: "Consultar por WhatsApp",
          exact: true,
        });
        const caja = await consulta.boundingBox();
        assert.ok(
          caja &&
            caja.y >= 0 &&
            caja.y + caja.height <= height &&
            caja.height >= 44,
        );
        await consulta.click({ trial: true });
        const robot = await pagina.locator(".cv-robot").boundingBox();
        const telefono = await pagina.locator(".cv-telefono").boundingBox();
        assert.ok(
          robot.y + robot.height <= telefono.y ||
            robot.x + robot.width <= telefono.x ||
            robot.x >= telefono.x + telefono.width,
          "El agente tapa el teléfono",
        );
      }
      await pagina.screenshot({
        path: join(salida, `${width}-${i}-${id}-${p}.png`),
      });
    }
  }
  const fin = await pagina.evaluate(medir);
  assert.ok(fin.secuencias > 0);
  console.log({ width, height, inicio, lcp, fin });
  await verificarReglas(pagina, width);
  await pagina.emulateMedia({ reducedMotion: "reduce" });
  await pagina.evaluate(() => window.scrollTo(0, 0));
  await pagina.waitForFunction(
    () =>
      document
        .querySelector("#inicio .cv-plano")
        .style.getPropertyValue("--p") === "1",
  );
  await pagina.waitForFunction(() => window.scrollY === 0);
  await pagina.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  assert.ok(
    municipios && municipios !== globo && (await mapa()) === municipios,
    "El mapa reducido debe mostrar las sedes municipales",
  );
  await pagina.screenshot({ path: join(salida, `${width}-reducido.png`) });
  assert.equal(await pagina.locator(".cv-robot").isVisible(), false);
  assert.equal(
    await pagina
      .locator("section")
      .evaluateAll((lista) =>
        lista.every((s) => s.offsetHeight === s.firstElementChild.offsetHeight),
      ),
    true,
  );
  assert.deepEqual(await pagina.locator("section").allInnerTexts(), textos);
  assert.equal(
    await pagina.locator("#agente a[href^='https://wa.me/']").count(),
    1,
  );
  assert.equal(await pagina.evaluate(() => document.body.scrollWidth), width);
  const enlaces = await pagina
    .locator("#cierre nav a")
    .evaluateAll((lista) => lista.map((a) => a.href));
  assert.deepEqual(
    enlaces.map((h) => new URL(h).pathname),
    ["/vista", "/entrar", "/atlas"],
  );
  for (const enlace of enlaces) {
    const respuesta = await pagina.request.get(enlace);
    assert.equal(respuesta.status(), 200);
    const ancla = new URL(enlace).hash.slice(1);
    if (ancla) assert.ok((await respuesta.text()).includes(`id="${ancla}"`));
  }
  await pagina.goto(new URL("/#vista", url).href);
  await pagina.waitForURL("**/vista#vista");
  await pagina.emulateMedia({ reducedMotion: "no-preference" });
  await pagina.goto(new URL("/vista", url).href, { waitUntil: "networkidle" });
  assert.equal(
    await pagina.locator("#vista h1").innerText(),
    "Contratos publicados en SECOP",
  );
  assert.doesNotMatch(
    await pagina.locator("main").innerText(),
    /WORKSPACE_DEMO|Ladera Nueva|\bdemo\b/i,
  );
  assert.equal(await pagina.evaluate(() => document.body.scrollWidth), width);
  await pagina.screenshot({ path: join(salida, `${width}-vista.png`) });
  const enlaceSecop = await pagina.locator("li a").first().innerText();
  const id = enlaceSecop.split(" ")[0];
  assert.match(id, /^CO1\.PCCNTR\./);
  const compra = new URL("/", url);
  compra.searchParams.set("compra", id);
  const respuesta = await pagina.request.get(compra.href, { maxRedirects: 0 });
  assert.equal(respuesta.status(), 307);
  assert.equal(respuesta.headers().location, `/vista${compra.search}`);
  await pagina.getByRole("searchbox").fill(id);
  await pagina
    .getByRole("heading", { name: "1 contrato", exact: true })
    .waitFor();
  assert.equal(await pagina.locator("li a").first().innerText(), enlaceSecop);
  assert.deepEqual(errores, []);
  await pagina.close();
}

try {
  await verificar(1440, 900);
  await verificar(390, 844);
} finally {
  await navegador.close();
}
