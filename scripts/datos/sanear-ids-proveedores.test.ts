import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  asignarIdsOpacosProveedores,
  sanearContratos,
  sanearDirectorio,
} from "./sanear-ids-proveedores";

test("asignarIdsOpacosProveedores es determinista por primer contrato e independiente del orden de entrada", () => {
  const entradasA = [
    { contratoId: "CO1.PCCNTR.200", clave: "secop-900001" },
    { contratoId: "CO1.PCCNTR.100", clave: "secop-900002" },
    { contratoId: "CO1.PCCNTR.300", clave: "secop-900002" },
  ];
  const entradasB = [...entradasA].reverse();
  const mapaA = asignarIdsOpacosProveedores(entradasA);
  const mapaB = asignarIdsOpacosProveedores(entradasB);
  expect([...mapaA.entries()]).toEqual([...mapaB.entries()]);
  expect(mapaA.get("secop-900002")).toBe("persona-1");
  expect(mapaA.get("secop-900001")).toBe("persona-2");
});

test("sanearContratos conserva personas jurídicas verificadas y sustituye códigos no verificados manteniendo agrupación", () => {
  const entrada = [
    {
      id: "CO1.PCCNTR.002",
      proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
    },
    {
      id: "CO1.PCCNTR.001",
      proveedor: { tipo: "otro", id: "secop-7000002", nombre: "JUNTA" },
    },
    {
      id: "CO1.PCCNTR.003",
      proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
    },
    {
      id: "CO1.PCCNTR.004",
      proveedor: {
        tipo: "juridica",
        id: "900123456",
        tipoDocumento: "NIT",
        nombre: "EMPRESA S.A.S.",
      },
    },
  ];
  const { contratos, reemplazados, proveedoresUnicos } =
    sanearContratos(entrada);
  expect(reemplazados).toBe(3);
  expect(proveedoresUnicos).toBe(2);
  expect(contratos[1].proveedor.id).toBe("persona-1");
  expect(contratos[0].proveedor.id).toBe("persona-2");
  expect(contratos[2].proveedor.id).toBe("persona-2");
  expect(contratos[3].proveedor.id).toBe("900123456");
  expect(JSON.stringify(contratos)).not.toMatch(/secop-\d+/i);
});

test("sanearContratos sustituye jurídicos no verificados o con documento y conserva únicamente NIT jurídico verificado", () => {
  const res = sanearContratos([
    {
      id: "test",
      proveedor: {
        id: "CC-12345",
        tipo: "juridica",
        clasificacion: "no_verificada",
      },
    },
    {
      id: "test-contrad",
      proveedor: {
        id: "900123456",
        tipo: "juridica",
        clasificacion: "declaraciones_contradictorias",
      },
    },
    {
      id: "test-doc-cc",
      proveedor: {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "CC",
      },
    },
    {
      id: "test-verificada",
      proveedor: {
        id: "900123456",
        tipo: "juridica",
        tipoDocumento: "NIT",
        nombre: "EMPRESA VERIFICADA S.A.S.",
      },
    },
  ]);
  expect(res.reemplazados).toBe(3);
  expect(res.contratos[0].proveedor.id).toBe("persona-1");
  expect(res.contratos[1].proveedor.id).toBe("persona-2");
  expect(res.contratos[2].proveedor.id).toBe("persona-2");
  expect(res.contratos[3].proveedor.id).toBe("900123456");
  expect(JSON.stringify(res.contratos)).not.toContain("CC-12345");

  const conRegistro = sanearContratos(
    [
      {
        id: "test-no-rues",
        proveedor: {
          id: "901999888",
          tipo: "juridica",
          tipoDocumento: "NIT",
          nombre: "SIN RUES",
        },
      },
      {
        id: "test-en-rues",
        proveedor: {
          id: "900123456",
          tipo: "juridica",
          tipoDocumento: "NIT",
          nombre: "CON RUES",
        },
      },
    ],
    new Set(["900123456"]),
  );
  expect(conRegistro.reemplazados).toBe(1);
  expect(conRegistro.contratos[0].proveedor.id).toBe("persona-1");
  expect(conRegistro.contratos[1].proveedor.id).toBe("900123456");
});

test("sanearContratos no colapsa contratos distintos con proveedor.id vacío o en blanco", () => {
  const res = sanearContratos([
    {
      id: "CO1.PCCNTR.002",
      proveedor: { tipo: "natural", id: "", nombre: "PERSONA B" },
    },
    {
      id: "CO1.PCCNTR.001",
      proveedor: { tipo: "natural", id: "   ", nombre: "PERSONA A" },
    },
  ]);
  expect(res.reemplazados).toBe(2);
  expect(res.proveedoresUnicos).toBe(2);
  expect(res.contratos[1].proveedor.id).toBe("persona-1");
  expect(res.contratos[0].proveedor.id).toBe("persona-2");
  expect(res.contratos[0].proveedor.id).not.toBe(res.contratos[1].proveedor.id);
});

test("sanearDirectorio rechaza publicacion.json malformado y deja contratos.json idéntico byte a byte", async () => {
  for (const contenidoPublicacion of ["{", "{}"]) {
    const dir = await mkdtemp(join(tmpdir(), "cv-sanear-bad-"));
    try {
      const contratosOriginal = `${JSON.stringify(
        [
          {
            id: "CO1.PCCNTR.001",
            proveedor: {
              tipo: "natural",
              id: "secop-7000001",
              nombre: "ANA",
            },
          },
        ],
        null,
        2,
      )}\n`;
      await writeFile(join(dir, "contratos.json"), contratosOriginal, "utf8");
      await writeFile(join(dir, "proveedores.json"), "[]\n", "utf8");
      await writeFile(
        join(dir, "publicacion.json"),
        contenidoPublicacion,
        "utf8",
      );

      await expect(sanearDirectorio(dir)).rejects.toThrow();
      expect(await readFile(join(dir, "contratos.json"), "utf8")).toBe(
        contratosOriginal,
      );
      expect((await readdir(dir)).filter((f) => f.includes(".tmp."))).toEqual(
        [],
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

test("sanearDirectorio revierte publicacion.json si falla el segundo rename sobre contratos.json", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cv-sanear-rb-"));
  try {
    const contratosOriginal = `${JSON.stringify(
      [
        {
          id: "CO1.PCCNTR.001",
          proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
        },
      ],
      null,
      2,
    )}\n`;
    const publicacionOriginal = `${JSON.stringify(
      { algoritmo: "sha256", archivos: { "contratos.json": "huella-previa" } },
      null,
      2,
    )}\n`;
    await writeFile(join(dir, "contratos.json"), contratosOriginal, "utf8");
    await writeFile(join(dir, "proveedores.json"), "[]\n", "utf8");
    await writeFile(join(dir, "publicacion.json"), publicacionOriginal, "utf8");

    await expect(
      sanearDirectorio(dir, {
        renombrar: async (origen, destino) => {
          if (destino.endsWith("contratos.json")) {
            throw new Error("fallo simulado al renombrar contratos.json");
          }
          await rename(origen, destino);
        },
      }),
    ).rejects.toThrow("fallo simulado al renombrar contratos.json");

    expect(await readFile(join(dir, "contratos.json"), "utf8")).toBe(
      contratosOriginal,
    );
    expect(await readFile(join(dir, "publicacion.json"), "utf8")).toBe(
      publicacionOriginal,
    );
    expect((await readdir(dir)).filter((f) => f.includes(".tmp."))).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sanearDirectorio escribe contratos.json y publicacion.json con huella sincronizada y sin temporales residuales", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cv-sanear-ok-"));
  try {
    await writeFile(
      join(dir, "contratos.json"),
      JSON.stringify([
        {
          id: "CO1.PCCNTR.001",
          proveedor: { tipo: "natural", id: "secop-7000001", nombre: "ANA" },
        },
        {
          id: "CO1.PCCNTR.002",
          proveedor: {
            tipo: "juridica",
            id: "900123456",
            tipoDocumento: "NIT",
            nombre: "EMPRESA S.A.S.",
          },
        },
      ]),
      "utf8",
    );
    await writeFile(
      join(dir, "proveedores.json"),
      JSON.stringify([{ nit: "900123456" }]),
      "utf8",
    );
    await writeFile(
      join(dir, "publicacion.json"),
      JSON.stringify({
        algoritmo: "sha256",
        archivos: { "contratos.json": "vieja" },
      }),
      "utf8",
    );

    const resumen = await sanearDirectorio(dir);
    expect(resumen).toEqual({
      contratosTotal: 2,
      reemplazados: 1,
      cambiados: 1,
      nombresRetenidos: 0,
      proveedoresUnicos: 1,
    });
    const textoContratos = await readFile(join(dir, "contratos.json"), "utf8");
    const huellaEsperada = createHash("sha256")
      .update(textoContratos)
      .digest("hex");
    const pub = JSON.parse(
      await readFile(join(dir, "publicacion.json"), "utf8"),
    ) as { archivos: Record<string, string> };
    expect(pub.archivos["contratos.json"]).toBe(huellaEsperada);
    expect((await readdir(dir)).filter((f) => f.includes(".tmp."))).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sanearContratos retiene nombres con número de documento y conserva Constructora 2020 SAS", () => {
  const res = sanearContratos([
    {
      id: "CO1.PCCNTR.N1",
      proveedor: {
        tipo: "natural",
        id: "secop-111",
        nombre: "Cédula de ciudadanía (12.345.678)",
      },
    },
    {
      id: "CO1.PCCNTR.N2",
      proveedor: {
        tipo: "juridica",
        id: "900123456",
        tipoDocumento: "NIT",
        nombre: "Constructora 2020 SAS",
      },
    },
  ]);
  expect(res.nombresRetenidos).toBe(1);
  expect(res.contratos[0].proveedor.nombre).toBe("Persona natural");
  expect(res.contratos[1].proveedor.nombre).toBe("Constructora 2020 SAS");
});

test("sanearContratos asigna ordinal opaco cuando existe esPersonaJuridica: false en raíz pese a pertenecer a RUES", () => {
  const res = sanearContratos(
    [
      {
        id: "CO1.PCCNTR.NEG1",
        proveedor: {
          id: "900123456",
          tipo: "juridica",
          tipoDocumento: "NIT",
          esPersonaJuridica: false,
        },
      },
    ],
    new Set(["900123456"]),
  );
  expect(res.reemplazados).toBe(1);
  expect(res.contratos[0].proveedor.id).toBe("persona-1");
});
