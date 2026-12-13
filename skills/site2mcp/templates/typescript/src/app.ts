import { z } from "zod";
import {
  McpServer, createMcpHandler, verifyBearerToken, bearerAuthChallengeResponse,
  getOAuthProtectedResourceMetadataUrl, validateOriginHeader,
} from "@modelcontextprotocol/server";
import { makeVerifier } from "./kit/auth.js";
import { register } from "./kit/tool.js";
import { TOOLS } from "./tools/index.js";
import { SCOPES } from "./domain/permissions.js";

export type Config = { publicUrl: URL; issuer?: string; jwksUrl?: string; allowedOrigins: string[]; devTokens: boolean };

const INSTRUCTIONS = `Tools for the Larkfield Supply back office. Tool names start with their area: orders_, customers_, products_, invoices_, tickets_, reports_, audit_.
- Search first to get ids; never guess ids.
- Prefer reports_sales_summary over paging through orders for totals.
- Any tool that changes data first returns approval_required with a preview. Show the preview to the person, and call again with approval_token only after they approve.
- If a tool returns forbidden, explain what access is missing; do not try other tools to get around it.`;

/** One fresh McpServer per request (stateless, per the 2026-07-28 spec). Tools are the same for everyone;
 *  each call checks the caller's own permissions. */
export function buildServer() {
  const server = new McpServer({ name: "larkfield-mcp", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  for (const tool of TOOLS) register(server, tool as never);

  server.registerResource("tool-catalog", "site://catalog", { title: "What this server can do", mimeType: "text/markdown", description: "Every tool with its area, risk and required scope." }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: "text/markdown", text: TOOLS.map((t) => `- **${t.name}** (${t.risk}, needs ${t.scope}): ${t.description}`).join("\n") }],
  }));

  server.registerPrompt("daily_briefing", { title: "Daily briefing", description: "Summarise today's sales, open high-priority tickets and low stock.", argsSchema: z.object({ date: z.string().optional() }) }, ({ date }) => ({
    messages: [{ role: "user", content: { type: "text", text: `Give me a short briefing for ${date ?? "today"}: use reports_sales_summary, tickets_search (status open, priority high) and products_search (low_stock_below 5). Keep it to five bullets.` } }],
  }));
  return server;
}

export function createApp(cfg: Config) {
  const mcp = createMcpHandler(() => buildServer(), { onerror: (e) => console.error("[mcp]", e.message) });
  const verifier = makeVerifier({ issuer: cfg.issuer, jwksUrl: cfg.jwksUrl, resource: cfg.publicUrl, devTokens: cfg.devTokens });
  const prmUrl = getOAuthProtectedResourceMetadataUrl(cfg.publicUrl);
  const mcpPath = cfg.publicUrl.pathname;

  const cors = (req: Request, res: Response) => {
    const origin = req.headers.get("origin");
    if (origin && cfg.allowedOrigins.includes(new URL(origin).hostname)) {
      res.headers.set("access-control-allow-origin", origin);
      res.headers.set("vary", "origin");
      res.headers.set("access-control-expose-headers", "www-authenticate, mcp-protocol-version");
    }
    return res;
  };

  return async function fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === new URL(prmUrl).pathname || url.pathname === "/.well-known/oauth-protected-resource") {
      // RFC 9728: tells clients which authorization server issues tokens for this resource.
      return cors(req, Response.json({
        resource: cfg.publicUrl.href, authorization_servers: cfg.issuer ? [cfg.issuer] : [],
        scopes_supported: [...SCOPES], bearer_methods_supported: ["header"], resource_name: "Larkfield Supply MCP",
      }));
    }
    if (url.pathname === "/health") return Response.json({ ok: true });
    if (url.pathname !== mcpPath) return new Response("Not found", { status: 404 });

    // Browsers send Origin: refuse sites you did not allow (DNS-rebinding and cross-site protection).
    const origin = req.headers.get("origin");
    if (origin) {
      const check = validateOriginHeader(origin, cfg.allowedOrigins);
      if (!check.ok) return new Response("Origin not allowed", { status: 403 });
    }
    if (req.method === "OPTIONS") {
      return cors(req, new Response(null, { status: 204, headers: { "access-control-allow-methods": "POST, GET, DELETE, OPTIONS", "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id", "access-control-max-age": "600" } }));
    }

    let authInfo;
    try {
      authInfo = await verifyBearerToken(req.headers.get("authorization"), { verifier, expectedResource: cfg.publicUrl, resourceMetadataUrl: prmUrl });
    } catch (e) {
      return cors(req, bearerAuthChallengeResponse(e, { resourceMetadataUrl: prmUrl }));
    }
    return cors(req, await mcp.fetch(req, { authInfo }));
  };
}
