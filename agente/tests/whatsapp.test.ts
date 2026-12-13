import { describe, expect, test } from "bun:test";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { leerAtlasPublico } from "../agent/lib/atlas-publico";
import {
  enlaceMesa,
  enlacePublico,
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
import { evaluarCambioRonda } from "../agent/lib/simulacion";
import {
  entregarAlertaProactivaARonda,
  enviarTextoKapso,
  extraerMensajesEntrantesKapso,
  garantizarEnlaceEnRespuesta,
  hashDestinatario,
  LIMITE_WA_FUNCIONARIO_POR_VENTANA,
  LIMITE_WA_PUBLICO_POR_VENTANA,
  LimitadorConversacionWa,
  mensajeRechazoLimiteTasa,
  parsearFuncionarios,
  RegistroMensajesVistos,
  RegistroVentana24h,
  resolverRolWhatsApp,
  VENTANA_SERVICIO_WA_MS,
  verificarFirmaKapso,
} from "../agent/lib/whatsapp";

const SECRETO_PRUEBA = randomBytes(24).toString("hex");
const CLAVE_HASH_PRUEBA = randomBytes(24).toString("hex");
const TOKEN_AGENTE_PRUEBA = randomBytes(24).toString("hex");
const KAPSO_KEY_PRUEBA = randomBytes(24).toString("hex");
const PHONE_NUMBER_ID_FICTICIO = "000000000000001";
const TELEFONO_CIUDADANO = "570000000001";
const TELEFONO_FUNCIONARIO = "570000000002";
const TELEFONO_FUNCIONARIO_SIN_VENTANA = "570000000003";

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

function firmar(cuerpoCrudo: string, secreto = SECRETO_PRUEBA): string {
  return createHmac("sha256", secreto).update(cuerpoCrudo).digest("hex");
}

function sobreKapsoTexto(params: {
  id: string;
  from: string;
  body: string;
  direction?: string;
  type?: string;
}) {
  return {
    phone_number_id: PHONE_NUMBER_ID_FICTICIO,
    message: {
      id: params.id,
      timestamp: "1730092800",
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

describe("Parte 1: firma Kapso, sobre v2, deduplicación y hash sin número crudo", () => {
  test("verifica firma HMAC-SHA256 sobre cuerpo crudo en tiempo constante y rechaza manipulaciones", () => {
    const crudo = JSON.stringify(
      sobreKapsoTexto({
        id: "wamid.1",
        from: TELEFONO_CIUDADANO,
        body: "Hola",
      }),
    );
    const firmaValida = firmar(crudo);
    expect(verificarFirmaKapso(crudo, firmaValida, SECRETO_PRUEBA)).toBe(true);

    // Un solo espacio adicional en el cuerpo crudo invalida la firma
    expect(verificarFirmaKapso(`${crudo} `, firmaValida, SECRETO_PRUEBA)).toBe(
      false,
    );
    expect(verificarFirmaKapso(crudo, null, SECRETO_PRUEBA)).toBe(false);
    expect(verificarFirmaKapso(crudo, "no-es-hex", SECRETO_PRUEBA)).toBe(false);
    expect(verificarFirmaKapso(crudo, firmaValida, "otro-secreto")).toBe(false);
  });

  test("extrae solo mensajes entrantes de texto en sobres v2 simples y batch, ignorando lo demás", () => {
    const individual = sobreKapsoTexto({
      id: "wamid.txt.1",
      from: TELEFONO_CIUDADANO,
      body: "¿Dónde se necesita ayuda?",
    });
    const extraidos = extraerMensajesEntrantesKapso(
      individual,
      "whatsapp.message.received",
    );
    expect(extraidos).toHaveLength(1);
    expect(extraidos[0].idProveedor).toBe("wamid.txt.1");
    expect(extraidos[0].texto).toBe("¿Dónde se necesita ayuda?");

    // Otros eventos (estado delivered/read) se ignoran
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
          id: "wamid.ok",
          from: TELEFONO_CIUDADANO,
          body: "Consulta real",
        }),
      ],
    };
    const filtrados = extraerMensajesEntrantesKapso(
      lote,
      "whatsapp.message.received",
    );
    expect(filtrados.map((m) => m.idProveedor)).toEqual(["wamid.ok"]);
  });

  test("es idempotente por id de mensaje del proveedor", () => {
    const vistos = new RegistroMensajesVistos();
    expect(vistos.registrarSiNuevo("wamid.dup.1")).toBe(true);
    expect(vistos.registrarSiNuevo("wamid.dup.1")).toBe(false);
    expect(vistos.registrarSiNuevo("wamid.dup.2")).toBe(true);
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

describe("Parte 2: control de acceso por rol en código, Atlas público y personas naturales", () => {
  const TODAS_LAS_HERRAMIENTAS: NombreHerramientaAgente[] = [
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

    // Números sin hash y el rol service_agent son rechazados por el parser
    const mapa = parsearFuncionarios(env.CONTROL_VIVO_WA_FUNCIONARIOS);
    expect(mapa.size).toBe(1);
    expect(mapa.get(hashOficial)).toBe("coordinador");

    const rolPublico = resolverRolWhatsApp(hashPublico, env);
    expect(rolPublico).toEqual({ alcance: "publico", rol: "publico" });

    const rolOficial = resolverRolWhatsApp(hashOficial, env);
    expect(rolOficial).toEqual({ alcance: "funcionario", rol: "coordinador" });

    const alcancePublico = resolverAlcanceSesion(
      construirAuthWhatsApp({
        destinatarioHash: hashPublico,
        alcance: rolPublico.alcance,
        rol: rolPublico.rol,
      }),
    );
    const alcanceOficial = resolverAlcanceSesion(
      construirAuthWhatsApp({
        destinatarioHash: hashOficial,
        alcance: rolOficial.alcance,
        rol: rolOficial.rol,
      }),
    );

    const permitidasPublico = TODAS_LAS_HERRAMIENTAS.filter((h) =>
      herramientaPermitidaParaAlcance(h, alcancePublico),
    );
    expect(permitidasPublico).toEqual(["leer_atlas_publico"]);

    const permitidasOficial = TODAS_LAS_HERRAMIENTAS.filter((h) =>
      herramientaPermitidaParaAlcance(h, alcanceOficial),
    );
    expect(permitidasOficial).toContain("leer_tablero");
    expect(permitidasOficial).toContain("leer_alertas");
    expect(permitidasOficial).not.toContain("confirmar_accion");
  });

  test("leerAtlasPublico consulta /datos/sismo sin Authorization y anonimiza personas naturales", async () => {
    const cabecerasVistas: Headers[] = [];
    const fetchFalso = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      cabecerasVistas.push(new Headers(init?.headers));
      const url = String(input);
      expect(url).toContain("/datos/sismo/contratos.json");
      return new Response(
        JSON.stringify([
          {
            id: "C-1",
            valorCop: "8400000",
            facturadoCop: "0",
            pagadoCop: "0",
            entidad: { nombre: "MUNICIPIO PEREIRA", municipio: "PEREIRA" },
            proveedor: {
              id: "123456789",
              nombre: "Juan Perez",
              tipo: "natural",
            },
          },
          {
            id: "C-2",
            valorCop: "50000000",
            facturadoCop: "25000000",
            pagadoCop: "25000000",
            entidad: { nombre: "MUNICIPIO PEREIRA", municipio: "PEREIRA" },
            proveedor: {
              id: "901829561",
              nombre: "DELTA CONSTRUCCIONES S.A.S",
              tipo: "juridica",
            },
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const res = await leerAtlasPublico(
      { seccion: "contratos", filtro: "PEREIRA" },
      {
        env: { CONTROL_VIVO_URL: "https://control-vivo.example" },
        fetchImpl: fetchFalso,
      },
    );

    expect(res.ok).toBe(true);
    expect(cabecerasVistas[0].get("authorization")).toBeNull();
    expect(res.enlaces.atlas).toBe("https://control-vivo.example/atlas");

    const filas = (
      res as { datos: Array<{ proveedor: Record<string, unknown> }> }
    ).datos;
    expect(filas).toHaveLength(2);
    // Persona natural: jamás se expone nombre ni documento
    expect(filas[0].proveedor).toEqual({
      tipo: "natural",
      nit: null,
      nombre: null,
    });
    // Persona jurídica: sí conserva nombre y NIT
    expect(filas[1].proveedor).toEqual({
      tipo: "juridica",
      nit: "901829561",
      nombre: "DELTA CONSTRUCCIONES S.A.S",
    });
  });

  test("enlacePublico y enlaceMesa centralizan todas las rutas públicas (/, constancia, seguimiento, atlas) y autenticadas (/mesa)", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };
    expect(enlacePublico("inicio", {}, env)).toBe(
      "https://control-vivo.example/",
    );
    expect(
      enlacePublico(
        "inicio",
        { actorId: "act-1", rubro: "AGU-01", estado: "pagada" },
        env,
      ),
    ).toBe(
      `https://control-vivo.example/?${PARAMETROS_VISTA_INICIO.actorId}=act-1&${PARAMETROS_VISTA_INICIO.rubro}=AGU-01&${PARAMETROS_VISTA_INICIO.estado}=pagada`,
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

  test("garantizarEnlaceEnRespuesta asegura enlace público para ciudadano y /mesa para funcionario", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };
    const pub = garantizarEnlaceEnRespuesta(
      "Pereira registra 203 contratos.",
      "publico",
      env,
    );
    expect(pub.texto).toContain("https://control-vivo.example/atlas");
    expect(pub.enlaces).toContain("https://control-vivo.example/atlas");

    // También acepta la vista ciudadana/donante en `/` con parámetros
    const pubInicio = garantizarEnlaceEnRespuesta(
      "Consulta el aporte en https://control-vivo.example/?aportante=act-1",
      "publico",
      env,
    );
    expect(pubInicio.texto).not.toContain("/atlas");
    expect(pubInicio.enlaces).toContain(
      "https://control-vivo.example/?aportante=act-1",
    );

    const fun = garantizarEnlaceEnRespuesta(
      "Hay 2 alertas abiertas en AGU-01.",
      "funcionario",
      env,
    );
    expect(fun.texto).toContain("https://control-vivo.example/mesa/alertas");
    expect(fun.enlaces).toContain("https://control-vivo.example/mesa/alertas");
  });
});

describe("Parte 3: entrega proactiva dentro de ventana 24h, tope 1 por funcionario/ronda y sin bucle por AGENTE_MENSAJE", () => {
  test("envía 1 mensaje dentro de 24h, omite y registra fuera de 24h, y nunca duplica en la misma ronda", async () => {
    const hashEnVentana = hashObligatorio(
      TELEFONO_FUNCIONARIO,
      CLAVE_HASH_PRUEBA,
    );
    const hashFueraVentana = hashObligatorio(
      TELEFONO_FUNCIONARIO_SIN_VENTANA,
      CLAVE_HASH_PRUEBA,
    );
    const ahoraMs = Date.UTC(2026, 11, 12, 18, 0, 0);

    const ventana = new RegistroVentana24h();
    ventana.registrarEntranteFuncionario(
      hashEnVentana,
      TELEFONO_FUNCIONARIO,
      "coordinador",
      ahoraMs - 2 * 60 * 60 * 1000, // hace 2 horas -> dentro de 24h
    );
    ventana.registrarEntranteFuncionario(
      hashFueraVentana,
      TELEFONO_FUNCIONARIO_SIN_VENTANA,
      "aprobador",
      ahoraMs - VENTANA_SERVICIO_WA_MS - 60_000, // > 24h -> fuera de ventana
    );

    const enviosKapso: Array<{
      url: string;
      apiKey: string | null;
      body: unknown;
    }> = [];
    const registrosEspina: Array<Record<string, unknown>> = [];

    const fetchFalso = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      if (url.includes("/meta/whatsapp/v24.0/")) {
        enviosKapso.push({
          url,
          apiKey: new Headers(init?.headers).get("x-api-key"),
          body,
        });
        return new Response(
          JSON.stringify({
            messaging_product: "whatsapp",
            messages: [{ id: "wamid.proactivo.1" }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/api/actions/agente.mensaje")) {
        registrosEspina.push(body as Record<string, unknown>);
        return new Response(
          JSON.stringify({ ok: true, decision: "permitido", alertas: [] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      throw new Error(`URL inesperada: ${url}`);
    }) as typeof fetch;

    const env = {
      CONTROL_VIVO_URL: "https://control-vivo.example",
      CONTROL_VIVO_AGENTE_TOKEN: TOKEN_AGENTE_PRUEBA,
      KAPSO_API_KEY: KAPSO_KEY_PRUEBA,
      KAPSO_API_BASE_URL: "https://kapso.example",
      KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID_FICTICIO,
      CONTROL_VIVO_WA_FUNCIONARIOS: `${hashEnVentana}:coordinador,${hashFueraVentana}:aprobador`,
    };

    const res1 = await entregarAlertaProactivaARonda({
      claveOcurrencia: "ronda:2026-12-12T18:00Z",
      resumenCambio:
        "Nuevo bloqueo por cupo en AGU-01: faltan 25.000.000 COP sobre total 500.000.000 COP.",
      ventana,
      ahoraMs,
      env,
      fetchImpl: fetchFalso,
    });

    // Solo el funcionario en ventana recibe WhatsApp
    expect(enviosKapso).toHaveLength(1);
    expect(enviosKapso[0].url).toBe(
      `https://kapso.example/meta/whatsapp/v24.0/${PHONE_NUMBER_ID_FICTICIO}/messages`,
    );
    expect(enviosKapso[0].apiKey).toBe(KAPSO_KEY_PRUEBA);
    expect(res1.map((r) => r.estado)).toEqual([
      "enviado",
      "fuera_de_ventana_24h",
    ]);

    // Ambos dejan constancia en agente.mensaje sin número crudo
    expect(registrosEspina).toHaveLength(2);
    expect(JSON.stringify(registrosEspina)).not.toContain(TELEFONO_FUNCIONARIO);
    expect(JSON.stringify(registrosEspina)).not.toContain(
      TELEFONO_FUNCIONARIO_SIN_VENTANA,
    );
    const payloads = registrosEspina.map(
      (r) => r.payload as Record<string, unknown>,
    );
    expect(payloads[0].estadoEntrega).toBe("enviado");
    expect(payloads[0].idProveedor).toBe("wamid.proactivo.1");
    expect(payloads[1].estadoEntrega).toBe("fuera_de_ventana_24h");

    // Reintento en la misma ronda -> jamás envía un segundo mensaje
    const res2 = await entregarAlertaProactivaARonda({
      claveOcurrencia: "ronda:2026-12-12T18:00Z",
      resumenCambio: "Misma ronda.",
      ventana,
      ahoraMs,
      env,
      fetchImpl: fetchFalso,
    });
    expect(res2.every((r) => r.estado === "ya_enviado_en_ronda")).toBe(true);
    expect(enviosKapso).toHaveLength(1);
  });

  test("evaluarCambioRonda ignora AGENTE_MENSAJE para no disparar rondas en bucle", () => {
    const tablero = {
      workspace: { id: "ws-1", nombre: "Demo", totalComprometidoCop: "1000" },
      alertasAbiertas: 1,
      rubros: [],
    };
    const cambioInicial = evaluarCambioRonda(tablero, {
      alertas: [],
      ultimaNotaAgente: null,
      consultadoEn: "2026-12-12T18:00:00.000Z",
    });
    const alertasSoloMensaje = {
      alertas: [
        {
          id: "al-msg-1",
          nivel: "aviso",
          codigo: "AGENTE_MENSAJE",
          mensaje: "Respuesta enviada",
          creadoEn: "2026-12-12T18:05:00.000Z",
        },
      ],
      ultimaNotaAgente: {
        eventoId: "ev-prev-1",
        resumen: "Sin novedades previas",
        creadoEn: "2026-12-12T18:00:00.000Z",
        referencias: [`estado:${cambioInicial.huellaEstadoActual}`],
      },
      consultadoEn: "2026-12-12T18:10:00.000Z",
    };
    const evaluacion = evaluarCambioRonda(tablero, alertasSoloMensaje);
    expect(evaluacion.cambioDetectado).toBe(false);
  });

  test("enviarTextoKapso detecta error 131047 fuera de ventana 24h sin exponer clave ni número", async () => {
    const fetchFalso = (async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 131047,
            message: "Re-engagement message outside 24-hour window",
          },
        }),
        { status: 400, headers: { "content-type": "application/json" } },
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
    expect(res.fueraDeVentana24h).toBe(true);
    expect(JSON.stringify(res)).not.toContain(KAPSO_KEY_PRUEBA);
    expect(JSON.stringify(res)).not.toContain(TELEFONO_FUNCIONARIO);
  });
});

describe("Parte 5: límites de tasa por conversación y pasos por turno según rol", () => {
  test("aplica tope de tasa por conversación y devuelve mensaje de rechazo acorde al rol", () => {
    const limitador = new LimitadorConversacionWa();
    const ahora = 1_700_000_000_000;
    const hashPub = hashObligatorio(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA);
    const hashFun = hashObligatorio(TELEFONO_FUNCIONARIO, CLAVE_HASH_PRUEBA);

    for (let i = 0; i < LIMITE_WA_PUBLICO_POR_VENTANA; i += 1) {
      expect(
        limitador.verificarYRegistrar(hashPub, "publico", ahora + i * 1000)
          .permitido,
      ).toBe(true);
    }
    const rechazadoPub = limitador.verificarYRegistrar(
      hashPub,
      "publico",
      ahora + 10_000,
    );
    expect(rechazadoPub.permitido).toBe(false);
    expect(
      mensajeRechazoLimiteTasa("publico", {
        CONTROL_VIVO_URL: "https://control-vivo.example",
      }),
    ).toContain("https://control-vivo.example/");

    for (let i = 0; i < LIMITE_WA_FUNCIONARIO_POR_VENTANA; i += 1) {
      expect(
        limitador.verificarYRegistrar(hashFun, "funcionario", ahora + i * 1000)
          .permitido,
      ).toBe(true);
    }
    const rechazadoFun = limitador.verificarYRegistrar(
      hashFun,
      "funcionario",
      ahora + 25_000,
    );
    expect(rechazadoFun.permitido).toBe(false);
    expect(
      mensajeRechazoLimiteTasa("funcionario", {
        CONTROL_VIVO_URL: "https://control-vivo.example",
      }),
    ).toContain("https://control-vivo.example/mesa/alertas");
  });

  test("la sesión pública tiene menos pasos máximos por turno que funcionario e interno", () => {
    expect(MAX_PASOS_TURNO_WA_PUBLICO).toBeLessThan(
      MAX_PASOS_TURNO_WA_FUNCIONARIO,
    );
    expect(MAX_PASOS_TURNO_WA_FUNCIONARIO).toBeLessThan(
      MAX_PASOS_TURNO_INTERACTIVO,
    );

    const pasoPublicoOk = evaluarLimitePasos({
      pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO - 1,
      esProgramada: false,
      alcance: "whatsapp_publico",
    });
    expect(pasoPublicoOk.excedido).toBe(false);

    const pasoPublicoExcedido = evaluarLimitePasos({
      pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO,
      esProgramada: false,
      alcance: "whatsapp_publico",
    });
    expect(pasoPublicoExcedido.excedido).toBe(true);

    const pasoFuncionarioMismoNumero = evaluarLimitePasos({
      pasosActuales: MAX_PASOS_TURNO_WA_PUBLICO,
      esProgramada: false,
      alcance: "whatsapp_funcionario",
    });
    expect(pasoFuncionarioMismoNumero.excedido).toBe(false);
  });
});

const TIENE_EVE_INSTALADO = existsSync(
  resolve(import.meta.dir, "../node_modules/eve/package.json"),
);

describe.if(TIENE_EVE_INSTALADO)(
  "integración real eve: defineDynamic y ruta POST /eve/v1/whatsapp/webhook",
  () => {
    test("las herramientas defineDynamic reales retornan null en sesión pública y ocultan confirmar_accion a funcionarios por WhatsApp", async () => {
      const leerTableroDyn = (await import("../agent/tools/leer_tablero"))
        .default;
      const confirmarDyn = (await import("../agent/tools/confirmar_accion"))
        .default;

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
      const ctxInterno = { session: { auth: { current: null } } };

      expect(resolverDinamico(leerTableroDyn, ctxPublico)).toBeNull();
      expect(resolverDinamico(leerTableroDyn, ctxFuncionario)).not.toBeNull();
      expect(resolverDinamico(confirmarDyn, ctxPublico)).toBeNull();
      expect(resolverDinamico(confirmarDyn, ctxFuncionario)).toBeNull();
      expect(resolverDinamico(confirmarDyn, ctxInterno)).not.toBeNull();
    });

    test("la ruta POST /eve/v1/whatsapp/webhook rechaza sin firma (401), ignora no-texto, acepta firmado con hash y descarta redelivery", async () => {
      const canal = (await import("../agent/channels/whatsapp"))
        .default as unknown as {
        routes: Array<{
          method: string;
          path: string;
          handler: (
            req: Request,
            ctx: {
              from: (address: string) => {
                send: (
                  msg: string,
                  opts: Record<string, unknown>,
                ) => Promise<{
                  deliveryId: string;
                  sessionId: string;
                  result: () => Promise<{ reply?: string }>;
                }>;
              };
              waitUntil: (p: Promise<unknown>) => void;
            },
          ) => Promise<Response>;
        }>;
      };

      expect(canal.routes).toHaveLength(1);
      const ruta = canal.routes[0];
      expect(ruta.method).toBe("POST");
      expect(ruta.path).toBe("/eve/v1/whatsapp/webhook");

      const prevSecret = process.env.KAPSO_WEBHOOK_SECRET;
      const prevHashKey = process.env.CONTROL_VIVO_WA_HASH_KEY;
      const prevFunc = process.env.CONTROL_VIVO_WA_FUNCIONARIOS;
      process.env.KAPSO_WEBHOOK_SECRET = SECRETO_PRUEBA;
      process.env.CONTROL_VIVO_WA_HASH_KEY = CLAVE_HASH_PRUEBA;
      process.env.CONTROL_VIVO_WA_FUNCIONARIOS = "";

      const envios: Array<{
        address: string;
        msg: string;
        opts: Record<string, unknown>;
      }> = [];
      const pendientes: Promise<unknown>[] = [];
      const ctxFalso = {
        from: (address: string) => ({
          send: async (msg: string, opts: Record<string, unknown>) => {
            envios.push({ address, msg, opts });
            return {
              deliveryId: "del-1",
              sessionId: "ses-1",
              result: async () => ({ reply: undefined }),
            };
          },
        }),
        waitUntil: (p: Promise<unknown>) => {
          pendientes.push(p);
        },
      };

      try {
        // 1. Sin firma -> 401
        const bodyTexto = JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.route.1",
            from: TELEFONO_CIUDADANO,
            body: "¿Cómo va el gasto?",
          }),
        );
        const respSinFirma = await ruta.handler(
          new Request("http://localhost/eve/v1/whatsapp/webhook", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: bodyTexto,
          }),
          ctxFalso,
        );
        expect(respSinFirma.status).toBe(401);
        expect(envios).toHaveLength(0);

        // 2. Firmado pero tipo imagen -> 200 ignorado
        const bodyImagen = JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.route.img",
            from: TELEFONO_CIUDADANO,
            body: "foto",
            type: "image",
          }),
        );
        const respImagen = await ruta.handler(
          new Request("http://localhost/eve/v1/whatsapp/webhook", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-webhook-event": "whatsapp.message.received",
              "x-webhook-signature": firmar(bodyImagen),
            },
            body: bodyImagen,
          }),
          ctxFalso,
        );
        expect(respImagen.status).toBe(200);
        expect(envios).toHaveLength(0);

        // 3. Firmado válido -> 202, dirección es hash (jamás el número)
        const respValida = await ruta.handler(
          new Request("http://localhost/eve/v1/whatsapp/webhook", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-webhook-event": "whatsapp.message.received",
              "x-webhook-signature": firmar(bodyTexto),
            },
            body: bodyTexto,
          }),
          ctxFalso,
        );
        expect(respValida.status).toBe(202);
        expect(envios).toHaveLength(1);
        expect(envios[0].address).toBe(
          hashDestinatario(TELEFONO_CIUDADANO, CLAVE_HASH_PRUEBA),
        );
        expect(JSON.stringify(envios[0])).not.toContain(TELEFONO_CIUDADANO);

        // 4. Redelivery del mismo wamid -> 200 duplicado, no dispara un segundo send
        const respDup = await ruta.handler(
          new Request("http://localhost/eve/v1/whatsapp/webhook", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-webhook-event": "whatsapp.message.received",
              "x-webhook-signature": firmar(bodyTexto),
            },
            body: bodyTexto,
          }),
          ctxFalso,
        );
        expect(respDup.status).toBe(200);
        const jsonDup = (await respDup.json()) as { duplicados: number };
        expect(jsonDup.duplicados).toBe(1);
        expect(envios).toHaveLength(1);

        await Promise.allSettled(pendientes);
      } finally {
        process.env.KAPSO_WEBHOOK_SECRET = prevSecret;
        process.env.CONTROL_VIVO_WA_HASH_KEY = prevHashKey;
        process.env.CONTROL_VIVO_WA_FUNCIONARIOS = prevFunc;
      }
    });
  },
);
