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
      await pagina.screenshot({
        path: join(salida, `${width}-${i}-${id}-${p}.png`),
      });
    }
  }
  const fin = await pagina.evaluate(medir);
  assert.ok(fin.secuencias > 0);
  console.log({ width, height, inicio, lcp, fin });
  await pagina.emulateMedia({ reducedMotion: "reduce" });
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
    await pagina.locator("a[href*='wa.me'],a[href*='whatsapp']").count(),
    0,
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
  assert.deepEqual(errores, []);
  await pagina.close();
}

try {
  await verificar(1440, 900);
  await verificar(390, 844);
} finally {
  await navegador.close();
}
