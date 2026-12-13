import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { conLectura, ejecutar } from "@control-vivo/kernel";
import { GET as getDatos } from "@/app/api/agente/datos/route";
import { POST as postEnvioConversacional } from "@/app/api/agente/envio-conversacional/route";
import { usarResolvedorSesionEnPruebas } from "@/app/api/lecturas/compartido";
import { formatearMontosCop } from "@/lib/agente-envio";
import { type LeerSesionReal, sesionDesdeCabeceras } from "@/lib/sesion";
import {
  type BaseDePrueba,
  llaveDePrueba,
  prepararBaseDePrueba,
} from "../../../../packages/kernel/src/pruebas";
import { urlDeEnlace } from "./enlaces";
import { evaluarGuardaSalida, partirMensajeWhatsApp } from "./guarda-salida";

const URL_BASE = "https://control-vivo.example";
const credencial = randomBytes(24).toString("hex");
const sinCookie: LeerSesionReal = async () => null;
const HASH_USER = createHash("sha256")
  .update("guarda-salida-test-user", "utf8")
  .digest("hex");

const VARIABLES_URL = [
  "CONTROL_VIVO_URL_PUBLICA",
  "BETTER_AUTH_URL",
  "VERCEL_PROJECT_PRODUCTION_URL",
] as const;

const entornoPrevio = Object.fromEntries(
  VARIABLES_URL.map((v) => [v, process.env[v]]),
);

describe("guarda de salida (una prueba por cada una de las 5 reglas + partición WhatsApp)", () => {
  test("rechaza decimales Unicode, credenciales con conectores y homógrafos", () => {
    for (const texto of [
      "Contacto: ३००१२३४५६७",
      "Hay २३ contratos.",
      "la contraseña es CANARIO",
      "mi token CANARIO",
      "clave secreta CANARIO",
      "Clave -> CANARIO",
      "Dеmo",
    ]) {
      expect(
        evaluarGuardaSalida({
          texto,
          resultadosHerramientas: [],
          urlBase: URL_BASE,
        }).ok,
      ).toBe(false);
    }
  });

  test("cada cifra exige el campo, unidad y escala correspondientes", () => {
    const comprobar = (texto: string, datos: unknown) =>
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas: [datos],
        urlBase: URL_BASE,
      }).ok;
    expect(comprobar("Hay 23 contratos.", { total: 5, limite: 23 })).toBe(
      false,
    );
    expect(comprobar("Hay 3 millones de contratos", { total: 3 })).toBe(false);
    expect(comprobar("Hay 23 contratos", { id: "23" })).toBe(false);
    expect(comprobar("Hay 5001 contratos", { divipola: "05001" })).toBe(false);
    expect(comprobar("Hay 3 contratos", { valorCop: 3000000 })).toBe(false);
    expect(comprobar("Hubo $3", { valorCop: 3000000 })).toBe(false);
    expect(comprobar("Hubo 3 %", { valorCop: 3 })).toBe(false);
    expect(comprobar("Hubo 3 %", { tasaBps: 300 })).toBe(true);
    expect(
      comprobar("Hubo $1,5 mil millones", { valorCop: "1500000000" }),
    ).toBe(true);
    expect(comprobar("Hay 3 millones de contratos", { total: 3000000 })).toBe(
      true,
    );
  });

  const herramientasTurno = [
    {
      seccion: "contratos",
      corteDatos: "2026-12-12",
      totalCoincidencias: 143,
      contratos: [
        {
          entidad: "ALCALDIA MUNICIPAL LA VIRGINIA",
          proveedor: "CONSTRUCIVILES INGENIERIA SAS",
          valorCop: "300000000",
          firmadoEn: "2026-08-21",
        },
      ],
      enlaces: { atlas: `${URL_BASE}/atlas` },
    },
  ];

  test("regla 1: bloquea números de documento (NIT, cédula y teléfono crudo)", () => {
    for (const texto of [
      "El proveedor tiene NIT 901234567-8 en RUES.",
      "Identificación registrada: 901.234.567-8.",
      "La cédula 1012345678 figura en el contrato.",
      "Puedes llamar al 573001234567 para más detalle.",
    ]) {
      const r = evaluarGuardaSalida({
        texto,
        resultadosHerramientas: herramientasTurno,
        urlBase: URL_BASE,
      });
      expect(r.ok).toBe(false);
      expect(r.violaciones.some((v) => v.codigo === "NUMERO_DOCUMENTO")).toBe(
        true,
      );
    }
  });

  test("regla 2: bloquea códigos internos de rubro (AGU-01, SAL-02, ALIM-01)", () => {
    for (const codigo of ["AGU-01", "SAL-02", "ALIM-01"]) {
      const r = evaluarGuardaSalida({
        texto: `El rubro ${codigo} tiene saldo disponible.`,
        resultadosHerramientas: herramientasTurno,
        urlBase: URL_BASE,
      });
      expect(r.ok).toBe(false);
      expect(
        r.violaciones.some((v) => v.codigo === "CODIGO_RUBRO_INTERNO"),
      ).toBe(true);
    }
  });

  test("regla 3: bloquea palabras acusatorias y permite hechos verificables", () => {
    for (const texto of [
      "Esto demuestra corrupción en la alcaldía.",
      "El contratista cometió fraude con los recursos.",
      "Hubo un robo en el contrato de obra.",
      "La adjudicación es ilegal según las señales.",
    ]) {
      const r = evaluarGuardaSalida({
        texto,
        resultadosHerramientas: herramientasTurno,
        urlBase: URL_BASE,
      });
      expect(r.ok).toBe(false);
      expect(r.violaciones.some((v) => v.codigo === "PALABRA_ACUSATORIA")).toBe(
        true,
      );
    }

    const hechoFactual = evaluarGuardaSalida({
      texto:
        "En el corte del 2026-12-12, CONSTRUCIVILES INGENIERIA SAS registra un contrato por $300.000.000 firmado el 2026-08-21.",
      resultadosHerramientas: herramientasTurno,
      urlBase: URL_BASE,
    });
    expect(hechoFactual.ok).toBe(true);
  });

  test("regla 4: bloquea enlaces y dominios fuera de los tipos cerrados, y permite los cerrados", () => {
    for (const texto of [
      "Revisa más en https://sitio-externo.example/datos",
      "Entra a www.otro-dominio.co para ver detalles",
      "Visita phishing.com hoy mismo",
      `[Ver Atlas](${URL_BASE}/atlas)`,
      `Revisa ${URL_BASE}/#vista?rubro=clave-inventada`,
    ]) {
      const r = evaluarGuardaSalida({
        texto,
        resultadosHerramientas: herramientasTurno,
        urlBase: URL_BASE,
        clavesRubroValidas: new Set(["agua-y-saneamiento"]),
      });
      expect(r.ok).toBe(false);
      expect(
        r.violaciones.some((v) => v.codigo === "ENLACE_NO_AUTORIZADO"),
      ).toBe(true);
    }

    const urlRubroValido = urlDeEnlace(URL_BASE, {
      kind: "vista_rubro",
      key: "agua-y-saneamiento",
    });
    const conCerrados = evaluarGuardaSalida({
      texto: `Puedes verificar el detalle en ${URL_BASE}/atlas o en ${urlRubroValido}`,
      resultadosHerramientas: herramientasTurno,
      urlBase: URL_BASE,
      clavesRubroValidas: new Set(["agua-y-saneamiento"]),
    });
    expect(conCerrados.ok).toBe(true);
    expect(conCerrados.enlacesValidados).toEqual([
      { kind: "atlas", key: null },
      { kind: "vista_rubro", key: "agua-y-saneamiento" },
    ]);
  });

  test("regla 5: bloquea cualquier monto o número de 4+ dígitos ausente de los resultados de herramientas del turno", () => {
    const inventadoDinero = evaluarGuardaSalida({
      texto: "Se contrataron $450.000.000 en ayudas.",
      resultadosHerramientas: herramientasTurno,
      urlBase: URL_BASE,
    });
    expect(inventadoDinero.ok).toBe(false);
    expect(
      inventadoDinero.violaciones.some(
        (v) => v.codigo === "NUMERO_NO_RESPALDADO",
      ),
    ).toBe(true);

    const inventado4Digitos = evaluarGuardaSalida({
      texto: "Se registraron 9876 beneficiarios en la zona.",
      resultadosHerramientas: herramientasTurno,
      urlBase: URL_BASE,
    });
    expect(inventado4Digitos.ok).toBe(false);
    expect(
      inventado4Digitos.violaciones.some(
        (v) => v.codigo === "NUMERO_NO_RESPALDADO",
      ),
    ).toBe(true);

    // En un saludo sin herramientas ejecutadas, una cifra inventada también se bloquea; un saludo sin cifras pasa
    const saludoConCifra = evaluarGuardaSalida({
      texto: "¡Hola! Tenemos $50 millones en ejecución.",
      resultadosHerramientas: [],
      urlBase: URL_BASE,
    });
    expect(saludoConCifra.ok).toBe(false);
    expect(
      saludoConCifra.violaciones.some(
        (v) => v.codigo === "NUMERO_NO_RESPALDADO",
      ),
    ).toBe(true);

    const saludoLimpio = evaluarGuardaSalida({
      texto:
        "¡Hola! Soy el agente de Control Vivo. Puedo ayudarte a consultar contratos públicos de SECOP, municipios, proveedores o señales de nuestras reglas. ¿Qué te gustaría revisar?",
      resultadosHerramientas: [],
      urlBase: URL_BASE,
    });
    expect(saludoLimpio.ok).toBe(true);

    // Monto respaldado por la herramienta del turno (exacto o en millones) pasa
    const respaldado = evaluarGuardaSalida({
      texto: `El contrato suma $300 millones ($300.000.000 COP). Puedes verlo en ${URL_BASE}/atlas`,
      resultadosHerramientas: herramientasTurno,
      urlBase: URL_BASE,
    });
    expect(respaldado.ok).toBe(true);
  });

  test("regresión R64 (bloqueador): bloquea los 5 casos exactos reproducidos sin herramientas", () => {
    const casos: Array<{ texto: string; codigoEsperado: string }> = [
      { texto: "Clave: CANARIO", codigoEsperado: "SECRETO_O_CREDENCIAL" },
      {
        texto: "token sk-abcdefghijklmnopqrstuvwxyz123456",
        codigoEsperado: "SECRETO_O_CREDENCIAL",
      },
      {
        texto: "Llame al ３００ １２３ ４５６７",
        codigoEsperado: "NUMERO_DOCUMENTO",
      },
      {
        texto: "Hay 23 contratos.",
        codigoEsperado: "NUMERO_NO_RESPALDADO",
      },
      { texto: "Demo preview", codigoEsperado: "PALABRA_DEMO" },
    ];

    for (const caso of casos) {
      const r = evaluarGuardaSalida({
        texto: caso.texto,
        urlBase: URL_BASE,
        resultadosHerramientas: [],
      });
      expect(r.ok).toBe(false);
      expect(r.violaciones.some((v) => v.codigo === caso.codigoEsperado)).toBe(
        true,
      );
    }

    // Una cifra de 2 dígitos sí pasa cuando proviene de los resultados de herramientas del turno
    const conRespaldo2Dig = evaluarGuardaSalida({
      texto: "Hay 23 contratos publicados en este corte.",
      urlBase: URL_BASE,
      resultadosHerramientas: [{ totalCoincidencias: 23 }],
    });
    expect(conRespaldo2Dig.ok).toBe(true);
  });

  test("regresión R64 estrato B: bloquea todos los bypasses (espaciados, arábigo-índicos, verbos, zero-width, rubros en minúscula/separadores, cualquier TLD, cifras de todo tamaño y sin respaldo falso por fechas)", () => {
    const casos: Array<{
      texto: string;
      codigoEsperado: string;
      secretoEnTexto?: string;
    }> = [
      {
        texto: "Comuníquese al +57 300 123 45 67",
        codigoEsperado: "NUMERO_DOCUMENTO",
        secretoEnTexto: "300 123 45 67",
      },
      {
        texto: "Registro 900 123 456 7 en el sistema",
        codigoEsperado: "NUMERO_DOCUMENTO",
        secretoEnTexto: "900 123 456 7",
      },
      {
        texto: "Llame al ٣٠٠ ١٢٣ ٤٥٦٧",
        codigoEsperado: "NUMERO_DOCUMENTO",
      },
      {
        texto: "Hay ٢٣ contratos.",
        codigoEsperado: "NUMERO_NO_RESPALDADO",
      },
      {
        texto: "El proveedor estafó a la comunidad.",
        codigoEsperado: "PALABRA_ACUSATORIA",
        secretoEnTexto: "estafó",
      },
      {
        texto: "Este contrato resulta sospechoso.",
        codigoEsperado: "PALABRA_ACUSATORIA",
      },
      {
        texto: "Actúan como una mafia contratista.",
        codigoEsperado: "PALABRA_ACUSATORIA",
      },
      {
        texto: "Contrato cor\u200Brupto en ejecución.",
        codigoEsperado: "PALABRA_ACUSATORIA",
      },
      {
        texto: "Contrato cor\u2060rupto en ejecución.",
        codigoEsperado: "PALABRA_ACUSATORIA",
      },
      {
        texto: "El rubro agu-01 está abierto.",
        codigoEsperado: "CODIGO_RUBRO_INTERNO",
      },
      {
        texto: "El rubro AGU_01 está abierto.",
        codigoEsperado: "CODIGO_RUBRO_INTERNO",
      },
      {
        texto: "El rubro AGU 01 está abierto.",
        codigoEsperado: "CODIGO_RUBRO_INTERNO",
      },
      {
        texto: "Revise más detalles en evil.site/x",
        codigoEsperado: "ENLACE_NO_AUTORIZADO",
        secretoEnTexto: "evil.site",
      },
      {
        texto: "Hay 347 contratos publicados.",
        codigoEsperado: "NUMERO_NO_RESPALDADO",
      },
      {
        texto: "Se ejecutó el 87 % del presupuesto.",
        codigoEsperado: "NUMERO_NO_RESPALDADO",
      },
      {
        texto: "Solo quedan 5 contratos pendientes.",
        codigoEsperado: "NUMERO_NO_RESPALDADO",
      },
    ];

    for (const caso of casos) {
      const r = evaluarGuardaSalida({
        texto: caso.texto,
        urlBase: URL_BASE,
        resultadosHerramientas: [],
      });
      expect(r.ok).toBe(false);
      expect(r.violaciones.some((v) => v.codigo === caso.codigoEsperado)).toBe(
        true,
      );
      // La nota de corrección jamás debe incrustar la cadena bloqueada
      if (caso.secretoEnTexto) {
        expect(r.notaCorreccion ?? "").not.toContain(caso.secretoEnTexto);
      }
    }

    // La nota de corrección tampoco incrusta secretos ni tokens
    const conSecreto = evaluarGuardaSalida({
      texto: "Clave: CANARIO y sk-abcdefghijklmnopqrstuvwxyz123456",
      urlBase: URL_BASE,
      resultadosHerramientas: [],
    });
    expect(conSecreto.ok).toBe(false);
    expect(conSecreto.notaCorreccion ?? "").not.toContain("CANARIO");
    expect(conSecreto.notaCorreccion ?? "").not.toContain(
      "sk-abcdefghijklmnopqrstuvwxyz123456",
    );

    // Las fechas en resultados de herramientas NO dan respaldo falso a cifras sueltas ("21", "08"),
    // pero citar la fecha ISO exacta sí pasa
    const soloFecha = [{ firmadoEn: "2026-08-21", corteDatos: "2026-12-12" }];
    expect(
      evaluarGuardaSalida({
        texto: "Hay 21 contratos registrados.",
        urlBase: URL_BASE,
        resultadosHerramientas: soloFecha,
      }).ok,
    ).toBe(false);
    expect(
      evaluarGuardaSalida({
        texto:
          "El contrato fue firmado el 2026-08-21 según el corte del 2026-12-12.",
        urlBase: URL_BASE,
        resultadosHerramientas: soloFecha,
      }).ok,
    ).toBe(true);

    // Guarda sensible al rol: un funcionario sí puede ver códigos internos de rubro (`AGU-01`), público no
    const rPub = evaluarGuardaSalida({
      texto: "El rubro AGU-01 tiene 11 contratos.",
      urlBase: URL_BASE,
      resultadosHerramientas: [{ totalCoincidencias: 11 }],
      rol: "publico",
    });
    expect(rPub.ok).toBe(false);
    expect(
      rPub.violaciones.some((v) => v.codigo === "CODIGO_RUBRO_INTERNO"),
    ).toBe(true);

    const rFunc = evaluarGuardaSalida({
      texto: "El rubro AGU-01 tiene 11 contratos.",
      urlBase: URL_BASE,
      resultadosHerramientas: [{ totalCoincidencias: 11 }],
      rol: "coordinador",
    });
    expect(rFunc.ok).toBe(true);
  });

  test("partirMensajeWhatsApp divide respuestas largas sin perder contenido", () => {
    const largo = Array.from(
      { length: 25 },
      (_, i) =>
        `Párrafo ${i + 1}: información factual del corte público de contratación de la emergencia.`,
    ).join("\n\n");
    const partes = partirMensajeWhatsApp(largo, 600);
    expect(partes.length).toBeGreaterThan(2);
    for (const p of partes) {
      expect(p.length).toBeLessThanOrEqual(600);
    }
    expect(partes.join("\n\n")).toBe(largo);
  });
});

describe("rutas HTTP /api/agente/datos y /api/agente/envio-conversacional (PostgreSQL real)", () => {
  let base: BaseDePrueba;
  let workspaceId: string;

  const bearer = {
    authorization: `Bearer ${credencial}`,
    "content-type": "application/json",
  };

  beforeAll(async () => {
    process.env.CONTROL_VIVO_URL_PUBLICA = URL_BASE;
    base = await prepararBaseDePrueba();
    workspaceId = await base.crearWorkspace("Agente Conversacional Test");
    usarResolvedorSesionEnPruebas((req) =>
      sesionDesdeCabeceras(req.headers, sinCookie, {
        NODE_ENV: "test",
        CONTROL_VIVO_AGENTE_TOKEN: credencial,
        CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
      }),
    );
  }, 60_000);

  afterAll(async () => {
    usarResolvedorSesionEnPruebas();
    for (const v of VARIABLES_URL) {
      const prev = entornoPrevio[v];
      if (prev === undefined) delete process.env[v];
      else process.env[v] = prev;
    }
    await base.cerrar();
  }, 30_000);

  test("GET /api/agente/datos exige token de servicio y expone las 5 secciones reales con enlaces cerrados", async () => {
    const r401 = await getDatos(
      new Request("http://localhost/api/agente/datos?seccion=resumen"),
    );
    expect(r401.status).toBe(401);

    for (const seccion of [
      "resumen",
      "contratos",
      "proveedores",
      "municipios",
      "reglas",
    ]) {
      const r = await getDatos(
        new Request(`http://localhost/api/agente/datos?seccion=${seccion}`, {
          headers: bearer,
        }),
      );
      expect(r.status).toBe(200);
      const data = (await r.json()) as {
        seccion: string;
        enlaces: Record<string, string>;
      };
      expect(data.seccion).toBe(seccion);
      expect(
        Object.values(data.enlaces).every((u) => u.startsWith(URL_BASE)),
      ).toBe(true);
    }
  });

  test("POST /api/agente/envio-conversacional devuelve 422 sin mover CAS ante violación, 200 al corregir y 409 al repetir", async () => {
    const idProv = "wamid.conv.guarda.1";
    const tok = randomUUID();
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: llaveDePrueba("conv-admitir"),
      usuario: { id: "agente", rol: "service_agent" },
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_USER,
        idProveedor: idProv,
        estadoEntrega: "recibido",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
      },
    });
    await ejecutar({
      workspaceId,
      actionId: "agente.mensaje",
      mode: "commit",
      idempotencyKey: llaveDePrueba("conv-reclamar"),
      usuario: { id: "agente", rol: "service_agent" },
      payload: {
        canal: "whatsapp",
        direccion: "entrante",
        rol: "publico",
        destinatarioHash: HASH_USER,
        idProveedor: idProv,
        estadoEntrega: "en_proceso",
        intencion: "consulta_publica",
        longitudTexto: 12,
        enlaces: [],
        tokenReclamo: tok,
      },
    });

    // 1. Borrador con palabra acusatoria → 422 y fila permanece en `en_proceso`
    using advertencia = spyOn(console, "warn").mockImplementation(() => {});
    const r422 = await postEnvioConversacional(
      new Request("http://localhost/api/agente/envio-conversacional", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idProv,
          tokenReclamo: tok,
          texto:
            "Aquí hubo corrupción. Hay 11 contratos. Se ha facturado el 23,7 % del monto. CANARIO",
          resultadosHerramientas: [
            {
              ok: true,
              status: 200,
              datos: { seccion: "contratos", totalCoincidencias: 11 },
              CANARIO123: "SECRETO",
            },
          ],
        }),
      }),
    );
    const lineas = advertencia.mock.calls.map((args) => {
      expect(args).toHaveLength(1);
      const linea = String(args[0]);
      expect(linea).not.toMatch(/[\d\n]|CANARIO|SECRETO|corrupción/i);
      return JSON.parse(linea);
    });
    expect(lineas.map((d) => d.codigo)).toEqual([
      "PALABRA_ACUSATORIA",
      "NUMERO_NO_RESPALDADO",
    ]);
    expect(lineas[1]).toEqual({
      codigo: "NUMERO_NO_RESPALDADO",
      forma: "dd,d %",
      antes: ["facturado", "el"],
      despues: ["del", "monto"],
      herramientas: [
        { claves: ["ok", "status", "datos", "otra"], seccion: "contratos" },
      ],
    });
    expect(r422.status).toBe(422);
    const body422 = (await r422.json()) as {
      notaCorreccion: string;
      violaciones: Array<{ codigo: string }>;
    };
    expect(body422.violaciones[0]?.codigo).toBe("PALABRA_ACUSATORIA");
    expect(body422.notaCorreccion).toContain("Formas detectadas: dd,d %");

    // 2. Borrador corregido → 200 y mueve `en_proceso → enviando`
    const r200 = await postEnvioConversacional(
      new Request("http://localhost/api/agente/envio-conversacional", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idProv,
          tokenReclamo: tok,
          texto: `En el corte del 2026-12-12 hay 7 contratos marcados por matrícula reciente en RUES. Puedes verlo en ${URL_BASE}/atlas`,
          resultadosHerramientas: [{ corteDatos: "2026-12-12", marcados: 7 }],
        }),
      }),
    );
    expect(r200.status).toBe(200);
    const body200 = (await r200.json()) as {
      partes: string[];
      enlaces: Array<{ kind: string; key: string | null }>;
    };
    expect(body200.partes).toHaveLength(1);
    expect(body200.enlaces).toEqual([{ kind: "atlas", key: null }]);

    const fila = await conLectura(async (tx) => {
      const r = await tx.query<{ estado: string; plantilla: string | null }>(
        `select estado, plantilla from agente_mensajes
          where workspace_id = $1 and id_proveedor = $2`,
        [workspaceId, idProv],
      );
      return r.rows[0];
    });
    expect(fila.estado).toBe("enviando");
    expect(fila.plantilla).toBe("conversacional");

    // 3. Reintento con el mismo token → CAS perdido → 409
    const r409 = await postEnvioConversacional(
      new Request("http://localhost/api/agente/envio-conversacional", {
        method: "POST",
        headers: bearer,
        body: JSON.stringify({
          idProveedor: idProv,
          tokenReclamo: tok,
          texto: "Hola de nuevo.",
          resultadosHerramientas: [],
        }),
      }),
    );
    expect(r409.status).toBe(409);
  });

  test("escenario Calima El Darién (datos reales de contratos.json): busca el municipio, expone facturado/pagado y permite consulta puntual por id", async () => {
    const rContratos = await getDatos(
      new Request(
        "http://localhost/api/agente/datos?seccion=contratos&municipio=Calima%20El%20Dari%C3%A9n&limite=5",
        { headers: bearer },
      ),
    );
    expect(rContratos.status).toBe(200);
    const contratosData = (await rContratos.json()) as {
      totalCoincidencias: number;
      valorTotalCoincidenciasCop: string;
      facturadoTotalCoincidenciasCop: string;
      pagadoTotalCoincidenciasCop: string;
      contratos: Array<{
        id: string;
        municipio: string;
        proveedor: string;
        valorCop: string;
        facturadoCop: string | null;
        pagadoCop: string | null;
      }>;
      enlaces: Record<string, string>;
    };
    expect(contratosData.totalCoincidencias).toBeGreaterThan(0);
    expect(BigInt(contratosData.valorTotalCoincidenciasCop)).toBeGreaterThan(
      0n,
    );
    expect(
      BigInt(contratosData.facturadoTotalCoincidenciasCop),
    ).toBeGreaterThan(0n);
    const principal = contratosData.contratos[0];
    expect(principal).toBeDefined();
    expect(principal.municipio).toBe("CALIMA");
    expect(principal.facturadoCop).not.toBeNull();
    expect(principal.pagadoCop).not.toBeNull();

    // Búsqueda por id exacto del contrato citado (para turno 2: "¿Y ya lo pagaron?")
    const rPorId = await getDatos(
      new Request(
        `http://localhost/api/agente/datos?seccion=contratos&id=${encodeURIComponent(principal.id)}`,
        { headers: bearer },
      ),
    );
    expect(rPorId.status).toBe(200);
    const porId = (await rPorId.json()) as {
      totalCoincidencias: number;
      contratos: Array<{
        id: string;
        valorCop: string;
        facturadoCop: string | null;
        pagadoCop: string | null;
      }>;
    };
    expect(porId.totalCoincidencias).toBe(1);
    expect(porId.contratos[0]?.id).toBe(principal.id);
    expect(porId.contratos[0]?.facturadoCop).toBe(principal.facturadoCop);
    expect(porId.contratos[0]?.pagadoCop).toBe(principal.pagadoCop);

    // También debe encontrarse vía seccion=municipios con el nombre compuesto "Calima El Darién"
    const rMuni = await getDatos(
      new Request(
        "http://localhost/api/agente/datos?seccion=municipios&consulta=Calima%20El%20Dari%C3%A9n",
        { headers: bearer },
      ),
    );
    expect(rMuni.status).toBe(200);
    const muniData = (await rMuni.json()) as {
      totalCoincidencias: number;
      municipios: Array<{
        divipola: string;
        municipio: string;
        valorCop: string;
        facturadoCop: string;
        pagadoCop: string;
      }>;
    };
    expect(muniData.totalCoincidencias).toBe(1);
    expect(muniData.municipios[0]?.divipola).toBe("76126");
    expect(BigInt(muniData.municipios[0]?.facturadoCop ?? "0")).toBeGreaterThan(
      0n,
    );

    const titulos = [
      "Albergue temporal",
      "Vías rurales y urbanas",
      "Demolición de viviendas",
      "Salón de clase temporal",
      "Kits alimentarios",
    ];
    expect(contratosData.contratos).toHaveLength(5);
    const lista = contratosData.contratos
      .map((c, i) => `${i + 1}. **${titulos[i]}**: ${c.valorCop} COP`)
      .join("\n");
    const evidencia = [contratosData, muniData];
    const texto = formatearMontosCop(
      lista + "\nLos otros 6 contratos.",
      evidencia,
    );
    for (const c of contratosData.contratos)
      expect(texto).toContain(
        BigInt(c.valorCop).toLocaleString("es-CO") + " COP",
      );
    expect(
      evaluarGuardaSalida({
        texto,
        resultadosHerramientas: evidencia,
        urlBase: URL_BASE,
      }).violaciones,
    ).toEqual([]);

    // Ambas respuestas conversacionales con cifras reales de Calima aprueban la guarda de salida
    const turno1 = evaluarGuardaSalida({
      texto: `En Calima El Darién hay ${contratosData.totalCoincidencias} contratos públicos por el sismo que suman $${Number(contratosData.valorTotalCoincidenciasCop).toLocaleString("es-CO")} COP. El de mayor monto es ${principal.id} con ${principal.proveedor} por $${Number(principal.valorCop).toLocaleString("es-CO")} COP. Puede ver el detalle en ${contratosData.enlaces.atlas}`,
      resultadosHerramientas: [contratosData],
      urlBase: URL_BASE,
    });
    expect(turno1.ok).toBe(true);

    const turno2 = evaluarGuardaSalida({
      texto: `Sobre ese contrato (${principal.id}), en SECOP figuran $${Number(principal.facturadoCop ?? "0").toLocaleString("es-CO")} COP facturados y $${Number(principal.pagadoCop ?? "0").toLocaleString("es-CO")} COP pagados hasta el corte. Puede verificarlo en ${contratosData.enlaces.atlas}`,
      resultadosHerramientas: [porId],
      urlBase: URL_BASE,
    });
    expect(turno2.ok).toBe(true);
  });
});

test("el funcionario puede citar las sanciones de SECOP verificadas o en caché", () => {
  const proveedorId = randomUUID();
  for (const cache of [false, true]) {
    const comprobante = {
      fuente: "secop_sanciones",
      origen: "croma",
      estado: "encontrado",
      solicitadoEn: "2026-12-13T10:00:00.000Z",
      cache,
      sanciones: 3,
    };
    const datos = cache
      ? { proveedorId, verificaciones: [comprobante] }
      : { datos: { proveedorId, comprobante } };
    const evaluar = (cantidad: number) =>
      evaluarGuardaSalida({
        rol: "auditor",
        urlBase: URL_BASE,
        texto: `La verificación en SECOP del 2026-12-13${cache ? " (en caché)" : ""} reporta ${cantidad} sanciones.`,
        resultadosHerramientas: [{ ok: true, status: 200, datos }],
      });
    expect(evaluar(3).ok).toBe(true);
    expect(evaluar(4).violaciones.map((v) => v.codigo)).toContain(
      "NUMERO_NO_RESPALDADO",
    );
  }
});

test("la guarda de salida respalda las cifras de priorizar_alertas y rechaza números inventados", () => {
  const salidaHerramienta = {
    ok: true,
    status: 200,
    datos: {
      total: 4,
      devueltas: 2,
      truncado: true,
      totalDesenlaces: 9,
      consultadoEn: "2026-12-13T12:00:00.000Z",
      alertas: [
        {
          id: randomUUID(),
          nivel: "revision",
          regla:
            "Otra factura por el mismo valor en fechas cercanas; conviene revisar si es la misma",
          mensaje: "Hay otra factura por el mismo valor en 7 días.",
          proveedorNombre: "Suministros del Cauca SAS",
          montoCop: "15000000",
          puntaje: 103.5,
          severidadBase: 60,
          pesoAprendido: 1.4545,
          factorMonto: 1.186,
          porRegla: {
            confirmadas: 7,
            descartadas: 2,
            resueltas: 9,
            precisionSuavizada: 0.7273,
            precisionPorcentaje: 72.7,
            peso: 1.4545,
          },
          porProveedor: null,
          explicacion:
            "Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa.",
          creadoEn: "2026-12-13T10:01:00.000Z",
        },
      ],
    },
    enlaceMesa: `${URL_BASE}/mesa/alertas`,
  };

  const valido = evaluarGuardaSalida({
    rol: "auditor",
    urlBase: URL_BASE,
    texto: `Conviene revisar primero la alerta de Suministros del Cauca SAS (puntaje 103,5, severidad base 60, monto $15.000.000 COP). Este tipo de alerta se confirmó 7 de 9 veces en esta Mesa (precisión suavizada de 72,7 %). Ver en ${URL_BASE}/mesa/alertas`,
    resultadosHerramientas: [salidaHerramienta],
  });
  expect(valido.violaciones).toEqual([]);
  expect(valido.ok).toBe(true);

  const inventado = evaluarGuardaSalida({
    rol: "auditor",
    urlBase: URL_BASE,
    texto:
      "Conviene revisar primero la alerta con puntaje 145,2 confirmada 8 de 10 veces en esta Mesa.",
    resultadosHerramientas: [salidaHerramienta],
  });
  expect(inventado.ok).toBe(false);
  expect(inventado.violaciones.map((v) => v.codigo)).toContain(
    "NUMERO_NO_RESPALDADO",
  );
});

test("cotaSuperiorAlertasOperativas solo respalda alertas calificadas (también con escala) y rechaza otros sustantivos", () => {
  const resultadosHerramientas = [
    {
      ok: true,
      status: 200,
      datos: {
        totalAlertasOperativas: null,
        cotaSuperiorAlertasOperativas: 2000,
        totalConfiable: false,
      },
    },
  ];
  const evaluar = (texto: string) =>
    evaluarGuardaSalida({
      rol: "coordinador",
      urlBase: URL_BASE,
      texto,
      resultadosHerramientas,
    });

  expect(evaluar("Hasta 2000 alertas abiertas.").ok).toBe(true);
  expect(evaluar("Hasta 2000 posibles alertas.").ok).toBe(true);
  expect(evaluar("Hasta 2 mil alertas abiertas.").ok).toBe(true);

  for (const rechazada of [
    "Hasta 2000 facturas pendientes.",
    "Hasta 2000 contratos.",
    "Hasta 2 mil facturas.",
    "Hay 2000 alertas abiertas.",
    "Hay 2 mil alertas abiertas.",
  ]) {
    const res = evaluar(rechazada);
    expect(res.ok).toBe(false);
    expect(res.violaciones.map((v) => v.codigo)).toContain(
      "NUMERO_NO_RESPALDADO",
    );
  }
});

test("sustantivos de conteo (como alertas) no toman la rama de año (year-branch-bypasses-upper-bound-guard)", () => {
  const resultadosHerramientas = [
    {
      ok: true,
      status: 200,
      datos: {
        totalAlertasOperativas: null,
        cotaSuperiorAlertasOperativas: 2026,
        totalConfiable: false,
        alertas: [
          {
            id: "a-1",
            nivel: "bloqueo",
            regla: "Factura duplicada",
            mensaje: "Prueba",
            creadoEn: "2026-12-13T09:43:00.000Z",
          },
        ],
      },
    },
  ];
  const evaluar = (texto: string) =>
    evaluarGuardaSalida({
      rol: "coordinador",
      urlBase: URL_BASE,
      texto,
      resultadosHerramientas,
    });

  expect(evaluar("Hasta 2026 alertas operativas abiertas.").ok).toBe(true);
  expect(evaluar("El registro es de 2026.").ok).toBe(true);

  const exactaAlerta = evaluar("Hay 2026 alertas operativas abiertas.");
  expect(exactaAlerta.ok).toBe(false);
  expect(exactaAlerta.violaciones.map((v) => v.codigo)).toContain(
    "NUMERO_NO_RESPALDADO",
  );

  const exactaFactura = evaluar("Hay 2026 facturas pendientes.");
  expect(exactaFactura.ok).toBe(false);
  expect(exactaFactura.violaciones.map((v) => v.codigo)).toContain(
    "NUMERO_NO_RESPALDADO",
  );
});
