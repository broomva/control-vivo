import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { aprovisionarCuentas } from "../../../packages/kernel/scripts/cuentas";
import { prepararBaseDePrueba } from "../../../packages/kernel/src/pruebas";
import { enviarCodigo } from "./acceso-proveedores";
import { crearAuth } from "./auth";
import { sesionDesdeCabeceras } from "./sesion";

const ORIGEN = "http://localhost:3000";
let base: Awaited<ReturnType<typeof prepararBaseDePrueba>>;
let pool: Pool;
let auth: ReturnType<typeof crearAuth>;
let workspaceId: string;
let claves: Map<string, string>;

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
  process.env.BETTER_AUTH_URL = ORIGEN;
  base = await prepararBaseDePrueba();
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    options: `-c search_path=${base.esquema},public`,
  });
  auth = crearAuth({ pool, limitarIntentos: false });
  const archivo = join(mkdtempSync(join(tmpdir(), "acceso-")), "claves.txt");
  const resultado = await aprovisionarCuentas({
    correos: {
      coordinador: "coordinacion@acceso.prueba.invalid",
      evaluador: "evaluacion@acceso.prueba.invalid",
    },
    archivoClaves: archivo,
  });
  workspaceId = resultado.workspaceId;
  claves = new Map(
    readFileSync(archivo, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => l.split("\t") as [string, string, string])
      .map(([, correo, clave]) => [correo, clave]),
  );
});

afterAll(async () => {
  await pool.end();
  await base.cerrar();
});

function ingresar(correo: string, clave: string, extra: object = {}) {
  return auth.handler(
    new Request(`${ORIGEN}/api/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGEN },
      body: JSON.stringify({ email: correo, password: clave, ...extra }),
    }),
  );
}

function cookieDe(respuesta: Response): string {
  return respuesta.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

const leer = (cabeceras: Headers) =>
  auth.api.getSession({ headers: cabeceras });

describe("ingreso con correo y contraseña", () => {
  const correo = "coordinacion@acceso.prueba.invalid";

  test("una contraseña equivocada falla y no abre sesión", async () => {
    const respuesta = await ingresar(correo, "no-es-la-clave-de-nadie");
    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.getSetCookie()).toHaveLength(0);
  });

  test("una cuenta que no existe falla igual", async () => {
    const respuesta = await ingresar("nadie@acceso.prueba.invalid", "x-y-z-1");
    expect(respuesta.status).toBe(401);
  });

  test("la contraseña correcta abre una sesión con el rol y el espacio de la base", async () => {
    const clave = claves.get(correo) as string;
    const respuesta = await ingresar(correo, clave);
    expect(respuesta.status).toBe(200);
    const cabeceras = new Headers({ cookie: cookieDe(respuesta) });
    const sesion = await sesionDesdeCabeceras(cabeceras, leer, {});
    expect(sesion?.usuario.rol).toBe("coordinador");
    expect(sesion?.workspaceId).toBe(workspaceId);
    expect(sesion?.procedencia).toBe("navegador");
  });

  test("el rol y el espacio no se leen de la petición", async () => {
    const correoEvaluador = "evaluacion@acceso.prueba.invalid";
    const clave = claves.get(correoEvaluador) as string;
    const respuesta = await ingresar(correoEvaluador, clave, {
      rol: "coordinador",
      workspaceId: "11111111-1111-4111-8111-111111111111",
    });
    expect(respuesta.status).toBe(200);
    const cabeceras = new Headers({
      cookie: cookieDe(respuesta),
      "x-demo-rol": "coordinador",
      "x-workspace-id": "11111111-1111-4111-8111-111111111111",
    });
    const sesion = await sesionDesdeCabeceras(cabeceras, leer, {});
    // El evaluador es de solo lectura: rol auditor de la ontología.
    expect(sesion?.usuario.rol).toBe("auditor");
    expect(sesion?.workspaceId).toBe(workspaceId);
  });

  test("el rol sale de la fila: si cambia en la base, cambia la sesión", async () => {
    const clave = claves.get(correo) as string;
    const respuesta = await ingresar(correo, clave);
    const cabeceras = new Headers({ cookie: cookieDe(respuesta) });
    await pool.query("update auth_user set rol = 'receptor' where email = $1", [
      correo,
    ]);
    const sesion = await sesionDesdeCabeceras(cabeceras, leer, {});
    expect(sesion?.usuario.rol).toBe("receptor");
    await pool.query(
      "update auth_user set rol = 'coordinador' where email = $1",
      [correo],
    );
  });

  test("el registro público está cerrado", async () => {
    const respuesta = await auth.handler(
      new Request(`${ORIGEN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN },
        body: JSON.stringify({
          email: "nueva@acceso.prueba.invalid",
          password: "una-clave-larga-123",
          name: "Cuenta nueva",
        }),
      }),
    );
    expect(respuesta.status).toBeGreaterThanOrEqual(400);
    const filas = await pool.query(
      "select 1 from auth_user where email = 'nueva@acceso.prueba.invalid'",
    );
    expect(filas.rowCount).toBe(0);
  });
});

describe("límite de intentos", () => {
  test("tras varios fallos seguidos desde la misma IP, el ingreso pide esperar", async () => {
    const limitada = crearAuth({ pool, limitarIntentos: true });
    const intentar = () =>
      limitada.handler(
        new Request(`${ORIGEN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: ORIGEN,
            "x-forwarded-for": "203.0.113.9",
          },
          body: JSON.stringify({
            email: "coordinacion@acceso.prueba.invalid",
            password: "no-es-la-clave-de-nadie",
          }),
        }),
      );
    const estados: number[] = [];
    for (let i = 0; i < 7; i++) estados.push((await intentar()).status);
    expect(estados.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(estados.at(-1)).toBe(429);
  });
});

test("verificar WhatsApp crea un ciudadano aunque la petición incluya rol y espacio", async () => {
  let code = "";
  const instancia = crearAuth({
    pool,
    limitarIntentos: false,
    enviarOTP: async (datos) => {
      code = datos.code;
    },
  });
  const phoneNumber = "+573001234567";
  const post = (ruta: string, body: object) =>
    instancia.handler(
      new Request(`${ORIGEN}/api/auth/phone-number/${ruta}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN },
        body: JSON.stringify(body),
      }),
    );
  expect((await post("send-otp", { phoneNumber })).status).toBe(200);
  expect(code).toMatch(/^\d{6}$/);
  const respuesta = await post("verify", {
    phoneNumber,
    code,
    rol: "coordinador",
    workspaceId: "otro",
  });
  expect(respuesta.status).toBe(200);
  const sesion = await instancia.api.getSession({
    headers: new Headers({ cookie: cookieDe(respuesta) }),
  });
  expect(sesion?.user.rol).toBe("ciudadano");
  expect(sesion?.user.workspaceId).toBe("sin-espacio-ciudadano");
});

test("dos envíos simultáneos al mismo teléfono reservan un solo minuto", async () => {
  let enviados = 0;
  const instancia = crearAuth({
    pool,
    limitarIntentos: false,
    enviarOTP: async () => {
      enviados++;
    },
  });
  const enviar = () =>
    instancia.handler(
      new Request(`${ORIGEN}/api/auth/phone-number/send-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN },
        body: JSON.stringify({ phoneNumber: "+573001234568" }),
      }),
    );
  const resultados = await Promise.all([enviar(), enviar()]);
  expect(resultados.map((r) => r.status).sort()).toEqual([200, 429]);
  expect(enviados).toBe(1);
  await pool.query(
    `update auth_verification set "expiresAt"=now() where id like 'wa-espera-%'`,
  );
  expect((await enviar()).status).toBe(200);
  expect(enviados).toBe(2);
});

test("un envío fallido libera la espera para reintentar de inmediato", async () => {
  let exitosos = 0;
  let fallar = true;
  const envKapso = { KAPSO_API_KEY: "test", KAPSO_PHONE_NUMBER_ID: "test" };
  const instancia = crearAuth({
    pool,
    limitarIntentos: false,
    enviarOTP: async (datos) => {
      if (fallar) {
        fallar = false;
        await enviarCodigo(
          datos,
          envKapso,
          Object.assign(async () => new Response(null, { status: 400 }), {
            preconnect: fetch.preconnect,
          }),
        );
        return;
      }
      await enviarCodigo(
        datos,
        envKapso,
        Object.assign(
          async () => {
            exitosos++;
            return new Response();
          },
          { preconnect: fetch.preconnect },
        ),
      );
    },
  });
  const enviar = () =>
    instancia.handler(
      new Request(`${ORIGEN}/api/auth/phone-number/send-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN },
        body: JSON.stringify({ phoneNumber: "+573001234569" }),
      }),
    );
  const primero = await enviar();
  expect(primero.status).toBe(502);
  expect((await primero.json()).code).toBe("ENVIO_WHATSAPP");
  const segundo = await enviar();
  expect(segundo.status).toBe(200);
  expect((await enviar()).status).toBe(429);
  expect(exitosos).toBe(1);
});

test("un fallo tardío no borra la espera renovada por un envío posterior", async () => {
  const telefono = "+573001234570";
  const idEspera = `wa-espera-${createHash("sha256").update(telefono).digest("hex")}`;
  const envKapso = { KAPSO_API_KEY: "test", KAPSO_PHONE_NUMBER_ID: "test" };
  let soltarA!: () => void;
  let inicioA!: () => void;
  const aEnCurso = new Promise<void>((resolve) => {
    inicioA = resolve;
  });
  let llamadas = 0;
  const instancia = crearAuth({
    pool,
    limitarIntentos: false,
    enviarOTP: async (datos) => {
      llamadas++;
      if (llamadas === 1) {
        inicioA();
        await new Promise<void>((resolve) => {
          soltarA = resolve;
        });
        await enviarCodigo(
          datos,
          envKapso,
          Object.assign(async () => new Response(null, { status: 503 }), {
            preconnect: fetch.preconnect,
          }),
        );
      }
    },
  });
  const enviar = () =>
    instancia.handler(
      new Request(`${ORIGEN}/api/auth/phone-number/send-otp`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGEN },
        body: JSON.stringify({ phoneNumber: telefono }),
      }),
    );

  const promesaA = enviar();
  await aEnCurso;

  await pool.query(
    `update auth_verification set "expiresAt" = now() - interval '1 second' where id = $1`,
    [idEspera],
  );
  expect((await enviar()).status).toBe(200);

  soltarA();
  expect((await promesaA).status).toBe(502);

  expect((await enviar()).status).toBe(429);
  expect(llamadas).toBe(2);
});

test("Google vincula únicamente el correo verificado y conserva el rol existente", async () => {
  const correo = "evaluacion@acceso.prueba.invalid";
  const usuario = (
    await pool.query("select id, rol from auth_user where email=$1", [correo])
  ).rows[0];
  const id = process.env.GOOGLE_CLIENT_ID;
  const secreto = process.env.GOOGLE_CLIENT_SECRET;
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid: "prueba",
    alg: "RS256",
    use: "sig",
  };
  const red = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (url: RequestInfo | URL) => {
        if (String(url) !== "https://www.googleapis.com/oauth2/v3/certs")
          throw new Error("URL inesperada");
        return Response.json({ keys: [jwk] });
      },
      { preconnect: fetch.preconnect },
    ),
  );
  try {
    process.env.GOOGLE_CLIENT_ID = "control-vivo-test";
    process.env.GOOGLE_CLIENT_SECRET = "prueba-local";
    const instancia = crearAuth({ pool, limitarIntentos: false });
    const ingresarGoogle = (verificado: boolean) => {
      const ahora = Math.floor(Date.now() / 1000);
      const codificar = (o: object) =>
        Buffer.from(JSON.stringify(o)).toString("base64url");
      const mensaje =
        codificar({ alg: "RS256", kid: jwk.kid }) +
        "." +
        codificar({
          iss: "https://accounts.google.com",
          aud: "control-vivo-test",
          sub: "google-prueba",
          email: correo,
          email_verified: verificado,
          name: "Evaluación",
          iat: ahora,
          exp: ahora + 300,
        });
      const token =
        mensaje +
        "." +
        sign("RSA-SHA256", Buffer.from(mensaje), privateKey).toString(
          "base64url",
        );
      return instancia.handler(
        new Request(`${ORIGEN}/api/auth/sign-in/social`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGEN },
          body: JSON.stringify({ provider: "google", idToken: { token } }),
        }),
      );
    };
    const vinculos = () =>
      pool.query(
        'select "userId" from auth_account where "providerId"=$1 and "accountId"=$2',
        ["google", "google-prueba"],
      );
    expect((await ingresarGoogle(false)).status).toBe(403);
    expect((await vinculos()).rowCount).toBe(0);
    const respuesta = await ingresarGoogle(true);
    expect(respuesta.status).toBe(200);
    expect((await vinculos()).rows).toEqual([{ userId: usuario.id }]);
    const sesion = await instancia.api.getSession({
      headers: new Headers({ cookie: cookieDe(respuesta) }),
    });
    expect(sesion?.user.rol).toBe(usuario.rol);
    expect(sesion?.user.workspaceId).toBe(workspaceId);
  } finally {
    red.mockRestore();
    if (id === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = id;
    if (secreto === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = secreto;
  }
});
