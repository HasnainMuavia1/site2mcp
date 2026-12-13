import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type Anthropic from "@anthropic-ai/sdk";
import { toNodeHandler } from "../../typescript/node_modules/@modelcontextprotocol/node/dist/index.mjs";
import { createApp } from "../../typescript/src/app.js";
import { db } from "../../typescript/src/domain/store.js";
import { Conversation, type AgentEvent, type Model } from "../src/agent.js";

/** A local-only dev token for the made-up demo shop ("dev-<user>.<role>@<tenant>"); servers refuse these in production. */
const devToken = (user: string, role: string, tenant = "larkfield") => `dev-${user}.${role}@${tenant}`;

let http: Server; let mcpUrl: URL;
before(async () => {
  http = createServer();
  await new Promise<void>((r) => http.listen(0, "127.0.0.1", r));
  mcpUrl = new URL(`http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`);
  const h = toNodeHandler({ fetch: createApp({ publicUrl: mcpUrl, devTokens: true, allowedOrigins: [] }) });
  http.on("request", (req, res) => void h(req, res));
});
after(() => new Promise<void>((r) => http.close(() => r())));

/** A scripted stand-in for Claude: returns the given turns in order and records what it was sent. */
function scripted(turns: Anthropic.Beta.BetaContentBlock[][], seen: string[]): Model {
  let i = 0;
  return async ({ messages, tools, onText }) => {
    seen.push(JSON.stringify({ messages, tools }));
    const content = turns[i++]!;
    for (const b of content) if (b.type === "text") onText(b.text);
    return { content, stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn" } as Anthropic.Beta.BetaMessage;
  };
}
const use = (id: string, name: string, input: object) => ({ type: "tool_use", id, name, input }) as Anthropic.Beta.BetaContentBlock;
const say = (text: string) => ({ type: "text", text, citations: null }) as Anthropic.Beta.BetaContentBlock;
const stock = () => db("larkfield").products.find((p) => p.sku === "STV-MINI")!.stock;

test("a change pauses for the person; the model never sees the approval token", async () => {
  const seen: string[] = []; const events: AgentEvent[] = [];
  const before = stock();
  const conv = new Conversation({ mcpUrl, userToken: devToken("maya", "owner"), model: scripted([
    [say("Adding 5 stoves."), use("tu1", "products_adjust_stock", { sku: "STV-MINI", change: 5, reason: "Delivery" })],
    [say("Done: stock is now updated.")],
  ], seen) });
  await conv.send("We got 5 more mini stoves", (e) => events.push(e));
  const approval = events.find((e) => e.type === "approval");
  assert.ok(approval && approval.type === "approval");
  assert.match(approval.preview, /from \d+ to \d+/);
  assert.equal(stock(), before, "nothing changed before approval");
  assert.ok(!seen.join().includes("approval_token\":\""), "model input carries no token");
  assert.ok(!JSON.stringify(JSON.parse(seen[0]!).tools).includes("approval_token"), "tool schemas hide approval_token");

  await conv.decide("tu1", true, (e) => events.push(e));
  assert.equal(stock(), before + 5);
  assert.ok(events.some((e) => e.type === "step" && e.status === "done" && e.tool === "products_adjust_stock"));
  assert.equal(events.at(-1)?.type, "done");
});

test("declining changes nothing and tells the model", async () => {
  const seen: string[] = []; const events: AgentEvent[] = [];
  const before = stock();
  const conv = new Conversation({ mcpUrl, userToken: devToken("maya", "owner"), model: scripted([
    [use("tu2", "products_adjust_stock", { sku: "STV-MINI", change: -1, reason: "Count" })],
    [say("Okay, left it as is.")],
  ], seen) });
  await conv.send("Remove one stove", (e) => events.push(e));
  await conv.decide("tu2", false, (e) => events.push(e));
  assert.equal(stock(), before);
  assert.match(seen.at(-1)!, /declined this change/);
});

test("reads run straight through and stream text", async () => {
  const events: AgentEvent[] = [];
  const conv = new Conversation({ mcpUrl, userToken: devToken("sam", "support"), model: scripted([
    [use("tu3", "tickets_search", { status: "open" })],
    [say("You have 1 open ticket.")],
  ], []) });
  await conv.send("Any open tickets?", (e) => events.push(e));
  assert.deepEqual(events.filter((e) => e.type === "step").map((e) => (e as { status: string }).status), ["running", "done"]);
  assert.ok(events.some((e) => e.type === "text" && e.delta.includes("1 open ticket")));
});
