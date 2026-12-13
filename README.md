<p align="center">
  <img src="assets/hero.svg" alt="site2mcp: turn any website into tools AI agents can use, safely, with the user's own permissions" width="100%">
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-4353ff"></a>
  <a href="https://github.com/HasnainMuavia1/site2mcp/actions/workflows/validate.yml"><img alt="Validate" src="https://github.com/HasnainMuavia1/site2mcp/actions/workflows/validate.yml/badge.svg"></a>
  <a href="https://modelcontextprotocol.io/specification/2026-07-28"><img alt="MCP spec 2026-07-28" src="https://img.shields.io/badge/MCP-2026--07--28-14151a"></a>
  <img alt="Agent Skill" src="https://img.shields.io/badge/Agent%20Skill-any%20agent-14151a">
</p>

**site2mcp** is an agent skill that turns your website or web app into a secure [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server, so AI agents such as Claude, ChatGPT, Cursor and Copilot can use your app's real features, and, if you want, adds a chat assistant inside your site that uses the same tools.

You point your coding agent at your codebase and say *"make my app work with AI agents"*. The skill maps the code, plans every capability in a ledger, and builds the tools one by one until all of them are done and tested. You don't need to answer questions along the way.

<p align="center">
  <img src="assets/demo.gif" alt="A chat assistant inside a fictional shop's back office answers a sales question with a table, then asks for approval before restocking lanterns, and confirms after approval." width="860">
  <br><sub>The in-site assistant from <code>templates/widget</code> in demo mode. Zimbrel and Larkfield Supply are made-up names.</sub>
</p>

## What you get

| Part | What it does |
|---|---|
| **An MCP server for your app** | Lives in your backend at `/mcp` (or beside it), calls the same services your pages use, and works with any MCP client. |
| **Tools agents use well** | Named `area_verb_object`, clear descriptions, typed inputs and outputs, pagination, short answers by default, errors that say what to do next. |
| **Enterprise safety built in** | OAuth 2.1, the user's own permissions and workspace, approval before every change, rate limits, size limits and an audit log. |
| **An optional in-site assistant** | A dependency-free `<site-agent>` widget and a server-side agent with approval cards. No keys in the browser. |
| **A skill any agent can run** | A plain [Agent Skill](https://agentskills.io): `SKILL.md`, references and standard-library scripts. Claude Code, Codex, Cursor, Copilot, Gemini CLI and others can follow it. |

## Install

site2mcp is one folder, `skills/site2mcp`, in the open [Agent Skills](https://agentskills.io) format. Install it once, then use it in any app's repository. Pick the way that matches your agent.

### Option 1: one command for any agent (recommended)

The open-source [`skills`](https://github.com/vercel-labs/skills) installer from Vercel copies the skill into the right folder for your agent. You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npx skills add HasnainMuavia1/site2mcp
```

It asks which agents to install for. To choose up front:

```bash
npx skills add HasnainMuavia1/site2mcp -a claude-code          # one agent
npx skills add HasnainMuavia1/site2mcp -a codex -a cursor      # several
npx skills add HasnainMuavia1/site2mcp -g -a claude-code -y    # for all your projects, no prompts
```

Without `-g` it installs into the current project, so run it inside your app's repository. The installer sends anonymous usage data; set `DISABLE_TELEMETRY=1` to turn that off.

### Option 2: Claude Code plugin

Inside Claude Code:

```text
/plugin marketplace add HasnainMuavia1/site2mcp
/plugin install site2mcp@site2mcp
```

Plugins update with `/plugin marketplace update site2mcp`.

### Option 3: copy the folder yourself

No installer needed, just `git`. Copy `skills/site2mcp` into your agent's skills folder from the table below.

macOS and Linux:

```bash
git clone --depth 1 https://github.com/HasnainMuavia1/site2mcp.git /tmp/site2mcp
mkdir -p .agents/skills
cp -R /tmp/site2mcp/skills/site2mcp .agents/skills/
```

Windows (PowerShell):

```powershell
git clone --depth 1 https://github.com/HasnainMuavia1/site2mcp.git $env:TEMP\site2mcp
New-Item -ItemType Directory -Force .agents\skills | Out-Null
Copy-Item -Recurse $env:TEMP\site2mcp\skills\site2mcp .agents\skills\
```

Change `.agents/skills` to your agent's folder if it differs:

| Agent | This project only | All your projects | Installer name (`-a`) |
|---|---|---|---|
| Claude Code | `.claude/skills/` | `~/.claude/skills/` | `claude-code` |
| OpenAI Codex | `.agents/skills/` | `~/.agents/skills/` | `codex` |
| Cursor | `.agents/skills/` | `~/.cursor/skills/` | `cursor` |
| GitHub Copilot (VS Code, CLI) | `.agents/skills/` | `~/.copilot/skills/` | `github-copilot` |
| Gemini CLI | `.agents/skills/` | `~/.gemini/skills/` | `gemini-cli` |
| Windsurf | `.windsurf/skills/` | `~/.codeium/windsurf/skills/` | `windsurf` |
| OpenCode | `.agents/skills/` | `~/.config/opencode/skills/` | `opencode` |
| Cline, Zed, Warp, Amp and others | `.agents/skills/` | see the [installer's agent list](https://github.com/vercel-labs/skills/blob/main/docs/agents.md) | see the list |

Folders follow the `skills` installer's [agent list](https://github.com/vercel-labs/skills/blob/main/docs/agents.md); agents change them from time to time, so check there if one isn't picked up.

**Agent without skills support?** Point it at the instructions directly: *"Read `skills/site2mcp/SKILL.md` from github.com/HasnainMuavia1/site2mcp and follow it for this repository."* [`AGENTS.md`](AGENTS.md) says the same for agents that read it.

### Check it worked

Start a new agent session in your app's repository and ask *"What skills do you have?"*. `site2mcp` should be in the answer. If it isn't, restart the agent (most load skills at start-up) and check the folder holds `site2mcp/SKILL.md`, not `site2mcp/site2mcp/SKILL.md`.

### What you need

- Python 3.10+ for the mapping scripts (they use only the standard library).
- [`uv`](https://docs.astral.sh/uv/) to run the conformance check (`uv run --with "mcp==2.3.0" ...`).
- Node.js 20+ if your app uses the TypeScript templates or the in-site assistant.
- No API keys to install. The in-site assistant needs a model API key on your server only when you add it.

### Use it

In your app's repository, ask your agent:

> Use site2mcp to make this app available to AI agents, with an in-site assistant.

The agent works through the loop below and reports back when every tool is built and checked. It doesn't stop to ask questions, apart from one: on a large codebase it asks once whether to install graphify.

### Update or remove

- Installer: `npx skills update site2mcp` or `npx skills remove site2mcp`.
- Claude Code plugin: `/plugin marketplace update site2mcp`, or `/plugin uninstall site2mcp@site2mcp`.
- Copied folder: copy the new version over it, or delete the `site2mcp` folder.

## How it works

<p align="center"><img src="assets/loop.svg" alt="The loop: map the codebase, decide the shape, plan every tool in a ledger, lay the foundation, then build and check one tool at a time until all are done, then finish." width="100%"></p>

1. **Map** — `map.py` scans the code once and writes a short `MAP.md`: every route with `file:line`, where permissions are checked, models and tables, and any MCP code you already have. The agent opens only the files the map points to, which keeps token use low on large codebases. On large codebases it offers, once and only with your yes, to install [graphify](https://github.com/Graphify-Labs/graphify) and build a knowledge graph of the code, so cross-file questions cost even fewer tokens. For software you are allowed to analyse but have no source for, it points to [REA](https://github.com/morluto/rea).
2. **Decide** — embedded in your backend by default; a sidecar when the backend can't change. Choices are written to `DECISIONS.md` instead of asking you.
3. **Plan** — `ledger.py` proposes one tool per capability with a risk class, then the agent merges, renames and skips until the set is what a careful employee would need.
4. **Foundation** — one guard for every tool: sign-in → permission → rate limit → approval → run → size cap → audit.
5. **Build one tool**, **6. check** it with tests and `conformance.py`, mark it done, take the next. The ledger is on disk, so a new session picks up where the last one stopped.
7. **Finish** — the in-site assistant if wanted, `MCP.md` for your users, and a report of what was built, merged and skipped.

## Architecture

<p align="center"><img src="assets/architecture.svg" alt="Clients connect with a user's OAuth token to /mcp in your backend, where each call passes five checks and then calls your existing services. The in-site widget talks to an agent proxy on your server." width="100%"></p>

## Every tool gets

| Concern | What site2mcp does |
|---|---|
| Identity | OAuth 2.1 resource server; tokens must be issued for this server ([RFC 8707](https://datatracker.ietf.org/doc/html/rfc8707)); discovery via [RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728) metadata; no token passthrough |
| Permissions | The signed-in user's own role and workspace, checked twice (role allows the scope, token carries it) |
| Changes | Preview first; a single-use approval token bound to the user, tool and exact arguments; the in-site agent never shows that token to the model |
| Risk labels | `read`, `write`, `destructive`, `external` set MCP annotations, approval and rate limits |
| Results | `outputSchema` + `structuredContent`, `concise`/`detailed`, cursor pagination, size cap |
| Errors | `not_found: … Hint: …` results the model can act on, never stack traces |
| Audit | One log line per call with hashed arguments |
| Transport | Stateless Streamable HTTP, origin allow-list, body limits |

The full rules are in [`references/contract.md`](skills/site2mcp/references/contract.md) and [`references/security.md`](skills/site2mcp/references/security.md).

## What's in the repo

```
skills/site2mcp/
  SKILL.md                 the loop the agent follows
  references/              contract, tool design, security, agent practices, architecture, stacks, code map, widget, WebMCP, clients, testing
  scripts/                 map.py · ledger.py · conformance.py
  templates/
    typescript/            reference MCP server: 19 tools for a demo shop, OAuth, approvals, audit, tests
    python/                the same contract on the official Python SDK
    agent/                 server-side agent loop (Claude + MCP client) with approval interception, SSE
    widget/                <site-agent> web component and demo page
assets/                    artwork and the demo GIF
```

### Try the reference server

```bash
cd skills/site2mcp/templates/typescript
npm ci && npm test                     # 9 tests over real HTTP with the official MCP client
SITE2MCP_DEV_TOKENS=1 npm start        # http://127.0.0.1:3333/mcp, dev token: dev-maya.owner@larkfield
```

Check it the way the skill does:

```bash
uv run --with "mcp==2.3.0" skills/site2mcp/scripts/conformance.py \
  --url http://127.0.0.1:3333/mcp --token dev-maya.owner@larkfield \
  --probe 'orders_get:{"order_id":"lf_o1001"}' --other-token dev-omar.owner@otherco \
  --limited-token dev-sam.support@larkfield --forbidden 'orders_refund:{"order_id":"lf_o1002","reason":"test"}'
```

See the widget without a backend: serve `skills/site2mcp/templates/widget/` with any static server and open `demo.html`.

## How it compares

| Approach | Good for | Where site2mcp differs |
|---|---|---|
| Content converters (site → docs as MCP resources) | Letting agents read public pages | site2mcp exposes **actions** on private data, as the signed-in user |
| OpenAPI → MCP generators | A quick first draft from a spec | site2mcp consolidates endpoints into fewer, better tools and adds approvals, tenancy and audit |
| Browser automation bridges | Sites you can't change | site2mcp works at the service layer: faster, typed, permission-checked |
| [WebMCP](https://github.com/webmachinelearning/webmcp) (draft) | Agents inside the browser | Supported as an optional extra, reusing the same tool definitions |

## FAQ

**Does it need my input while it works?** No. It records its decisions in `.site2mcp/DECISIONS.md`. Say "ask me" if you want to be consulted.

**Will it change how my app works?** It adds an endpoint and tool code that calls your existing services. Routes, pages and data stay as they are.

**Which model does the in-site assistant use?** The agent template uses Claude (`claude-opus-5-5` by default, configurable). The loop is small; swapping providers changes one function.

**Is the widget tied to a framework?** No. It is one standard web component with no dependencies. Theme it with CSS variables.

## Contributing

Contributions are welcome: new stack notes, ports of the kit to more languages, better scanners, examples. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](SECURITY.md).

## Credits

site2mcp builds on the MCP specification and official SDKs, Anthropic's guidance on tools for agents, IETF OAuth standards, and ideas from the wider MCP community. See [CREDITS.md](CREDITS.md).

## License

[MIT](LICENSE) © 2026 Hasnain Muavia
