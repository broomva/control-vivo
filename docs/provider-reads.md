# Read-only provider contract v1

PA-20 and A30 cover a deliberately small read surface. The existing web app serves
`/api/provider/v1`. No separate server, scheduler or outbound delivery is required.
Without an explicitly provisioned grant, requests cannot return workspace data.

## Authorization

Trusted provisioning must independently verify the external principal and the
Control Vivo account and obtain explicit consent. Issue a distinct 32-byte random
base64url bearer per connection. Store its lowercase SHA-256 hex digest in
`provider_read_grants` with the audience, principal, account, workspace and expiry.
Keep the bearer only in the caller's credential broker. Never reuse a grant ID or
reassign a token. Revoke the row and provision a fresh grant for any identity change.
No endpoint here issues credentials. Only the existing human workspace roles
`coordinador`, `ordenador`, `aprobador`, `receptor` and `auditor` are eligible.
Adding a role to the application does not grant provider access.
The current account role and workspace are
checked before reading and again before returning a page. The same transaction
writes an audit outcome. An unavailable audit store prevents delivery.
Denials retain the matching grant ID even after expiry or revocation. Unknown
tokens have no grant ID. Transport checks reject untrusted origins and malformed
requests before authorization, so they create no provider audit entry.
A GET probe for an MCP event stream without a query returns 405. Use POST
for stateless MCP calls.

## Reads

- Send the bearer in Authorization. GET requires `workspace` and accepts UUID
  filters `alert` and `after`. Follow `next` as the next exclusive cursor until
  null. Pages contain at most 50 alerts in UUID order. Each read is current.
  Pagination does not freeze the dataset across requests.
- POST accepts stateless MCP JSON-RPC. During initialization the server offers
  2025-06-18. Compatible clients send that version in the MCP-Protocol-Version
  header on subsequent requests. Unsupported headers are rejected. Discover the workspace
  resource with `resources/list`, open it or an item reference with
  `resources/read`, or paginate using `list_alerts_v1` through `tools/call`.
  A denial ends the operation on either transport.
- Each reference identifies the workspace and alert. The revision covers the
  reference, level, state and UTC creation time. The projection excludes message
  bodies, document numbers, internal budget codes and arbitrary JSON.

## Events and recovery

A trusted source calls `signChange` with a dedicated random key of at least 32 bytes
per subscription. The receiver supplies the configured key to `receiveChange`.
Never take a verification key from the event. The signature covers the exact
UTF-8 payload. Events carry references only. Delivery and key provisioning are
outside this adapter and remain disabled. A valid event still requires current
authorization and matching audience, workspace, grant and revision.

Use a contiguous cursor beginning at 1 per grant. On a gap, replay missing
positions and retry. A stale revision consumes its position without returning
data. A duplicate yields no second update. On database failure retry the same
event after recovery. A receipt proves acceptance here, not downstream delivery.
Revoking the grant disables reads and event consumption. Disabling the routes
and revoking grants leaves the application and financial records intact.

## Synthetic verification

Run `bun test apps/web/lib/provider.test.ts` against a disposable local
PostgreSQL database. The test uses an isolated schema and exercises HTTP and MCP
handlers, audit parity, invalid signatures, concurrent replay, gap recovery,
an unavailable audit store and revocation during a read. No external service,
real identity, production migration or live message is part of this test.

The optional fourth argument of `receiveChange` is a test-only synchronization
hook for exercising revocation during a read. Production ignores it. Transport
payloads cannot supply executable callbacks. UUIDs are normalized to lowercase
after signature verification and before grant comparison.
