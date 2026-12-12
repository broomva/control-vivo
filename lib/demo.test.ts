import { describe, expect, test } from "bun:test";
import { asegurarCredencial } from "./demo";

type Contexto = Parameters<typeof asegurarCredencial>[0];

/** Un contexto mínimo de Better Auth: una tabla de cuentas en memoria. */
function contextoFalso({ chocar }: { chocar: boolean }) {
  const cuentas = new Map<string, { password: string }>();
  const llamadas = { link: 0, update: 0 };
  const ctx = {
    internalAdapter: {
      async findCredentialAccount(id: string) {
        return cuentas.get(id) ?? null;
      },
      async linkAccount(cuenta: { userId: string; password: string }) {
        llamadas.link++;
        if (chocar) {
          // Otro ingreso simultáneo ganó la carrera y la base rechaza este.
          cuentas.set(cuenta.userId, { password: cuenta.password });
          throw Object.assign(new Error("duplicate key"), { code: "23505" });
        }
        cuentas.set(cuenta.userId, { password: cuenta.password });
        return cuenta;
      },
      async updatePassword(id: string, password: string) {
        llamadas.update++;
        cuentas.set(id, { password });
      },
    },
    password: {
      async hash(clave: string) {
        return `h:${clave}`;
      },
      async verify({ hash, password }: { hash: string; password: string }) {
        return hash === `h:${password}`;
      },
    },
  };
  return { ctx: ctx as unknown as Contexto, cuentas, llamadas };
}

describe("credencial de demostración", () => {
  test("el primer ingreso la crea una vez", async () => {
    const { ctx, llamadas } = contextoFalso({ chocar: false });
    await asegurarCredencial(ctx, "demo-auditor", "clave");
    await asegurarCredencial(ctx, "demo-auditor", "clave");
    expect(llamadas).toEqual({ link: 1, update: 0 });
  });

  test("si otro ingreso ganó la carrera, reutiliza su credencial", async () => {
    const { ctx, llamadas } = contextoFalso({ chocar: true });
    await asegurarCredencial(ctx, "demo-auditor", "clave");
    expect(llamadas).toEqual({ link: 1, update: 0 });
  });

  test("si el secreto cambió, rehace la credencial", async () => {
    const { ctx, cuentas, llamadas } = contextoFalso({ chocar: false });
    cuentas.set("demo-auditor", { password: "h:vieja" });
    await asegurarCredencial(ctx, "demo-auditor", "nueva");
    expect(llamadas.update).toBe(1);
    expect(cuentas.get("demo-auditor")?.password).toBe("h:nueva");
  });
});
