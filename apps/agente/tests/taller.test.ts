import { expect, test } from "bun:test";
import { construirAuthWhatsApp } from "../agent/lib/permisos-sesion";
import { entradaTaller, operarTaller } from "../agent/lib/taller";
import taller from "../agent/tools/taller";

test("ejecuta una receta guardada y solo conserva los resultados explícitos", async () => {
  const archivos = { "notas.txt": "pendiente\naprobado\npendiente\n" };
  expect(
    await operarTaller(archivos, {
      accion: "guardar",
      ruta: "scripts/resumen.sh",
      contenido:
        "sort notas.txt | uniq -c > resumen.txt\necho temporal > borrador.txt",
    }),
  ).toMatchObject({ ok: true });
  const turno = structuredClone(archivos);
  expect(
    await operarTaller(turno, {
      accion: "bash",
      comando: "source scripts/resumen.sh",
      conservar: ["resumen.txt"],
    }),
  ).toMatchObject({ ok: true, guardados: ["resumen.txt"] });
  expect(await operarTaller(turno, { accion: "listar" })).toEqual({
    ok: true,
    archivos: ["notas.txt", "resumen.txt", "scripts/resumen.sh"],
  });
  expect(
    await operarTaller(turno, { accion: "leer", ruta: "resumen.txt" }),
  ).toMatchObject({
    ok: true,
    contenido: expect.stringMatching(/1 aprobado\s+2 pendiente/),
  });
  expect(
    (await operarTaller(archivos, { accion: "leer", ruta: "resumen.txt" })).ok,
  ).toBe(false);
  expect(
    (await operarTaller(turno, { accion: "bash", comando: "cat borrador.txt" }))
      .ok,
  ).toBe(false);
  expect(
    (await operarTaller(turno, { accion: "eliminar", ruta: "resumen.txt" })).ok,
  ).toBe(true);
  expect(
    (await operarTaller(turno, { accion: "leer", ruta: "resumen.txt" })).ok,
  ).toBe(false);
});

test("rutas relativas sin acceso a claves heredadas ni colisiones archivo/directorio", async () => {
  for (const ruta of [
    "/absoluta",
    "../fuera",
    "a/../fuera",
    "a//b",
    "a/./b",
    "__proto__",
    "constructor",
    "toString",
    "carpeta\\texto",
    "a\0b",
  ]) {
    expect(
      entradaTaller.safeParse({ accion: "guardar", ruta, contenido: "texto" })
        .success,
    ).toBe(false);
    expect(
      entradaTaller.safeParse({
        accion: "bash",
        comando: "echo",
        conservar: [ruta],
      }).success,
    ).toBe(false);
  }
  const archivos = { carpeta: "informe" };
  expect(
    (
      await operarTaller(archivos, {
        accion: "guardar",
        ruta: "carpeta/datos",
        contenido: "nuevo",
      })
    ).ok,
  ).toBe(false);
  expect(archivos).toEqual({ carpeta: "informe" });
});

test("el intérprete no hereda entorno, archivos del anfitrión ni clientes de red", async () => {
  const prueba = "TALLER_VALOR_EFIMERO";
  const anterior = process.env[prueba];
  process.env[prueba] = "solo anfitrión";
  try {
    expect(
      await operarTaller(
        {},
        { accion: "bash", comando: 'echo "$TALLER_VALOR_EFIMERO"' },
      ),
    ).toMatchObject({ ok: true, salida: "\n" });
  } finally {
    if (anterior === undefined) delete process.env[prueba];
    else process.env[prueba] = anterior;
  }
  for (const comando of [
    "cat /etc/hostname",
    "command -v curl",
    "command -v wget",
    "command -v node",
    "command -v python3",
    "command -v js-exec",
  ])
    expect((await operarTaller({}, { accion: "bash", comando })).ok).toBe(
      false,
    );
});

test("rechaza datos restringidos en ruta, contenido y resultados calculados", async () => {
  const archivos = {};
  for (const ruta of ["AGU-01.txt", "archivo.txt"])
    expect(
      (
        await operarTaller(archivos, {
          accion: "guardar",
          ruta,
          contenido: ruta === "archivo.txt" ? "AGU-01" : "reporte",
        })
      ).ok,
    ).toBe(false);
  expect(
    (
      await operarTaller(archivos, {
        accion: "bash",
        comando: "printf '%s%s' AGU -01",
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await operarTaller(archivos, {
        accion: "bash",
        comando: "echo listo > a; printf '%s%s' AGU -01 > b",
        conservar: ["a", "b"],
      })
    ).ok,
  ).toBe(false);
  expect(archivos).toEqual({});
});

test("aplica límites y descarta cambios parciales por error, cancelación o ausencia de salida", async () => {
  const archivos = { a: "original" };
  for (const comando of [
    "echo cambio > a; false",
    "echo cambio > a; while true; do :; done",
    'printf "%20000s" .',
  ]) {
    expect(
      (
        await operarTaller(archivos, {
          accion: "bash",
          comando,
          conservar: ["a"],
        })
      ).ok,
    ).toBe(false);
  }
  expect(
    (
      await operarTaller(archivos, {
        accion: "bash",
        comando: "echo cambio > a",
        conservar: ["a", "b"],
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await operarTaller(
        archivos,
        { accion: "bash", comando: "echo cambio > a", conservar: ["a"] },
        AbortSignal.abort(),
      )
    ).ok,
  ).toBe(false);
  expect(archivos).toEqual({ a: "original" });
});

test("mide en bytes y limita la capacidad acumulada del espacio", async () => {
  const archivos: Record<string, string> = {};
  const contenido = "ñ ".repeat(5400);
  for (const ruta of ["a", "b", "c", "d"])
    expect(
      (await operarTaller(archivos, { accion: "guardar", ruta, contenido })).ok,
    ).toBe(true);
  expect(
    (await operarTaller(archivos, { accion: "guardar", ruta: "e", contenido }))
      .ok,
  ).toBe(false);
  expect(
    (
      await operarTaller(archivos, {
        accion: "guardar",
        ruta: "a",
        contenido: "ñ ".repeat(5500),
      })
    ).ok,
  ).toBe(false);
  expect(Object.keys(archivos)).toHaveLength(4);
});

test("Eve solo ofrece el taller en turnos directos de funcionario", async () => {
  const resolver = Reflect.get(taller, Symbol.for("eve.dynamic"));
  const identidad = {
    destinatarioHash: "c".repeat(64),
    workspaceId: "espacio",
  };
  const funcionario = construirAuthWhatsApp({
    ...identidad,
    alcance: "funcionario",
    rol: "auditor",
  });
  const publico = construirAuthWhatsApp({
    ...identidad,
    alcance: "publico",
    rol: "publico",
  });
  const resolverEn = (current: unknown, schedule?: unknown) =>
    resolver({ session: { auth: { current }, schedule } });
  expect(await resolverEn(funcionario)).toBeTruthy();
  expect(await resolverEn(publico)).toBeNull();
  expect(await resolverEn(undefined)).toBeNull();
  expect(
    await resolverEn(funcionario, { definition: "ronda-control" }),
  ).toBeNull();
});

test("un límite de cantidad evita colecciones sin cota incluso con archivos vacíos", async () => {
  const archivos = Object.fromEntries(
    Array.from({ length: 24 }, (_, i) => [`nota${i}`, ""]),
  );
  expect(
    (
      await operarTaller(archivos, {
        accion: "guardar",
        ruta: "otra",
        contenido: "",
      })
    ).ok,
  ).toBe(false);
  expect(
    (
      await operarTaller(archivos, {
        accion: "guardar",
        ruta: "nota0",
        contenido: "corrección",
      })
    ).ok,
  ).toBe(true);
});
