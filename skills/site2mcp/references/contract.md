# The site2mcp contract

Every server built with site2mcp behaves the same way, whatever the stack. Agents, the widget, the agent proxy and `conformance.py` all rely on this.

## Transport
- MCP over **Streamable HTTP**, one endpoint (default `/mcp`), **stateless** per the 2026-07-28 spec: a fresh server instance per request, no sticky sessions. Scale it like any HTTP API.
- Accept 2025-era clients through the SDK's stateless legacy fallback (TS `createMcpHandler` default; Python `stateless_http=True`).
- Request bodies capped (1 MB default). Bind to localhost or a private network behind your proxy; TLS at the edge.

## Names
- `area_verb_object`, snake_case, ASCII, at most 60 characters: `orders_search`, `orders_get`, `orders_update_status`, `invoices_send`.
- The area prefix keeps related tools together and lets clients filter. One area per business domain the user would recognise (orders, customers, tickets), not per database table.
- Standard verbs: `search` (filtered list, paginated), `get` (one record with related context), `create`, `update`, `delete`/`archive`, plus real domain actions (`refund`, `assign`, `send`, `approve`). Summaries are `reports_*`.

## Risk classes → annotations and approval

| Risk | Meaning | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | Approval | Rate limit/min |
|---|---|---|---|---|---|---|---|
| `read` | looks only | true | false | true | false | no | 120 |
| `write` | changes the user's own data, can be changed back | false | false | false | false | yes | 30 |
| `destructive` | hard to undo: refund, delete, cancel, revoke | false | true | false | false | yes, always | 10 |
| `external` | reaches people or systems outside the app: email, SMS, webhook, payment | false | false | false | true | yes, always | 10 |

Annotations are hints for clients (many hosts ask the person before non-read tools); the server enforces the real rules itself.

## Approval protocol (two steps, no exceptions for changes)
1. The agent calls the tool **without** `approval_token`. Nothing changes. The server answers an error result:
   ```json
   { "isError": true,
     "content": [{ "type": "text", "text": "approval_required: Nothing has changed yet. ... <preview> ..." }],
     "structuredContent": { "error": { "code": "approval_required", "message": "...", "hint": null },
                            "preview": "Refund 120.00 of 263.00 on order lf_o1001. Reason: damaged. This cannot be undone.",
                            "approval_token": "<opaque>", "risk": "destructive" } }
   ```
2. The host shows `preview` to the person. Only after they approve does it call the same tool with the **same arguments** plus `approval_token`.

The token is an HMAC over user, workspace, tool and the canonical arguments; it expires in 10 minutes and works once. Changing any argument invalidates it. The in-site agent proxy keeps the token away from the model entirely, so only a click can approve. Set `APPROVAL_SECRET` (32+ random bytes) when you run more than one process, and keep "used" nonces in shared storage (Redis) then.

The `preview` is written for a person: name the records, the amounts, and the consequence. "Update record 42" is not a preview.

## Inputs
- JSON Schema from Zod (TS) or Pydantic (Python). Every field has a `description` unless it is an enum or boolean whose name says it all.
- Bounds everywhere: string `max`, number `min/max`, array `min/max` (bulk tools cap at 50-100 items).
- Ids come from search tools; descriptions say so ("Order id from orders_search").
- Dates as `YYYY-MM-DD` strings; money as numbers in the major unit plus currency where it varies.
- Never accept prices, totals, owner ids or tenant ids from the caller when the server can derive them.

## Outputs
- Always `structuredContent` matching a declared `outputSchema`, plus the same JSON as text for clients that read text only.
- Lists: `limit` (default 20, max 100) and opaque `cursor`; return `next_cursor` (null at the end) and `total`.
- `response_format`: `concise` (default: ids and the fields needed to act) or `detailed` (everything).
- Return names next to ids (`customer: "Priya Raman"`, not just `customer_id`), human dates, no internal UUID soup where a short id exists.
- Size cap (50,000 characters default, `MAX_RESULT_CHARS`): over it, return `too_large` with a hint to narrow the query; never silently truncate.

## Errors
Errors are **tool results** with `isError: true`, never protocol errors, so the model can read and recover:
```
<code>: <plain message>. Hint: <what to do next>
```
with the same in `structuredContent.error`. Codes: `not_found`, `forbidden`, `invalid_input`, `conflict`, `rate_limited`, `too_large`, `unavailable`, `approval_required`, `internal`. `internal` never leaks stack traces or SQL; log those server-side.

## Identity and tenancy
- Every call carries a bearer token. The server resolves a **principal**: user id, workspace (tenant) id, roles, token scopes, client id.
- A tool runs only if the role allows its scope **and** the token was granted that scope.
- Every query is filtered by the principal's workspace in one place (the data-access layer), not in each tool. Records from another workspace look exactly like missing ones (`not_found`).

## Audit
One structured log line per call: time, tool, user, workspace, client, risk, outcome (`ok`, `error`, `denied`, `dry_run`), duration, a hash of the arguments. Raw arguments are not logged (they can hold personal data). Ship to your log store; keep per your policy. Optionally expose `audit_search` to owners.

## Server metadata
- `instructions`: 3-6 lines on how to use the tools together (search first, approval flow, what forbidden means).
- A `site://catalog` resource listing every tool with its risk and scope; optional prompts for common jobs (`daily_briefing`).
- `/.well-known/oauth-protected-resource/<path>` (RFC 9728) naming the authorization server and scopes.
