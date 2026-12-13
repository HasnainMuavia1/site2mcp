# Stack notes

Use the official MCP SDK for the backend's language ([SDK list](https://modelcontextprotocol.io/docs/sdk)). Check the current version before pinning; the templates pin TypeScript `@modelcontextprotocol/server@2.5.0` and Python `mcp==2.3.0`.

| Stack | SDK | Where `/mcp` goes | Principal comes from | Call into |
|---|---|---|---|---|
| Next.js (App Router) | `@modelcontextprotocol/server` | `app/mcp/route.ts` exporting `POST`/`GET`/`DELETE` that call `handler.fetch(req, { authInfo })` | verify the bearer token; map `sub`/tenant to your user | the same `lib/` or server-action functions your pages use |
| Express / Fastify / Hono / Nest | `@modelcontextprotocol/server` + `@modelcontextprotocol/node` (or `express`/`fastify`/`hono` adapters) | `app.all("/mcp", toNodeHandler(...))` | auth middleware sets `req.auth` | service classes / repositories |
| FastAPI / Starlette | `mcp` | `app.mount("/mcp", mcp.streamable_http_app(stateless_http=True))` | `token_verifier` + `get_access_token()` | the functions your routers call (not the routers) |
| Django | `mcp` (ASGI) | mount the Starlette app under ASGI routing | map token → `User`; use `user.has_perm` | model managers / service functions |
| Flask | `mcp` via an ASGI bridge, or a sidecar | sidecar recommended | API token for the same user | HTTP API |
| Laravel / PHP | official PHP SDK (`mcp/sdk`) | a route group `/mcp` with your auth guard | Sanctum/Passport token | Actions / Services, Policies for checks |
| Rails | `mcp` gem | `post "/mcp"` to a controller that hands the request to the server | Doorkeeper token → `current_user` | models + Pundit/CanCan policies |
| Spring Boot | Java SDK (Spring AI MCP server starter) | `/mcp` endpoint from the starter | Spring Security resource server (JWT) | `@Service` beans; `@PreAuthorize` stays in force |
| ASP.NET Core | `ModelContextProtocol.AspNetCore` | `app.MapMcp("/mcp")` | `AddJwtBearer` + policies | application services |
| Go | `github.com/modelcontextprotocol/go-sdk` | `mux.Handle("/mcp", handler)` | middleware verifying JWT into `context` | your service packages |
| Anything else | sidecar from `templates/typescript` or `templates/python` | separate service | token exchange to your API | HTTP API |

## Porting the kit
Whatever the language, port these pieces from `templates/typescript/src/kit` one to one: `errors` (codes + hint), `tool` (guard order: sign-in → scope → rate limit → approval → run → size cap → audit; annotations from risk), `approval` (HMAC token bound to user, tool, canonical args; TTL; single use), `paging` (limit/cursor, concise/detailed), `audit` (one line per call, hashed args), `ratelimit` (per user and risk). Keep error texts and field names identical so `conformance.py` and the widget work unchanged.

## Front-end only sites
A site with no backend of its own (static pages calling third-party APIs) has no user data to protect on your side: use WebMCP (`webmcp.md`) for in-page actions, or build a sidecar over the third-party API with each user's OAuth grant.
