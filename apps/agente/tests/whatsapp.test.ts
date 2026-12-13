import { describe, expect, test } from "bun:test";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { leerAtlasPublico } from "../agent/lib/atlas-publico";
import {
  construirEnlaceDesdePar,
  enlaceMesa,
  extraerClavesDeLecturaPublica,
  formatearRespuestaWhatsApp,
  neutralizarEnlacesEnProsa,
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
  resolverTurnoIdEnSesion,
} from "../agent/lib/permisos-sesion";
import {
  abrirTurno,
  cantidadTurnosActivos,
  cerrarTurno,
  obtenerTurno,
} from "../agent/lib/registro-enlaces-turno";
import {
  calcularHuellaRubrosCongelados,
  evaluarCambioRonda,
} from "../agent/lib/simulacion";
import {
  admitirMensajeWhatsApp,
  cerrarMensajeWhatsApp,
  enviarTextoKapso,
  esMensajeAntiguo,
  extraerMensajesEntrantesKapso,
  hashDestinatario,
  mensajeRechazoLimiteTasa,
  parsearFuncionarios,
  resolverRolWhatsApp,
  VENTANA_ANTIGUEDAD_MENSAJE_MS,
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
      timestamp: params.timestamp ?? String(Math.floor(Date.now() / 1000) - 30),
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

describe("Parte 1: firma HMAC sobre bytes crudos, extracción Kapso v2, antigüedad 24h y hash", () => {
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

  test("extrae mensajes entrantes de texto y detecta mensajes más antiguos que la ventana de 24h (ej. 2020)", () => {
    const ahoraMs = Date.UTC(2026, 11, 13, 12, 0, 0);
    const tsReciente = String(Math.floor((ahoraMs - 60_000) / 1000));
    const ts2020 = String(Math.floor(Date.UTC(2020, 0, 15, 0, 0, 0) / 1000));

    const reciente = extraerMensajesEntrantesKapso(
      sobreKapsoTexto({
        id: "wamid.ind.1",
        from: TELEFONO_CIUDADANO,
        body: "¿Cuánto se ha contratado en Pereira?",
        timestamp: tsReciente,
      }),
      "whatsapp.message.received",
      ahoraMs,
    );
    expect(reciente).toHaveLength(1);
    expect(esMensajeAntiguo(reciente[0].marcaProveedorMs, ahoraMs)).toBe(false);

    const antiguo = extraerMensajesEntrantesKapso(
      sobreKapsoTexto({
        id: "wamid.old.2020",
        from: TELEFONO_CIUDADANO,
        body: "Mensaje viejo de 2020",
        timestamp: ts2020,
      }),
      "whatsapp.message.received",
      ahoraMs,
    );
    expect(antiguo).toHaveLength(1);
    expect(esMensajeAntiguo(antiguo[0].marcaProveedorMs, ahoraMs)).toBe(true);
    expect(
      esMensajeAntiguo(ahoraMs - VENTANA_ANTIGUEDAD_MENSAJE_MS - 1, ahoraMs),
    ).toBe(true);
    expect(
      esMensajeAntiguo(ahoraMs - VENTANA_ANTIGUEDAD_MENSAJE_MS + 1000, ahoraMs),
    ).toBe(false);

    expect(
      extraerMensajesEntrantesKapso(
        sobreKapsoTexto({
          id: "wamid.deliv",
          from: TELEFONO_CIUDADANO,
          body: "x",
        }),
        "whatsapp.message.delivered",
      ),
    ).toEqual([]);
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

describe("Class A: enlaces construidos exclusivamente por membresía de (kind, key) desde lecturas del servidor", () => {
  test("claves reales con dígitos en su hash (salud-f1152716, agua-y-saneamiento-12ab34cd) se resuelven por membresía y claves no miembros se descartan", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };
    const claveAgua = ["agua-y-saneamiento", "12ab34cd"].join("-");
    const claveSalud = ["salud", "f1152716"].join("-");
    const claveAloj = ["alojamiento-temporal", "99aa00bb"].join("-");
    const claveEduc = ["educacion", "00ff11ee"].join("-");
    const claveActor = ["act", "donante", "77"].join("-");
    const respuestaLecturaPublica = {
      opciones: {
        rubros: [
          {
            clave: claveAgua,
            nombre: "Agua y saneamiento",
            frente: "vital",
          },
          { clave: claveSalud, nombre: "Salud", frente: "vital" },
        ],
        aportantes: [{ id: claveActor }],
        estados: ["pagada", "contratada"],
      },
      porRubro: [{ clave: claveAloj }],
      compras: [{ rubroClave: claveEduc }],
    };

    const claves = extraerClavesDeLecturaPublica(respuestaLecturaPublica);
    const conjunto = {
      ...claves,
      vistasSugeridas: [
        { kind: "inicio_rubro" as const, key: claveAgua },
        { kind: "inicio_rubro" as const, key: claveSalud },
        { kind: "constancia" as const, key: claveActor },
        { kind: "seguimiento" as const, key: claveActor },
      ],
    };

    // Clave real con dígitos en su hash tomada de la lectura → enlace filtrado exacto
    expect(
      construirEnlaceDesdePar(
        { kind: "inicio_rubro", key: claveAgua },
        conjunto,
        "publico",
        env,
      ),
    ).toEqual({
      url: `https://control-vivo.example/?${PARAMETROS_VISTA_INICIO.rubro}=${claveAgua}`,
      par: { kind: "inicio_rubro", key: claveAgua },
    });

    expect(
      construirEnlaceDesdePar(
        { kind: "inicio_rubro", key: claveSalud },
        conjunto,
        "publico",
        env,
      )?.url,
    ).toBe(`https://control-vivo.example/?rubro=${claveSalud}`);

    expect(
      construirEnlaceDesdePar(
        { kind: "inicio_rubro", key: claveAloj },
        conjunto,
        "publico",
        env,
      )?.url,
    ).toBe(`https://control-vivo.example/?rubro=${claveAloj}`);

    expect(
      construirEnlaceDesdePar(
        { kind: "inicio_rubro", key: claveEduc },
        conjunto,
        "publico",
        env,
      )?.url,
    ).toBe(`https://control-vivo.example/?rubro=${claveEduc}`);

    // Clave inventada que NO pertenece al conjunto devuelto por el servidor → null (descartada)
    const claveInventada = ["clave", "inventada", "modelo"].join("-");
    expect(
      construirEnlaceDesdePar(
        { kind: "inicio_rubro", key: claveInventada },
        conjunto,
        "publico",
        env,
      ),
    ).toBeNull();
    expect(
      construirEnlaceDesdePar(
        { kind: "constancia", key: ["actor", "no", "devuelto"].join("-") },
        conjunto,
        "publico",
        env,
      ),
    ).toBeNull();
    expect(
      construirEnlaceDesdePar(
        { kind: "mesa_alertas", key: null },
        conjunto,
        "publico",
        env,
      ),
    ).toBeNull();

    // Selección por índice entero sobre la lista ofrecida por código
    const seleccionada = formatearRespuestaWhatsApp(
      "Agua y saneamiento tiene 12 contratos.",
      "publico",
      {
        conjunto,
        indicesElegidos: [0, 2],
        env,
      },
    );
    expect(seleccionada.enlaces).toEqual([
      `https://control-vivo.example/?rubro=${claveAgua}`,
      `https://control-vivo.example/constancia/${claveActor}`,
    ]);
    expect(seleccionada.paresAuditables).toEqual([
      { kind: "inicio_rubro", key: claveAgua },
      { kind: "constancia", key: claveActor },
    ]);
    expect(seleccionada.hashRespuesta).toBe(
      createHash("sha256").update(seleccionada.texto, "utf8").digest("hex"),
    );

    // Marcador en URL del modelo NUNCA entra a la URL ni a paresAuditables
    const marcador = `MARCADOR_MODELO_${randomBytes(4).toString("hex")}`;
    const respuestaConUrlModelo = `Ver https://control-vivo.example/?aportante=${marcador}&rubro=${marcador}&estado=${marcador} y https://control-vivo.example/constancia/${marcador}`;
    const formateada = formatearRespuestaWhatsApp(
      respuestaConUrlModelo,
      "publico",
      { env },
    );
    expect(formateada.texto).not.toContain(marcador);
    expect(JSON.stringify(formateada.enlaces)).not.toContain(marcador);
    expect(JSON.stringify(formateada.paresAuditables)).not.toContain(marcador);
    expect(formateada.paresAuditables).toEqual([{ kind: "atlas", key: null }]);
  });

  test("M2: un objeto TurnoAgente aislado por turnoId evita contaminación entre turnos concurrentes del mismo remitente", () => {
    const hashMismoRemitente = hashObligatorio(
      TELEFONO_CIUDADANO,
      CLAVE_HASH_PRUEBA,
    );
    const turnoIdA = `turno-a-${randomBytes(4).toString("hex")}`;
    const turnoIdB = `turno-b-${randomBytes(4).toString("hex")}`;
    const claveSalud = ["salud", "f1152716"].join("-");
    const claveEduc = ["educacion", "00ff11ee"].join("-");

    const authA = construirAuthWhatsApp({
      destinatarioHash: hashMismoRemitente,
      alcance: "publico",
      rol: "publico",
      turnoId: turnoIdA,
    });
    const authB = construirAuthWhatsApp({
      destinatarioHash: hashMismoRemitente,
      alcance: "publico",
      rol: "publico",
      turnoId: turnoIdB,
    });

    expect(resolverTurnoIdEnSesion(authA)).toBe(turnoIdA);
    expect(resolverTurnoIdEnSesion(authB)).toBe(turnoIdB);

    const objA = abrirTurno(turnoIdA);
    const objB = abrirTurno(turnoIdB);
    expect(objA).not.toBe(objB);
    expect(() => abrirTurno(turnoIdA)).toThrow();

    obtenerTurno(resolverTurnoIdEnSesion(authA))?.registrarLecturaPublica(
      { opciones: { rubros: [{ clave: claveSalud }] } },
      { kind: "atlas_flujo", key: null },
    );
    obtenerTurno(resolverTurnoIdEnSesion(authB))?.registrarLecturaPublica(
      { opciones: { rubros: [{ clave: claveEduc }] } },
      { kind: "atlas_territorio", key: null },
    );

    const snapA = cerrarTurno(turnoIdA);
    const snapB = cerrarTurno(turnoIdB);

    expect(snapA.rubros.has(claveSalud)).toBe(true);
    expect(snapA.rubros.has(claveEduc)).toBe(false);
    expect(snapA.vistasSugeridas).toEqual([{ kind: "atlas_flujo", key: null }]);

    expect(snapB.rubros.has(claveEduc)).toBe(true);
    expect(snapB.rubros.has(claveSalud)).toBe(false);
    expect(snapB.vistasSugeridas).toEqual([
      { kind: "atlas_territorio", key: null },
    ]);
    expect(cantidadTurnosActivos()).toBe(0);
  });
});

describe("Class B: neutralización de enlaces en prosa (tabla generada ortografía × posición)", () => {
  test("tabla generada: 9 ortografías × 3 posiciones = 27 casos sin ningún token enlazable en el cuerpo", () => {
    const env = { CONTROL_VIVO_URL: "https://control-vivo.example" };
    const ortografias: Array<{
      nombre: string;
      token: string;
      fragmentosProhibidos: string[];
    }> = [
      {
        nombre: "scheme_https",
        token: "https://atacante.example/phish?k=1",
        fragmentosProhibidos: ["https://", "atacante.example", "phish"],
      },
      {
        nombre: "bare_domain",
        token: "bare.example",
        fragmentosProhibidos: ["bare.example"],
      },
      {
        nombre: "www",
        token: "www.atacante.example/panel",
        fragmentosProhibidos: ["www.", "atacante.example"],
      },
      {
        nombre: "markdown_url",
        token: "[ver informe](https://atacante.example/doc)",
        fragmentosProhibidos: ["[ver informe]", "https://", "atacante.example"],
      },
      {
        nombre: "markdown_bare_label",
        token: "[bare.example](https://atacante.example/doc)",
        fragmentosProhibidos: ["bare.example", "atacante.example", "]("],
      },
      {
        nombre: "credentials",
        token: "https://usuario:clave@atacante.example/secreto",
        fragmentosProhibidos: ["usuario:clave", "atacante.example", "https://"],
      },
      {
        nombre: "upper_case_scheme",
        token: "HTTPS://ATACANTE.EXAMPLE/RUTA",
        fragmentosProhibidos: ["HTTPS://", "ATACANTE.EXAMPLE"],
      },
      {
        nombre: "upper_case_bare",
        token: "BARE.EXAMPLE/RUTA",
        fragmentosProhibidos: ["BARE.EXAMPLE"],
      },
      {
        nombre: "trailing_punctuation",
        token: "bare.example.,",
        fragmentosProhibidos: ["bare.example"],
      },
    ];

    const posiciones = ["start", "middle", "end"] as const;
    const tabla = ortografias.flatMap((o) =>
      posiciones.map((pos) => ({ ...o, pos })),
    );

    console.info(
      `[Class B generated table] ${ortografias.length} spellings x ${posiciones.length} positions = ${tabla.length} cases`,
    );
    expect(tabla).toHaveLength(27);

    for (const caso of tabla) {
      const prosa =
        caso.pos === "start"
          ? `${caso.token} Pereira registra 203 contratos`
          : caso.pos === "middle"
            ? `Pereira ${caso.token} registra 203 contratos`
            : `Pereira registra 203 contratos ${caso.token}`;

      const cuerpoSolo = neutralizarEnlacesEnProsa(prosa);
      for (const prohibido of caso.fragmentosProhibidos) {
        expect(cuerpoSolo).not.toContain(prohibido);
      }

      const salida = formatearRespuestaWhatsApp(prosa, "publico", { env });
      const lineas = salida.texto.split("\n");
      const cuerpoSinPie = lineas.slice(0, -1).join("\n");
      for (const prohibido of caso.fragmentosProhibidos) {
        expect(cuerpoSinPie).not.toContain(prohibido);
      }
      // El enlace garantizado construido por código sigue intacto al pie
      expect(lineas[lineas.length - 1]).toBe(
        "Consulta pública: https://control-vivo.example/atlas",
      );
      expect(salida.paresAuditables).toEqual([{ kind: "atlas", key: null }]);
    }

    // Verifica que cifras colombianas y abreviaturas legales no se dañan
    expect(
      neutralizarEnlacesEnProsa(
        "Se pagaron 12.500.000 COP a Hidraulica S.A.S. en Pereira.",
      ),
    ).toBe("Se pagaron 12.500.000 COP a Hidraulica S.A.S. en Pereira.");
  });
});

describe("Class D y control de acceso por rol: lector público falla cerrado y cero documentos", () => {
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

    expect(
      todasLasHerramientas.filter((h) =>
        herramientaPermitidaParaAlcance(h, "whatsapp_publico"),
      ),
    ).toEqual(["leer_atlas_publico"]);

    const permitidasFuncionario = todasLasHerramientas.filter((h) =>
      herramientaPermitidaParaAlcance(h, "whatsapp_funcionario"),
    );
    expect(permitidasFuncionario).not.toContain("confirmar_accion");
    expect(permitidasFuncionario).toContain("leer_tablero");
    expect(permitidasFuncionario).toContain("simular_accion");

    expect(
      resolverAlcanceSesion(
        construirAuthWhatsApp({
          destinatarioHash: hashPublico,
          alcance: "publico",
          rol: "publico",
        }),
      ),
    ).toBe("whatsapp_publico");
    expect(resolverAlcanceSesion(null)).toBe("interno");
  });

  test("Class D: leerAtlasPublico falla cerrado en proveedores y contratos para los 3 casos (jurídica, natural, sin declaración) y nunca devuelve NIT", async () => {
    let cabecerasEnviadas: HeadersInit | undefined;
    const fetchProveedores = (async (
      _url: string | URL | Request,
      init?: RequestInit,
    ) => {
      cabecerasEnviadas = init?.headers;
      return Response.json([
        {
          nit: "901829561",
          nombre: "DELTA CONSTRUCCIONES S.A.S",
          tipo: "juridica",
          contratos: 2,
          valorCop: "250000000",
        },
        {
          nit: "1012345678",
          nombre: "Juan Carlos Perez Persona Natural",
          tipo: "natural",
          contratos: 1,
          valorCop: "12000000",
        },
        {
          nit: "901000111",
          nombre: "Contratista Sin Marca Declarada",
          contratos: 1,
          valorCop: "5000000",
        },
        {
          nit: "1012999001",
          nombre: "Contradiccion Natural Con True",
          tipo: "natural",
          esPersonaJuridica: true,
          contratos: 1,
          valorCop: "3000000",
        },
        {
          nit: "901999002",
          nombre: "Contradiccion Juridica Con False",
          tipo: "juridica",
          esPersonaJuridica: false,
          contratos: 1,
          valorCop: "4000000",
        },
      ]);
    }) as typeof fetch;

    const resProv = await leerAtlasPublico(
      { seccion: "proveedores" },
      {
        env: { CONTROL_VIVO_URL: "https://control-vivo.example" },
        fetchImpl: fetchProveedores,
      },
    );

    expect(resProv.ok).toBe(true);
    expect(new Headers(cabecerasEnviadas).get("authorization")).toBeNull();
    const serializadoProv = JSON.stringify(resProv.datos);
    expect(serializadoProv).toContain("DELTA CONSTRUCCIONES S.A.S");
    expect(serializadoProv).toContain("Personas naturales");
    expect(serializadoProv).not.toContain("Juan Carlos Perez");
    expect(serializadoProv).not.toContain("Contratista Sin Marca Declarada");
    expect(serializadoProv).not.toContain("Contradiccion Natural Con True");
    expect(serializadoProv).not.toContain("Contradiccion Juridica Con False");
    // Ningún número de documento (NIT o cédula) sale jamás
    expect(serializadoProv).not.toContain("901829561");
    expect(serializadoProv).not.toContain("1012345678");
    expect(serializadoProv).not.toContain("901000111");
    expect(serializadoProv).not.toContain("1012999001");
    expect(serializadoProv).not.toContain("901999002");

    const fetchContratos = (async () =>
      Response.json([
        {
          id: "c-1",
          valorCop: "250000000",
          proveedor: {
            id: "901829561",
            nombre: "DELTA CONSTRUCCIONES S.A.S",
            tipo: "juridica",
          },
        },
        {
          id: "c-2",
          valorCop: "12000000",
          proveedor: {
            id: "1012345678",
            nombre: "Maria Natural Ficticia",
            tipo: "natural",
          },
        },
        {
          id: "c-3",
          valorCop: "5000000",
          proveedor: {
            id: "901000111",
            nombre: "Sin Declaracion Contrato",
          },
        },
      ])) as typeof fetch;

    const resContratos = await leerAtlasPublico(
      { seccion: "contratos" },
      {
        env: { CONTROL_VIVO_URL: "https://control-vivo.example" },
        fetchImpl: fetchContratos,
      },
    );
    const serializadoCont = JSON.stringify(resContratos.datos);
    expect(serializadoCont).toContain("DELTA CONSTRUCCIONES S.A.S");
    expect(serializadoCont).not.toContain("Maria Natural Ficticia");
    expect(serializadoCont).not.toContain("Sin Declaracion Contrato");
    expect(serializadoCont).not.toContain("901829561");
    expect(serializadoCont).not.toContain("1012345678");
    expect(serializadoCont).not.toContain("901000111");
  });
});

describe("Cliente de kernel, exclusión de AGENTE_MENSAJE y límites de pasos", () => {
  test("admitirMensajeWhatsApp y cerrarMensajeWhatsApp no envían resumen ni URLs crudas y propagan fallos del kernel", async () => {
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
        datos: {
          duplicado: false,
          reclamable: true,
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
      marcaProveedorMs: Date.now(),
      http,
    });
    expect(adm.ok).toBe(true);
    expect(adm.reclamable).toBe(true);

    const cierre = await cerrarMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashPub,
      idProveedor: "wamid.cli.1",
      estadoEntrega: "respondido",
      intencion: "consulta_publica",
      longitudTexto: 88,
      hashRespuesta: createHash("sha256").update("ok").digest("hex"),
      enlaces: [{ kind: "atlas", key: null }],
      idSalidaProveedor: "wamid.out.cli.1",
      http,
    });
    expect(cierre.ok).toBe(true);

    for (const p of payloadsEnviados) {
      const inner = p.payload as Record<string, unknown>;
      expect("resumen" in inner).toBe(false);
    }

    const admError = await admitirMensajeWhatsApp({
      rol: "publico",
      destinatarioHash: hashPub,
      idProveedor: "wamid.cli.err",
      intencion: "consulta_publica",
      longitudTexto: 12,
      marcaProveedorMs: Date.now(),
      http: {
        env: http.env,
        fetchImpl: (async () =>
          Response.json({ ok: false }, { status: 500 })) as typeof fetch,
      },
    });
    expect(admError.ok).toBe(false);
    expect(admError.status).toBe(500);
  });

  test("AGENTE_MENSAJE queda excluido de la detección de cambios en rondas y límites diferencian roles", () => {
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

    expect(evaluarCambioRonda(tablero, alertas).cambioDetectado).toBe(false);

    expect(
      mensajeRechazoLimiteTasa("publico", {
        CONTROL_VIVO_URL: "https://control-vivo.example",
      }).paresAuditables,
    ).toEqual([{ kind: "inicio", key: null }]);

    expect(
      enlaceMesa("alertas", {
        CONTROL_VIVO_URL: "https://control-vivo.example",
      }),
    ).toBe("https://control-vivo.example/mesa/alertas");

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
        pasosActuales: MAX_PASOS_TURNO_INTERACTIVO - 1,
        esProgramada: false,
        alcance: "interno",
      }).excedido,
    ).toBe(false);
  });

  test("enviarTextoKapso nunca filtra la clave API ni el teléfono en errores", async () => {
    const res = await enviarTextoKapso({
      destinoCrudo: TELEFONO_FUNCIONARIO,
      texto: "Hola",
      env: {
        KAPSO_API_KEY: KAPSO_KEY_PRUEBA,
        KAPSO_PHONE_NUMBER_ID: PHONE_NUMBER_ID_FICTICIO,
      },
      fetchImpl: (async () =>
        Response.json(
          { error: { code: 131047, message: "Re-engagement message" } },
          { status: 400 },
        )) as typeof fetch,
    });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).not.toContain(KAPSO_KEY_PRUEBA);
    expect(JSON.stringify(res)).not.toContain(TELEFONO_FUNCIONARIO);
  });
});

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

    expect(resolverDinamico(atlasTool, ctxPublico)).not.toBeNull();
    expect(resolverDinamico(tableroTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(alertasTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(simularTool, ctxPublico)).toBeNull();
    expect(resolverDinamico(confirmarTool, ctxPublico)).toBeNull();

    expect(resolverDinamico(atlasTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(tableroTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(alertasTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(simularTool, ctxFuncionario)).not.toBeNull();
    expect(resolverDinamico(confirmarTool, ctxFuncionario)).toBeNull();

    expect(resolverDinamico(confirmarTool, ctxInterno)).not.toBeNull();
  });

  test("la ruta POST /eve/v1/whatsapp/webhook cubre 401/503, caída tras admisión con reclamo único, mensaje 2020 sin respuesta, y cero marcadores en auditoría", async () => {
    if (!exigirEveEnIntegracion()) {
      return;
    }

    const { default: canalWa } = await import("../agent/channels/whatsapp");
    const ruta = canalWa.routes[0];
    expect(ruta.method).toBe("POST");
    expect(ruta.path).toBe("/eve/v1/whatsapp/webhook");

    const envPrevio = guardarEntorno();
    const fetchPrevio = globalThis.fetch;

    process.env.KAPSO_WEBHOOK_SECRET = SECRETO_PRUEBA;
    process.env.KAPSO_API_KEY = KAPSO_KEY_PRUEBA;
    process.env.KAPSO_PHONE_NUMBER_ID = PHONE_NUMBER_ID_FICTICIO;
    process.env.KAPSO_API_BASE_URL = "https://kapso.test";
    process.env.CONTROL_VIVO_URL = "https://control-vivo.test";
    process.env.CONTROL_VIVO_AGENTE_TOKEN = TOKEN_AGENTE_PRUEBA;
    process.env.CONTROL_VIVO_WA_HASH_KEY = CLAVE_HASH_PRUEBA;
    process.env.CONTROL_VIVO_WA_FUNCIONARIOS = "";

    // Máquina de estados en memoria simulando la tabla `agente_mensajes` con CAS real + M4 `enviando`
    let simularFalloAdmision = false;
    let simularRechazoEnviando = false;
    const filasDb = new Map<
      string,
      { estado: string; tokenReclamo: string | null; expiraMs: number }
    >();
    const accionesKernel: Array<Record<string, unknown>> = [];
    const enviosKapso: Array<{ to: string; body: string }> = [];
    const trazaOrden: string[] = [];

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
        const estadoSolicitado = String(payload.estadoEntrega);
        trazaOrden.push(`kernel:${estadoSolicitado}:${idProv}`);

        if (estadoSolicitado === "recibido") {
          if (simularFalloAdmision) {
            return Response.json(
              { ok: false, error: { codigo: "DB_DOWN", mensaje: "caída" } },
              { status: 500 },
            );
          }
          const existente = filasDb.get(idProv);
          if (existente) {
            const esTerminal =
              existente.estado === "respondido" ||
              existente.estado === "fallido" ||
              existente.estado === "rechazado_limite";
            const vivo =
              (existente.estado === "en_proceso" ||
                existente.estado === "enviando") &&
              existente.expiraMs > Date.now();
            if (esTerminal || vivo) {
              return Response.json({
                ok: true,
                datos: {
                  duplicado: true,
                  reclamable: false,
                  permitidoPorCuota: false,
                  debeEnviarAvisoLimite: false,
                  estadoEntrega: existente.estado,
                },
              });
            }
            return Response.json({
              ok: true,
              datos: {
                duplicado: false,
                reclamable: true,
                permitidoPorCuota: true,
                debeEnviarAvisoLimite: false,
                estadoEntrega: existente.estado,
              },
            });
          }
          if (payload.intencion === "mensaje_antiguo") {
            filasDb.set(idProv, {
              estado: "fallido",
              tokenReclamo: null,
              expiraMs: 0,
            });
            return Response.json({
              ok: true,
              datos: {
                duplicado: false,
                reclamable: false,
                permitidoPorCuota: false,
                debeEnviarAvisoLimite: false,
                estadoEntrega: "fallido",
              },
            });
          }
          filasDb.set(idProv, {
            estado: "recibido",
            tokenReclamo: null,
            expiraMs: 0,
          });
          return Response.json({
            ok: true,
            datos: {
              duplicado: false,
              reclamable: true,
              permitidoPorCuota: true,
              debeEnviarAvisoLimite: false,
              estadoEntrega: "recibido",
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

        if (estadoSolicitado === "en_proceso") {
          const reclamable =
            fila.estado === "recibido" ||
            (fila.estado === "en_proceso" && fila.expiraMs <= Date.now());
          if (!reclamable) {
            return Response.json(
              { ok: false, decision: "bloqueado" },
              { status: 422 },
            );
          }
          fila.estado = "en_proceso";
          fila.tokenReclamo = String(payload.tokenReclamo);
          fila.expiraMs = Date.now() + 60_000;
          return Response.json({
            ok: true,
            datos: { reclamado: true, estadoEntrega: "en_proceso" },
          });
        }

        if (estadoSolicitado === "enviando") {
          if (simularRechazoEnviando || fila.estado !== "en_proceso") {
            return Response.json(
              { ok: false, decision: "bloqueado" },
              { status: 422 },
            );
          }
          fila.estado = "enviando";
          fila.expiraMs = Date.now() + 60_000;
          return Response.json({
            ok: true,
            datos: {
              intencionEnvioRegistrada: true,
              estadoEntrega: "enviando",
            },
          });
        }

        if (estadoSolicitado === "respondido" && fila.estado !== "enviando") {
          return Response.json(
            { ok: false, decision: "bloqueado" },
            { status: 422 },
          );
        }
        fila.estado = estadoSolicitado;
        fila.expiraMs = 0;
        return Response.json({
          ok: true,
          datos: { estadoEntrega: estadoSolicitado },
        });
      }
      if (u.startsWith("https://kapso.test/")) {
        const text = body.text as { body: string };
        trazaOrden.push(`kapso:send:${enviosKapso.length + 1}`);
        enviosKapso.push({ to: String(body.to), body: text.body });
        return Response.json({
          messages: [{ id: `wamid.kapso.out.${enviosKapso.length}` }],
        });
      }
      throw new Error(`Fetch inesperado en prueba de ruta: ${u}`);
    }) as typeof fetch;

    const marcador = `MARCADOR_RUTA_${randomBytes(4).toString("hex")}`;
    const enviosEve: Array<{ address: string; text: string }> = [];
    const pendientes: Promise<unknown>[] = [];

    const ctx = {
      from(address: string) {
        return {
          async send(text: string) {
            enviosEve.push({ address, text });
            return {
              deliveryId: `del-${enviosEve.length}`,
              async result() {
                return {
                  reply: `Pereira tiene 203 contratos. Ver bare.example y https://control-vivo.test/?aportante=${marcador}&rubro=${marcador}`,
                };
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
      // 1. Mensaje firmado fechado en 2020 → se registra pero NO se responde
      const cuerpo2020 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.2020",
            from: TELEFONO_CIUDADANO,
            body: "Consulta vieja de 2020",
            timestamp: "1577836800",
          }),
        ),
      );
      const resp2020 = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpo2020),
          },
          body: cuerpo2020,
        }),
        ctx as never,
      );
      expect(resp2020.status).toBe(200);
      expect((await resp2020.json()).antiguos).toBe(1);
      expect(enviosEve).toHaveLength(0);
      expect(enviosKapso).toHaveLength(0);

      // 2. Fallo de admisión → 503; reintento → 202 y responde con cero marcadores en salida ni auditoría
      const cuerpo1 = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.1",
            from: TELEFONO_CIUDADANO,
            body: `Soy Ana Gómez ${marcador}`,
          }),
        ),
      );
      simularFalloAdmision = true;
      const errAdm = await ruta.handler(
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
      expect(errAdm.status).toBe(503);
      expect(enviosEve).toHaveLength(0);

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

      expect(enviosKapso).toHaveLength(1);
      // M4: intención `enviando` se graba ESTRICTAMENTE ANTES de invocar Kapso
      const idxEnviando = trazaOrden.indexOf("kernel:enviando:wamid.ruta.1");
      const idxKapso = trazaOrden.indexOf("kapso:send:1");
      const idxRespondido = trazaOrden.indexOf(
        "kernel:respondido:wamid.ruta.1",
      );
      expect(idxEnviando).toBeGreaterThan(-1);
      expect(idxKapso).toBeGreaterThan(idxEnviando);
      expect(idxRespondido).toBeGreaterThan(idxKapso);

      // M4: si el CAS de `enviando` se rechaza, Kapso NUNCA se invoca
      simularRechazoEnviando = true;
      const cuerpoBloqueoEnv = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.bloqueo-env",
            from: TELEFONO_CIUDADANO,
            body: "Consulta cuyo enviando falla",
          }),
        ),
      );
      const respBloqueoEnv = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpoBloqueoEnv),
          },
          body: cuerpoBloqueoEnv,
        }),
        ctx as never,
      );
      expect(respBloqueoEnv.status).toBe(202);
      await Promise.all(pendientes.splice(0));
      expect(enviosKapso).toHaveLength(1);
      expect(filasDb.get("wamid.ruta.bloqueo-env")?.estado).toBe("fallido");
      simularRechazoEnviando = false;
      expect(cantidadTurnosActivos()).toBe(0);
      expect(enviosKapso[0].body).not.toContain("bare.example");
      expect(enviosKapso[0].body).not.toContain(marcador);
      expect(enviosKapso[0].body).toContain("https://control-vivo.test/atlas");
      expect(JSON.stringify(accionesKernel)).not.toContain(marcador);
      expect(JSON.stringify(accionesKernel)).not.toContain("Ana Gómez");
      expect(JSON.stringify(accionesKernel)).not.toContain(TELEFONO_CIUDADANO);

      // 3. Caída tras admisión (`recibido` en BD) → reemplazo reclama y responde exactamente una vez
      filasDb.set("wamid.ruta.caida", {
        estado: "recibido",
        tokenReclamo: null,
        expiraMs: 0,
      });
      const cuerpoCaida = new TextEncoder().encode(
        JSON.stringify(
          sobreKapsoTexto({
            id: "wamid.ruta.caida",
            from: TELEFONO_CIUDADANO,
            body: "Reintento tras caída del worker",
          }),
        ),
      );
      const recuperado = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpoCaida),
          },
          body: cuerpoCaida,
        }),
        ctx as never,
      );
      expect(recuperado.status).toBe(202);
      await Promise.all(pendientes.splice(0));
      expect(enviosKapso).toHaveLength(2);
      expect(filasDb.get("wamid.ruta.caida")?.estado).toBe("respondido");

      // Redelivery posterior al estado terminal `respondido` → 200 duplicado, 0 respuestas extra
      const yaRespondido = await ruta.handler(
        new Request("http://localhost/eve/v1/whatsapp/webhook", {
          method: "POST",
          headers: {
            "x-webhook-event": "whatsapp.message.received",
            "x-webhook-signature": firmarBytes(cuerpoCaida),
          },
          body: cuerpoCaida,
        }),
        ctx as never,
      );
      expect(yaRespondido.status).toBe(200);
      expect((await yaRespondido.json()).duplicados).toBe(1);
      expect(enviosKapso).toHaveLength(2);
    } finally {
      globalThis.fetch = fetchPrevio;
      restaurarEntorno(envPrevio);
    }
  });
});
