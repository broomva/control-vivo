import { expect, test } from "bun:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { conLectura, conTransaccion } from "@control-vivo/kernel";
import { prepararBaseDePrueba } from "../../../packages/kernel/src/pruebas";
import { providerRequest, receiveChange, signChange } from "./provider";

async function write(sql: string, values: string[] = []) {
  return conTransaccion(async (tx) => ({
    confirmar: true,
    valor: (await tx.query(sql, values)).rows,
  }));
}

test("PA-20 A30 scoped reads, events, outage recovery and disconnect", async () => {
  const base = await prepararBaseDePrueba();
  try {
    const workspace = await base.crearWorkspace();
    const other = await base.crearWorkspace();
    const user = randomUUID();
    const token = randomBytes(32).toString("base64url");
    const authorization = "Bearer " + token;
    const headers = { authorization, "content-type": "application/json" };
    const endpoint = "https://example.test/api/provider/v1";
    const get = (id: string) =>
      providerRequest(new Request(endpoint + "?workspace=" + id, { headers }));
    const call = (id: string) =>
      providerRequest(
        new Request(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "tools/call",
            params: { name: "list_alerts_v1", arguments: { workspace: id } },
          }),
        }),
      );
    await write(
      `insert into auth_user(id,name,email,"emailVerified",rol,"workspaceId") values ($1,'Reader','reader@example.test',true,'auditor',$2)`,
      [user, workspace],
    );
    const [grant] = await write(
      `insert into provider_read_grants(token_hash,audience,principal,user_id,workspace_id,expires_at) values ($1,'integration','user-a',$2,$3,now()+interval '10 minutes') returning id`,
      [createHash("sha256").update(token).digest("hex"), user, workspace],
    );
    for (const id of [workspace, other])
      await write(
        "insert into alertas(workspace_id,nivel,codigo,mensaje) values ($1,'aviso','TEST','private')",
        [id],
      );
    const page = await (await get(workspace)).json();
    expect(page.items).toHaveLength(1);
    expect(JSON.stringify(page)).not.toContain("private");
    expect(
      JSON.parse((await (await call(workspace)).json()).result.content[0].text),
    ).toEqual(page);
    expect((await get(other)).status).toBe(403);
    expect((await (await call(other)).json()).error.message).toBe("denied");
    expect(
      await conLectura(
        async (tx) =>
          (
            await tx.query(
              "select transport,outcome from provider_read_audit order by transport,outcome",
            )
          ).rows,
      ),
    ).toEqual(
      ["http", "mcp"].flatMap((transport) =>
        ["allowed", "denied"].map((outcome) => ({ transport, outcome })),
      ),
    );
    const key = randomBytes(32);
    const change = {
      version: 1 as const,
      provider: "control-vivo" as const,
      workspace,
      grant: grant.id,
      audience: "integration",
      alert: page.items[0].id,
      revision: page.items[0].revision,
      eventId: randomUUID(),
      cursor: 1,
    };
    const signed = signChange(change, key);
    const receive = (value: unknown) =>
      receiveChange(authorization, value, key);
    expect(
      (await receive({ ...signed, payload: signed.payload + " " })).outcome,
    ).toBe("denied");
    expect(
      (await receive(signChange({ ...change, audience: "other" }, key)))
        .outcome,
    ).toBe("denied");
    const second = signChange(
      { ...change, cursor: 2, eventId: randomUUID() },
      key,
    );
    expect((await receive(second)).outcome).toBe("gap");
    const results = await Promise.all([receive(signed), receive(signed)]);
    expect(results.map((r) => r.outcome).sort()).toEqual([
      "allowed",
      "duplicate",
    ]);
    expect((await receive(second)).outcome).toBe("allowed");
    await write("alter table provider_read_audit rename to unavailable_audit");
    expect((await get(workspace)).status).toBe(503);
    await write("alter table unavailable_audit rename to provider_read_audit");
    expect((await get(workspace)).status).toBe(200);
    const resource = await providerRequest(
      new Request(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "resources/read",
          params: { uri: page.items[0].reference },
        }),
      }),
    );
    expect(JSON.parse((await resource.json()).result.contents[0].text)).toEqual(
      page,
    );
    const interrupted = await receiveChange(
      authorization,
      signChange({ ...change, cursor: 3, eventId: randomUUID() }, key),
      key,
      async () => {
        await write("update provider_read_grants set revoked_at=now()");
      },
    );
    expect(interrupted.outcome).toBe("denied");
    expect(interrupted.page).toBeUndefined();
    expect((await get(workspace)).status).toBe(403);
    expect((await (await call(workspace)).json()).error.message).toBe("denied");
    expect((await receive(signed)).outcome).toBe("denied");
    expect(
      await conLectura(
        async (tx) =>
          (
            await tx.query(
              "select total_comprometido_cop::text as total,(select count(*)::int from spine_events) as events from workspaces where id=$1",
              [workspace],
            )
          ).rows[0],
      ),
    ).toEqual({ total: "0", events: 0 });
  } finally {
    await base.cerrar();
  }
});
