import { createHash } from "node:crypto";

/** One JSON line per tool call. Arguments are hashed, never logged raw, so personal data stays out of logs.
 *  Ship stdout to your log pipeline; keep it at least as long as your security policy requires. */
export function audit(event: {
  tool: string; userId: string; tenantId: string; clientId: string; kind: string;
  outcome: "ok" | "error" | "denied" | "dry_run"; ms: number; args: unknown; code?: string;
}) {
  const { args, ...rest } = event;
  const argsHash = createHash("sha256").update(JSON.stringify(args ?? null)).digest("hex").slice(0, 16);
  process.stdout.write(JSON.stringify({ at: new Date().toISOString(), type: "mcp.tool_call", ...rest, argsHash }) + "\n");
}
