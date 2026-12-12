import { describe, expect, test } from "bun:test";
import { elegirLlave, firmaEnvio, trasIntento } from "./idempotencia";

function generador() {
  let n = 0;
  return () => `llave-${++n}`;
}

describe("llave de idempotencia en la interfaz", () => {
  const firma = firmaEnvio("sistema.ping", { nota: "hola" });

  test("un reintento sin cambios tras una respuesta perdida reutiliza la llave", () => {
    const nueva = generador();
    const primera = elegirLlave(null, firma, nueva);
    const pendiente = trasIntento(primera, false);
    const reintento = elegirLlave(
      pendiente,
      firmaEnvio("sistema.ping", { nota: "hola" }),
      nueva,
    );
    expect(reintento.llave).toBe(primera.llave);
  });

  test("tras un resultado definitivo, el siguiente envío lleva llave nueva", () => {
    const nueva = generador();
    const primera = elegirLlave(null, firma, nueva);
    const pendiente = trasIntento(primera, true);
    expect(pendiente).toBeNull();
    expect(elegirLlave(pendiente, firma, nueva).llave).not.toBe(primera.llave);
  });

  test("si cambian los datos o la acción, es otra operación y otra llave", () => {
    const nueva = generador();
    const primera = elegirLlave(null, firma, nueva);
    const pendiente = trasIntento(primera, false);
    const otrosDatos = elegirLlave(
      pendiente,
      firmaEnvio("sistema.ping", { nota: "chao" }),
      nueva,
    );
    const otraAccion = elegirLlave(
      pendiente,
      firmaEnvio("otra.accion", { nota: "hola" }),
      nueva,
    );
    expect(otrosDatos.llave).not.toBe(primera.llave);
    expect(otraAccion.llave).not.toBe(primera.llave);
    expect(otrosDatos.llave).not.toBe(otraAccion.llave);
  });

  test("la firma distingue payloads y es estable para el mismo", () => {
    expect(firmaEnvio("a", { x: "1" })).toBe(firmaEnvio("a", { x: "1" }));
    expect(firmaEnvio("a", { x: "1" })).not.toBe(firmaEnvio("a", { x: "2" }));
    expect(firmaEnvio("a", undefined)).toBe(firmaEnvio("a", null));
  });
});
