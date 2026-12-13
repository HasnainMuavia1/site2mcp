# Mapping the codebase without burning tokens

Reading a large repository file by file costs a lot and still misses things. Build a map once, then open only what the map points to.

## 1. map.py (always, built in)
`scripts/map.py build --root <app>` scans the code with plain pattern matching (no network, no dependencies) and writes:
- `.site2mcp/MAP.md`: a short, readable index (a few thousand tokens for a 400-route app): stacks, routes by area with `file:line` and an auth marker, server actions, GraphQL operations, OpenAPI specs, models/tables, where permissions are checked, jobs, existing MCP code.
- `.site2mcp/map.json`: the same as data, used by `ledger.py`.

Supported route styles: Next.js route handlers and server actions, Express/Fastify/Hono/Koa, NestJS, FastAPI/Starlette/Flask, Django, Laravel, Rails, Spring, ASP.NET (attributes and minimal APIs), Go (net/http, chi, gin, echo), Phoenix, plus GraphQL and OpenAPI files. Routers mounted with a prefix in code the scanner can't follow may show without that prefix; the file and line are still right.

Use: `map.py show`, or `map.py routes --area orders` for one area while building its tools.

## 2. graphify (offered on large codebases)
[graphify](https://github.com/Graphify-Labs/graphify) (Apache-2.0) builds a queryable knowledge graph of a repository with local tree-sitter parsing and a call-graph pass, and installs as a skill for coding agents. On a big codebase the build loop keeps asking cross-file questions ("what calls `refund_order`?", "which services touch invoices?"); a graph answers them without reading files, which is where the savings are. On a small app the map is already cheap, so graphify isn't worth installing.

**When `map.py` says:**
| Advice | Meaning | Do |
|---|---|---|
| `use` | `graphify-out/` exists | Query it (`/graphify query "..."`, `/graphify path A B`, `/graphify explain X`) before opening files |
| `run` | Large, graphify installed, no graph yet | Build it on the code folders (below) |
| `offer` | Large, not installed | Ask once (wording in `SKILL.md`), install only on yes |
| `skip` | Small or medium | Use the map only |

"Large" means 150+ routes, 1,500+ source files or 150,000+ lines.

**Install (only after the user says yes):**
```bash
uv tool install graphifyy==0.9.129      # or: pipx install graphifyy==0.9.129
graphify install                         # adds the graphify skill to supported agents
```
- The PyPI name is `graphifyy` with two y's. Other `graphify*` packages are unrelated; never install them.
- Keep the version pinned. Update it deliberately, not with `@latest`.
- Don't add git hooks or watchers (`graphify hook install`, `--watch`) unless the user asks.

**Build it on code only.** Code files are parsed locally. Docs and images are sent to the model for extraction, so point graphify at the code folders, not the whole repo:
```
/graphify ./src          # or ./app, ./backend, ./server: the folders MAP.md lists routes in
```
It writes `graphify-out/` (a report, `graph.json` and a cache). Add `graphify-out/` to the app's `.gitignore`. Run `map.py build` again so `MAP.md` links the graph.

**If anything fails** (no `uv` or `pipx`, no network, the install errors, or the agent doesn't support skills), don't troubleshoot for long. Note it in `DECISIONS.md` and continue with the map; the loop never depends on graphify.

## 3. REA (only when there is no source)
[REA](https://github.com/morluto/rea) (MIT) is a reverse-engineering toolkit that gives coding agents analysis tools for binaries and app behaviour. Use it only to understand **software the user owns or is authorised to analyse** when the source isn't available (a compiled backend, a minified front end, a vendor app you are allowed to integrate). From what it finds, build a sidecar over the documented or observed API, with the user's own credentials. Do not use it to bypass licences, access controls or terms of service.

## Reading order for each tool
1. `ledger.py next` → the routes and `file:line` for this tool.
2. Open the handler, follow it to the service function it calls, and stop there.
3. Check the permission decorator/middleware the map marked with 🔒.
4. Only then write the tool.
