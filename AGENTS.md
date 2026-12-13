# AGENTS.md

Instructions for AI coding agents (Codex, Cursor, Copilot, Gemini CLI, Claude Code and others).

## Using site2mcp on someone's app
Follow `skills/site2mcp/SKILL.md` from top to bottom. It is self-contained: the references it names are in `skills/site2mcp/references/`, the scripts in `skills/site2mcp/scripts/` (Python 3.10+, standard library), and starter code in `skills/site2mcp/templates/`. Work in the loop until `ledger.py next` prints `ALL TOOLS DONE`. Don't stop to ask unless the user said "ask me".

## Working on this repository
- Tests: see `CONTRIBUTING.md` → Workflow. Run them before proposing a change.
- Keep the contract identical across the TypeScript and Python templates; `conformance.py` must pass against both.
- Never weaken auth, tenancy, approval or audit behaviour to make a test pass.
- Don't add dependencies to `scripts/` (standard library only, except `conformance.py`).
- Don't commit `node_modules/`, `.venv/`, `.site2mcp/` or any `.env` file.
