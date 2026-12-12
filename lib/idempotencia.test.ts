import { describe, expect, test } from "bun:test";
import { enviarAccion, type Respuesta } from "./envio";
import {
  type Almacen,
  type Ambito,
  almacenDelNavegador,
  almacenEnMemoria,
  crearLlavero,
  desenlaceDe,
} from "./idempotencia";

const yo = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  usuarioId: "demo-coordinador",
};
const accion = "presupuesto.comprometer";
const datos = {
  actorId: "a-1",
  montoCop: "987654321",
  soporte: "Convenio confidencial 77",
};

function generador() {
  let n = 0;
  return () => `llave-${++n}`;
}

/**
 * Un llavero con su propio almacén de página (otra pestaña o una recarga no
 * lo comparten), que devuelve solo la llave.
 */
function llaveroDe(
  almacen: Almacen,
  ambito: Ambito,
  nueva: () => string,
  pagina: Almacen = almacenEnMemoria(),
) {
  const llavero = crearLlavero(almacen, ambito, nueva, pagina);
  return {
    llavePara: async (actionId: string, payload: unknown) =>
      (await llavero.llavePara(actionId, payload)).llave,
    registrar: llavero.registrar,
  };
}

/** Un envío como lo hace el componente: pide la llave y avisa el desenlace. */
async function enviar(
  almacen: Almacen,
  nueva: () => string,
  cuerpo: unknown,
  payload: unknown = datos,
  ambito = yo,
) {
  const llavero = llaveroDe(almacen, ambito, nueva);
  const llave = await llavero.llavePara(accion, payload);
  await llavero.registrar(accion, payload, llave, desenlaceDe(cuerpo));
  return llave;
}

/** Un almacén que además deja ver todo lo guardado: nombres y valores. */
function almacenEspia() {
  const datos = new Map<string, string>();
  return {
    getItem: (n: string) => datos.get(n) ?? null,
    setItem: (n: string, v: string) => {
      datos.set(n, v);
    },
    removeItem: (n: string) => {
      datos.delete(n);
    },
    volcar: () => [...datos].flat(),
  };
}

const resultado = {
  decision: "permitido",
  eventoId: "e-1",
  alertas: [],
  datos: {},
};
const sinSesion = { error: { codigo: "SIN_SESION", mensaje: "Inicia sesión" } };

describe("llave de idempotencia persistente", () => {
  test("(e1) respuesta perdida, recarga (llavero nuevo, mismo almacén), mismos datos: misma llave", async () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = await enviar(almacen, nueva, null); // red caída: sin cuerpo
    expect(await enviar(almacen, nueva, resultado)).toBe(primera);
  });

  test("(e2) SIN_SESION y un 5xx sin cuerpo conservan la entrada", async () => {
    expect(desenlaceDe(sinSesion)).toBe("incierto");
    expect(desenlaceDe(null)).toBe("incierto");
    expect(desenlaceDe({ error: { codigo: "SOLICITUD_INVALIDA" } })).toBe(
      "incierto",
    );
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = await enviar(almacen, nueva, sinSesion);
    expect(await enviar(almacen, nueva, resultado)).toBe(primera);
  });

  test("(e3) una respuesta con decisión suelta la llave: el siguiente envío es otro", async () => {
    expect(desenlaceDe(resultado)).toBe("definitivo");
    expect(
      desenlaceDe({
        decision: "bloqueado",
        error: { codigo: "ENTRADA_INVALIDA" },
      }),
    ).toBe("definitivo");
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = await enviar(almacen, nueva, resultado);
    expect(await enviar(almacen, nueva, resultado)).not.toBe(primera);
  });

  test("(e4) otro usuario u otro workspace sobre el mismo almacén nunca recibe esa llave", async () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const mia = await enviar(almacen, nueva, null);
    const otroUsuario = await enviar(almacen, nueva, null, datos, {
      ...yo,
      usuarioId: "demo-ordenador",
    });
    const otroWorkspace = await enviar(almacen, nueva, null, datos, {
      ...yo,
      workspaceId: "22222222-2222-4222-8222-222222222222",
    });
    expect(otroUsuario).not.toBe(mia);
    expect(otroWorkspace).not.toBe(mia);
    expect(await enviar(almacen, nueva, resultado)).toBe(mia);
  });

  test("(e5) cambiar los datos es otra firma y otra llave", async () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = await enviar(almacen, nueva, null);
    const otra = await enviar(almacen, nueva, null, {
      ...datos,
      montoCop: "2000000000",
    });
    expect(otra).not.toBe(primera);
  });

  test("(a) dos pestañas: la respuesta tardía de K1 no borra K2", async () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const pestana1 = llaveroDe(almacen, yo, nueva);
    const pestana2 = llaveroDe(almacen, yo, nueva);
    const k1 = await pestana1.llavePara(accion, datos);
    expect(await pestana2.llavePara(accion, datos)).toBe(k1);
    // Llega la primera respuesta de K1: se suelta.
    await pestana1.registrar(accion, datos, k1, "definitivo");
    // Una acción nueva idéntica toma K2.
    const k2 = await pestana1.llavePara(accion, datos);
    expect(k2).not.toBe(k1);
    // Llega tarde la segunda respuesta de K1: no toca K2.
    await pestana2.registrar(accion, datos, k1, "definitivo");
    expect(await pestana1.llavePara(accion, datos)).toBe(k2);
  });

  test("(b) el orden de las llaves de un objeto no cambia la llave; el de un arreglo sí", async () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const llavero = llaveroDe(almacen, yo, nueva);
    const reparto = {
      motivo: "ajuste",
      reparto: [
        { rubroId: "r-1", bps: 6000 },
        { rubroId: "r-2", bps: 4000 },
      ],
    };
    const mismoOtroOrden = {
      reparto: [
        { bps: 6000, rubroId: "r-1" },
        { bps: 4000, rubroId: "r-2" },
      ],
      motivo: "ajuste",
    };
    const arregloInvertido = {
      motivo: "ajuste",
      reparto: [
        { rubroId: "r-2", bps: 4000 },
        { rubroId: "r-1", bps: 6000 },
      ],
    };
    const k = await llavero.llavePara("topes.definir", reparto);
    expect(await llavero.llavePara("topes.definir", mismoOtroOrden)).toBe(k);
    expect(await llavero.llavePara("topes.definir", arregloInvertido)).not.toBe(
      k,
    );
  });

  test("(c) ni el nombre ni el valor de la entrada guardan texto del payload", async () => {
    const almacen = almacenEspia();
    const llavero = llaveroDe(almacen, yo, generador());
    await llavero.llavePara(accion, datos);
    const guardado = almacen.volcar();
    expect(guardado.length).toBe(2);
    for (const texto of guardado) {
      expect(texto).not.toContain("987654321");
      expect(texto).not.toContain("Convenio confidencial");
      expect(texto).not.toContain("a-1");
    }
    expect(guardado[0]).toMatch(/^control-vivo:idempotencia:[0-9a-f]{64}$/);
  });

  test("(d) el respaldo en memoria es uno solo por página", async () => {
    // En las pruebas no hay window: se usa el respaldo.
    const uno = almacenDelNavegador();
    const dos = almacenDelNavegador();
    expect(uno.persistente).toBe(false);
    expect(dos.almacen).toBe(uno.almacen);
    const nueva = generador();
    const primera = await crearLlavero(
      almacenDelNavegador().almacen,
      yo,
      nueva,
    ).llavePara(accion, datos);
    const segunda = await crearLlavero(
      almacenDelNavegador().almacen,
      yo,
      nueva,
    ).llavePara(accion, datos);
    expect(primera.persistente).toBe(false);
    expect(segunda.llave).toBe(primera.llave);
  });

  test("(f) localStorage que no deja escribir: la llave queda en la página y se repite", async () => {
    const lleno: Almacen = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("cuota llena", "QuotaExceededError");
      },
      removeItem: () => undefined,
    };
    const pagina = almacenEnMemoria();
    const llavero = crearLlavero(lleno, yo, generador(), pagina);
    const primera = await llavero.llavePara(accion, datos);
    expect(primera.persistente).toBe(false);
    expect((await llavero.llavePara(accion, datos)).llave).toBe(primera.llave);
    await llavero.registrar(accion, datos, primera.llave, "definitivo");
    expect((await llavero.llavePara(accion, datos)).llave).not.toBe(
      primera.llave,
    );
  });

  test("(g) localStorage que no deja leer: la llave queda en la página y se repite", async () => {
    const roto: Almacen = {
      getItem: () => {
        throw new DOMException("sin permiso", "SecurityError");
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    const pagina = almacenEnMemoria();
    const llavero = crearLlavero(roto, yo, generador(), pagina);
    const primera = await llavero.llavePara(accion, datos);
    expect(primera.persistente).toBe(false);
    expect((await llavero.llavePara(accion, datos)).llave).toBe(primera.llave);
    await llavero.registrar(accion, datos, primera.llave, "definitivo");
    expect((await llavero.llavePara(accion, datos)).llave).not.toBe(
      primera.llave,
    );
  });

  test("(h) el envío del clic termina y rehabilita los botones aunque el almacén falle", async () => {
    const todoFalla: Almacen = {
      getItem: () => {
        throw new Error("getItem");
      },
      setItem: () => {
        throw new Error("setItem");
      },
      removeItem: () => {
        throw new Error("removeItem");
      },
    };
    const envio = {
      accionId: accion,
      payload: { ...datos, soporte: "Prueba h" },
      modo: "commit" as const,
      ambito: yo,
    };
    const llavesEnviadas: string[] = [];
    for (const red of ["caida", "decision"] as const) {
      const enCurso: (string | null)[] = [];
      const respuestas: Respuesta[] = [];
      await enviarAccion(
        envio,
        {
          setEnCurso: (m) => enCurso.push(m),
          setRespuesta: (r) => respuestas.push(r),
          alConfirmar: () => undefined,
        },
        {
          almacen: () => todoFalla,
          enviarHttp: async (_url, init) => {
            llavesEnviadas.push(JSON.parse(String(init.body)).idempotencyKey);
            if (red === "caida") {
              throw new TypeError("Failed to fetch");
            }
            return Response.json(resultado);
          },
        },
      );
      expect(enCurso).toEqual(["commit", null]);
      expect(respuestas).toHaveLength(1);
      if (red === "caida") {
        expect(respuestas[0]).toMatchObject({
          tipo: "error",
          codigo: "SIN_CONEXION",
        });
        expect(JSON.stringify(respuestas[0])).toContain(
          "Si recargas la página, esa llave se pierde.",
        );
      } else {
        expect(respuestas[0].tipo).toBe("resultado");
      }
    }
    // El reintento tras la red caída llevó la misma llave, guardada en la página.
    expect(llavesEnviadas).toHaveLength(2);
    expect(llavesEnviadas[1]).toBe(llavesEnviadas[0]);
  });
});
