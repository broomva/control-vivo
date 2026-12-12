import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

process.chdir(import.meta.dirname);
const base = join(homedir(), ".local/state/govtech-2026/video");
const inputs = join(base, "capturas");
mkdirSync(inputs, { recursive: true });
const out = mkdtempSync(join(base, "corte-"));
console.log(out);
const read = (path) => readFileSync(path, "utf8");
const data = (name) => JSON.parse(read(`../public/datos/sismo/${name}.json`));
const { filtro, totales, corteDatos, fuentes } = data("meta");
const inicio = filtro.match(/fecha_de_firma\s*>=\s*'(\d{4}-\d{2}-\d{2})/)?.[1];
const date = (iso) =>
  new Intl.DateTimeFormat("es-CO", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(iso));
const fecha = date(inicio);
// El conjunto del Atlas puede crecer. No atribuir un total combinado a una sola fuente.
const sistemas = new Set(
  fuentes
    .filter((f) => /contratos|procesos/i.test(f.nombre) && f.filas > 0)
    .map((f) => f.nombre.match(/SECOP I{1,2}\b/i)?.[0])
    .filter(Boolean),
);
const fuente = sistemas.size === 1 ? [...sistemas][0] : "SECOP";
const numero = (n) => BigInt(n).toLocaleString("es-CO");
const contratos = numero(totales.contratos);
const script = read("GUION.md");
const cues = script
  .split("\n")
  .filter((line) => /^\| \d\d:\d\d /.test(line))
  .map((line) => {
    const [, time, id, copy] = line.split("|").map((x) => x.trim());
    if (/\d/.test(copy)) throw Error(`Cifra fija en la locución de ${time}`);
    const [m, s] = time.split(":").map(Number);
    return {
      time,
      start: m * 60 + s,
      id,
      copy: copy.replace("{contratos}", contratos),
    };
  });
const duration = cues.at(-1).start;
if (
  cues[0].start !== 0 ||
  duration <= 0 ||
  duration > 90 ||
  cues.at(-1).id !== "fin"
)
  throw Error("Revisar duración del guion");
const shots = {};
for (const [i, cue] of cues.slice(0, -1).entries()) {
  const hold = cues[i + 1].start - cue.start;
  if (hold < 0.5 + 0.3 * cue.copy.split(" ").length || /[{}]/.test(cue.copy))
    throw Error(`Revisar locución en ${cue.time}`);
  shots[cue.id] ??= cue.start;
}
writeFileSync(
  join(out, "locucion.txt"),
  cues.map((c) => [c.time, c.copy].join("  ")).join("\n"),
);
const base64 = (path) => readFileSync(path).toString("base64");
const images = {};
const missing = [];
for (const [row, id] of script.matchAll(/^\| (\w+)\.png .*$/gm)) {
  if (!(id in shots)) throw Error(id);
  const variants = cues
    .filter((c) => c.id === id)
    .map((c) => `${id}-${c.time.replace(":", "")}`);
  for (const key of [id, ...variants]) {
    const file = join(inputs, `${key}.png`);
    if (existsSync(file)) images[key] = `data:image/png;base64,${base64(file)}`;
  }
  if (!images[id]) missing.push(id);
  for (const variant of variants) {
    if (row.includes(`${variant}.png`) && !images[variant])
      missing.push(variant);
  }
}
console.log("Esquemas pendientes de captura", missing);
if (process.argv.includes("--final") && missing.length)
  throw Error("Faltan capturas");
// En una rama anterior a la integración del Atlas, leer su geometría desde main.
function geo(name) {
  const file = `public/geo/${name}.json`;
  if (existsSync(`../${file}`)) return JSON.parse(read(`../${file}`));
  try {
    return JSON.parse(
      execFileSync("git", ["show", `origin/main:${file}`], {
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    return null;
  }
}
const mapa = images.territorio ? null : geo("colombia");
const coords = mapa && geo("municipios");
const puntos = coords
  ? data("territorio")
      .map((r) => coords[r.divipola])
      .filter(Boolean)
  : [];
const info = {
  cues,
  shots,
  images,
  fecha,
  contratos,
  fuente,
  pagado: numero(totales.pagadoCop),
  cantidad: totales.contratos,
  naturales: numero(totales.contratosPersonaNatural),
  valor: numero(totales.valorCop),
  municipios: numero(totales.municipios),
  entidades: numero(totales.entidades),
  corte: date(corteDatos),
  mapa,
  puntos,
};
const geist = base64(
  "node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
);
const mono = base64(
  "node_modules/@fontsource/victor-mono/files/victor-mono-latin-500-normal.woff2",
);
const html = `<!doctype html><html lang="es-CO"><meta charset="UTF-8"><title>Control Vivo</title>
<style>
@font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64,${geist})}
@font-face{font-family:Victor;font-weight:500;src:url(data:font/woff2;base64,${mono})}
body{margin:0;overflow:hidden;font-variant-numeric:tabular-nums}canvas{display:block;width:100%}
</style><canvas width="1920" height="1080"></canvas>
<script>const film=${JSON.stringify(info).replaceAll("<", "\\u003c")};\n${read("escenas.js")}</script></html>`;
const scene = join(out, "escena");
mkdirSync(scene);
const entry = join(scene, "index.html");
writeFileSync(entry, html);
const fps = 24;
const samples = Object.entries(shots).map(([id, t], i, all) => {
  const end = all[i + 1]?.[1] ?? duration;
  return [id, Math.max(t, end - 1)];
});
const beats = samples.map(([, t]) => t * fps);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  page.on("pageerror", (err) => console.error(err.message));
  await page.goto(new URL(`file://${entry}`).href);
  await page.waitForFunction(() => window.__ready);
  for (const [index, cue] of cues.slice(0, -1).entries()) {
    const t = cues[index + 1].start - 1;
    await page.evaluate((time) => window.renderAt(time), t);
    await page.screenshot({
      path: join(out, `previa-${cue.time.replace(":", "")}.png`),
    });
  }
} finally {
  await browser.close();
}
if (process.argv.includes("--render")) {
  const skills = process.env.SKILLS_DIR || join(homedir(), ".claude/skills");
  const motion = join(skills, "motion-lab/scripts");
  const run = (bin, ...args) => execFileSync(bin, args, { stdio: "inherit" });
  run("python3", join(motion, "motion_lint.py"), "escenas.js", entry);
  run(
    "node",
    join(motion, "render.mjs"),
    entry,
    "--seconds",
    String(duration),
    "--fps",
    String(fps),
    "--width",
    "1920",
    "--height",
    "1080",
    "--serve",
    "--workers",
    "1",
    "--webgl",
    "--verify",
    "--out",
    out,
    "--mp4",
  );
  const mp4 = join(out, "anim.mp4");
  for (const [id, t] of samples) {
    run(
      "ffmpeg",
      "-v",
      "error",
      "-threads",
      "1",
      "-ss",
      String(t),
      "-i",
      mp4,
      "-frames:v",
      "1",
      join(out, `${id}.png`),
    );
  }
  const gate = execFileSync("python3", [
    join(skills, "filmcraft/scripts/filmcraft.py"),
    "verify",
    mp4,
    "--expected-dur",
    String(duration),
    "--beats",
    beats.join(","),
    "--skip-audio",
    "--json",
  ]);
  writeFileSync(join(out, "filmcraft.json"), gate);
  console.log("Corte verificado", mp4);
}
