---
name: site2mcp
description: Turn a website or web app into a secure, enterprise-grade MCP server, so AI agents (Claude, ChatGPT, Cursor, Copilot, any MCP client) can use it, and optionally add an in-site chat assistant that uses the same tools. Use it when someone asks to make their site or app work with AI agents, add MCP to an app, "convert my website into MCP", expose an API or backend as MCP tools, add an AI assistant or chatbot that can act inside their app, or add WebMCP. It maps the codebase first (cheap on tokens), plans every capability in a ledger, then builds tools one by one in a loop until all are done, each with the user's own permissions, approval before changes, audit logs and tests. Works with any stack (Next.js, Node, Python, PHP, Ruby, Java, .NET, Go).
license: MIT
metadata:
  version: 0.2.0
  repository: https://github.com/HasnainMuavia1/site2mcp
---

# site2mcp

Make any site or app usable by AI agents through the Model Context Protocol (MCP), safely, and keep going until every capability is a well-built tool.

## Ground rules (read first)

- **Don't stop to ask.** Pick the standard default, write the choice and the reason in `.site2mcp/DECISIONS.md`, and keep going. Ask the user only if they said "ask me", before installing software on their machine (the one planned question: the graphify offer in step 1), or before something that can't be undone outside the repo (deploying, rotating secrets, deleting data, pushing). When they did say "ask me", ask in plain words with a recommended choice first.
- **Same permissions as the user, never more.** Every tool runs as the signed-in user, inside their workspace, through the app's own permission checks. No service account that sees more than the person.
- **Nothing changes without a person's OK.** Every tool that writes, deletes, pays, or contacts someone goes through the approval step in `references/contract.md` (preview first, single-use token second).
- **Reuse the app's own code.** Tools call the same service functions the app's routes call. Never re-implement business rules or query the database around them.
- **Only real capabilities.** Expose what the app already does. Do not invent features, data or endpoints.
- **Work in a loop with a ledger on disk** so a context reset or a new session resumes exactly where it stopped.

## The loop

```
1 MAP ──► 2 DECIDE ──► 3 PLAN ──► 4 FOUNDATION ──► 5 BUILD ONE TOOL ──► 6 CHECK ──► (back to 5 until ALL TOOLS DONE) ──► 7 FINISH
```

Scripts live in this skill's `scripts/` folder (`<skill>` below). They need only Python 3.10+, except `conformance.py`, which uses the official MCP SDK through `uv run --with "mcp==2.3.0"`.

### 1. Map the codebase once (save tokens)

Never read the whole repository. Build a map, then open only the files the map points to.

```bash
python3 <skill>/scripts/map.py build --root <app>     # writes <app>/.site2mcp/MAP.md and map.json
python3 <skill>/scripts/map.py show  --root <app>
```

`MAP.md` lists stacks, every route with `file:line`, server actions, GraphQL, OpenAPI specs, data models and tables, where permissions are checked, background jobs, and any MCP code that already exists (extend it, never start a second server). Add `.site2mcp/` to the app's `.gitignore`.

`map.py` also prints a **graphify** line. Act on it (details in `references/codemap.md`):
- `use`: a graph exists; query it for call chains instead of opening files.
- `run`: large codebase, graphify installed; build a graph of the code folders before step 2.
- `offer`: large codebase, no graphify. Ask the user **once**: "This codebase is large. Install graphify (open source, Apache-2.0) to map it as a knowledge graph? It saves tokens on every question about the code. It installs one command-line tool with `uv tool install graphifyy==0.9.129`." Install only on a clear yes, then build the graph. On no or no answer, continue with the map, and record the choice in `DECISIONS.md`. If `DECISIONS.md` already records a graphify choice, follow it and don't ask again.
- `skip`: the map is enough.

For software with no source code (a compiled or minified app the owner may analyse), see REA in `references/codemap.md`; it is never offered by default.

### 2. Decide the shape (defaults in brackets)

Read `references/architecture.md`, then record in `DECISIONS.md`:
- **Where the server lives** [embedded in the app's backend, mounted at `/mcp`, same process and service layer]. Use a sidecar only when the backend can't be changed or is in a stack without an MCP SDK; it then calls the app's API with a token for that user.
- **Language and SDK** [the backend's language, official MCP SDK; see `references/stacks.md`].
- **Auth** [OAuth 2.1 resource server: the app (or its identity provider) issues short-lived tokens whose audience is the MCP server]. See `references/security.md`.
- **Extras** [in-site assistant: yes if the user asked for a chatbot; WebMCP: only if asked, it is a draft].

### 3. Plan every tool in the ledger

```bash
python3 <skill>/scripts/ledger.py init   --root <app>
python3 <skill>/scripts/ledger.py status --root <app>
```

The ledger proposes one tool per capability, named `area_verb_object`, with a risk class (`read`, `write`, `destructive`, `external`) and its routes. Curate it before building (`references/tool-design.md`):
- **Merge** routes into fewer, stronger tools: `ledger.py merge a b c --into tasks_manage_comment`. Aim for what a careful employee would need, usually 20-60 tools per server, not one tool per endpoint.
- **Skip** plumbing and admin-only internals with a reason: `ledger.py mark billing_create_paddle_webhook skip --note "webhook, not a user action"`.
- **Add** cross-cutting tools the routes don't show: `account_whoami` (already added), a summary/report tool per area that has dashboards, `audit_search` if the app keeps an audit log.
- **Rename** to the words users use: `ledger.py rename a b`.

### 4. Lay the foundation (once)

Copy the kit from `templates/typescript/src/kit` or `templates/python/app/kit.py` (or port it to the stack: `references/stacks.md`). It gives every tool the same guard, in this order: sign-in → permission/scope → rate limit → approval → run → size cap → audit. Wire `principalOf` / `principal()` to the app's real session and role checks, and `db()`/services to the app's real service layer. Add the server's HTTP entry with protected resource metadata, origin checks and bearer verification (`templates/typescript/src/app.ts` is the reference). Start the server and run `conformance.py` once on the empty server so auth is right before any tool exists.

### 5. Build one tool (repeat)

```bash
python3 <skill>/scripts/ledger.py next --root <app>
```

It prints the next tool, its routes with `file:line`, its risk, and the build checklist. Open only those handler files. Then:
1. Write the tool with the kit's `defineTool` (TS) or `guarded` (Python): description (what, when, returns, limits), typed input with descriptions and bounds, `outputSchema`, `response_format` and pagination for lists, a human-readable `preview` for anything that changes data.
2. Call the app's own service function. Map its errors to `not_found`, `forbidden`, `invalid_input`, `conflict` with a hint.
3. Add tests: happy path, a role without access, an id from another workspace (copy `templates/*/test*`).
4. `ledger.py mark <tool> done --root <app>` (or `issue --note` if blocked; the loop comes back to it).

Every 5 tools: run the project's type check, the tests and `conformance.py`; fix what broke; print `ledger.py status`. Keep looping in the same turn. If the context is reset, run `ledger.py next` and continue.

### 6. Check

```bash
uv run --with "mcp==2.3.0" <skill>/scripts/conformance.py --url http://localhost:PORT/mcp --token <test user token> \
  --probe '<area>_get:{"id":"<real id>"}' --write-probe '<area>_update:{...}' \
  --other-token <token from another workspace> --limited-token <low role token> --forbidden '<tool>:{...}' --dump .site2mcp/tools.json
python3 <skill>/scripts/ledger.py verify --root <app> --tools .site2mcp/tools.json
```

Use seed or fixture users only, never a real person's token and never production.

### 7. Finish (after `next` prints ALL TOOLS DONE)

1. Finish every `issue` tool or explain why it can't be done.
2. If the user wants an assistant in the site: add `templates/agent` (server-side loop, approval cards, no keys in the browser) and `templates/widget/site-agent.js`. See `references/widget.md`.
3. If asked, register the read tools with WebMCP too (`references/webmcp.md`).
4. Write `MCP.md` in the app: how to connect (URL, OAuth), the tool list by area, and the security model. Add client setup snippets from `references/clients.md`.
5. Run `references/security.md` → "Release checklist" and report:
   - tools built / total, merged, skipped (with reasons)
   - conformance result and test count
   - decisions taken without asking (from `DECISIONS.md`)
   - anything not verified

## Reference files

| File | Read when |
|---|---|
| `references/contract.md` | Always: names, risk classes, annotations, approval protocol, errors, paging, sizes, audit |
| `references/tool-design.md` | Planning and writing tools: consolidation, descriptions, token-efficient results |
| `references/security.md` | Auth, tenancy, prompt injection, secrets, release checklist |
| `references/agent-practices.md` | Building the in-site assistant or any agent loop on top of the tools |
| `references/architecture.md` | Choosing embedded vs sidecar vs platform adapter |
| `references/stacks.md` | Per-stack placement, SDK and auth wiring |
| `references/codemap.md` | Mapping large codebases: map.py, graphify, REA |
| `references/widget.md` | The `<site-agent>` widget and agent proxy |
| `references/webmcp.md` | Exposing tools to in-browser agents |
| `references/clients.md` | Connecting Claude, ChatGPT, Cursor, VS Code and others |
| `references/testing.md` | Tests, conformance, evals |
