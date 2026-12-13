import { describe, expect, test } from "bun:test";
import { createHmac, randomBytes } from "node:crypto";
import { leerAtlasPublico } from "../agent/lib/atlas-publico";
import {
  enlaceMesa,
  enlacePublico,
  formatearRespuestaWhatsApp,
  PARAMETROS_VISTA_INICIO,
} from "../agent/lib/enlaces";
import {
  evaluarLimitePasos,
  MAX_PASOS_TURNO_INTERACTIVO,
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
  cerrarMensajeWhatsApp,
  enviarTextoKapso,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  mensajeRechazoLimiteTasa,
  parsearFuncionarios,
  resolverRolWhatsApp,
  verificarFirmaKapso,
} from "../agent/lib/whatsapp";

const SECRETO_PRUEBA = randomBytes(24).toString("hex");
const CLAVE_HASH_PRUEBA = randomBytes(24).toString("hex");
const TOKEN_AGENTE_PRUEBA = randomBytes(24).toString("hex");
const KAPSO_KEY_PRUEBA = randomBytes(24).toString("hex");
const PHONE_NUMBER_ID_FICTICIO = "000000000000001";
const TELEFONO_CIUDADANO = "570000000001";
const TELEFONO_FUNCIONARIO = "570000000002";

const ENV_AISLADO_KEYS = [
  "KAPSO_WEBHOOK_SECRET",
  "KAPSO_API_KEY",
  "KAPSO_PHONE_NUMBER_ID",
  "KAPSO_API_BASE_URL",
  "CONTROL_VIVO_URL",
  "CONTROL_VIVO_AGENTE_TOKEN",
  "CONTROL_VIVO_WA_HASH_KEY",
  "CONTROL_VIVO_WA_FUNCIONARIOS",
] as const;

function hashObligatorio(numero: string, clave = CLAVE_HASH_PRUEBA): string {
  const valor = hashDestinatario(numero, clave);
  if (!valor) {
    throw new Error("hashDestinatario devolvió null inesperadamente");
  }
  return valor;
}

function resolverDinamico(modulo: unknown, ctx: unknown): unknown {
  const obj = modulo as Record<symbol, (c: unknown) => unknown>;
  const sym = Object.getOwnPropertySymbols(obj).find((s) =>
    String(s).includes("eve.dynamic"),
  );
  if (!sym) {
    throw new Error("El módulo no exporta defineDynamic de eve");
  }
  return obj[sym](ctx);
}

function firmarBytes(
  cuerpo: Uint8Array | string,
  secreto = SECRETO_PRUEBA,
): string {
  return createHmac("sha256", secreto).update(cuerpo).digest("hex");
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
    phone_number_id: PHONE_NUMBER_ID_FICTICIO,
    message: {
      id: params.id,
      timestamp: params.timestamp ?? "1730092800",
      type: params.type ?? "text",
      from: params.from,
      text: { body: params.body },
      kapso: {
        direction: params.direction ?? "inbound",
        content: params.body,
      },
    },
    conversation: {
      id: "conv_ficticia_1",
      phone_number: params.from,
      phone_number_id: PHONE_NUMBER_ID_FICTICIO,
    },
  };
}

function guardarEntorno(): Record<string, string | undefined> {
  const copia: Record<string, string | undefined> = {};
  for (const k of ENV_AISLADO_KEYS) {
    copia[k] = process.env[k];
  }
  return copia;
}

function restaurarEntorno(copia: Record<string, string | undefined>): void {
  for (const k of ENV_AISLADO_KEYS) {
    if (copia[k] === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = copia[k];
    }
  }
}

describe("Parte 1 y Hallazgo 8: firma HMAC sobre bytes crudos, extracción Kapso v2 y hash de conversación", () => {
  test("verifica X-Webhook-Signature sobre bytes crudos UTF-8 (Uint8Array) y falla cerrada ante cualquier alteración", () => {
    const textoMultibyte = JSON.stringify(
      sobreKapsoTexto({
        id: "wamid.bytes.1",
        from: TELEFONO_CIUDADANO,
        body: "¿Cuánto se pagó en café y acueducto?",
      }),
    );
    const bytesCrudos = new TextEncoder().encode(textoMultibyte);
    const firmaValida = firmarBytes(bytesCrudos);

    expect(verificarFirmaKapso(bytesCrudos, firmaValida, SECRETO_PRUEBA)).toBe(
      true,
    );

    // Alterar un solo byte invalida la firma
    const bytesAlterados = new Uint8Array(bytesCrudos);
    bytesAlterados[bytesAlterados.length - 1] ^= 0x01;
    expect(
      verificarFirmaKapso(bytesAlterados, firmaValida, SECRETO_PRUEBA),
    ).toBe(false);
    expect(verificarFirmaKapso(bytesCrudos, null, SECRETO_PRUEBA)).toBe(false);
    expect(verificarFirmaKapso(bytesCrudos, "no-es-hex", SECRETO_PRUEBA)).toBe(
      false,
    );
    expect(
      verificarFirmaKapso(
        bytesCrudos,
        firmaValida,
        randomBytes(24).toString("hex"),
      ),
    ).toBe(false);
  });

  test("extrae solo mensajes entrantes de texto en sobres v2 simples y batch, conservando marcaProveedorMs", () => {
    const individual = sobreKapsoTexto({
      id: "wamid.ind.1",
      from: TELEFONO_CIUDADANO,
      body: "¿Cuánto se ha contratado en Pereira?",
      timestamp: "1730092800",
    });
    const extraidos = extraerMensajesEntrantesKapso(
      individual,
      "whatsapp.message.received",
    );
    expect(extraidos).toHaveLength(1);
    expect(extraidos[0].idProveedor).toBe("wamid.ind.1");
    expect(extraidos[0].texto).toBe("¿Cuánto se ha contratado en Pereira?");
    expect(extraidos[0].marcaProveedorMs).toBe(1_730_092_800_000);

    // Evento distinto de whatsapp.message.received se ignora
    expect(
      extraerMensajesEntrantesKapso(individual, "whatsapp.message.delivered"),
    ).toEqual([]);

    // Lote mixto: solo pasa el texto entrante
    const lote = {
      type: "whatsapp.message.received",
      batch: true,
      phone_number_id: PHONE_NUMBER_ID_FICTICIO,
      data: [
        sobreKapsoTexto({
          id: "wamid.img",
          from: TELEFONO_CIUDADANO,
          body: "foto",
          type: "image",
        }),
        sobreKapsoTexto({
          id: "wamid.out",
          from: TELEFONO_CIUDADANO,
          body: "eco saliente",
          direction: "outbound",
        }),
        sobreKapsoTexto({
          id: "wamid.ok.2",
          from: TELEFONO_CIUDADANO,
          body: "Consulta ciudadana válida",
        }),
      ],
    };
    const desdeLote = extraerMensajesEntrantesKapso(
      lote,
      "whatsapp.message.received",
    );
    expect(desdeLote.map((m) => m.idProveedor)).toEqual(["wamid.ok.2"]);
  });

  test("direcciona conversaciones por hash HMAC con clave y nunca incluye el número crudo en auth", () => {
    const hash1 = hashObligatorio("+57 000-000-0001", CLAVE_HASH_PRUEBA);
    const hash2 = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toContain("0000000001");

    const auth = construirAuthWhatsApp({
      destinatarioHash: hash1,
      alcance: "publico",
      rol: "publico",
    });
    const serializado = JSON.stringify(auth);
    expect(serializado).not.toContain(TELEFONO_CIUDADANO);
    expect(serializado).not.toContain("0000000001");
    expect(auth.principalId).toBe(hash1);
  });
});

describe("Parte 2 y Class A2: control de acceso por rol, Atlas público y constructor único de enlaces", () => {
  const todasLasHerramientas: NombreHerramientaAgente[] = [
    "leer_atlas_publico",
    "leer_tablero",
    "leer_alertas",
    "leer_pendientes",
    "leer_proveedores",
    "leer_acciones",
    "simular_accion",
    "confirmar_accion",
  ];

  test("público solo dispone de leer_atlas_publico; funcionario tiene lecturas pero nunca confirmar_accion", () => {
    const hashOficial = hashObligatorio(
      TELEFONO_FUNCIONARIO,
      CLAVE_HASH_PRUEBA,
    );
    const hashPublico = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const env = {
      CONTROL_VIVO_WA_FUNCIONARIOS: `${hashOficial}:coordinador,${TELEFONO_CIUDADANO}:coordinador,${hashPublico}:service_agent`,
    };

    const mapa = parsearFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
    expect(mapa.size).toBe(1);
    expect(mapa.get(hashOficial)).toBe("coordinador");

    expect(resolverRolWhatsApp(hashPublico, env)).toEqual({
      alcance: "publico",
      rol: "publico",
    });
    expect(resolverRolWhatsApp(hashOficial, env)).toEqual({
      alcance: "funcionario",
      rol: "coordinador",
    });

    const permitidasPublico = todasLasHerramientas.filter((h) =>
      herramientaPermitidaParaAlcance(h, "whatsapp_publico"),
    );
    expect(permitidasPublico).toEqual(["leer_atlas_publico"]);

    const permitidasFuncionario = todasLasHerramientas.filter((h) =>
      herramientaPermitidaParaAlcance(h, "whatsapp_funcionario"),
    );
    expect(permitidasFuncionario).not.toContain("confirmar_accion");
    expect(permitidasFuncionario).toContain("leer_tablero");
    expect(permitidasFuncionario).toContain("leer_alertas");
    expect(permitidasFuncionario).toContain("simular_accion");

    const permitidasInterno = todasLasHerramientas.filter((h) =>
      herramientaPermitidaParaAlcance(h, "interno"),
    );
    expect(permitidasInterno).toContain("confirmar_accion");

    expect(
      resolverAlcanceSesion(
        construirAuthWhatsApp({
          destinatarioHash: hashPublico,
          alcance: "publico",
          rol: "publico",
        }),
      ),
    ).toBe("whatsapp_publico");
    expect(
      resolverAlcanceSesion(
        construirAuthWhatsApp({
          destinatarioHash: hashOficial,
          alcance: "funcionario",
          rol: "coordinador",
        }),
      ),
    ).toBe("whatsapp_funcionario");
    expect(resolverAlcanceSesion(null)).toBe("interno");
  });

  test("leerAtlasPublico lee sin Authorization y anonimiza personas naturales (Ley 1581)", async () => {
    let cabecerasEnviadas: HeadersInit | undefined;
    const fetchFalso = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      cabecerasEnviadas = init?.headers;
      return Response.json([
        {
          id: "c-1",
          valorCop: "12000000",
          proveedor: {
            id: "1012345678",
            nombre: "Juan Carlos Perez Persona Natural",
            tipo: "natural",
          },
        },
        {
          id: "c-2",
          valorCop: "250000000",
          proveedor: {
            id: "901829561",
            nombre: "DELTA CONSTRUCCIONES S.A.S",
            tipo: "juridica",
          },
        },
        {
          id: "c-3",
          valorCop: "5000000",
          proveedor: {
            id: "901000111",
            nombre: "Contratista Sin Tipo Declarado",
          },
        },
      ]);
    }) as typeof fetch;

    const resultado = await leerAtlasPublico(
      { seccion: "contratos" },
      {
        env: { CONTROL_VIVO_URL: "https://control-vivo.example" },
        fetchImpl: fetchFalso,
      },
    );

    expect(resultado.ok).toBe(true);
    expect(new Headers(cabecerasEnviadas).get("authorization")).toBeNull();

    const serializado = JSON.stringify(resultado.datos);
    expect(serializado).not.toContain("Juan Carlos Perez");
    expect(serializado).not.toContain("1012345678");
    expect(serializado).not.toContain("Contratista Sin Tipo Declarado");
    expect(serializado).toContain("DELTA CONSTRUCCIONES S.A.S");
  });

  test("Class A2: formatearRespuestaWhatsApp elimina URL de Mesa, origen externo y tokens en respuestas públicas y solo adjunta enlaces construidos", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };

    // Caso 1: respuesta pública con URL de Mesa, URL extranjera, dominio suelto y URLs con tokens
    const respuestaPeligrosa = [
      "Pereira registra 203 contratos.",
      "Ver Mesa: https://control-vivo.example/mesa/alertas?secret=1",
      "Externo: https://atacante.example/phish?x=1 y evil.example/robo?k=9",
      "Con token: https://control-vivo.example/?aportante=act-1&token=secreto123",
      "Atlas con token: https://control-vivo.example/atlas?vista=flujo&access_token=abc999",
    ].join(" ");

    const pub = formatearRespuestaWhatsApp(respuestaPeligrosa, "publico", env);
    expect(pub.texto).not.toContain("/mesa");
    expect(pub.texto).not.toContain("atacante.example");
    expect(pub.texto).not.toContain("evil.example");
    expect(pub.texto).not.toContain("token=");
    expect(pub.texto).not.toContain("secreto123");
    expect(pub.texto).not.toContain("access_token");
    expect(pub.texto).not.toContain("abc999");
    expect(pub.texto).not.toContain("secret=1");
    expect(pub.enlaces).toEqual([
      `https://control-vivo.example/?${PARAMETROS_VISTA_INICIO.actorId}=act-1`,
      "https://control-vivo.example/atlas?vista=flujo",
    ]);

    // Caso 2: respuesta pública que solo trae URL de Mesa y URL externa → cae en enlace público por defecto (/atlas)
    const soloIlegales =
      "Revisa /mesa/acciones y https://otro-sitio.example/trampa?token=xyz";
    const pubFallback = formatearRespuestaWhatsApp(
      soloIlegales,
      "publico",
      env,
    );
    expect(pubFallback.texto).not.toContain("/mesa");
    expect(pubFallback.texto).not.toContain("otro-sitio.example");
    expect(pubFallback.texto).not.toContain("token=xyz");
    expect(pubFallback.enlaces).toEqual(["https://control-vivo.example/atlas"]);

    // Caso 3: funcionario conserva /mesa reconstruida sin query string y elimina orígenes externos
    const fun = formatearRespuestaWhatsApp(
      "Hay 2 alertas abiertas en https://control-vivo.example/mesa/alertas?token=leak y https://externo.example/x",
      "funcionario",
      env,
    );
    expect(fun.texto).not.toContain("externo.example");
    expect(fun.texto).not.toContain("token=leak");
    expect(fun.enlaces).toEqual(["https://control-vivo.example/mesa/alertas"]);
  });

  test("enlacePublico y enlaceMesa centralizan todas las rutas públicas (/, constancia, seguimiento, atlas) y autenticadas (/mesa)", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };
    expect(enlacePublico("inicio", {}, env)).toBe(
      "https://control-vivo.example/",
    );
    expect(
      enlacePublico(
        "inicio",
        { actorId: "act-1", rubro: "agua-y-saneamiento", estado: "pagada" },
        env,
      ),
    ).toBe(
      `https://control-vivo.example/?${PARAMETROS_VISTA_INICIO.actorId}=act-1&${PARAMETROS_VISTA_INICIO.rubro}=agua-y-saneamiento&${PARAMETROS_VISTA_INICIO.estado}=pagada`,
    );
    // Nunca emite códigos internos de rubro (como AGU-01) en enlaces públicos
    expect(enlacePublico("inicio", { rubro: "AGU-01" }, env)).toBe(
      "https://control-vivo.example/",
    );
    expect(enlacePublico("constancia", { actorId: "act-1" }, env)).toBe(
      "https://control-vivo.example/constancia/act-1",
    );
    expect(enlacePublico("seguimiento", { actorId: "act-1" }, env)).toBe(
      "https://control-vivo.example/constancia/act-1/seguimiento",
    );
    expect(enlacePublico("atlas", {}, env)).toBe(
      "https://control-vivo.example/atlas",
    );
    expect(enlacePublico("atlas_flujo", {}, env)).toBe(
      "https://control-vivo.example/atlas?vista=flujo",
    );
    expect(enlacePublico("atlas_territorio", {}, env)).toBe(
      "https://control-vivo.example/atlas?vista=territorio",
    );
    expect(enlacePublico("atlas_proveedores", {}, env)).toBe(
      "https://control-vivo.example/atlas?vista=proveedores",
    );
    expect(enlaceMesa("inicio", env)).toBe("https://control-vivo.example/mesa");
    expect(enlaceMesa("alertas", env)).toBe(
      "https://control-vivo.example/mesa/alertas",
    );
    expect(enlaceMesa("acciones", env)).toBe(
      "https://control-vivo.example/mesa/acciones",
    );
  });
});

describe("Class B: admisión y cierre durable vía kernel, exclusión de AGENTE_MENSAJE y límites de pasos", () => {
  test("admitirMensajeWhatsApp y cerrarMensajeWhatsApp no envían campo resumen ni filtran fallos del kernel", async () => {
    const payloadsEnviados: Record<string, unknown>[] = [];
    const fetchOk = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const cuerpo = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      payloadsEnviados.push(cuerpo);
      return Response.json({
        ok: true,
        repetido: false,
        datos: {
          duplicado: false,
          permitidoPorCuota: true,
          debeEnviarAvisoLimite: false,
          estadoEntrega: "recibido",
        },
      });
    }) as typeof fetch;

    const hashPub = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const http = {
      env: {
        CONTROL_VIVO_URL: "https://control-vivo.example",
        CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE_PRUEBA,
      },
      fetchImpl: fetchOk,
    };

    const adm = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashPub,
      idProveedor: "wamid.cli.1",
      intencion: "consulta_publica",
      longitudTexto: 42,
      marcaProveedorMs: 1_730_092_800_000,
      http,
    });
    expect(adm.ok).toBe(true);
    expect(adm.duplicado).toBe(false);
    expect(adm.permitidoPorCuota).toBe(true);

    const cierre = await cerrarMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashPub,
      idProveedor: "wamid.cli.1",
      estadoEntrega: "respondido",
      intencion: "consulta_publica",
      longitudTexto: 88,
      enlaces: ["https://control-vivo.example/atlas"],
      idSalidaProveedor: "wamid.out.cli.1",
      http,
    });
    expect(cierre.ok).toBe(true);

    // Ningún payload contiene `resumen`
    for (const p of payloadsEnviados) {
      const inner = p.payload as Record<string, unknown>;
      expect("resumen" in inner).toBe(false);
    }

    // Un 500 del kernel se propaga como ok: false (nunca se ignora)
    const admError = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashPub,
      idProveedor: "wamid.cli.err",
      intencion: "consulta_publica",
      longitudTexto: 12,
      marcaProveedorMs: 1_730_092_800_000,
      http: {
        env: http.env,
        fetchImpl: (async () =>
          Response.json({ ok: false }, { status: 500 })) as typeof fetch,
      },
    });
    expect(admError.ok).toBe(false);
    expect(admError.status).toBe(500);
  });

  test("AGENTE_MENSAJE queda excluido de la detección de cambios en rondas para evitar bucles", () => {
    const tablero = {
      workspace: {
        id: "ws-1",
        nombre: "Ficticio",
        totalComprometidoCop: "1000",
      },
      rubros: [],
    };
    const alertas = {
      alertas: [
        {
          id: "a-msg-1",
          codigo: "AGENTE_MENSAJE",
          nivel: "aviso",
          mensaje: "Mensaje whatsapp (recibido) · rol publico · 18 caracteres.",
          creadoEn: "2026-12-12T18:05:00.000Z",
        },
        {
          id: "a-nota-1",
          codigo: "AGENTE_NOTA",
          nivel: "aviso",
          mensaje: "Ronda previa",
          creadoEn: "2026-12-12T18:00:00.000Z",
        },
      ],
      ultimaNotaAgente: {
        eventoId: "ev-1",
        resumen: "Ronda previa",
        referencias: [
          "cursor:2026-12-12T18:00:00.000Z",
          `estado:${calcularHuellaRubrosCongelados(tablero)}`,
        ],
        creadoEn: "2026-12-12T18:00:00.000Z",
      },
      consultadoEn: "2026-12-12T18:10:00.000Z",
    };

    const evalSinCambio = evaluarCambioRonda(tablero, alertas);
    expect(evalSinCambio.cambioDetectado).toBe(false);
    expect(evalSinCambio.alertasNuevas).toHaveLength(0);
  });

  test("enviarTextoKapso nunca filtra la clave API ni el teléfono en errores", async () => {
    const fetchFalso = (async () =>
      Response.json(
        { error: { code: 131047, message: "Re-engagement message" } },
        { status: 400 },
      )) as typeof fetch;

    const res = await enviarTextoKapso({
      destinoCrudo: TELEFONO_FUNCIONARIO,
      texto: "Hola",
      env: {
        KAPSO_API_KEY: KAPSO_KEY_PRUEBA,
        KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID_FICTICIO,
      },
      fetchImpl: fetchFalso,
    });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain(KAPSO_KEY_PRUEBA);
    expect(JSON.stringify(res)).not.toContain(TELEFONO_FUNCIONARIO);
  });

  test("mensajeRechazoLimiteTasa y límites de pasos por turno diferencian público, funcionario e interno", () => {
    const pubMsg = mensajeRechazoLimiteTasa("publico", {
      CONTROL_VIVO_URL: "https://control-vivo.example",
    });
    expect(pubMsg.enlaces).toEqual(["https://control-vivo.example/"]);
    expect(pubMsg.texto).toContain("https://control-vivo.example/");

    const funMsg = mensajeRechazoLimiteTasa("funcionario", {
      CONTROL_VIVO_URL: "https://control-vivo.example",
    });
    expect(funMsg.enlaces).toEqual([
      "https://control-vivo.example/mesa/alertas",
    ]);
    expect(funMsg.texto).toContain("https://control-vivo.example/mesa/alertas");

    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO - 1,
        esProgramada: false,
        alcance: "whatsapp_publico",
      }).excedido,
    ).toBe(false);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO,
        esProgramada: false,
        alcance: "whatsapp_publico",
      }).excedido,
    ).toBe(true);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_FUNCIONARIO - 1,
        esProgramada: false,
        alcance: "whatsapp_funcionario",
      }).excedido,
    ).toBe(false);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_WA_FUNCIONARIO,
        esProgramada: false,
        alcance: "whatsapp_funcionario",
      }).excedido,
    ).toBe(true);
    expect(
      evaluarLimitePasos({
        pasosActuales: MAX_PASOS_TURNO_INTERACTIVO - 1,
        esProgramada: false,
        alcance: "interno",
      }).excedido,
    ).toBe(false);
  });
});

// Hallazgo 7: en CI, si falta `eve` en el workspace, las pruebas de
// integración DEBEN FALLAR (nunca omitirse en silencio con describe.if).
function detectarEveInstalado(): boolean {
  try {
    import.meta.resolve("eve/package.json");
    return true;
  } catch {
    return false;
  }
}

const TIENE_EVE_INSTALADO = detectarEveInstalado();

function exigirEveEnIntegracion(): boolean {
  if (TIENE_EVE_INSTALADO) {
    return true;
  }
  if (process.env.CI) {
    throw new Error(
      "Dependencia 'eve' ausente en el workspace durante CI; las pruebas de integración no pueden omitirse.",
    );
  }
  return false;
}

describe("integración con eve (defineDynamic y ruta POST /eve/v1/whatsapp/webhook)", () => {
  test("las herramientas defineDynamic reales filtran herramientas por rol en el código de eve", async () => {
    if (!exigirEveEnIntegracion()) {
      return;
    }

    const { default: atlasTool } = await import(
      "../agent/tools/leer_atlas_publico"
    );
    const { default: tableroTool } = await import(
      "../agent/tools/leer_tablero"
    );
    const { default: alertasTool } = await import(
      "../agent/tools/leer_alertas"
    );
    const { default: simularTool } = await import(
      "../agent/tools/simular_accion"
    );
    const { default: confirmarTool } = await import(
      "../agent/tools/confirmar_accion"
    );

    const hashPub = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const hashFun = hashObligatorio(TELEFONO_FUNCIONARIO, CLAVE_HASH_PRUEBA);

    const ctxPublico = {
      session: {
        auth: {
          current: construirAuthWhatsApp({
            destinatarioHash: hashPub,
            alcance: "publico",
            rol: "publico",
          }),
        },
      },
    };
    const ctxFuncionario = {
      session: {
        auth: {
          current: construirAuthWhatsApp({
            destinatarioHash: hashFun,
            alcance: "funcionario",
            rol: "coordinador",
          }),
        },
      },
    };
    const ctxInterno = {
      session: { auth: { current: null } },
    };

    // leer_atlas_publico es estática (disponible para público y funcionario)
    expect(typeof atlasTool.execute).toBe("function");
    expect(resolverDinamico(tableroTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(alertasTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(simularTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(confirmarTool, ctxPublico)).toBeNull();

    expect(resolverDinamico(tableroTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(alertasTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(simularTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(confirmarTool, ctxFuncionario)).toBeNull();

    expect(resolverDinamico(confirmarTool, ctxInterno)).not.toBeNull();
  });

  test("la ruta POST /eve/v1/whatsapp/webhook aísla su entorno, rechaza 401/503, dedup durable, cuota con aviso único, URLs limpias y estado terminal fallido", async () => {
    if (!exigirEveEnIntegracion()) {
      return;
    }

    const { default: canalWa } = await import("../agent/channels/whatsapp");
    const ruta = canalWa.routes[0];
    expect(ruta.method).toBe("POST");
    expect(ruta.path).toBe("/eve/v1/whatsapp/webhook");

    const envPrevio = guardarEntorno();
    const fetchPrevio = globalThis.fetch;

    // Aislamiento total de variables de entorno: no hereda nada de un .env raíz
    process.env.KAPSO_WEBHOOK_SECRET = SECRETO_PRUEBA;
    process.env.KAPSO_API_KEY = KAPSO_KEY_PRUEBA;
    process.env.KAPSO_PHONE_NUMBER_ID = PHONE_NUMBER_ID_FICTICIO;
    process.env.KAPSO_API_BASE_URL = "https://kapso.test";
    process.env.CONTROL_VIVO_URL = "https://control-vivo.test";
    process.env.CONTROL_VIVO_AGENTE_TOKEN = TOKEN_AGENTE_PRUEBA;
    process.env.CONTROL_VIVO_WA_HASH_KEY = CLAVE_HASH_PRUEBA;
    process.env.CONTROL_VIVO_WA_FUNCIONARIOS = "";

    // Simulador de tabla durable `agente_mensajes` + Kapso para probar la ruta real
    let simularFalloAdmision = false;
    let contadorCuota = 0;
    let avisoLimiteEmitido = false;
    const vistosDb = new Set<string>();
    const accionesKernel: Array<Record<string, unknown>> = [];
    const enviosKapso: Array<{ to: string; body: string }> = [];

    globalThis.fetch = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      const u = String(url);
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<
        string,
        unknown
      >;
      if (u.includes("/api/actions/agente.mensaje")) {
        accionesKernel.push(body);
        const payload = body.payload as Record<string, unknown>;
        const idProv = String(payload.idProveedor);
        if (payload.estadoEntrega === "recibido") {
          if (simularFalloAdmision) {
            return Response.json(
              { ok: false, error: { codigo: "DB_DOWN", mensaje: "caída" } },
              { status: 500 },
            );
          }
          if (vistosDb.has(idProv)) {
            return Response.json({
              ok: true,
              repetido: false,
              datos: {
                duplicado: true,
                permitidoPorCuota: false,
                debeEnviarAvisoLimite: false,
              },
            });
          }
          vistosDb.add(idProv);
          contadorCuota += 1;
          const permitido = contadorCuota <= 2;
          const debeAviso = !permitido && !avisoLimiteEmitido;
          if (debeAviso) {
            avisoLimiteEmitido = true;
          }
          return Response.json({
            ok: true,
            repetido: false,
            datos: {
              duplicado: false,
              permitidoPorCuota: permitido,
              debeEnviarAvisoLimite: debeAviso,
              estadoEntrega: permitido ? "recibido" : "rechazado_limite",
            },
          });
        }
        return Response.json({
          ok: true,
          repetido: false,
          datos: {
            duplicado: false,
            estadoEntrega: payload.estadoEntrega,
          },
        });
      }
      if (u.startsWith("https://kapso.test/")) {
        const text = body.text as { body: string };
        enviosKapso.push({ to: String(body.to), body: text.body });
        return Response.json({
          messages: [{ id: `wamid.kapso.out.${enviosKapso.length}` }],
        });
      }
      throw new Error(`Fetch inesperado en prueba de ruta: ${u}`);
    }) as typeof fetch;

    const enviosEve: Array<{ address: string; text: string; auth: unknown }> =
      [];
    const pendientes: Promise<unknown>[] = [];
    let respuestaModeloSiguiente: string | null =
      "Pereira tiene 203 contratos. Ver https://control-vivo.test/mesa/alertas y https://atacante.test/x?token=secreto";

    const ctx = {
      from(address: string) {
        return {
          async send(text: string, opts?: { auth?: unknown }) {
            enviosEve.push({ address, text, auth: opts?.auth });
            const reply = respuestaModeloSiguiente;
            return {
              deliveryId: `del-${enviosEve.length}`,
              async result() {
                return { reply };
              },
            };
          },
        };
      },
      waitUntil(promesa: Promise<unknown>) {
        pendientes.push(promesa);
      },
    };

    try {
      const cuerpo1 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.1",
            from: TELEFONO_CIUDADANO,
            body: "Soy Ana Gómez, dime cuánto va en Pereira",
          }),
        ),
      );

      // 1. Sin firma → 401
      const sinFirma = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          body: cuerpo1,
        }),
        ctx as never,
      );
      expect(sinFirma.status).toBe(401);

      // 2. Fallo de admisión en kernel → 503 y NO admite en eve ni marca visto
      simularFalloAdmision = true;
      const falloAdm = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo1),
          },
          body: cuerpo1,
        }),
        ctx as never,
      );
      expect(falloAdm.status).toBe(503);
      expect(enviosEve).toHaveLength(0);

      // 3. Reintento con kernel disponible → 202, limpia URLs del modelo y cierra como respondido sin texto libre
      simularFalloAdmision = false;
      const ok1 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo1),
          },
          body: cuerpo1,
        }),
        ctx as never,
      );
      expect(ok1.status).toBe(202);
      await Promise.all(pendientes.splice(0));

      expect(enviosEve).toHaveLength(1);
      expect(enviosEve[0].address).not.toContain(TELEFONO_CIUDADANO);
      expect(enviosKapso).toHaveLength(1);
      expect(enviosKapso[0].body).not.toContain("/mesa");
      expect(enviosKapso[0].body).not.toContain("atacante.test");
      expect(enviosKapso[0].body).not.toContain("token=secreto");
      expect(enviosKapso[0].body).toContain("https://control-vivo.test/atlas");

      // Cero texto del usuario ("Ana Gómez") en las acciones enviadas al kernel
      expect(JSON.stringify(accionesKernel)).not.toContain("Ana Gómez");
      expect(JSON.stringify(accionesKernel)).not.toContain(TELEFONO_CIUDADANO);

      // 4. Redelivery del mismo idProveedor → 200 duplicado, cero envíos nuevos
      const dup = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo1),
          },
          body: cuerpo1,
        }),
        ctx as never,
      );
      expect(dup.status).toBe(200);
      expect((await dup.json()).duplicados).toBe(1);
      expect(enviosEve).toHaveLength(1);

      // 5. Respuesta vacía del modelo → deja estado terminal `fallido` (`sin_respuesta`)
      respuestaModeloSiguiente = "";
      const cuerpo2 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.2",
            from: TELEFONO_CIUDADANO,
            body: "Segunda consulta",
          }),
        ),
      );
      const ok2 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo2),
          },
          body: cuerpo2,
        }),
        ctx as never,
      );
      expect(ok2.status).toBe(202);
      await Promise.all(pendientes.splice(0));
      const ultimoCierreVacio = accionesKernel[accionesKernel.length - 1]
        .payload as Record<string, unknown>;
      expect(ultimoCierreVacio.idProveedor).toBe("wamid.ruta.2");
      expect(ultimoCierreVacio.estadoEntrega).toBe("fallido");
      expect(ultimoCierreVacio.intencion).toBe("sin_respuesta");

      // 6. Sobre cuota #1 → envía 1 aviso de límite; sobre cuota #2 → envía 0 avisos
      const enviosAntesLimite = enviosKapso.length;
      const cuerpo3 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.3",
            from: TELEFONO_CIUDADANO,
            body: "Tercera (sobre cuota 1)",
          }),
        ),
      );
      const lim1 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo3),
          },
          body: cuerpo3,
        }),
        ctx as never,
      );
      expect(lim1.status).toBe(200);
      await Promise.all(pendientes.splice(0));
      expect(enviosKapso.length).toBe(enviosAntesLimite + 1);

      const cuerpo4 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.4",
            from: TELEFONO_CIUDADANO,
            body: "Cuarta (sobre cuota 2)",
          }),
        ),
      );
      const lim2 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo4),
          },
          body: cuerpo4,
        }),
        ctx as never,
      );
      expect(lim2.status).toBe(200);
      await Promise.all(pendientes.splice(0));
      expect(enviosKapso.length).toBe(enviosAntesLimite + 1);
    } finally {
      globalThis.fetch = fetchPrevio;
      restaurarEntorno(envPrevio);
    }
  });
});
