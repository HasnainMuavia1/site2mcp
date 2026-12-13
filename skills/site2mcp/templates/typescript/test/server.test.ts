import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createApp } from "../src/app.js";

let http: Server;
let base: string;

before(async () => {
  http = createServer();
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const app = createApp({ publicUrl: new URL(`${base}/mcp`), devTokens: true, allowedOrigins: ["app.example.com"] });
  const h = toNodeHandler({ fetch: app });
  http.on("request", (req, res) => void h(req, res));
});
after(() => new Promise<void>((r) => http.close(() => r())));

async function connect(token: string) {
  const client = new Client({ name: "site2mcp-test", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
  return client;
}
type Result = { isError?: boolean; structuredContent?: Record<string, unknown>; content?: { type: string; text?: string }[] };
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => (await c.callTool({ name, arguments: args })) as Result;

test("no token: 401 with a pointer to the protected resource metadata", async () => {
  const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: "{}" });
  assert.equal(res.status, 401);
  assert.match(res.headers.get("www-authenticate") ?? "", /resource_metadata=/);
});

test("protected resource metadata (RFC 9728)", async () => {
  const res = await fetch(`${base}/.well-known/oauth-protected-resource/mcp`);
  const body = (await res.json()) as { resource: string; scopes_supported: string[] };
  assert.equal(body.resource, `${base}/mcp`);
  assert.ok(body.scopes_supported.includes("orders:read"));
});

test("a site you did not allow is refused", async () => {
  const res = await fetch(`${base}/mcp`, { method: "POST", headers: { origin: "https://evil.example.net", authorization: "Bearer dev-maya.owner@larkfield" }, body: "{}" });
  assert.equal(res.status, 403);
});

test("every tool is well described, annotated and typed", async () => {
  const c = await connect("dev-maya.owner@larkfield");
  const { tools } = await c.listTools();
  assert.equal(tools.length, 19);
  for (const t of tools) {
    assert.match(t.name, /^[a-z]+_[a-z_]+$/, `${t.name}: area_verb naming`);
    assert.ok((t.description ?? "").length >= 60, `${t.name}: description too short`);
    assert.ok(t.annotations && typeof t.annotations.readOnlyHint === "boolean", `${t.name}: annotations`);
    assert.ok(t.outputSchema, `${t.name}: outputSchema`);
    if (!t.annotations?.readOnlyHint) assert.ok("approval_token" in ((t.inputSchema as { properties?: object }).properties ?? {}), `${t.name}: write tools take approval_token`);
  }
  await c.close();
});

test("read tools return structured, paginated data", async () => {
  const c = await connect("dev-maya.owner@larkfield");
  const r = await call(c, "orders_search", { status: "paid", limit: 2 });
  assert.ok(!r.isError);
  const s = r.structuredContent as { orders: unknown[]; total: number; next_cursor: string | null };
  assert.equal(s.orders.length, 2);
  assert.ok(s.total >= 3 && s.next_cursor);
  const next = await call(c, "orders_search", { status: "paid", limit: 2, cursor: s.next_cursor });
  assert.ok(((next.structuredContent as { orders: unknown[] }).orders).length >= 1);
  await c.close();
});

test("writes need approval: preview first, token once", async () => {
  const c = await connect("dev-maya.owner@larkfield");
  const args = { sku: "LMP-USB", change: 20, reason: "Delivery from supplier" };
  const first = await call(c, "products_adjust_stock", args);
  assert.equal(first.isError, true);
  const s = first.structuredContent as { approval_token: string; preview: string };
  assert.match(s.preview, /from 0 to 20/);
  const stock = async () => ((await call(c, "products_search", { query: "LMP" })).structuredContent as { products: { stock: number }[] }).products[0]!.stock;
  assert.equal(await stock(), 0, "nothing changes before approval");
  const tampered = await call(c, "products_adjust_stock", { ...args, change: 999, approval_token: s.approval_token });
  assert.equal(tampered.isError, true, "token is bound to the exact arguments");
  const ok = await call(c, "products_adjust_stock", { ...args, approval_token: s.approval_token });
  assert.ok(!ok.isError, JSON.stringify(ok.content));
  assert.equal(await stock(), 20);
  const again = await call(c, "products_adjust_stock", { ...args, approval_token: s.approval_token });
  assert.equal(again.isError, true, "a token works once");
  await c.close();
});

test("one workspace never sees another's data", async () => {
  const c = await connect("dev-omar.owner@otherco");
  const r = await call(c, "orders_get", { order_id: "lf_o1001" });
  assert.equal(r.isError, true);
  assert.match(r.content?.[0]?.text ?? "", /^not_found/);
  await c.close();
});

test("roles limit tools: support cannot refund", async () => {
  const c = await connect("dev-sam.support@larkfield");
  const r = await call(c, "orders_refund", { order_id: "lf_o1002", reason: "Damaged" });
  assert.equal(r.isError, true);
  assert.match(r.content?.[0]?.text ?? "", /^forbidden/);
  await c.close();
});

test("invalid input gets a clear error the model can fix", async () => {
  const c = await connect("dev-maya.owner@larkfield");
  const r = await call(c, "orders_get", { order_id: "nope" });
  assert.match(r.content?.[0]?.text ?? "", /Search orders first/);
  await c.close();
});
