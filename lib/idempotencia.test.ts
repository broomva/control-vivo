import { describe, expect, test } from "bun:test";
import {
  type Almacen,
  almacenEnMemoria,
  crearLlavero,
  desenlaceDe,
} from "./idempotencia";

const yo = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  usuarioId: "demo-coordinador",
};
const accion = "presupuesto.comprometer";
const datos = { actorId: "a-1", montoCop: "1000000000", soporte: "Convenio" };

function generador() {
  let n = 0;
  return () => `llave-${++n}`;
}

/** Un envío como lo hace el componente: pide la llave y avisa el desenlace. */
function enviar(
  almacen: Almacen,
  nueva: () => string,
  cuerpo: unknown,
  payload: unknown = datos,
  ambito = yo,
) {
  const llavero = crearLlavero(almacen, ambito, nueva);
  const llave = llavero.llavePara(accion, payload);
  llavero.registrar(accion, payload, desenlaceDe(cuerpo));
  return llave;
}

const resultado = {
  decision: "permitido",
  eventoId: "e-1",
  alertas: [],
  datos: {},
};
const sinSesion = { error: { codigo: "SIN_SESION", mensaje: "Inicia sesión" } };

describe("llave de idempotencia persistente", () => {
  test("(a) respuesta perdida, recarga (llavero nuevo, mismo almacén), mismos datos: misma llave", () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = enviar(almacen, nueva, null); // red caída: sin cuerpo
    const trasRecarga = enviar(almacen, nueva, resultado);
    expect(trasRecarga).toBe(primera);
  });

  test("(b) SIN_SESION y un 5xx sin cuerpo conservan la entrada", () => {
    expect(desenlaceDe(sinSesion)).toBe("incierto");
    expect(desenlaceDe(null)).toBe("incierto");
    expect(desenlaceDe({ error: { codigo: "SOLICITUD_INVALIDA" } })).toBe(
      "incierto",
    );
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = enviar(almacen, nueva, sinSesion);
    // Vuelve a entrar y reintenta sin cambios: la misma llave.
    expect(enviar(almacen, nueva, resultado)).toBe(primera);
  });

  test("(c) una respuesta con decisión suelta la llave: el siguiente envío es otro", () => {
    expect(desenlaceDe(resultado)).toBe("definitivo");
    expect(
      desenlaceDe({
        decision: "bloqueado",
        error: { codigo: "ENTRADA_INVALIDA" },
      }),
    ).toBe("definitivo");
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = enviar(almacen, nueva, resultado);
    expect(enviar(almacen, nueva, resultado)).not.toBe(primera);
  });

  test("(d) otro usuario u otro workspace sobre el mismo almacén nunca recibe esa llave", () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const mia = enviar(almacen, nueva, null);
    const otroUsuario = enviar(almacen, nueva, null, datos, {
      ...yo,
      usuarioId: "demo-ordenador",
    });
    const otroWorkspace = enviar(almacen, nueva, null, datos, {
      ...yo,
      workspaceId: "22222222-2222-4222-8222-222222222222",
    });
    expect(otroUsuario).not.toBe(mia);
    expect(otroWorkspace).not.toBe(mia);
    // Y la mía sigue pendiente para mí.
    expect(enviar(almacen, nueva, resultado)).toBe(mia);
  });

  test("cambiar los datos es otra firma y otra llave", () => {
    const almacen = almacenEnMemoria();
    const nueva = generador();
    const primera = enviar(almacen, nueva, null);
    const otra = enviar(almacen, nueva, null, {
      ...datos,
      montoCop: "2000000000",
    });
    expect(otra).not.toBe(primera);
  });
});
