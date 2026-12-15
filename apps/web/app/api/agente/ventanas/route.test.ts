import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { conTransaccion } from "@control-vivo/kernel";
import { sesionDesdeCabeceras } from "@/lib/sesion";
import { prepararBaseDePrueba } from "../../../../../../packages/kernel/src/pruebas";
import { usarResolvedorSesionEnPruebas } from "../../lecturas/compartido";
import { GET } from "./route";

test("solo el agente ve marcas vigentes de funcionarios en su propio espacio", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const workspaceId = await base.crearWorkspace();
    const otro = await base.crearWorkspace();
    const token = randomBytes(32).toString("hex");
    usarResolvedorSesionEnPruebas((req) =>
      sesionDesdeCabeceras(req.headers, async () => null, {
        NODE_ENV: "test",
        CONTROL_VIVO_AGENTE_TOKEN: token,
        CONTROL_VIVO_AGENTE_WORKSPACE: workspaceId,
      }),
    );
    const url = "http://localhost/api/agente/ventanas?workspaceId=" + otro;
    expect((await GET(new Request(url))).status).toBe(401);
    const marca = Date.now() - 30000;
    await conTransaccion(async (tx) => {
      for (const [id, rol, espacio, ts] of [
        ["a", "auditor", workspaceId, marca],
        ["b", "publico", workspaceId, marca],
        ["c", "auditor", otro, marca],
        ["d", "auditor", workspaceId, marca - 86400000],
        ["e", "auditor", workspaceId, marca + 120000],
      ] as const) {
        await tx.query(
          `insert into agente_mensajes(workspace_id,canal,id_proveedor,destinatario_hash,rol,estado,intencion,marca_proveedor_en)
 values ($1,'whatsapp',$2,$3,$4,'recibido','consulta_mesa',$5)`,
          [espacio, id, id.repeat(64), rol, new Date(ts)],
        );
      }
      return { confirmar: true, valor: undefined };
    });
    const res = await GET(
      new Request(url, { headers: { authorization: `Bearer ${token}` } }),
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      workspaceId,
      ventanas: [{ hash: "a".repeat(64), ultimoEntranteMs: marca }],
    });
  } finally {
    usarResolvedorSesionEnPruebas();
    await base.cerrar();
  }
}, 30000);
