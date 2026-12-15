import { expect, test } from "bun:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { conLectura, conTransaccion } from "@control-vivo/kernel";
import { prepararBaseDePrueba } from "../../../packages/kernel/src/pruebas";
import { GET as readDashboard } from "../app/api/lecturas/alertas/route";
import { usarResolvedorSesionEnPruebas } from "../app/api/lecturas/compartido";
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
    const headers: Record<string, string> = {
      authorization,
      "content-type": "application/json",
    };
    const endpoint = "https://example.test/api/provider/v1";
    for (const [body, code] of [
      ["{", -32700],
      ["null", -32600],
    ] as const) {
      const response = await providerRequest(
        new Request(endpoint, { method: "POST", headers, body }),
      );
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe(code);
    }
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
    const audience = "\u{10400}".repeat(128);
    const [grant] = await write(
      `insert into provider_read_grants(token_hash,audience,principal,user_id,workspace_id,expires_at) values ($1,$4,'user-a',$2,$3,now()+interval '10 minutes') returning id`,
      [
        createHash("sha256").update(token).digest("hex"),
        user,
        workspace,
        audience,
      ],
    );
    for (const id of [workspace, other])
      await write(
        "insert into alertas(workspace_id,nivel,codigo,mensaje) values ($1,'aviso','TEST','private')",
        [id],
      );
    for (const key of ["workspace", "alert", "after"]) {
      const url = new URL(endpoint);
      url.searchParams.set("workspace", workspace);
      url.searchParams.append(key, other);
      url.searchParams.append(key, workspace);
      expect(
        (await providerRequest(new Request(url, { headers }))).status,
      ).toBe(400);
    }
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
      audience,
      alert: page.items[0].id,
      revision: page.items[0].revision,
      eventId: randomUUID(),
      cursor: 1,
    };
    expect(() =>
      signChange({ ...change, audience: audience + "x" }, key),
    ).toThrow();
    const signed = signChange(change, key);
    let evidenceReads = 0;
    const receive = (value: unknown) =>
      receiveChange(authorization, value, key, async () => {
        evidenceReads++;
      });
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
    expect(evidenceReads).toBe(0);
    const results = await Promise.all([receive(signed), receive(signed)]);
    expect(evidenceReads).toBe(1);
    expect(results.map((r) => r.outcome).sort()).toEqual([
      "allowed",
      "duplicate",
    ]);
    expect(results.find((r) => r.outcome === "allowed")?.page).toEqual(page);
    expect(
      results.find((r) => r.outcome === "duplicate")?.page,
    ).toBeUndefined();
    expect(await receive(second)).toMatchObject({ outcome: "allowed", page });
    expect(
      (await receive(signChange({ ...change, workspace: other }, key))).outcome,
    ).toBe("denied");
    const stale = signChange(
      { ...change, cursor: 3, eventId: randomUUID(), revision: "0".repeat(64) },
      key,
    );
    const outdated = await receive(stale);
    expect(outdated.outcome).toBe("stale");
    expect(outdated.page).toBeUndefined();
    expect((await receive(stale)).outcome).toBe("duplicate");
    const notify = (id?: number) =>
      providerRequest(
        new Request(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({
            jsonrpc: "2.0",
            method: "notifications/initialized",
            id,
          }),
        }),
      );
    const malformed = await notify(3);
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid Request" },
    });
    const unsupported = await providerRequest(
      new Request(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", method: "ping" }),
      }),
    );
    expect(unsupported.status).toBe(400);
    expect(await unsupported.text()).toBe("");
    const audits = await conLectura(
      async (tx) =>
        (
          await tx.query(
            "select transport,outcome,count(*)::int as count from provider_read_audit where grant_id=$1 group by transport,outcome order by transport,outcome",
            [grant.id],
          )
        ).rows,
    );
    expect(audits).toEqual([
      { transport: "event", outcome: "allowed", count: 2 },
      { transport: "event", outcome: "denied", count: 3 },
      { transport: "event", outcome: "duplicate", count: 2 },
      { transport: "event", outcome: "gap", count: 1 },
      { transport: "event", outcome: "stale", count: 1 },
      ...["http", "mcp"].flatMap((transport) =>
        ["allowed", "denied"].map((outcome) => ({
          transport,
          outcome,
          count: 1,
        })),
      ),
    ]);
    const rpc = async (
      method: string,
      params: Record<string, unknown> = {},
    ) => {
      const response = await providerRequest(
        new Request(endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({ jsonrpc: "2.0", id: 10, method, params }),
        }),
      );
      return response.json();
    };
    const initialized = await rpc("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(initialized.result?.protocolVersion).toBe("2025-06-18");
    expect(initialized.result.capabilities).toMatchObject({
      resources: {},
      tools: {},
    });
    headers["mcp-protocol-version"] = initialized.result.protocolVersion;
    const accepted = await notify();
    expect(accepted.status).toBe(202);
    expect(await accepted.text()).toBe("");
    expect(await rpc("ping")).toEqual({ jsonrpc: "2.0", id: 10, result: {} });
    const beforeDiscovery = await write(
      "select count(*)::int as count from provider_read_audit",
    );
    for (const method of ["tools/list", "resources/list"]) {
      for (const cursor of [42, "unknown"])
        expect((await rpc(method, { cursor })).error.code).toBe(-32602);
    }
    expect(
      await write("select count(*)::int as count from provider_read_audit"),
    ).toEqual(beforeDiscovery);
    const tools = (await rpc("tools/list")).result.tools;
    expect(tools.map((item: { name: string }) => item.name)).toEqual([
      "list_alerts_v1",
    ]);
    const resources = (await rpc("resources/list")).result.resources;
    expect(resources).toHaveLength(1);
    expect(resources[0].uri).toBe(`control-vivo://alerts/v1/${workspace}`);
    const refused = await rpc("resources/read", {
      uri: `control-vivo://alerts/v1/${other}`,
    });
    expect(refused.error.message).toBe("denied");
    expect(refused.result).toBeUndefined();
    expect(
      await write(
        "select count(*)::int as count from provider_read_audit where grant_id=$1 and transport='mcp' and outcome='denied'",
        [grant.id],
      ),
    ).toEqual([{ count: 2 }]);
    const auditCount = async () =>
      (await write("select count(*)::int as count from provider_read_audit"))[0]
        .count;
    const prior = await auditCount();
    const stream = await providerRequest(
      new Request(endpoint, {
        headers: { ...headers, accept: "text/event-stream" },
      }),
    );
    expect(stream.status).toBe(405);
    expect(stream.headers.get("allow")).toBe("POST");
    headers.origin = "https://other.example.test";
    expect((await get(workspace)).status).toBe(403);
    expect((await call(workspace)).status).toBe(403);
    expect(await auditCount()).toBe(prior);
    headers.origin = new URL(endpoint).origin;
    expect((await get(workspace)).status).toBe(200);
    await write(
      "update provider_read_grants set expires_at=now() where id=$1",
      [grant.id],
    );
    expect((await get(workspace)).status).toBe(403);
    expect(
      (await rpc("resources/read", { uri: resources[0].uri })).error.message,
    ).toBe("denied");
    await write(
      "update provider_read_grants set expires_at=now()+interval '10 minutes' where id=$1",
      [grant.id],
    );
    expect((await get(workspace)).status).toBe(200);
    await write("update auth_user set rol='service_agent' where id=$1", [user]);
    expect((await get(workspace)).status).toBe(403);
    expect((await (await call(workspace)).json()).error.message).toBe("denied");
    await write("update auth_user set rol='ciudadano' where id=$1", [user]);
    expect((await get(workspace)).status).toBe(403);
    for (const role of [
      "coordinador",
      "ordenador",
      "aprobador",
      "receptor",
      "auditor",
    ]) {
      await write("update auth_user set rol=$2 where id=$1", [user, role]);
      expect((await get(workspace)).status).toBe(200);
    }
    expect(await (await get(workspace.toUpperCase())).json()).toEqual(page);
    expect(
      (
        await rpc("resources/read", {
          uri: `control-vivo://alerts/v1/${workspace.toUpperCase()}`,
        })
      ).result,
    ).toBeDefined();
    const opened = await rpc("resources/read", { uri: resources[0].uri });
    expect(JSON.parse(opened.result.contents[0].text)).toEqual(page);
    headers["mcp-protocol-version"] = "2025-11-25";
    expect((await call(workspace)).status).toBe(400);
    headers["mcp-protocol-version"] = initialized.result.protocolVersion;
    headers["content-type"] = "Application/JSON ; charset=utf-8";
    expect(
      JSON.parse((await (await call(workspace)).json()).result.content[0].text),
    ).toEqual(page);
    await write("alter table provider_read_audit rename to unavailable_audit");
    expect((await get(workspace)).status).toBe(503);
    const retryEvent = signChange(
      { ...change, cursor: 4, eventId: randomUUID() },
      key,
    );
    await expect(receive(retryEvent)).rejects.toThrow();
    await write("alter table unavailable_audit rename to provider_read_audit");
    expect((await get(workspace)).status).toBe(200);
    expect((await receive(retryEvent)).outcome).toBe("allowed");
    const added = await write(
      "insert into alertas(workspace_id,nivel,codigo,mensaje) select $1,'aviso','TEST','private' from generate_series(1,50) returning id",
      [workspace],
    );
    const expectedIds = [change.alert, ...added.map((row) => row.id)].sort();
    const first = await (await get(workspace)).json();
    expect(first.items.map((row: { id: string }) => row.id)).toEqual(
      expectedIds.slice(0, 50),
    );
    expect(first.next).toBe(expectedIds[49]);
    const last = await (
      await providerRequest(
        new Request(`${endpoint}?workspace=${workspace}&after=${first.next}`, {
          headers,
        }),
      )
    ).json();
    expect(last.items).toHaveLength(1);
    expect(last.items[0].id).toBe(expectedIds[50]);
    expect(last.next).toBeNull();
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
      signChange({ ...change, cursor: 5, eventId: randomUUID() }, key),
      key,
      async () => {
        await write("update provider_read_grants set revoked_at=now()");
      },
    );
    expect(interrupted.outcome).toBe("denied");
    expect(interrupted.page).toBeUndefined();
    const denied = await notify();
    expect(denied.status).toBe(403);
    expect(await denied.text()).toBe("");
    expect(
      await conLectura(
        async (tx) =>
          (
            await tx.query(
              "select outcome from provider_read_audit where transport='mcp' order by recorded_at desc limit 1",
            )
          ).rows[0].outcome,
      ),
    ).toBe("denied");
    expect((await get(workspace)).status).toBe(403);
    expect((await (await call(workspace)).json()).error.message).toBe("denied");
    expect((await receive(signed)).outcome).toBe("denied");
    expect(
      await write(
        "select distinct transport from provider_read_audit where grant_id=$1 and outcome='denied' order by transport",
        [grant.id],
      ),
    ).toEqual([
      { transport: "event" },
      { transport: "http" },
      { transport: "mcp" },
    ]);
    expect(
      await write(
        "select count(*)::int as count from provider_read_audit where grant_id is null and transport in ('http','mcp')",
      ),
    ).toEqual([{ count: 0 }]);
    for (const bearer of [
      null,
      `Bearer ${randomBytes(32).toString("base64url")}`,
    ]) {
      const unknown = new Headers(headers);
      if (bearer) unknown.set("authorization", bearer);
      else unknown.delete("authorization");
      const rejected = await providerRequest(
        new Request(`${endpoint}?workspace=${workspace}`, { headers: unknown }),
      );
      expect(rejected.status).toBe(403);
      expect(await rejected.json()).toEqual({ error: "denied" });
    }
    expect(
      await write(
        "select count(*)::int as count from provider_read_audit where grant_id is null and transport='http' and outcome='denied'",
      ),
    ).toEqual([{ count: 2 }]);
    usarResolvedorSesionEnPruebas(async () => ({
      usuario: { id: user, rol: "auditor" },
      workspaceId: workspace,
      nombre: "Reader",
      procedencia: "navegador",
    }));
    try {
      const dashboard = await readDashboard(
        new Request("https://example.test/api/lecturas/alertas?limite=100"),
      );
      expect(dashboard.status).toBe(200);
      const body = await dashboard.json();
      expect(body.workspaceId).toBe(workspace);
      expect(body.alertas.map((row: { id: string }) => row.id).sort()).toEqual(
        expectedIds,
      );
    } finally {
      usarResolvedorSesionEnPruebas();
    }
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
