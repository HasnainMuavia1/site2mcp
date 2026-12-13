# Security

An MCP server is a new front door to your app, driven by software that can be talked into things. Treat it like a public API with an unusually persuasive client. Sources: [MCP authorization spec](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization), [MCP security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices), [OAuth 2.1 draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/), [RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728), [RFC 8707](https://datatracker.ietf.org/doc/html/rfc8707), [OWASP Top 10 for LLM applications](https://genai.owasp.org/llm-top-10/).

## Authentication
- The MCP server is an **OAuth 2.1 resource server**. It does not log people in; your app or identity provider (Auth0, Okta, Entra ID, Keycloak, Cognito, your own) issues tokens.
- Publish **Protected Resource Metadata** (RFC 9728) and answer 401 with `WWW-Authenticate: Bearer resource_metadata="..."` so clients discover where to sign in.
- Accept only tokens whose **audience** is this server (RFC 8707 resource indicator). Reject tokens minted for other APIs.
- **No token passthrough.** Never forward the client's token to another service. If a tool must call another API, get a token for that API (token exchange, RFC 8693, or the app's internal service credentials scoped to the same user).
- Short-lived access tokens (5-15 min), PKCE for public clients, refresh tokens rotated. Require `exp`.
- Dev tokens (`dev-<user>.<role>@<tenant>`) exist only when `SITE2MCP_DEV_TOKENS=1` **and** not production; the servers refuse to start without an issuer in production.

## Authorization
- Same permissions as the user: tools call the app's own permission checks with the user's identity.
- Least privilege twice: the role must allow the scope **and** the token must carry it. Offer narrow scopes (`orders:read`) so people can connect a read-only agent.
- Tenant isolation in the data layer, tested with an id from another workspace on every tool that takes an id.
- No admin "god mode" tools on a user-facing server. If admins need tools, run a separate server with its own audience and stronger sign-in (MFA, short sessions).

## Changes need a person
- Every non-read tool uses the approval protocol (`contract.md`). Tokens are bound to user, tool and exact arguments, expire, and work once.
- In the in-site assistant, the approval token never reaches the model, so a prompt injection can't approve anything.
- Destructive and external tools get lower rate limits and always show what will happen ("This cannot be undone", "Emails priya@example.com").

## Prompt injection and data
- Tool results contain user-written text (ticket bodies, names, notes). Agents must treat them as data. The agent template's system prompt says so; the approval step is the real defense.
- Do not put secrets, tokens, internal URLs or other users' personal data in tool results, descriptions or errors.
- CSV exports neutralise formulas (`=`, `+`, `-`, `@` prefixed with `'`).
- Markdown from the model is rendered by the widget with an escape-first renderer: no raw HTML, no links, no images that could exfiltrate data.

## Transport
- Validate `Origin` on browser requests (allow-list your own sites) and the `Host` header when bound to localhost (DNS rebinding).
- CORS only for origins you list; never `*` with credentials.
- Body size limits, timeouts, and per-user rate limits by risk class. Use shared storage (Redis) for limits and used approval nonces when you run several instances.

## Secrets
- Model API keys stay on the server (agent proxy). The browser never sees them.
- `APPROVAL_SECRET`, OAuth client secrets and API keys come from the environment or a secret manager, never the repo. `.env.example` holds placeholders only.

## Logging and privacy
- Audit every call (see `contract.md`); hash arguments, don't store them.
- Tell users in your privacy policy that an AI assistant can act on their behalf with their permissions and that actions are logged.
- Data residency: the model provider sees prompts and tool results. Choose the provider region and retention settings that match your commitments.

## Release checklist
- [ ] `conformance.py` passes with a normal user, another workspace's user and a limited role.
- [ ] Production refuses dev tokens; issuer, JWKS and audience are set; `APPROVAL_SECRET` is set.
- [ ] Every non-read tool shows a clear preview and needs approval; destructive and external tools are marked so.
- [ ] Tenant isolation tested on every tool that takes an id.
- [ ] Rate limits and approval nonces use shared storage if more than one instance runs.
- [ ] Origin allow-list and CORS set; server not directly exposed without TLS.
- [ ] Audit logs shipped and retained; alerts on spikes of `denied` or `error`.
- [ ] Dependencies pinned; Dependabot or equivalent on; no secrets in the repo.
- [ ] `MCP.md` documents the URL, scopes, tools and how to revoke access.
