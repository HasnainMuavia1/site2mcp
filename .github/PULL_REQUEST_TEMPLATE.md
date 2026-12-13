## What and why

## How it was tested
- [ ] TypeScript template: `npm run typecheck && npm test`
- [ ] Agent: `npm run typecheck && npm test`
- [ ] Python template: `pytest`
- [ ] `conformance.py` passes against a template server (if tools or the kit changed)

## Checklist
- [ ] No weaker auth, tenancy, approval or audit behaviour
- [ ] Contract stays identical across languages
- [ ] Docs and `CHANGELOG.md` updated
- [ ] No secrets, tokens or personal data in code, tests or screenshots
