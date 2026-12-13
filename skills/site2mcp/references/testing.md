# Testing

## Per tool (in the loop)
Through the real MCP client over HTTP, not by calling functions directly (`templates/*/test*` show how):
1. Happy path returns structured content matching the output schema.
2. A role without the scope gets `forbidden`.
3. An id from another workspace gets `not_found`.
4. For changes: the first call changes nothing and returns `approval_required` with a preview; the token works once; a changed argument invalidates it.

## Whole server
`scripts/conformance.py` checks auth (401 + resource metadata), origin refusal, names, descriptions, annotations, output schemas, the approval step, error format, tenant isolation and role limits. Run it every five tools and at the end. `--dump` + `ledger.py verify` proves every planned tool is live.

## With an agent (evals)
Write 10-20 real requests with expected outcomes against a seeded copy of the app ("Which gold customers have open tickets?", "Mark today's paid orders as shipped"). Run them through the agent proxy, record transcripts, and grade: right tools, right answer, approvals asked only for changes, no invented numbers. Re-run after changing descriptions or merging tools.

## In CI
Run the server tests and `conformance.py` against a seeded instance on every pull request. Never against production, never with real users' tokens.
