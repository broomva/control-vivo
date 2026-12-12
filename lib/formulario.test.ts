import { describe, expect, test } from "bun:test";
import {
  identificador,
  montoCop,
  proveedorInscribir,
} from "@control-vivo/ontology";
import { z } from "zod";
import {
  armarPayload,
  camposDesdeEsquema,
  etiquetaDe,
  fuenteDe,
} from "./formulario";

function campos(esquema: z.ZodType) {
  return camposDesdeEsquema(z.toJSONSchema(esquema, { io: "input" }));
}

describe("del esquema zod a campos", () => {
  const entrada = z.object({
    rubroId: identificador,
    proveedorId: identificador,
    montoCop,
    topeBps: z.number().int().min(0).max(10_000),
    cantidad: z.number().positive().optional(),
    municipio: z.string().min(1),
    canal: z.enum(["web", "whatsapp"]),
    urgente: z.boolean(),
    fecha: z.iso.date(),
    nota: z.string().describe("Por qué se hace").optional(),
    detalle: z.array(z.object({ rubroId: identificador, bps: z.number() })),
  });
  const lista = campos(entrada);
  const por = Object.fromEntries(lista.map((campo) => [campo.nombre, campo]));

  test("los ids que apuntan a filas conocidas se vuelven selectores", () => {
    expect(por.rubroId.tipo).toBe("referencia");
    expect(por.rubroId.fuente).toBe("rubros");
    expect(por.proveedorId.fuente).toBe("proveedores");
    expect(por.rubroId.etiqueta).toBe("Rubro");
  });

  test("montos, enteros, números, opciones, booleanos y fechas", () => {
    expect(por.montoCop.tipo).toBe("monto");
    expect(por.montoCop.etiqueta).toBe("Monto (COP)");
    expect(por.topeBps.tipo).toBe("entero");
    expect(por.cantidad.tipo).toBe("numero");
    expect(por.cantidad.requerido).toBe(false);
    expect(por.municipio.tipo).toBe("texto");
    expect(por.municipio.requerido).toBe(true);
    expect(por.canal.tipo).toBe("opciones");
    expect(por.canal.opciones?.map((o) => o.valor)).toEqual([
      "web",
      "whatsapp",
    ]);
    expect(por.urgente.tipo).toBe("booleano");
    expect(por.fecha.tipo).toBe("fecha");
    expect(por.nota.ayuda).toBe("Por qué se hace");
  });

  test("lo que no tiene control propio cae en JSON", () => {
    expect(por.detalle.tipo).toBe("json");
  });

  test("una acción sin entrada no pide campos", () => {
    expect(campos(z.object({}))).toEqual([]);
  });

  test("etiquetas y fuentes desde el nombre", () => {
    expect(etiquetaDe("precioUnitarioCop")).toBe("Precio unitario (COP)");
    expect(etiquetaDe("rubroDestinoId")).toBe("Rubro destino");
    expect(fuenteDe("rubroOrigenId")).toBe("rubros");
    expect(fuenteDe("desdeRubroId")).toBe("rubros");
    expect(fuenteDe("haciaRubroId")).toBe("rubros");
    expect(fuenteDe("compromisoId")).toBe("compromisos");
    expect(fuenteDe("rubro_id")).toBe("rubros");
    expect(fuenteDe("rubroIds")).toBe("rubros");
    expect(fuenteDe("idRubro")).toBeUndefined();
    expect(fuenteDe("rubro")).toBeUndefined();
    expect(fuenteDe("usuarioId")).toBeUndefined();
  });
});

describe("de los valores escritos al payload", () => {
  const lista = campos(
    z.object({
      rubroId: identificador,
      montoCop,
      topeBps: z.number().int(),
      cantidad: z.number().optional(),
      urgente: z.boolean(),
      detalle: z.array(z.number()).optional(),
    }),
  );

  test("convierte cada tipo y omite opcionales vacíos", () => {
    const armado = armarPayload(lista, {
      rubroId: "6f1c1c1e-1d1a-4a1a-9a1a-1a1a1a1a1a1a",
      montoCop: "$ 1.500.000",
      topeBps: "1500",
      cantidad: "",
      urgente: true,
      detalle: "[1, 2]",
    });
    expect(armado).toEqual({
      ok: true,
      payload: {
        rubroId: "6f1c1c1e-1d1a-4a1a-9a1a-1a1a1a1a1a1a",
        montoCop: "1500000",
        topeBps: 1500,
        urgente: true,
        detalle: [1, 2],
      },
    });
  });

  test("un monto ambiguo no se convierte: se rechaza con un mensaje", () => {
    for (const montoCop of ["12.50", "1.2.3"]) {
      const armado = armarPayload(lista, {
        rubroId: "6f1c1c1e-1d1a-4a1a-9a1a-1a1a1a1a1a1a",
        montoCop,
        topeBps: "1500",
        urgente: false,
      });
      expect(armado.ok).toBe(false);
      if (!armado.ok) {
        expect(Object.keys(armado.errores)).toEqual(["montoCop"]);
        expect(armado.errores.montoCop).toContain("Monto inválido");
      }
    }
  });

  test("reporta requeridos vacíos, enteros mal escritos y JSON roto", () => {
    const armado = armarPayload(lista, {
      montoCop: "",
      topeBps: "15.5",
      detalle: "[1,",
    });
    expect(armado.ok).toBe(false);
    if (!armado.ok) {
      expect(Object.keys(armado.errores).sort()).toEqual([
        "detalle",
        "montoCop",
        "rubroId",
        "topeBps",
      ]);
    }
  });

  test("beneficiarios finales admite nombres separados por comas y arreglos JSON", () => {
    const lista = campos(
      proveedorInscribir.entrada.pick({ beneficiariosFinales: true }),
    );
    for (const [valor, nombres] of [
      ["Sol del Río,  Luz de Luna ", ["Sol del Río", "Luz de Luna"]],
      ["Sol del Río", ["Sol del Río"]],
      ['["Del Río, Sol"]', ["Del Río, Sol"]],
      ["[Ana]", ["[Ana]"]],
      ["[Socio] Ana", ["[Socio] Ana"]],
    ] as const) {
      expect(armarPayload(lista, { beneficiariosFinales: valor })).toEqual({
        ok: true,
        payload: { beneficiariosFinales: nombres },
      });
    }
    expect(armarPayload(lista, { beneficiariosFinales: "[]" })).toEqual({
      ok: false,
      errores: { beneficiariosFinales: "Requerido." },
    });
    for (const valor of ["Sol,", "Sol, , Luz", '[" "]', "[123]"]) {
      expect(armarPayload(lista, { beneficiariosFinales: valor })).toEqual({
        ok: false,
        errores: {
          beneficiariosFinales: "Escriba un nombre por beneficiario.",
        },
      });
    }
  });

  test("el payload armado pasa la validación de la propia acción", () => {
    const esquema = z.object({ nota: z.string().min(1).max(200) });
    const armado = armarPayload(campos(esquema), { nota: "hola" });
    expect(armado.ok && esquema.safeParse(armado.payload).success).toBe(true);
  });
});
