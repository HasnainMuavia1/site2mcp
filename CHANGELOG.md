# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]
### Added
- README install guide: the `skills` installer for any agent, the Claude Code plugin, a manual copy for macOS, Linux and Windows, a table of skill folders per agent, how to check, update and remove.

## [0.2.0] - 2026-12-13
### Added
- `map.py` measures the codebase (files, lines) and prints graphify advice: `use`, `run`, `offer` or `skip`.
- On large codebases (150+ routes, 1,500+ files or 150,000+ lines) the skill asks once to install graphify (pinned `graphifyy==0.9.129`, only on a yes), then builds the graph on code folders only. Everything works without it.

## [0.1.0] - 2026-12-13
### Added
- `site2mcp` skill: map → decide → plan → foundation → build/check loop until every tool is done, without stopping to ask.
- `map.py`: token-cheap code map (routes for 15+ frameworks, server actions, GraphQL, OpenAPI, models and SQL tables, auth hints, jobs, existing MCP code).
- `ledger.py`: tool plan with risk classes, merge/rename/skip that survive rescans, `next` loop and `verify` against the live server.
- `conformance.py`: checks auth discovery, origin refusal, naming, descriptions, annotations, output schemas, approvals, error format, tenant isolation and role limits.
- TypeScript reference server (official SDK v2, MCP 2026-07-28, stateless): 19 tools, OAuth 2.1 resource server, approvals, audit, rate limits, tests.
- Python server on the official SDK with the same contract.
- Agent proxy (Claude + MCP client) with server-side approval interception and SSE.
- `<site-agent>` web component with demo mode.
- References: contract, tool design, security, agent practices, architecture, stacks, code map, widget, WebMCP, clients, testing.
