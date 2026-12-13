# In-site assistant: `<site-agent>` widget + agent proxy

## What you get
- `templates/widget/site-agent.js`: a dependency-free web component. Launcher button or inline panel, streaming answers, tool steps with spinners, approval cards (Decline / Approve with risk labels), suggestion chips, safe Markdown (bold, lists, tables), keyboard and screen-reader friendly, phone layout, reduced motion, dark text on light by default and themeable with CSS variables.
- `templates/agent`: a Node service that runs Claude with the site's MCP tools as the signed-in user and streams events to the widget over SSE.

## Install
```html
<script type="module" src="/agent/widget.js"></script>
<site-agent endpoint="/agent" name="Zimbrel" site="Your App" suggestions="What needs my attention today?|Find an order"></site-agent>
```
Theme it: `site-agent { --sa-accent: #0f766e; --sa-radius: 16px; --sa-font: "Inter", sans-serif; }`. Attributes: `endpoint`, `name`, `site`, `suggestions`, `open`, `inline`, `demo` (scripted replies, no backend).

Pick your own assistant name; "Zimbrel" is only the example's made-up name.

## Agent proxy
- Serve it on the **same origin** as the site (reverse proxy `/agent` to it) so the session cookie works and no CORS is needed. It refuses foreign `Origin` headers.
- Implement `signedInUser(req)` in `src/server.ts`: read your session, return the user id and an access token for the MCP server (token exchange). This is the only integration point.
- Environment: `ANTHROPIC_API_KEY` (or another credential the Anthropic SDK reads), `MCP_URL`, `ASSISTANT_NAME`, `SITE_NAME`, optional `AGENT_MODEL` (default `claude-opus-5-5`), `AGENT_MAX_ROUNDS`.
- Model settings: adaptive thinking, effort `medium`, streaming, prompt caching, and server-side refusal fallback enabled. Lower effort for faster, cheaper chat; raise it for multi-step work.

## Events (SSE `data:` lines)
`conversation {id}`, `step {id, tool, title, status: running|done|error}`, `text {delta}`, `approval {id, tool, title, preview, risk}`, `approved {id, outcome}`, `done {stop}`, `error {message}`. Endpoints: `POST /agent/chat {conversation_id?, message}`, `POST /agent/approve {conversation_id, approval_id, approve}`.

## Using another model provider
The loop is small (`src/agent.ts`). The approval interception, event stream and MCP client stay the same; only `claudeModel()` changes.
