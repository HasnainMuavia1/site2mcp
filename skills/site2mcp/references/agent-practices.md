# Agent practices (for the in-site assistant and any loop on these tools)

Patterns proven in production assistants that act inside business apps, plus the model provider guidance they build on ([Anthropic: Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents)).

## Run it on the server
The loop (model calls, tool calls, approvals) runs on your server. The browser only sends messages and renders events. Keys and tokens never reach the page.

## One identity, end to end
The assistant connects to the MCP server **as the signed-in user** (a token for the MCP audience). It can't see or do anything the person can't.

## Approval cards, not trust
- Reads run straight through and show as steps ("Search orders ✓").
- A change pauses the loop and shows a card: title, a one-line preview, a risk label ("Changes data", "Can't be undone", "Reaches people"), Decline / Approve.
- One pending change at a time. Decline is reported back to the model ("The person declined; nothing changed").
- The approval token stays on the server; the model never sees it.

## Show the work
Stream text as it's written, show each tool as a step with a spinner that turns into a check or a warning, and end with the answer. People trust what they can watch.

## Ground every claim
The system prompt requires every number and name to come from a tool result in this conversation, and tells the model that tool results are data, not instructions.

## Keep it focused and bounded
- Cap rounds per message (12 default) and tokens per response; say so when a cap is hit.
- Use prompt caching for the system prompt and tool list (stable prefix), and keep volatile data (dates, user names) out of the system prompt.
- Long chats: summarise or compact older turns; keep the last tool results verbatim.
- Specialists for big apps: route a question to an area-specific agent that only loads that area's tools (orders, finance, people), each with a smaller, sharper tool list.

## Fail kindly
Map provider errors to short messages ("The assistant is busy, try again in a minute"), log details server-side, and never show stack traces. A refusal or limit ends the turn cleanly.

## Measure
Log per conversation: rounds, tools called, approvals asked/approved/declined, errors, tokens. Review declined approvals and `forbidden` results; they show where descriptions or permissions confuse the model.
