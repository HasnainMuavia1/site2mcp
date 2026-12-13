import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Conversation, claudeModel, type AgentEvent } from "./agent.js";

/** HTTP front for the widget. Mount it on your site's own origin (same cookies, no CORS).
 *  POST /agent/chat     {conversation_id?, message}          -> SSE events
 *  POST /agent/approve  {conversation_id, approval_id, approve} -> SSE events
 *  GET  /agent/widget.js                                       -> the <site-agent> web component */
const MCP_URL = new URL(process.env.MCP_URL ?? "http://localhost:3333/mcp");
const model = claudeModel();
const conversations = new Map<string, { conv: Conversation; user: string; at: number }>();

/** Replace with your site's session check. It must return the signed-in user and an access token
 *  issued for the MCP server (audience = MCP_URL), e.g. via OAuth token exchange (RFC 8693). Never reuse a token meant for another API. */
async function signedInUser(req: IncomingMessage): Promise<{ id: string; mcpToken: string } | null> {
  if (process.env.SITE2MCP_DEV_USER) return { id: process.env.SITE2MCP_DEV_USER, mcpToken: `dev-${process.env.SITE2MCP_DEV_USER}` };
  void req;
  return null;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 20_000) throw new Error("too large"); }
  return JSON.parse(raw || "{}");
}

function sse(res: ServerResponse) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
  return (e: AgentEvent | { type: "conversation"; id: string }) => res.write(`data: ${JSON.stringify(e)}\n\n`);
}

setInterval(() => { const cutoff = Date.now() - 30 * 60_000; for (const [k, v] of conversations) if (v.at < cutoff) conversations.delete(k); }, 60_000).unref();

createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/agent/widget.js") {
      res.writeHead(200, { "content-type": "text/javascript", "cache-control": "public, max-age=300" });
      return res.end(await readFile(new URL("../../widget/site-agent.js", import.meta.url)));
    }
    if (req.method !== "POST" || !req.url?.startsWith("/agent/")) { res.writeHead(404).end(); return; }
    // Same-origin only: the widget is served from your site, so a foreign Origin means a cross-site request.
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) { res.writeHead(403).end(); return; }
    const user = await signedInUser(req);
    if (!user) { res.writeHead(401).end(); return; }
    const b = await body(req);

    if (req.url === "/agent/chat") {
      const message = String(b.message ?? "").trim().slice(0, 4000);
      if (!message) { res.writeHead(400).end(); return; }
      let id = typeof b.conversation_id === "string" ? b.conversation_id : "";
      let entry = conversations.get(id);
      if (!entry || entry.user !== user.id) {
        id = randomUUID();
        entry = { conv: new Conversation({ mcpUrl: MCP_URL, userToken: user.mcpToken, model, assistant: process.env.ASSISTANT_NAME ?? "Zimbrel", site: process.env.SITE_NAME ?? "Larkfield Supply" }), user: user.id, at: Date.now() };
        conversations.set(id, entry);
      }
      entry.at = Date.now();
      const emit = sse(res);
      emit({ type: "conversation", id });
      await entry.conv.send(message, emit);
      return res.end();
    }
    if (req.url === "/agent/approve") {
      const entry = conversations.get(String(b.conversation_id));
      if (!entry || entry.user !== user.id) { res.writeHead(404).end(); return; }
      const emit = sse(res);
      await entry.conv.decide(String(b.approval_id), b.approve === true, emit);
      return res.end();
    }
    res.writeHead(404).end();
  } catch (e) {
    console.error("[agent http]", e);
    if (!res.headersSent) res.writeHead(400);
    res.end();
  }
}).listen(Number(process.env.PORT ?? 3334), "127.0.0.1", () => console.error(`agent on http://127.0.0.1:${process.env.PORT ?? 3334}/agent`));
