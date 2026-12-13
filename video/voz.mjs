import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { pronunciar } from "./pronunciacion.mjs";
import { carpetaSalida, carpetaSkills } from "./rutas.mjs";

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 24 || (major === 24 && minor < 2))
  throw Error("La locución requiere Node.js 24.2.0 o posterior.");

const modelo = "eleven_v4";
const limite = 100_000;
const hz = 48000;
const read = (path) => readFileSync(path, "utf8");

export function leerCorte(dir) {
  const hoja = read(join(dir, "locucion.txt")).trimEnd();
  const escena = read(join(dir, "escena/index.html"));
  const datos = escena.match(/<script>const film=(.*);\n/);
  if (!datos) throw Error("Falta la composición del corte");
  const { cues } = JSON.parse(datos[1]);
  if (
    cues
      .map((c) => `${c.time}  ${c.copy}`)
      .join("\n")
      .trimEnd() !== hoja
  )
    throw Error(
      "La locución difiere de los subtítulos. Vuelva a preparar el corte.",
    );
  const marcas = hoja.split("\n").map((line) => {
    const m = line.match(/^(\d\d):(\d\d)(?: {2}(.+))?$/);
    if (!m) throw Error("Marca de locución inválida");
    return {
      time: line.slice(0, 5),
      start: Number(m[1]) * 60 + Number(m[2]),
      texto: pronunciar(m[3] ?? ""),
    };
  });
  if (
    marcas.length < 2 ||
    marcas[0].start !== 0 ||
    marcas.at(-1).texto ||
    marcas.at(-1).start > 90
  )
    throw Error("Duración inválida");
  return marcas.slice(0, -1).map((c, i) => {
    const end = marcas[i + 1].start;
    if (!c.texto.trim() || end <= c.start)
      throw Error(`Falta locución en ${c.time}`);
    return { ...c, end };
  });
}

function ffmpeg(args, input) {
  return execFileSync(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-threads", "1", ...args],
    { input, maxBuffer: 16 * 1024 * 1024 },
  );
}

export function crearCliente(key, cache, request = fetch) {
  if (!key?.trim())
    throw Error(
      "Falta ELEVENLABS_API_KEY. Para exportar sin audio, use bun run render.",
    );
  mkdirSync(cache, { recursive: true, mode: 0o700 });
  const uso = { modelo, enviados: 0, reutilizados: 0 };
  async function api(path, body) {
    const res = await request(`https://api.elevenlabs.io${path}`, {
      method: body ? "POST" : "GET",
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) {
      const error = await res.json().catch(() => null);
      const detalle =
        error?.detail?.message ?? error?.message ?? res.statusText;
      throw Error(
        `ElevenLabs HTTP ${res.status} · ${String(detalle).replaceAll(key, "[redactado]")}`,
      );
    }
    return res;
  }
  async function voces() {
    const lista = [];
    let token = "";
    do {
      const query = new URLSearchParams({ page_size: "100" });
      if (token) query.set("next_page_token", token);
      const page = await (await api(`/v2/voices?${query}`)).json();
      for (const v of page.voices)
        lista.push({
          id: v.voice_id,
          nombre: v.name,
          idioma: v.labels?.locale ?? v.labels?.language,
          acento: v.labels?.accent,
          categoria: v.category,
          espanolV4: v.verified_languages?.some(
            (l) => l.language === "es" && l.model_id === modelo,
          ),
        });
      token = page.has_more ? page.next_page_token : "";
    } while (token);
    return lista;
  }
  async function linea(voice, text) {
    if (!/^[a-zA-Z0-9_-]+$/.test(voice))
      throw Error("Identificador de voz inválido");
    const caracteres = Array.from(text).length;
    if (!text.trim() || caracteres > limite)
      throw Error(
        `Eleven v4 admite de 1 a ${limite} caracteres por solicitud.`,
      );
    const body = {
      text,
      model_id: modelo,
      language_code: "es",
      voice_settings: {
        stability: 0.65,
        similarity_boost: 0.78,
      },
    };
    const hash = createHash("sha256")
      .update(JSON.stringify([voice, body]))
      .digest("hex");
    const file = join(cache, `${hash}.mp3`);
    const hit = existsSync(file);
    let mp3;
    if (hit) {
      mp3 = readFileSync(file);
      uso.reutilizados += caracteres;
    } else {
      const res = await api(
        `/v1/text-to-speech/${voice}?output_format=mp3_44100_128`,
        body,
      );
      mp3 = Buffer.from(await res.arrayBuffer());
      uso.enviados += caracteres;
      appendFileSync(
        join(cache, "consumo.jsonl"),
        `${JSON.stringify({ hash, voice, modelo, caracteres })}\n`,
        { mode: 0o600 },
      );
    }
    if (!mp3.length) throw Error("Falta audio de ElevenLabs");
    const pcm = ffmpeg(
      [
        "-xerror",
        "-f",
        "mp3",
        "-i",
        "pipe:0",
        "-ac",
        "1",
        "-ar",
        String(hz),
        "-f",
        "s16le",
        "pipe:1",
      ],
      mp3,
    );
    if (!pcm.length) throw Error("No se pudo decodificar la voz");
    if (!hit) writeFileSync(file, mp3, { mode: 0o600 });
    return pcm;
  }
  return { uso, voces, linea };
}

export async function montar(cues, voz, linea) {
  const pista = Buffer.alloc(cues.at(-1).end * hz * 2);
  const tiempos = [];
  for (const { start, end, texto, time } of cues) {
    const pcm = await linea(voz, texto);
    if (!pcm?.length || pcm.length % 2) throw Error(`Falta audio en ${time}`);
    const duracion = pcm.length / (hz * 2);
    if (duracion > end - start)
      throw Error(
        `${time} dura ${duracion.toFixed(3)} s y excede su ventana de ${end - start} s. Acorte la frase en GUION.md y vuelva a renderizar.`,
      );
    let audible = false;
    for (let i = 0; i < pcm.length; i += 2) {
      if (Math.abs(pcm.readInt16LE(i)) > 128) {
        audible = true;
        break;
      }
    }
    if (!audible) throw Error(`Falta audio audible en ${time}`);
    const margen = Math.min(
      Math.floor(((end - start - duracion) * hz) / 2),
      Math.round(hz * 0.12),
    );
    pcm.copy(pista, (start * hz + margen) * 2);
    tiempos.push({ time, duracion, disponible: end - start });
  }
  return { pista, tiempos };
}

const formato = ["-f", "s16le", "-ar", String(hz), "-ac", "1", "-i", "pipe:0"];
function muestra(dir, voz, pista) {
  const file = join(dir, `muestra-${voz}.wav`);
  ffmpeg(["-y", ...formato, file], pista);
  console.log(file);
}

async function main() {
  const key = process.env.ELEVENLABS_API_KEY;
  delete process.env.ELEVENLABS_API_KEY;
  const cache = join(carpetaSalida(), "cache-voz");
  const cliente = crearCliente(key, cache);
  const [modo, ruta, ...voces] = process.argv.slice(2);
  if (modo === "listar") {
    console.table(await cliente.voces());
    return;
  }
  const samples = modo === "muestras";
  if (
    !ruta ||
    !["exportar", "muestras"].includes(modo) ||
    !voces.length ||
    voces.length > (samples ? 3 : 1)
  )
    throw Error(
      "Use voz.mjs listar | muestras CARPETA VOZ [VOZ ...] | exportar CARPETA VOZ",
    );
  const skills = samples ? null : carpetaSkills();
  const dir = resolve(ruta);
  const cues = leerCorte(dir);
  if (!samples && !existsSync(join(dir, "anim.mp4")))
    throw Error("Falta anim.mp4. Renderice el corte antes de pedir la voz.");
  try {
    for (const voz of voces) {
      const { pista, tiempos } = await montar(
        samples ? cues.slice(0, 2) : cues,
        voz,
        cliente.linea,
      );
      if (samples) {
        muestra(dir, voz, pista);
        console.table(tiempos);
      } else exportar(dir, voz, pista, tiempos, cliente.uso, skills);
    }
  } finally {
    console.log("Caracteres", cliente.uso);
  }
}
// Dos pasadas sobre la pista completa, incluidos los silencios entre frases.
// No cortar ni acelerar una toma para hacerla caber.
function normalizar(pista, archivo) {
  const filtro = "loudnorm=I=-14:TP=-2:LRA=11";
  const analisis = spawnSync(
    "ffmpeg",
    [
      "-nostdin",
      "-hide_banner",
      ...formato,
      "-af",
      `${filtro}:print_format=json`,
      "-f",
      "null",
      "-",
    ],
    { input: pista, encoding: "utf8" },
  );
  const datos = analisis.stderr?.match(/\{[^{}]*"input_i"[^{}]*\}/)?.[0];
  if (analisis.status !== 0 || !datos)
    throw Error("No se pudo medir la narración");
  const m = JSON.parse(datos);
  const mezcla = [
    filtro,
    `measured_I=${m.input_i}`,
    `measured_TP=${m.input_tp}`,
    `measured_LRA=${m.input_lra}`,
    `measured_thresh=${m.input_thresh}`,
    `offset=${m.target_offset}`,
    "linear=true",
  ].join(":");
  ffmpeg([...formato, "-af", mezcla, "-ar", String(hz), archivo], pista);
}
function exportar(dir, voz, pista, tiempos, uso, skills) {
  const out = mkdtempSync(join(dir, "voz-"));
  console.log("Carpeta de mezcla", out);
  const wav = join(out, "narracion.wav"),
    mp4 = join(out, "con-voz.mp4");
  writeFileSync(
    join(out, "voz.json"),
    JSON.stringify({ voz, ...uso, tiempos }, null, 2),
  );
  normalizar(pista, wav);
  ffmpeg([
    "-i",
    join(dir, "anim.mp4"),
    "-i",
    wav,
    "-map",
    "0:v:0",
    "-map",
    "1:a:0",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-movflags",
    "+faststart",
    mp4,
  ]);
  const check = spawnSync(
    "python3",
    [
      join(skills, "filmcraft/scripts/filmcraft.py"),
      "verify",
      mp4,
      "--expected-dur",
      String(pista.length / (hz * 2)),
      "--json",
    ],
    { encoding: "utf8" },
  );
  const informe = join(out, "filmcraft.json");
  writeFileSync(informe, check.stdout || check.stderr);
  if (check.status !== 0 || !JSON.parse(check.stdout).ok)
    throw Error(`No pasó la verificación. Revise ${informe}`);
  console.log("Corte verificado", mp4);
  return mp4;
}

if (import.meta.main)
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
