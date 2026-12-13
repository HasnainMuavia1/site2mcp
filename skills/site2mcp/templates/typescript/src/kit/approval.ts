import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Principal } from "../domain/permissions.js";

/** Two-step approval for any tool that changes data.
 *  Step 1: the tool is called without approval_token. Nothing changes; it returns a preview and a token.
 *  Step 2: the host shows the preview to the person (an approval card). Only after they approve does it
 *  call the same tool with the same arguments plus approval_token. The token is bound to the user, tool and
 *  exact arguments, expires in 10 minutes, and works once. */
const SECRET = process.env.APPROVAL_SECRET ? Buffer.from(process.env.APPROVAL_SECRET) : randomBytes(32);
const used = new Set<string>();
const TTL_MS = 10 * 60_000;

const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

function sign(body: string) {
  return createHmac("sha256", SECRET).update(body).digest("base64url");
}

export function issueApproval(p: Principal, tool: string, args: unknown): string {
  const body = Buffer.from(JSON.stringify({ u: p.userId, t: p.tenantId, tool, a: canonical(args), exp: Date.now() + TTL_MS, n: randomBytes(8).toString("hex") })).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function checkApproval(token: string, p: Principal, tool: string, args: unknown): "ok" | "invalid" | "expired" | "used" {
  const [body, mac] = token.split(".");
  if (!body || !mac) return "invalid";
  const good = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return "invalid";
  const c = JSON.parse(Buffer.from(body, "base64url").toString()) as { u: string; t: string; tool: string; a: string; exp: number; n: string };
  if (c.u !== p.userId || c.t !== p.tenantId || c.tool !== tool || c.a !== canonical(args)) return "invalid";
  if (Date.now() > c.exp) return "expired";
  if (used.has(c.n)) return "used";
  used.add(c.n);
  return "ok";
}
