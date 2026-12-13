# Designing tools agents use well

Agents are not API clients. They read every description, pay for every token, and guess when something is unclear. Design for that. This page follows Anthropic's engineering guidance, [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents), and the [MCP tools specification](https://modelcontextprotocol.io/specification/2026-07-28/server/tools), applied to web apps.

## Fewer, stronger tools
- Build tools around the jobs people do, not around endpoints. `customers_get` returns the customer **with** recent orders and open tickets, so the agent doesn't chain three calls.
- Merge near-duplicates: one `tasks_update` with optional fields instead of `set_title`, `set_due`, `set_owner`. One `*_manage_*` tool with an `action` enum is fine for small sub-resources (comments, labels).
- Provide a summary tool where the app has a dashboard (`reports_sales_summary`) so the agent never pages through 5,000 rows to add them up.
- Keep a server to roughly 20-60 tools. Past ~80, split by audience (staff vs admin servers) or rely on the client's tool search.

## Descriptions are prompts
Write each like a note to a new colleague, 2-5 sentences:
1. What it does, in the app's words.
2. When to use it (and when to use another tool instead).
3. What it returns.
4. Limits and side effects ("Needs approval", "emails the customer", "max 50 orders").

Describe every input: format, example, where the value comes from. Use enums for fixed values. Name parameters plainly (`customer_id`, not `cid`).

## Results that save tokens
- Default to `concise`; offer `response_format: "detailed"`.
- Return what the next step needs: ids **and** names, status, amounts. Drop internal fields, null noise and long blobs.
- Paginate with sensible defaults (20) and say how many exist (`total`).
- For big exports return a file reference or a capped CSV, and steer agents to search tools for questions.

## Errors that teach
`not_found: No order with id "lf_o9". Hint: Search orders first to get a valid id.` beats `404`. Say what was wrong and what to do next. Refuse invalid state changes with the allowed options (`allowed_next_status`).

## Safety is part of the design
- Mark risk honestly (see `contract.md`). A "send" is `external` even if it only queues an email.
- Write previews a person can approve in five seconds.
- Bulk tools return per-item results (`updated`, `skipped` with reasons) instead of failing the batch.

## Evaluate with real tasks
After the loop, write 10-20 realistic requests ("refund the damaged tent order for Jonas") and run an agent against a seeded copy. Read the transcripts: where it called the wrong tool, chained too many calls, or misread a result, fix the description or merge tools. See `testing.md`.
