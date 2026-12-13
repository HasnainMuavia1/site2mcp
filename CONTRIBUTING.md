# Contributing to site2mcp

Thanks for helping. Good first contributions: stack notes in `references/stacks.md`, ports of the kit to another language, route patterns for `map.py`, and real-world tool design examples.

## Ground rules
- Keep the contract (`references/contract.md`) identical across languages: same error texts, field names, risk classes and approval protocol. `conformance.py` must keep passing.
- Security first: no change may let a tool act beyond the signed-in user's permissions, skip approval for changes, or leak tokens.
- Scripts in `skills/site2mcp/scripts` use the Python standard library only (except `conformance.py`, which uses the official MCP SDK).
- Plain, short writing in docs. No invented benchmarks or claims.
- Don't copy code, text or images from other projects unless their license allows it, and credit them in `CREDITS.md`.

## Workflow
1. Fork, create a branch from `main`.
2. Make the change with tests. Run what CI runs:
   ```bash
   cd skills/site2mcp/templates/typescript && npm ci && npm run typecheck && npm test
   cd ../agent && npm ci && npm run typecheck && npm test
   cd ../python && uv venv && uv pip install -e . pytest && .venv/bin/python -m pytest -q
   python3 -m py_compile skills/site2mcp/scripts/*.py && python3 -m unittest discover -s skills/site2mcp/scripts/tests
   ```
3. Add a line to `CHANGELOG.md` under "Unreleased".
4. Open a pull request using the template. `main` is protected: pull requests need passing checks and a code owner review, and are squash-merged.

## Commit messages
Short imperative subject ("Add Laravel route pattern to map.py"), with a body when the why isn't obvious.

## Code of Conduct
By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
