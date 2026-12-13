# Architecture: where the MCP server lives

## A. Embedded (default)
The MCP endpoint is part of the app's backend (`/mcp` next to `/api`), in the same process and language, calling the same service layer as the routes.

```
Agent / client ──OAuth token──► your backend ── /api (existing routes) ─┐
                                              └─ /mcp (site2mcp tools) ─┴─► services ─► DB
```
- One permission model, one deploy, no extra network hop, no duplicated rules.
- Use when you own the backend and its language has an official MCP SDK (TypeScript, Python, Java/Kotlin, C#, Go, Ruby, Rust, Swift, PHP).

## B. Sidecar
A small MCP service next to the app (the TS or Python template) that calls the app's HTTP API.

```
Agent ──token(aud=mcp)──► MCP sidecar ──token(aud=api, same user)──► your API ─► DB
```
- Use when the backend can't change, is closed source, or its stack has no SDK.
- The sidecar must call the API **as the same user**: exchange the MCP token for an API token (RFC 8693) or use your gateway's user-delegated credentials. Never a shared admin key.
- Map OpenAPI operations to tools, then consolidate (`tool-design.md`). Generators such as openapi-mcp-generator can produce a first draft; the ledger loop then curates it.

## C. Platform adapter
For hosted platforms (Shopify, WordPress, Webflow, Salesforce, HubSpot), build on the platform's app model and APIs with the user's OAuth grant, as a sidecar. Respect platform rate limits and scopes.

## D. In-site assistant (optional, with any of the above)
```
Browser <site-agent> ──same-origin SSE──► agent proxy (Claude + MCP client) ──user token──► /mcp
```
See `widget.md`.

## E. WebMCP (optional, browser agents)
The page registers tools with the browser (`document.modelContext.registerTool`) that call the same backend with the person's session. See `webmcp.md`.

## Scaling
Stateless Streamable HTTP: any instance can serve any request. Put rate limits, approval nonces and (if used) subscription buses in shared storage. Add the MCP route to your gateway with its own timeouts and limits.
