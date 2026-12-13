# Mapping the codebase without burning tokens

Reading a large repository file by file costs a lot and still misses things. Build a map once, then open only what the map points to.

## 1. map.py (always, built in)
`scripts/map.py build --root <app>` scans the code with plain pattern matching (no network, no dependencies) and writes:
- `.site2mcp/MAP.md`: a short, readable index (a few thousand tokens for a 400-route app): stacks, routes by area with `file:line` and an auth marker, server actions, GraphQL operations, OpenAPI specs, models/tables, where permissions are checked, jobs, existing MCP code.
- `.site2mcp/map.json`: the same as data, used by `ledger.py`.

Supported route styles: Next.js route handlers and server actions, Express/Fastify/Hono/Koa, NestJS, FastAPI/Starlette/Flask, Django, Laravel, Rails, Spring, ASP.NET (attributes and minimal APIs), Go (net/http, chi, gin, echo), Phoenix, plus GraphQL and OpenAPI files. Routers mounted with a prefix in code the scanner can't follow may show without that prefix; the file and line are still right.

Use: `map.py show`, or `map.py routes --area orders` for one area while building its tools.

## 2. graphify (optional, deeper questions)
[graphify](https://github.com/Graphify-Labs/graphify) (Apache-2.0) builds a queryable knowledge graph of a repository (code, docs, SQL, configs) with local AST parsing, and ships as a skill for Claude Code, Codex, Cursor and Gemini CLI. Its authors report large token savings per question compared with reading files (their own benchmark). If `graphify-out/` exists, `MAP.md` links it; query it for call chains ("what calls `refund_order`?", "which services touch invoices?") instead of opening files. If it isn't installed, don't install it without the user's go-ahead in an "ask me" session; `map.py` is enough to run the loop. Note the PyPI package name `graphifyy` (double y); other `graphify*` packages are unrelated.

## 3. REA (only when there is no source)
[REA](https://github.com/morluto/rea) (MIT) is a reverse-engineering toolkit that gives coding agents analysis tools for binaries and app behaviour. Use it only to understand **software the user owns or is authorised to analyse** when the source isn't available (a compiled backend, a minified front end, a vendor app you are allowed to integrate). From what it finds, build a sidecar over the documented or observed API, with the user's own credentials. Do not use it to bypass licences, access controls or terms of service.

## Reading order for each tool
1. `ledger.py next` → the routes and `file:line` for this tool.
2. Open the handler, follow it to the service function it calls, and stop there.
3. Check the permission decorator/middleware the map marked with 🔒.
4. Only then write the tool.
