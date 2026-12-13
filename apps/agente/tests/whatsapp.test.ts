import { describe, expect, test } from "bun:test";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type Catalogo,
  clasificarDeterminista,
  clasificarMensajeWhatsApp,
  validarPlanContraCatalogo,
} from "../agent/lib/clasificador";
import { enlaceMesa } from "../agent/lib/enlaces";
import {
  evaluarLimitePasos,
  MAX_PASOS_TURNO_INTERACTIVO,
  MAX_PASOS_TURNO_PROGRAMADO,
  MAX_PASOS_TURNO_WA_FUNCIONARIO,
  MAX_PASOS_TURNO_WA_PUBLICO,
} from "../agent/lib/limites";
import {
  construirAuthWhatsApp,
  herramientaPermitidaParaAlcance,
  type NombreHerramientaAgente,
  resolverAlcanceSesion,
} from "../agent/lib/permisos-sesion";
import {
  calcularHuellaRubrosCongelados,
  evaluarCambioRonda,
} from "../agent/lib/simulacion";
import {
  admitirMensajeWhatsApp,
  enviarTextoKapso,
  esMensajeAntiguo,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  LIMITE_WA_PUBLICO_POR_VENTANA,
  limpiarCacheCatalogoWhatsApp,
  mensajeRechazoLimiteTasa,
  obtenerCatalogoWhatsApp,
  prepararEnvioWhatsApp,
  resolverRolWhatsApp,
  verificarFirmaKapso,
} from "../agent/lib/whatsapp";

const SECRETO_KAPSO_PRUEBA = randomBytes(16).toString("hex");
const CLAVE_HASH_PRUEBA = randomBytes(16).toString("hex");
const TOKEN_AGENTE_PRUEBA = randomBytes(16).toString("hex");
const TELEFONO_CIUDADANO = "570000000001";
const TELEFONO_FUNCIONARIO = "570000000002";

const CATALOGO_PUBLICO_PRUEBA: Catalogo = {
  version: "1",
  intenciones: [
    { id: "ayuda", descripcion: "Menú", menu: null, parametros: [] },
    { id: "resumen", descripcion: "Resumen", menu: 1, parametros: [] },
    {
      id: "rubro",
      descripcion: "Detalle de rubro",
      menu: 2,
      parametros: [
        {
          nombre: "rubro",
          tipo: "clave",
          valores: [
            { clave: "agua-y-saneamiento", etiqueta: "Agua y saneamiento" },
            { clave: "salud", etiqueta: "Salud" },
          ],
        },
      ],
    },
    {
      id: "contratos_sismo",
      descripcion: "Contratos del sismo",
      menu: 3,
      parametros: [],
    },
    {
      id: "municipio",
      descripcion: "Municipio afectado",
      menu: 4,
      parametros: [
        {
          nombre: "municipio",
          tipo: "clave",
          valores: [{ clave: "25572", etiqueta: "Puerto Salgar" }],
        },
      ],
    },
    {
      id: "proveedor",
      descripcion: "Buscar proveedor",
      menu: 5,
      parametros: [{ nombre: "consulta", tipo: "consulta", maxLargo: 60 }],
    },
    { id: "metrica", descripcion: "Meta del reto", menu: 6, parametros: [] },
    {
      id: "fuera_de_alcance",
      descripcion: "Fuera de alcance",
      menu: null,
      parametros: [],
    },
  ],
};

const CATALOGO_OFICIAL_PRUEBA: Catalogo = {
  version: "1",
  intenciones: [
    ...CATALOGO_PUBLICO_PRUEBA.intenciones,
    {
      id: "mis_pendientes",
      descripcion: "Pendientes",
      menu: 7,
      parametros: [],
    },
    { id: "alertas", descripcion: "Alertas", menu: 8, parametros: [] },
  ],
};

function hashObligatorio(telefono: string, clave: string): string {
  const h = hashDestinatario(telefono, clave);
  if (!h) {
    throw new Error("Hash inesperado nulo en prueba.");
  }
  return h;
}

function firmarBytes(bytes: Uint8Array): string {
  return createHmac("sha256", SECRETO_KAPSO_PRUEBA).update(bytes).digest("hex");
}

function sobreKapsoTexto(params: {
  id: string;
  from: string;
  body: string;
  direction?: string;
  type?: string;
  timestamp?: string;
}) {
  return {
    message: {
      id: params.id,
      from: params.from,
      timestamp: params.timestamp ?? String(Math.floor(Date.now() / 1000)),
      type: params.type ?? "text",
      text: { body: params.body },
      kapso: { direction: params.direction ?? "inbound" },
    },
    conversation: {
      id: "conv_1",
      phone_number: params.from,
      phone_number_id: "pnid_123",
    },
    phone_number_id: "pnid_123",
  };
}

describe("firma HMAC-SHA256 Kapso sobre bytes crudos", () => {
  test("acepta firma válida sobre bytes UTF-8 multibyte exactos y rechaza alteraciones", () => {
    const bytes = new TextEncoder().encode(
      JSON.stringify({ texto: "Atención en Nariño — $150.000" }),
    );
    const firma = firmarBytes(bytes);

    expect(verificarFirmaKapso(bytes, firma, SECRETO_KAPSO_PRUEBA)).toBe(true);
    expect(
      verificarFirmaKapso(bytes, `sha256=${firma}`, SECRETO_KAPSO_PRUEBA),
    ).toBe(true);
    expect(
      verificarFirmaKapso(bytes, "0".repeat(64), SECRETO_KAPSO_PRUEBA),
    ).toBe(false);
    expect(verificarFirmaKapso(bytes, null, SECRETO_KAPSO_PRUEBA)).toBe(false);
    expect(verificarFirmaKapso(bytes, firma, "")).toBe(false);
  });

  test("extrae solo mensajes entrantes de texto e ignora salientes, estados y multimedia", () => {
    const textoEntrante = sobreKapsoTexto({
      id: "wamid.1",
      from: TELEFONO_CIUDADANO,
      body: "1",
    });
    expect(
      extraerMensajesEntrantesKapso(textoEntrante, "whatsapp.message.received"),
    ).toHaveLength(1);
    expect(
      extraerMensajesEntrantesKapso(
        sobreKapsoTexto({
          id: "wamid.2",
          from: TELEFONO_CIUDADANO,
          body: "eco",
          direction: "outbound",
        }),
        "whatsapp.message.received",
      ),
    ).toHaveLength(0);
    expect(
      extraerMensajesEntrantesKapso(
        sobreKapsoTexto({
          id: "wamid.3",
          from: TELEFONO_CIUDADANO,
          body: "",
          type: "image",
        }),
        "whatsapp.message.received",
      ),
    ).toHaveLength(0);
    expect(
      extraerMensajesEntrantesKapso(
        textoEntrante,
        "whatsapp.message.delivered",
      ),
    ).toHaveLength(0);
  });
});

describe("clasificador cerrado (el modelo entiende, el servidor habla)", () => {
  test("atajos deterministas resuelven saludos, menú y dígitos sin llamar al modelo", async () => {
    let llamadasModelo = 0;
    const noLlamar = async () => {
      llamadasModelo += 1;
      return { intencion: "resumen", parametros: {} };
    };

    const rHola = await clasificarMensajeWhatsApp(
      "Hola!",
      CATALOGO_PUBLICO_PRUEBA,
      { invocarModelo: noLlamar },
    );
    expect(rHola).toEqual({
      plan: { intencion: "ayuda", parametros: {} },
      usoModelo: false,
    });

    const rUno = await clasificarMensajeWhatsApp("1", CATALOGO_PUBLICO_PRUEBA, {
      invocarModelo: noLlamar,
    });
    expect(rUno).toEqual({
      plan: { intencion: "resumen", parametros: {} },
      usoModelo: false,
    });

    const rSeis = await clasificarMensajeWhatsApp(
      "6",
      CATALOGO_PUBLICO_PRUEBA,
      { invocarModelo: noLlamar },
    );
    expect(rSeis).toEqual({
      plan: { intencion: "metrica", parametros: {} },
      usoModelo: false,
    });

    const rSietePublico = await clasificarMensajeWhatsApp(
      "7",
      CATALOGO_PUBLICO_PRUEBA,
      { invocarModelo: noLlamar },
    );
    expect(rSietePublico.plan.intencion).toBe("ayuda");

    const rSieteOficial = await clasificarMensajeWhatsApp(
      "7",
      CATALOGO_OFICIAL_PRUEBA,
      { invocarModelo: noLlamar },
    );
    expect(rSieteOficial).toEqual({
      plan: { intencion: "mis_pendientes", parametros: {} },
      usoModelo: false,
    });

    const rProv = await clasificarMensajeWhatsApp(
      "5 Delta Construcciones",
      CATALOGO_PUBLICO_PRUEBA,
      { invocarModelo: noLlamar },
    );
    expect(rProv).toEqual({
      plan: {
        intencion: "proveedor",
        parametros: { consulta: "Delta Construcciones" },
      },
      usoModelo: false,
    });

    expect(llamadasModelo).toBe(0);
    expect(
      clasificarDeterminista("¿Cuánto va en agua?", CATALOGO_PUBLICO_PRUEBA),
    ).toBeNull();
  });

  test("clasificador con modelo valida estrictamente contra el catálogo y cae a ayuda si el plan es inválido o sin presupuesto", async () => {
    const ok = await clasificarMensajeWhatsApp(
      "¿Cómo va el gasto en agua y saneamiento?",
      CATALOGO_PUBLICO_PRUEBA,
      {
        invocarModelo: async () => ({
          intencion: "rubro",
          parametros: { rubro: "agua-y-saneamiento" },
        }),
      },
    );
    expect(ok).toEqual({
      plan: { intencion: "rubro", parametros: { rubro: "agua-y-saneamiento" } },
      usoModelo: true,
    });

    // Clave inventada fuera del catálogo → fallback a `ayuda`
    const claveInventada = await clasificarMensajeWhatsApp(
      "¿Cómo va el rubro falso?",
      CATALOGO_PUBLICO_PRUEBA,
      {
        invocarModelo: async () => ({
          intencion: "rubro",
          parametros: { rubro: "AGU-01" },
        }),
      },
    );
    expect(claveInventada.plan).toEqual({ intencion: "ayuda", parametros: {} });
    expect(claveInventada.motivoFallback).toBe("plan_invalido");

    // Intención de funcionario pedida en catálogo público → rechazada
    expect(
      validarPlanContraCatalogo(
        { intencion: "alertas", parametros: {} },
        CATALOGO_PUBLICO_PRUEBA,
      ),
    ).toBeNull();

    // Presupuesto diario agotado → NO llama al modelo y devuelve `ayuda`
    let llamado = false;
    const sinPresupuesto = await clasificarMensajeWhatsApp(
      "¿Qué pasó en Puerto Salgar?",
      CATALOGO_PUBLICO_PRUEBA,
      {
        permitirModelo: false,
        invocarModelo: async () => {
          llamado = true;
          return { intencion: "municipio", parametros: { municipio: "25572" } };
        },
      },
    );
    expect(llamado).toBe(false);
    expect(sinPresupuesto).toEqual({
      plan: { intencion: "ayuda", parametros: {} },
      usoModelo: false,
      motivoFallback: "presupuesto_agotado",
    });
  });
});

describe("control de acceso fail-closed en permisos-sesion", () => {
  const todas: NombreHerramientaAgente[] = [
    "leer_tablero",
    "leer_alertas",
    "leer_pendientes",
    "leer_proveedores",
    "leer_acciones",
    "simular_accion",
    "confirmar_accion",
  ];

  test("sesión sin auth y sin schedule falla cerrada (`denegado`, cero herramientas, 0 pasos)", () => {
    expect(resolverAlcanceSesion(null)).toBe("denegado");
    expect(resolverAlcanceSesion(undefined)).toBe("denegado");
    expect(resolverAlcanceSesion({})).toBe("denegado");
    for (const h of todas) {
      expect(herramientaPermitidaParaAlcance(h, "denegado")).toBe(false);
    }
    expect(
      evaluarLimitePasos({
        pasosActuales: 0,
        esProgramada: false,
        alcance: "denegado",
      }).excedido,
    ).toBe(true);
  });

  test("whatsapp_publico recibe cero herramientas del espacio; funcionario excluye confirmar_accion; interno y schedule conservan acceso", () => {
    const hashPub = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const hashFunc = hashObligatorio(TELEFONO_FUNCIONARIO, CLAVE_HASH_PRUEBA);

    expect(
      resolverRolWhatsApp(hashPub, {
        CONTROL_VIVO_WA_FUNCIONARIOS: `${hashFunc}:coordinador`,
      }),
    ).toEqual({ alcance: "publico", rol: "publico" });
    expect(
      resolverRolWhatsApp(hashFunc, {
        CONTROL_VIVO_WA_FUNCIONARIOS: `${hashFunc}:coordinador`,
      }),
    ).toEqual({ alcance: "funcionario", rol: "coordinador" });

    const authPub = construirAuthWhatsApp({
      destinatarioHash: hashPub,
      alcance: "publico",
      rol: "publico",
    });
    expect(resolverAlcanceSesion(authPub)).toBe("whatsapp_publico");
    for (const h of todas) {
      expect(herramientaPermitidaParaAlcance(h, "whatsapp_publico")).toBe(
        false,
      );
    }

    const authFunc = construirAuthWhatsApp({
      destinatarioHash: hashFunc,
      alcance: "funcionario",
      rol: "coordinador",
    });
    expect(resolverAlcanceSesion(authFunc)).toBe("whatsapp_funcionario");
    expect(
      herramientaPermitidaParaAlcance(
        "confirmar_accion",
        "whatsapp_funcionario",
      ),
    ).toBe(false);
    expect(
      herramientaPermitidaParaAlcance("leer_tablero", "whatsapp_funcionario"),
    ).toBe(true);

    // Ronda programada y sesión interna autenticada → `interno`
    expect(resolverAlcanceSesion(undefined, { id: "ronda" })).toBe("interno");
    expect(resolverAlcanceSesion({ authenticator: "eve-token" })).toBe(
      "interno",
    );
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO,
        esProgramada: false,
        alcance: "whatsapp_publico",
      }).excedido,
    ).toBe(true);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_FUNCIONARIO,
        esProgramada: false,
        alcance: "whatsapp_funcionario",
      }).excedido,
    ).toBe(true);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_PROGRAMADO,
        esProgramada: true,
      }).excedido,
    ).toBe(true);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_INTERACTIVO,
        esProgramada: false,
        alcance: "interno",
      }).excedido,
    ).toBe(true);

    expect(
      enlaceMesa("alertas", {
        CONTROL_VIVO_URL: "https://control-vivo.example",
      }),
    ).toBe("https://control-vivo.example/mesa/alertas");
  });
});

describe("entrega Kapso (2xx enviado, 4xx rechazado→fallido, 5xx/red incierto→entrega_incierta)", () => {
  test("clasifica correctamente respuestas 2xx, 4xx, 5xx y errores de red", async () => {
    const env = {
      KAPSO_API_KEY: randomBytes(8).toString("hex"),
      KAPSO_PHONE_NUMBER_ID: "pnid_123",
      KAPSO_API_BASE_URL: "https://kapso.test",
    };

    const ok = await enviarTextoKapso({
      destinoCrudo: TELEFONO_CIUDADANO,
      texto: "Resumen verificado.",
      env,
      fetchImpl: (async () =>
        Response.json({ messages: [{ id: "wamid.out.1" }] })) as typeof fetch,
    });
    expect(ok.estado).toBe("enviado");
    expect(ok.idProveedor).toBe("wamid.out.1");

    const r400 = await enviarTextoKapso({
      destinoCrudo: TELEFONO_CIUDADANO,
      texto: "Resumen verificado.",
      env,
      fetchImpl: (async () =>
        new Response("bad request", { status: 400 })) as typeof fetch,
    });
    expect(r400.estado).toBe("rechazado");

    const r503 = await enviarTextoKapso({
      destinoCrudo: TELEFONO_CIUDADANO,
      texto: "Resumen verificado.",
      env,
      fetchImpl: (async () =>
        new Response("gateway timeout", { status: 503 })) as typeof fetch,
    });
    expect(r503.estado).toBe("incierto");

    const rRed = await enviarTextoKapso({
      destinoCrudo: TELEFONO_CIUDADANO,
      texto: "Resumen verificado.",
      env,
      fetchImpl: (async () => {
        throw new Error("ECONNRESET");
      }) as typeof fetch,
    });
    expect(rRed.estado).toBe("incierto");

    expect(esMensajeAntiguo(Date.parse("2020-05-01T12:00:00Z"))).toBe(true);
    expect(mensajeRechazoLimiteTasa("publico")).toContain(
      String(LIMITE_WA_PUBLICO_POR_VENTANA),
    );
  });

  test("obtenerCatalogoWhatsApp y prepararEnvioWhatsApp respetan contrato HTTP (incluye 409)", async () => {
    limpiarCacheCatalogoWhatsApp();
    const env = {
      CONTROL_VIVO_URL: "https://control-vivo.test",
      CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE_PRUEBA,
    };

    const cat = await obtenerCatalogoWhatsApp("publico", {
      env,
      usarCache: false,
      fetchImpl: (async (url: string | URL | Request) => {
        expect(String(url)).toBe(
          "https://control-vivo.test/api/agente/catalogo?rol=publico",
        );
        return Response.json(CATALOGO_PUBLICO_PRUEBA);
      }) as typeof fetch,
    });
    expect(cat.ok).toBe(true);
    expect(cat.catalogo?.intenciones.length).toBeGreaterThan(0);

    const conflicto = await prepararEnvioWhatsApp({
      idProveedor: "wamid.409",
      tokenReclamo: "token-reclamo-1234",
      plan: { intencion: "resumen", parametros: {} },
      usoModelo: false,
      http: {
        env,
        fetchImpl: (async () =>
          Response.json(
            { ok: false, error: { codigo: "CAS_PERDIDO" } },
            { status: 409 },
          )) as typeof fetch,
      },
    });
    expect(conflicto.ok).toBe(false);
    expect(conflicto.conflicto409).toBe(true);

    const sinUrl = await prepararEnvioWhatsApp({
      idProveedor: "wamid.503",
      tokenReclamo: "token-reclamo-1234",
      plan: { intencion: "resumen", parametros: {} },
      usoModelo: false,
      http: {
        env,
        fetchImpl: (async () =>
          Response.json(
            { ok: false, error: { codigo: "SIN_URL_PUBLICA" } },
            { status: 503 },
          )) as typeof fetch,
      },
    });
    expect(sinUrl.ok).toBe(false);
    expect(sinUrl.sinUrlPublica503).toBe(true);
  });
});

describe("integración de ruta real /eve/v1/whatsapp/webhook (el modelo entiende, el servidor habla)", () => {
  test("401 firma, catálogo → clasificador → POST /api/agente/envio ANTES de Kapso, 409 no envía, 503 cierra entrega_incierta", async () => {
    const evePkg = fileURLToPath(import.meta.resolve("eve/package.json"));
    const eveChannelsEntry = join(
      dirname(evePkg),
      "dist/src/public/channels/index.js",
    );
    expect(existsSync(eveChannelsEntry)).toBe(true);

    const { default: canal } = await import("../agent/channels/whatsapp");
    const ruta = canal.routes[0];
    expect(ruta.method).toBe("POST");
    expect(ruta.path).toBe("/eve/v1/whatsapp/webhook");

    const envPrevio = { ...process.env };
    const fetchPrevio = globalThis.fetch;
    limpiarCacheCatalogoWhatsApp();

    process.env.KAPSO_WEBHOOK_SECRET = SECRETO_KAPSO_PRUEBA;
    process.env.CONTROL_VIVO_WA_HASH_KEY = CLAVE_HASH_PRUEBA;
    process.env.CONTROL_VIVO_URL = "https://control-vivo.test";
    process.env.CONTROL_VIVO_AGENTE_TOKEN = TOKEN_AGENTE_PRUEBA;
    process.env.KAPSO_API_KEY = randomBytes(8).toString("hex");
    process.env.KAPSO_PHONE_NUMBER_ID = "pnid_123";
    process.env.KAPSO_API_BASE_URL = "https://kapso.test";

    let simularConflicto409 = false;
    let simularKapso503 = false;
    const filasDb = new Map<
      string,
      { estado: string; tokenReclamo: string | null; rol: string }
    >();
    const enviosKapso: Array<{ to: string; body: string }> = [];
    const trazaOrden: string[] = [];

    globalThis.fetch = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const u = String(url);
      if (u.includes("/api/agente/catalogo")) {
        trazaOrden.push("web:catalogo");
        return Response.json(CATALOGO_PUBLICO_PRUEBA);
      }
      if (u.includes("/api/agente/envio")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          idProveedor: string;
          tokenReclamo: string;
          plan: { intencion: string };
        };
        trazaOrden.push(`web:envio:${body.idProveedor}`);
        if (simularConflicto409) {
          return Response.json(
            { ok: false, error: { codigo: "CAS_PERDIDO" } },
            { status: 409 },
          );
        }
        const fila = filasDb.get(body.idProveedor);
        if (!fila || fila.estado !== "en_proceso") {
          return Response.json(
            { ok: false, error: { codigo: "CAS_PERDIDO" } },
            { status: 409 },
          );
        }
        fila.estado = "enviando";
        const cuerpo = `Respuesta oficial del servidor (${body.plan.intencion}).
https://control-vivo.test/#vista`;
        return Response.json({
          cuerpo,
          intencionEfectiva: body.plan.intencion,
          plantilla: `${body.plan.intencion}_v1`,
          version: "1",
          hechos: {},
          enlaces: [{ kind: "vista", key: null }],
          hashRespuesta: createHash("sha256").update(cuerpo).digest("hex"),
          longitudTexto: cuerpo.length,
        });
      }
      if (u.includes("/api/actions/agente.mensaje")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          payload: Record<string, unknown>;
        };
        const payload = body.payload;
        const idProv = String(payload.idProveedor);
        const est = String(payload.estadoEntrega);
        trazaOrden.push(`kernel:${est}:${idProv}`);

        if (est === "recibido") {
          const ex = filasDb.get(idProv);
          if (ex) {
            return Response.json({
              ok: true,
              datos: {
                duplicado: true,
                reclamable: false,
                permitidoPorCuota: false,
                debeEnviarAvisoLimite: false,
                presupuestoModeloDisponible: true,
              },
            });
          }
          filasDb.set(idProv, {
            estado: "recibido",
            tokenReclamo: null,
            rol: String(payload.rol),
          });
          return Response.json({
            ok: true,
            datos: {
              duplicado: false,
              reclamable: true,
              permitidoPorCuota: true,
              debeEnviarAvisoLimite: false,
              presupuestoModeloDisponible: true,
            },
          });
        }
        const fila = filasDb.get(idProv);
        if (!fila) {
          return Response.json(
            { ok: false, decision: "bloqueado" },
            { status: 422 },
          );
        }
        if (est === "en_proceso") {
          fila.estado = "en_proceso";
          fila.tokenReclamo = String(payload.tokenReclamo);
          return Response.json({
            ok: true,
            datos: { reclamado: true, estadoEntrega: "en_proceso" },
          });
        }
        fila.estado = est;
        return Response.json({ ok: true, datos: { estadoEntrega: est } });
      }
      if (u.startsWith("https://kapso.test/")) {
        trazaOrden.push(`kapso:send:${enviosKapso.length + 1}`);
        if (simularKapso503) {
          return new Response("upstream timeout", { status: 503 });
        }
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          to: string;
          text: { body: string };
        };
        enviosKapso.push({ to: body.to, body: body.text.body });
        return Response.json({
          messages: [{ id: `wamid.kapso.out.${enviosKapso.length}` }],
        });
      }
      throw new Error(`Fetch inesperado: ${u}`);
    }) as typeof fetch;

    const pendientes: Array<Promise<unknown>> = [];
    const ctx = {
      waitUntil: (p: Promise<unknown>) => pendientes.push(p),
    };

    try {
      // 1. Firma inválida → 401
      const c1 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.1",
            from: TELEFONO_CIUDADANO,
            body: "1",
          }),
        ),
      );
      const r401 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": "0".repeat(64),
          },
          body: c1,
        }),
        ctx as never,
      );
      expect(r401.status).toBe(401);

      // 2. Mensaje "1" → atajo determinista `resumen` → POST /api/agente/envio ANTES de Kapso → `respondido`
      const rOk = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(c1),
          },
          body: c1,
        }),
        ctx as never,
      );
      expect(rOk.status).toBe(202);
      await Promise.all(pendientes.splice(0));

      expect(enviosKapso).toHaveLength(1);
      expect(enviosKapso[0].body).toContain(
        "Respuesta oficial del servidor (resumen).",
      );
      const idxEnvio = trazaOrden.indexOf("web:envio:wamid.ruta.1");
      const idxKapso = trazaOrden.indexOf("kapso:send:1");
      const idxResp = trazaOrden.indexOf("kernel:respondido:wamid.ruta.1");
      expect(idxEnvio).toBeGreaterThan(-1);
      expect(idxKapso).toBeGreaterThan(idxEnvio);
      expect(idxResp).toBeGreaterThan(idxKapso);

      // 3. Si POST /api/agente/envio devuelve 409 (CAS perdido), Kapso NO se llama
      simularConflicto409 = true;
      const c409 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.409",
            from: TELEFONO_CIUDADANO,
            body: "1",
          }),
        ),
      );
      const r409 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(c409),
          },
          body: c409,
        }),
        ctx as never,
      );
      expect(r409.status).toBe(202);
      await Promise.all(pendientes.splice(0));
      expect(enviosKapso).toHaveLength(1);
      simularConflicto409 = false;

      // 4. Si Kapso devuelve 503, se cierra como `entrega_incierta` (no `respondido`, no silencio)
      simularKapso503 = true;
      const c503 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.503",
            from: TELEFONO_CIUDADANO,
            body: "3",
          }),
        ),
      );
      await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(c503),
          },
          body: c503,
        }),
        ctx as never,
      );
      await Promise.all(pendientes.splice(0));
      expect(filasDb.get("wamid.ruta.503")?.estado).toBe("entrega_incierta");
    } finally {
      globalThis.fetch = fetchPrevio;
      for (const k of Object.keys(process.env)) {
        if (!(k in envPrevio)) {
          delete process.env[k];
        }
      }
      Object.assign(process.env, envPrevio);
    }
  });
});

describe("rondas programadas ignoran AGENTE_MENSAJE", () => {
  test("evaluarCambioRonda solo dispara ante alertas operativas o cambio de rubros congelados", () => {
    const tablero = {
      workspace: { id: "ws-1", nombre: "Demo", totalComprometidoCop: "0" },
      rubros: [{ codigo: "AGU-01", congelado: false, sinRespaldoCop: "0" }],
      alertasAbiertas: 0,
    };
    const huella = calcularHuellaRubrosCongelados(tablero);
    const cambio = evaluarCambioRonda(tablero, {
      alertas: [
        {
          id: "a-msg",
          codigo: "AGENTE_MENSAJE",
          nivel: "aviso",
          mensaje: "Mensaje whatsapp respondido",
          creadoEn: "2026-12-12T12:00:00.000Z",
        },
      ],
      ultimaNotaAgente: {
        id: "n-1",
        creadoEn: "2026-12-12T11:00:00.000Z",
        referencias: [huella],
      },
    });
    expect(cambio.cambioDetectado).toBe(false);
  });

  test("admitirMensajeWhatsApp propaga presupuestoModeloDisponible desde el kernel", async () => {
    const hash = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const res = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hash,
      idProveedor: "wamid.adm.1",
      intencion: "consulta_publica",
      longitudTexto: 10,
      marcaProveedorMs: Date.now(),
      http: {
        env: {
          CONTROL_VIVO_URL: "https://control-vivo.test",
          CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE_PRUEBA,
        },
        fetchImpl: (async () =>
          Response.json({
            ok: true,
            datos: {
              duplicado: false,
              reclamable: true,
              permitidoPorCuota: true,
              debeEnviarAvisoLimite: false,
              presupuestoModeloDisponible: false,
            },
          })) as typeof fetch,
      },
    });
    expect(res.ok).toBe(true);
    expect(res.presupuestoModeloDisponible).toBe(false);
  });
});
