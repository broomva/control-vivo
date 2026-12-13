import { describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { esMunicipioValido, municipioPorCodigo } from "@control-vivo/ontology";
import {
  type ContratoInstantanea,
  canonicalizarNitJuridico,
  esFechaCalendarioIso,
  exigirPrivacidadSalida,
  type FlujoInstantanea,
  type MetaInstantanea,
  notaSinDatoRegistro,
  type ProveedorInstantanea,
  type SemanaInstantanea,
  type TerritorioInstantanea,
} from "./transformar";

const DIR_SISMO = join(
  process.cwd(),
  "apps",
  "web",
  "public",
  "datos",
  "sismo",
);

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
    const entidadesNit = new Set<string>();
    const municipios = new Set<string>();
    let pn = 0;
    let contradictorias = 0;
    let sinDeclaracion = 0;

    for (const c of contratos) {
      valor += BigInt(c.valorCop);
      pagado += BigInt(c.pagadoCop);
      facturado += BigInt(c.facturadoCop);
      entidades.add(c.entidad.nombre);
      const idEnt = canonicalizarNitJuridico(c.entidad.nit);
      if (idEnt) entidadesNit.add(idEnt.base9);
      municipios.add(c.entidad.divipola);
      if (c.proveedor.tipo === "natural") {
        if (
          c.proveedor.motivoAnonimizacion === "declaraciones_contradictorias"
        ) {
          contradictorias += 1;
        } else if (
          c.proveedor.motivoAnonimizacion === "sin_declaracion_verificada"
        ) {
          sinDeclaracion += 1;
        } else {
          pn += 1;
        }
      }
    }

    expect(meta.totales.contratos).toBe(contratos.length);
    expect(meta.totales.valorCop).toBe(valor.toString());
    expect(meta.totales.pagadoCop).toBe(pagado.toString());
    expect(meta.totales.facturadoCop).toBe(facturado.toString());
    expect(meta.totales.entidades).toBe(entidades.size);
    expect(meta.totales.entidadesNit).toBe(entidadesNit.size);
    expect(meta.totales.proveedoresJuridicos).toBe(proveedores.length);
    expect(meta.totales.contratosPersonaNatural).toBe(pn);
    expect(meta.totales.contratosDeclaracionesContradictorias).toBe(
      contradictorias,
    );
    expect(meta.totales.contratosSinDeclaracionVerificada).toBe(sinDeclaracion);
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

describe("instantánea real del sismo · clasificación de señales y texto al visitante", () => {
  test("toda señal publicada lleva fuente resuelta en meta.fuentes y fechaFuente de calendario real (YYYY-MM-DD), sin ACTIVIDAD_DISTINTA, MATRICULA_NO_ACTIVA ni SIN_RENOVAR", () => {
    const codigosProhibidos = new Set([
      "ACTIVIDAD_DISTINTA",
      "MATRICULA_NO_ACTIVA",
      "SIN_RENOVAR",
    ]);
    const idsFuentes = new Set(meta.fuentes.map((f) => f.id));
    const notaSinDatoEsperada = notaSinDatoRegistro(meta.corteDatos);
    for (const p of proveedores) {
      for (const s of p.senales) {
        expect(codigosProhibidos.has(s.codigo)).toBe(false);
        expect(idsFuentes.has(s.fuente)).toBe(true);
        expect(esFechaCalendarioIso(s.fechaFuente)).toBe(true);
        expect(s.fechaFuente >= "1950-01-01").toBe(true);
        expect(["registro", "corte"]).toContain(s.tipoFechaFuente);
        if (s.codigo === "REGISTRO_SECOP_POSTERIOR") {
          expect(s.tipoFechaFuente).toBe("corte");
        }
      }
      if (p.notaRegistro != null) {
        const esSinDato = p.notaRegistro === notaSinDatoEsperada;
        const esRenovacion =
          /^Última renovación visible en el registro abierto: \d{4} \((?:actualizado|corte) \d{4}-\d{2}-\d{2}\)\.$/.test(
            p.notaRegistro,
          );
        expect(esSinDato || esRenovacion).toBe(true);
        if (esSinDato) {
          expect(
            p.senales.some((s) => s.codigo === "SIN_REGISTRO_ABIERTO"),
          ).toBe(false);
        }
      }
    }
  });

  test("meta.advertencias y detalles de señales no exponen nombres de columnas, (null) ni identificadores crudos de conjuntos", () => {
    const textos = [
      ...meta.advertencias,
      ...proveedores.flatMap((p) => p.senales.map((s) => s.detalle)),
    ];
    for (const t of textos) {
      expect(t).not.toMatch(/\btipodocproveedor\b/i);
      expect(t).not.toMatch(/\(null\)/i);
      expect(t).not.toMatch(/\b[a-z0-9]{4}-[a-z0-9]{4}\b/);
    }
    expect(
      meta.advertencias.some((a) =>
        a.includes(
          `${meta.totales.entidades} unidades contratantes (${meta.totales.entidadesNit} NIT)`,
        ),
      ),
    ).toBe(true);
  });

  test("privacidad cruzada sobre todos los JSON publicados en public/datos/sismo/: ningún proveedor anonimizado aparece fuera de campos explícitos de entidad contratante", () => {
    const anonContratos = contratos.filter(
      (c) => c.proveedor.tipo === "natural",
    );
    const idsAnon = new Set(anonContratos.map((c) => c.id));
    const nitsPublicados = new Set(proveedores.map((p) => p.nit));

    // Todo contrato anonimizado lleva motivoAnonimizacion explícito, id opaco pn-NNNN, nombre null y objeto null
    for (const c of anonContratos) {
      const motivo = c.proveedor.motivoAnonimizacion;
      expect(
        motivo === "persona_natural" ||
          motivo === "declaraciones_contradictorias" ||
          motivo === "sin_declaracion_verificada",
      ).toBe(true);
      expect(c.proveedor.id).toMatch(/^pn-\d{4}$/);
      expect(c.proveedor.nombre).toBeNull();
      expect(c.objeto).toBeNull();
    }

    // Ningún nodo de flujo.json puede llevar un id opaco pn-NNNN
    for (const nodo of flujo.nodos) {
      expect(nodo.id).not.toMatch(/\bpn-\d{4}\b/);
    }

    // Ningún archivo JSON publicado fuera de contratos.json puede contener un id opaco pn-NNNN,
    // y los archivos de ejecución/proveedores/sanciones/agregados nunca mencionan un id de contrato anonimizado.
    const archivosJson = readdirSync(DIR_SISMO)
      .filter((f) => f.endsWith(".json"))
      .sort();
    expect(archivosJson.length).toBeGreaterThanOrEqual(6);

    const archivosIndiceContratos = new Set([
      "adiciones.json",
      "competencia.json",
      "contratos.json",
      "inversion.json",
      "reproduccion.json",
    ]);

    for (const archivo of archivosJson) {
      const texto = readFileSync(join(DIR_SISMO, archivo), "utf8");
      if (archivo !== "contratos.json") {
        expect(texto).not.toMatch(/\bpn-\d{4}\b/);
      }
      if (!archivosIndiceContratos.has(archivo)) {
        const idsEnArchivo = texto.match(/CO1\.PCCNTR\.\d+/g) ?? [];
        for (const id of idsEnArchivo) {
          expect(idsAnon.has(id)).toBe(false);
        }
      }
    }

    // Los NIT en proveedores.json son exactamente los publicados como persona jurídica en contratos.json
    const nitsEnContratos = new Set(
      contratos
        .filter((c) => c.proveedor.tipo === "juridica")
        .map((c) => c.proveedor.id),
    );
    expect(nitsPublicados).toEqual(nitsEnContratos);
  });

  test("escaneo de privacidad falla si se planta un nombre anonimizado en necesidad.json o en territorio.json (sin exponer el nombre en el error)", () => {
    const nombrePlantado = "CAMILA PLANTADA SINTETICA";
    const scratch = mkdtempSync(join(tmpdir(), "control-vivo-privacidad-"));
    try {
      const necesidad = JSON.parse(
        readFileSync(join(DIR_SISMO, "necesidad.json"), "utf8"),
      ) as Record<string, unknown>;
      const necesidadPlantada = {
        ...necesidad,
        notaPrueba: `Observación de ${nombrePlantado}`,
      };
      const territorioPlantado = [
        ...territorio.slice(0, 1).map((t) => ({
          ...t,
          municipio: `${t.municipio} ${nombrePlantado}`,
        })),
        ...territorio.slice(1),
      ];
      const rutaNec = join(scratch, "necesidad.json");
      const rutaTer = join(scratch, "territorio.json");
      writeFileSync(rutaNec, JSON.stringify(necesidadPlantada));
      writeFileSync(rutaTer, JSON.stringify(territorioPlantado));

      const identidades = [
        { nombresNormalizados: [nombrePlantado], documentos: [] },
      ];

      // Caso 1: fuga plantada en necesidad.json
      let errNec: Error | null = null;
      try {
        exigirPrivacidadSalida(
          { "necesidad.json": JSON.parse(readFileSync(rutaNec, "utf8")) },
          identidades,
        );
      } catch (e) {
        errNec = e as Error;
      }
      expect(errNec).not.toBeNull();
      expect(errNec?.message).toContain("necesidad.json (nombre: 1)");
      expect(errNec?.message).not.toContain("notaPrueba");
      expect(errNec?.message).not.toContain(nombrePlantado);

      // Caso 2: fuga plantada en territorio.json
      let errTer: Error | null = null;
      try {
        exigirPrivacidadSalida(
          { "territorio.json": JSON.parse(readFileSync(rutaTer, "utf8")) },
          identidades,
        );
      } catch (e) {
        errTer = e as Error;
      }
      expect(errTer).not.toBeNull();
      expect(errTer?.message).toContain("territorio.json (nombre: 1)");
      expect(errTer?.message).not.toContain("municipio");
      expect(errTer?.message).not.toContain(nombrePlantado);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
