import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pronunciar } from "./pronunciacion.mjs";
import { crearCliente, leerCorte, montar } from "./voz.mjs";

const cues = [
  { time: "00:00", start: 0, end: 1, texto: "Primera." },
  { time: "00:01", start: 1, end: 2, texto: "Segunda." },
];
const tono = Buffer.alloc(48000, 5);
test("la exportación con voz exige una credencial, incluso si existe caché", () => {
  const r = spawnSync(
    process.execPath,
    ["voz.mjs", "exportar", ".", "prueba"],
    { cwd: import.meta.dirname, env: {}, encoding: "utf8" },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Falta ELEVENLABS_API_KEY/);
});
test("rechaza una toma ausente, muda o que se pasa por una muestra", async () => {
  for (const [fallo, motivo] of [
    [undefined, /Falta audio en 00:01/],
    [Buffer.alloc(400), /audible en 00:01/],
    [Buffer.alloc(96002, 5), /00:01 .*excede/],
  ]) {
    await assert.rejects(
      montar(cues, "prueba", (_voz, s) => (s === cues[0].texto ? tono : fallo)),
      motivo,
    );
  }
});
test("los intervalos incluyen silencio sin alterar las muestras", async () => {
  const { pista } = await montar(cues, "prueba", () => tono);
  assert.equal(pista.length, 192000);
  const inicio = 2 * 48000 * 0.12;
  for (const offset of [0, 96000]) {
    assert.deepEqual(
      pista.subarray(offset, offset + inicio),
      Buffer.alloc(inicio),
    );
    assert.deepEqual(
      pista.subarray(offset + inicio, offset + inicio + tono.length),
      tono,
    );
  }
});
test("pronuncia siglas y pesos enteros sin tocar la copia visible", () => {
  assert.equal(
    pronunciar("SECOP II, RUES, DIAN, PNUD y J&C"),
    "Secóp dos, Rúes, Dián, Penud y jota y ce",
  );
  assert.equal(
    pronunciar("979 contratos"),
    "novecientos setenta y nueve contratos",
  );
  assert.equal(
    pronunciar("COP 1.000.000 y $31.021"),
    "un millón de pesos y treinta y un mil veintiún pesos",
  );
  assert.equal(
    pronunciar("$1 y 850.000.000 COP"),
    "un peso y ochocientos cincuenta millones de pesos",
  );
});
test("la hoja corresponde a los subtítulos y la caché separa voces y frases", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "control-vivo-voz-"));
  t.after(() => {
    if (process.platform === "darwin") {
      execFileSync("/usr/bin/trash", ["-s", dir]);
      return;
    }
    unlinkSync(join(dir, "escena/index.html"));
    rmdirSync(join(dir, "escena"));
    for (const name of readdirSync(dir)) {
      if (
        ["locucion.txt", "consumo.jsonl"].includes(name) ||
        /^[a-f0-9]{64}\.mp3$/.test(name)
      )
        unlinkSync(join(dir, name));
    }
    rmdirSync(dir);
  });
  const marcas = [
    ...cues.map((c) => ({ time: c.time, copy: c.texto })),
    { time: "00:02", copy: "" },
  ];
  mkdirSync(join(dir, "escena"));
  writeFileSync(
    join(dir, "escena/index.html"),
    `<script>const film=${JSON.stringify({ cues: marcas })};\n</script>`,
  );
  const hoja = join(dir, "locucion.txt");
  writeFileSync(hoja, "00:00  Otra frase.\n00:01  Segunda.\n00:02");
  assert.throws(() => leerCorte(dir), /difiere/);
  writeFileSync(hoja, "00:00  Primera.\n00:01  Segunda.\n00:02");
  assert.deepEqual(leerCorte(dir), cues);
  const mp3 = execFileSync("ffmpeg", [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "sine=duration=0.3",
    "-f",
    "mp3",
    "pipe:1",
  ]);
  const solicitudes = [];
  const cliente = crearCliente("simulado", dir, async (_url, opts) => {
    solicitudes.push(JSON.parse(opts.body).text);
    return new Response(mp3);
  });
  const primera = await montar(cues, "prueba", cliente.linea);
  const segunda = await montar(cues, "prueba", cliente.linea);
  assert.deepEqual(primera.pista, segunda.pista);
  await cliente.linea("otra", cues[0].texto);
  assert.deepEqual(solicitudes, ["Primera.", "Segunda.", "Primera."]);
  assert.equal(cliente.uso.enviados, 24);
  assert.equal(cliente.uso.reutilizados, 16);
});
