import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { conTransaccion, type Tx } from "@control-vivo/kernel";
import type { Rol } from "@control-vivo/ontology";
import { z } from "zod";

const readRoles = [
  "coordinador",
  "ordenador",
  "aprobador",
  "receptor",
  "auditor",
] as const satisfies readonly Rol[];
const uuid = z.uuid().toLowerCase();
const query = z.strictObject({
  workspace: uuid,
  after: uuid.optional(),
  alert: uuid.optional(),
});
type Query = z.infer<typeof query>;
const event = z.strictObject({
  version: z.literal(1),
  provider: z.literal("control-vivo"),
  // PostgreSQL length(text) counts code points, including supplementary characters.
  audience: z
    .string()
    .min(1)
    .max(256)
    .refine(
      (value) =>
        !value.includes("\0") &&
        !/[\uD800-\uDFFF]/u.test(value) &&
        Array.from(value).length <= 128,
    ),
  grant: uuid,
  workspace: uuid,
  eventId: uuid,
  alert: uuid,
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  cursor: z.int().positive(),
});
type Change = z.infer<typeof event>;
function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
export function signChange(change: Change, key: Buffer) {
  if (key.length < 32) throw Error("Missing event key");
  const payload = JSON.stringify(event.parse(change));
  return {
    payload,
    signature: createHmac("sha256", key).update(payload).digest("hex"),
  };
}
export function verifyChange(input: unknown, key: Buffer) {
  const parsed = z
    .strictObject({
      payload: z.string().max(2048),
      signature: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .safeParse(input);
  if (!parsed.success || key.length < 32) return null;
  const { payload, signature } = parsed.data;
  if (
    !timingSafeEqual(
      createHmac("sha256", key).update(payload).digest(),
      Buffer.from(signature, "hex"),
    )
  )
    return null;
  try {
    return event.parse(JSON.parse(payload));
  } catch {
    return null;
  }
}

type Grant = {
  id: string;
  workspace: string;
  audience: string;
  principal: string;
  userId: string;
  role: string;
};
async function authorize(tx: Tx, tokenHash: string, lock: boolean) {
  const result = await tx.query<Grant>(
    `select g.id,g.workspace_id::text as workspace,g.audience,g.principal,g.user_id as "userId",u.rol as role
    from provider_read_grants g join auth_user u on g.user_id=u.id
    where g.token_hash=$1 and g.revoked_at is null and g.expires_at>clock_timestamp()
    and u."workspaceId"=g.workspace_id::text and u.rol=any($2::text[])
    ${lock ? "for share of g,u" : ""}`,
    [tokenHash, readRoles],
  );
  return result.rows[0];
}

async function evidence(tx: Tx, q: Query) {
  const { rows } = await tx.query<{
    id: string;
    level: string;
    state: string;
    createdAt: string;
  }>(
    `
    select id,nivel as level,estado as state,
    to_char(creado_en at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt"
    from alertas where workspace_id=$1 and ($2::uuid is null or id>$2)
    and ($3::uuid is null or id=$3) order by id limit 51`,
    [q.workspace, q.after ?? null, q.alert ?? null],
  );
  const items = rows.slice(0, 50).map((row) => {
    const reference = `control-vivo://alerts/v1/${q.workspace}/${row.id}`;
    return {
      ...row,
      reference,
      revision: digest(
        JSON.stringify([reference, row.level, row.state, row.createdAt]),
      ),
    };
  });
  return {
    version: 1,
    workspace: q.workspace,
    items,
    next: rows.length > 50 ? items[49].id : null,
  };
}

type Outcome = "allowed" | "denied" | "duplicate" | "gap" | "stale";
type Transport = "http" | "mcp" | "event";
async function readProvider(
  authorization: string | null,
  request: Query | undefined,
  transport: Transport,
  change?: Change,
  afterRead?: () => Promise<void>,
) {
  const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]{43,128})$/)?.[1];
  const tokenHash = token ? digest(token) : "";
  return conTransaccion<{
    outcome: Outcome;
    page?: Awaited<ReturnType<typeof evidence>>;
    workspace?: string;
  }>(async (tx) => {
    const grant = await authorize(tx, tokenHash, false);
    async function finish(
      outcome: Outcome,
      page?: Awaited<ReturnType<typeof evidence>>,
    ) {
      await tx.query(
        "insert into provider_read_audit(grant_id,transport,outcome) values (coalesce($1::uuid,(select id from provider_read_grants where token_hash=$4)),$2,$3)",
        [grant?.id ?? null, transport, outcome, tokenHash],
      );
      return {
        confirmar: true,
        valor: {
          outcome,
          page,
          workspace: outcome === "allowed" ? grant.workspace : undefined,
        },
      };
    }
    if (
      !grant ||
      (request &&
        (!query.safeParse(request).success ||
          request.workspace !== grant.workspace))
    )
      return finish("denied");
    if (
      transport === "event" &&
      (!change ||
        change.grant !== grant.id ||
        change.audience !== grant.audience ||
        change.workspace !== grant.workspace ||
        change.alert !== request?.alert)
    )
      return finish("denied");
    if (change) {
      await tx.query("select pg_advisory_xact_lock(hashtextextended($1,0))", [
        grant.id,
      ]);
      const current = await authorize(tx, tokenHash, false);
      if (!current || JSON.stringify(current) !== JSON.stringify(grant))
        return finish("denied");
      const {
        rows: [receipt],
      } = await tx.query(
        `select coalesce((select position from provider_event_receipts
          where grant_id=$1 order by position desc limit 1),0)::text as last,
        exists(select from provider_event_receipts where grant_id=$1 and event_id=$2) as seen`,
        [grant.id, change.eventId],
      );
      if (receipt.seen || change.cursor <= Number(receipt.last))
        return finish("duplicate");
      if (change.cursor !== Number(receipt.last) + 1) return finish("gap");
    }
    const page = request ? await evidence(tx, request) : undefined;
    await afterRead?.();
    const current = await authorize(tx, tokenHash, true);
    if (!current || JSON.stringify(current) !== JSON.stringify(grant))
      return finish("denied");
    if (change) {
      await tx.query(
        "insert into provider_event_receipts (grant_id, event_id, position) values ($1,$2,$3)",
        [grant.id, change.eventId, change.cursor],
      );
      if (page?.items[0]?.revision !== change.revision) return finish("stale");
    }
    return finish("allowed", page);
  });
}

const supportedVersion = "2025-06-18";
const initialize = z.object({
  protocolVersion: z.string().min(1),
  capabilities: z.record(z.string(), z.unknown()),
  clientInfo: z.object({ name: z.string(), version: z.string() }),
});
const rpc = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.int()]).optional(),
  method: z.string(),
  params: z.record(z.string(), z.unknown()).optional(),
});
const tool = "list_alerts_v1";
const uriPrefix = "control-vivo://alerts/v1/";
const respond = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
export async function providerRequest(req: Request) {
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  if (req.headers.has("origin") && req.headers.get("origin") !== url.origin)
    return respond({ error: "denied" }, 403);
  try {
    if (req.method === "GET") {
      if (
        !url.search &&
        req.headers
          .get("accept")
          ?.split(",")
          .some(
            (type) =>
              type.split(";")[0].trim().toLowerCase() === "text/event-stream",
          )
      )
        return new Response(null, {
          status: 405,
          headers: { Allow: "POST", "Cache-Control": "no-store" },
        });
      if (new Set(url.searchParams.keys()).size !== url.searchParams.size)
        return respond({ error: "invalid_query" }, 400);
      const input = query.safeParse(Object.fromEntries(url.searchParams));
      if (!input.success) return respond({ error: "invalid_query" }, 400);
      const read = await readProvider(auth, input.data, "http");
      return read.page ? respond(read.page) : respond({ error: "denied" }, 403);
    }
    if (
      req.method !== "POST" ||
      req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
        "application/json"
    )
      return respond({ error: "invalid_request" }, 400);
    const version = req.headers.get("mcp-protocol-version");
    if (version !== null && version !== supportedVersion)
      return respond({ error: "unsupported_version" }, 400);
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return respond(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        },
        400,
      );
    }
    const message = rpc.safeParse(body);
    if (
      !message.success ||
      (message.data.method === "notifications/initialized" &&
        message.data.id !== undefined)
    )
      return respond(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request" },
        },
        400,
      );
    const { id, method, params } = message.data;
    const result = (value: unknown) =>
      respond({ jsonrpc: "2.0", id, result: value });
    const error = (code: number, message: string) =>
      respond({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
    if (id === undefined && method !== "notifications/initialized")
      return new Response(null, {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    if (
      ![
        "initialize",
        "ping",
        "notifications/initialized",
        "tools/list",
        "tools/call",
        "resources/list",
        "resources/read",
      ].includes(method)
    )
      return error(-32601, "Method not found");
    if (method === "initialize" && !initialize.safeParse(params).success)
      return error(-32602, "Invalid params");
    // Discovery always fits in one page and never issues a continuation cursor.
    if (
      (method === "tools/list" || method === "resources/list") &&
      params?.cursor !== undefined
    )
      return error(-32602, "Invalid params");
    let input: Query | undefined;
    if (method === "tools/call") {
      const parsed = query.safeParse(params?.arguments);
      if (params?.name !== tool || !parsed.success)
        return error(-32602, "Invalid params");
      input = parsed.data;
    }
    if (method === "resources/read") {
      const uri = params?.uri;
      if (typeof uri !== "string" || !uri.startsWith(uriPrefix))
        return error(-32602, "Invalid params");
      const [scope, alert, ...extra] = uri.slice(uriPrefix.length).split("/");
      if (extra.length) return error(-32602, "Invalid params");
      const parsed = query.safeParse({ workspace: scope, alert });
      if (!parsed.success) return error(-32602, "Invalid params");
      input = parsed.data;
    }
    const read = await readProvider(auth, input, "mcp");
    if (id === undefined)
      return new Response(null, {
        status: read.outcome === "allowed" ? 202 : 403,
        headers: { "Cache-Control": "no-store" },
      });
    if (read.outcome !== "allowed") return error(-32001, "denied");
    const uri =
      uriPrefix + read.workspace + (input?.alert ? "/" + input.alert : "");
    switch (method) {
      case "initialize":
        return result({
          protocolVersion: supportedVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: "control-vivo", version: "1.0.0" },
        });
      case "ping":
        return result({});
      case "resources/list":
        return result({
          resources: [{ uri, name: "alerts_v1", mimeType: "application/json" }],
        });
      case "tools/list":
        return result({
          tools: [
            {
              name: tool,
              description: "List authorized alert references",
              inputSchema: z.toJSONSchema(query),
            },
          ],
        });
      case "resources/read":
        return result({
          contents: [
            {
              uri,
              mimeType: "application/json",
              text: JSON.stringify(read.page),
            },
          ],
        });
      case "tools/call":
        return result({
          content: [{ type: "text", text: JSON.stringify(read.page) }],
        });
      default:
        return error(-32601, "Method not found");
    }
  } catch {
    return respond({ error: "unavailable" }, 503);
  }
}

export function receiveChange(
  authorization: string | null,
  input: unknown,
  key: Buffer,
  afterRead?: () => Promise<void>,
) {
  const change = verifyChange(input, key);
  return readProvider(
    authorization,
    change ? { workspace: change.workspace, alert: change.alert } : undefined,
    "event",
    change ?? undefined,
    process.env.NODE_ENV === "test" ? afterRead : undefined,
  );
}
