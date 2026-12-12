import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { esMunicipioValido, municipioPorCodigo } from "@control-vivo/ontology";
import {
  type ContratoInstantanea,
  canonicalizarNitJuridico,
  type FlujoInstantanea,
  type MetaInstantanea,
  type ProveedorInstantanea,
  type SemanaInstantanea,
  type TerritorioInstantanea,
} from "./transformar";

const DIR_SISMO = join(process.cwd(), "public", "datos", "sismo");

function leerJson<T>(archivo: string): T {
  return JSON.parse(readFileSync(join(DIR_SISMO, archivo), "utf8")) as T;
}

const meta = leerJson<MetaInstantanea>("meta.json");
const contratos = leerJson<ContratoInstantanea[]>("contratos.json");
const proveedores = leerJson<ProveedorInstantanea[]>("proveedores.json");
const territorio = leerJson<TerritorioInstantanea[]>("territorio.json");
const flujo = leerJson<FlujoInstantanea>("flujo.json");
const semanas = leerJson<SemanaInstantanea[]>("semanas.json");

const CLAVES_PROHIBIDAS = [
  /n_mero_de_cuenta/i,
  /nombre_del_banco/i,
  /tipo_de_cuenta/i,
  /representante_legal/i,
  /ordenador/i,
  /supervisor/i,
  /correo/i,
  /e[-_]?mail/i,
  /telefono/i,
  /phone/i,
  /direcci/i,
  /address/i,
  /primer_nombre/i,
  /primer_apellido/i,
  /segundo_nombre/i,
  /segundo_apellido/i,
];

function recolectarClaves(valor: unknown, salida: Set<string>) {
  if (Array.isArray(valor)) {
    for (const item of valor) recolectarClaves(item, salida);
  } else if (valor !== null && typeof valor === "object") {
    for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
      salida.add(k);
      recolectarClaves(v, salida);
    }
  }
}

describe("instantánea real del sismo · privacidad (Ley 1581 de 2012)", () => {
  test("ningún archivo contiene claves prohibidas de datos personales o bancarios", () => {
    const claves = new Set<string>();
    for (const doc of [
      meta,
      contratos,
      proveedores,
      territorio,
      flujo,
      semanas,
    ]) {
      recolectarClaves(doc, claves);
    }
    for (const clave of claves) {
      for (const patron of CLAVES_PROHIBIDAS) {
        expect(patron.test(clave)).toBe(false);
      }
    }
  });

  test("todo contrato de persona natural tiene objeto === null, nombre === null e id pn-NNNN único", () => {
    const naturales = contratos.filter((c) => c.proveedor.tipo !== "juridica");
    expect(naturales.length).toBeGreaterThan(0);

    const idsVistos = new Set<string>();
    for (const c of naturales) {
      expect(c.proveedor.tipo).toBe("natural");
      expect(c.proveedor.nombre).toBeNull();
      expect(c.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(idsVistos.has(c.proveedor.id)).toBe(false);
      idsVistos.add(c.proveedor.id);
      // Negación por defecto: ningún contrato de persona natural lleva objeto
      expect(c.objeto).toBeNull();
    }
  });

  test("todo contrato jurídico tiene objeto nulo o de máximo 280 caracteres", () => {
    for (const c of contratos) {
      if (c.objeto !== null) {
        expect(c.proveedor.tipo).toBe("juridica");
        expect(c.objeto.length).toBeLessThanOrEqual(280);
      }
    }
  });

  test("proveedores.json solo incluye NIT societarios válidos (dígito DIAN verificado) y ningún pn-XXXX", () => {
    const nitsEnContratos = new Set(
      contratos
        .filter((c) => c.proveedor.tipo === "juridica")
        .map((c) => c.proveedor.id),
    );
    expect(proveedores.length).toBe(nitsEnContratos.size);
    for (const nit of nitsEnContratos) {
      expect(canonicalizarNitJuridico(nit)).not.toBeNull();
    }
    for (const p of proveedores) {
      expect(p.nit.startsWith("pn-")).toBe(false);
      expect(canonicalizarNitJuridico(p.nit)).not.toBeNull();
      expect(nitsEnContratos.has(p.nit)).toBe(true);
    }
  });
});

describe("instantánea real del sismo · integridad DIVIPOLA y reconciliación", () => {
  test("todo código divipola en contratos.json y territorio.json existe en el catálogo oficial", () => {
    for (const c of contratos) {
      expect(esMunicipioValido(c.entidad.divipola)).toBe(true);
      const oficial = municipioPorCodigo(c.entidad.divipola);
      expect(oficial?.municipio).toBe(c.entidad.municipio);
      expect(oficial?.departamento).toBe(c.entidad.departamento);
    }
    for (const t of territorio) {
      expect(esMunicipioValido(t.divipola)).toBe(true);
      const oficial = municipioPorCodigo(t.divipola);
      expect(oficial?.municipio).toBe(t.municipio);
      expect(oficial?.departamento).toBe(t.departamento);
    }
  });

  test("los totales de meta.json igualan exactamente las sumas de contratos.json, territorio.json y semanas.json", () => {
    let valor = 0n;
    let pagado = 0n;
    let facturado = 0n;
    const entidades = new Set<string>();
    const municipios = new Set<string>();
    let pn = 0;

    for (const c of contratos) {
      valor += BigInt(c.valorCop);
      pagado += BigInt(c.pagadoCop);
      facturado += BigInt(c.facturadoCop);
      entidades.add(c.entidad.nombre);
      municipios.add(c.entidad.divipola);
      if (c.proveedor.tipo === "natural") pn += 1;
    }

    expect(meta.totales.contratos).toBe(contratos.length);
    expect(meta.totales.valorCop).toBe(valor.toString());
    expect(meta.totales.pagadoCop).toBe(pagado.toString());
    expect(meta.totales.facturadoCop).toBe(facturado.toString());
    expect(meta.totales.entidades).toBe(entidades.size);
    expect(meta.totales.proveedoresJuridicos).toBe(proveedores.length);
    expect(meta.totales.contratosPersonaNatural).toBe(pn);
    expect(meta.totales.municipios).toBe(municipios.size);
    expect(territorio.length).toBe(municipios.size);

    const terrValor = territorio.reduce((a, t) => a + BigInt(t.valorCop), 0n);
    const terrPagado = territorio.reduce((a, t) => a + BigInt(t.pagadoCop), 0n);
    const terrContratos = territorio.reduce((a, t) => a + t.contratos, 0);
    expect(terrValor).toBe(valor);
    expect(terrPagado).toBe(pagado);
    expect(terrContratos).toBe(contratos.length);

    const semValor = semanas.reduce((a, s) => a + BigInt(s.valorCop), 0n);
    const semFacturado = semanas.reduce(
      (a, s) => a + BigInt(s.facturadoCop),
      0n,
    );
    const semPagado = semanas.reduce((a, s) => a + BigInt(s.pagadoCop), 0n);
    const semContratos = semanas.reduce((a, s) => a + s.contratos, 0);
    expect(semValor).toBe(valor);
    expect(semFacturado).toBe(facturado);
    expect(semPagado).toBe(pagado);
    expect(semContratos).toBe(contratos.length);
  });

  test("contratos.json está ordenado por id y semanas.json por semana ISO", () => {
    for (let i = 1; i < contratos.length; i++) {
      expect(contratos[i - 1].id < contratos[i].id).toBe(true);
    }
    for (let i = 1; i < semanas.length; i++) {
      expect(semanas[i - 1].semana < semanas[i].semana).toBe(true);
    }
  });
});

describe("instantánea real del sismo · conservación del dinero en flujo.json", () => {
  test("cada capa y cada transición entre capas conserva el total exacto del conjunto", () => {
    const total = BigInt(meta.totales.valorCop);
    expect(flujo.capas).toEqual([
      "fuente",
      "orden",
      "entidad",
      "modalidad",
      "tipo",
      "estado",
    ]);

    const capaDeNodo = new Map(flujo.nodos.map((n) => [n.id, n.capa]));
    const valorDeNodo = new Map(
      flujo.nodos.map((n) => [n.id, BigInt(n.valorCop)]),
    );

    for (const capa of flujo.capas) {
      const sumaNodos = flujo.nodos
        .filter((n) => n.capa === capa)
        .reduce((acc, n) => acc + BigInt(n.valorCop), 0n);
      expect(sumaNodos).toBe(total);
    }

    const nodosEntidad = flujo.nodos.filter((n) => n.capa === "entidad");
    expect(nodosEntidad.length).toBeLessThanOrEqual(15);

    for (let i = 0; i < flujo.capas.length - 1; i++) {
      const origenCapa = flujo.capas[i];
      const destinoCapa = flujo.capas[i + 1];
      const sumaEnlaces = flujo.enlaces
        .filter(
          (e) =>
            capaDeNodo.get(e.origen) === origenCapa &&
            capaDeNodo.get(e.destino) === destinoCapa,
        )
        .reduce((acc, e) => acc + BigInt(e.valorCop), 0n);
      expect(sumaEnlaces).toBe(total);
    }

    const entradas = new Map<string, bigint>();
    const salidas = new Map<string, bigint>();
    for (const e of flujo.enlaces) {
      const v = BigInt(e.valorCop);
      salidas.set(e.origen, (salidas.get(e.origen) ?? 0n) + v);
      entradas.set(e.destino, (entradas.get(e.destino) ?? 0n) + v);
    }
    for (const n of flujo.nodos) {
      const esperado = valorDeNodo.get(n.id) ?? 0n;
      if (n.capa !== "fuente") {
        expect(entradas.get(n.id) ?? 0n).toBe(esperado);
      }
      if (n.capa !== "estado") {
        expect(salidas.get(n.id) ?? 0n).toBe(esperado);
      }
    }
  });
});

test("el corte publicado concilia ambas plataformas y la cobertura de pagos y facturación", () => {
  const porPlataforma = Object.groupBy(contratos, (c) => c.plataforma);
  const { comparacionCroma: comparacion } = leerJson<{
    comparacionCroma: Record<string, number>;
  }>("meta.json");
  expect(comparacion.secopI).toBe(porPlataforma.secop_i?.length);
  expect(comparacion.secopII).toBe(
    comparacion.secopIIEnComun + comparacion.secopIISoloCroma,
  );
  expect(porPlataforma.secop_ii?.length).toBe(
    comparacion.secopIIEnComun + comparacion.secopIISoloSocrata,
  );
  expect(comparacion.total).toBe(comparacion.secopI + comparacion.secopII);
  expect(Object.keys(porPlataforma).sort()).toEqual(["secop_i", "secop_ii"]);
  for (const [plataforma, fuente] of [
    ["secop_i", "secop_i"],
    ["secop_ii", "jbjy-vk9h"],
  ] as const) {
    const filas = porPlataforma[plataforma] ?? [];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.length).toBe(meta.fuentes.find((f) => f.id === fuente)?.filas);
    for (const fila of filas) {
      expect(
        fila.firmadoEn >= "2026-08-10" && fila.firmadoEn <= meta.corteDatos,
      ).toBe(true);
      expect(fila.entidad.nitDisponible).toBe(Boolean(fila.entidad.nit));
      if (plataforma === "secop_i") {
        expect(fila.id).toStartWith("secop_i:");
        expect(fila.objeto).toBeNull();
      } else expect(fila.id).toStartWith("CO1.PCCNTR.");
    }
  }
  const cobertura = (
    grupo:
      | typeof meta.totales
      | TerritorioInstantanea
      | SemanaInstantanea
      | ProveedorInstantanea,
    filas: ContratoInstantanea[],
  ) => {
    const conPago = filas.filter((f) => f.pagoDisponible);
    expect(grupo.contratos).toBe(filas.length);
    expect(grupo.contratosConPagoReportado).toBe(conPago.length);
    expect(grupo.pagadoCop).toBe(
      conPago.reduce((t, f) => t + BigInt(f.pagadoCop), 0n).toString(),
    );
    if ("facturadoCop" in grupo) {
      const conFactura = filas.filter((f) => f.facturacionDisponible);
      expect(grupo.contratosConFacturacionReportada).toBe(conFactura.length);
      expect(grupo.facturadoCop).toBe(
        conFactura.reduce((t, f) => t + BigInt(f.facturadoCop), 0n).toString(),
      );
    }
  };
  cobertura(meta.totales, contratos);
  for (const lugar of territorio)
    cobertura(
      lugar,
      contratos.filter((c) => c.entidad.divipola === lugar.divipola),
    );
  for (const proveedor of proveedores)
    cobertura(
      proveedor,
      contratos.filter((c) => c.proveedor.id === proveedor.nit),
    );
  for (const semana of semanas)
    cobertura(
      semana,
      contratos.filter(
        (c) => c.firmadoEn >= semana.inicio && c.firmadoEn <= semana.fin,
      ),
    );
  const sinInformacion = contratos.filter(
    (c) => !c.pagoDisponible && !c.facturacionDisponible,
  );
  expect(
    flujo.nodos.find((n) => n.id === "estado:sin_informacion")?.valorCop,
  ).toBe(
    sinInformacion.reduce((t, c) => t + BigInt(c.valorCop), 0n).toString(),
  );
});
