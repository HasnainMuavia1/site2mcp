import { createServer } from "node:http";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createApp } from "./app.js";

const publicUrl = new URL(process.env.MCP_PUBLIC_URL ?? "http://localhost:3333/mcp");
const port = Number(process.env.PORT ?? 3333);
const devTokens = process.env.SITE2MCP_DEV_TOKENS === "1" && process.env.NODE_ENV !== "production";
if (process.env.NODE_ENV === "production" && !process.env.OAUTH_ISSUER) throw new Error("OAUTH_ISSUER is required in production");

const app = createApp({
  publicUrl, devTokens,
  issuer: process.env.OAUTH_ISSUER, jwksUrl: process.env.OAUTH_JWKS_URL,
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
});

const handler = toNodeHandler({ fetch: app }, { onerror: (e) => console.error("[http]", e.message), maxRequestBodySize: 1_000_000 });
const host = process.env.HOST ?? "127.0.0.1"; // bind to localhost unless you put a proxy in front
createServer((req, res) => void handler(req, res)).listen(port, host, () => {
  console.error(`MCP server on http://${host}:${port}${publicUrl.pathname}${devTokens ? " (dev tokens ON)" : ""}`);
});
