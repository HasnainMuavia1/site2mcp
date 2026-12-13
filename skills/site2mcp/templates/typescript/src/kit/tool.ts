import { z } from "zod";
import type { McpServer, ServerContext, ToolAnnotations } from "@modelcontextprotocol/server";
import { can, type Principal, type Scope } from "../domain/permissions.js";
import { principalOf } from "./auth.js";
import { ToolError, errorResult } from "./errors.js";
import { allow } from "./ratelimit.js";
import { audit } from "./audit.js";
import { checkApproval, issueApproval } from "./approval.js";
import { auditLog } from "../domain/store.js";

/** How much a tool can change. It sets the MCP annotations and whether a person must approve the call.
 *  read: looks only. write: changes your own data. destructive: hard to undo (refund, delete, cancel).
 *  external: reaches people or systems outside the app (sends an email, posts a webhook). */
export type Risk = "read" | "write" | "destructive" | "external";

const ANNOTATIONS: Record<Risk, ToolAnnotations> = {
  read: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  write: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  destructive: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  external: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
};
const PER_MINUTE: Record<Risk, number> = { read: 120, write: 30, destructive: 10, external: 10 };
const MAX_CHARS = Number(process.env.MAX_RESULT_CHARS ?? 50_000);

export type ToolSpec<I extends z.ZodObject, O extends z.ZodObject> = {
  name: string;            // area_verb_object, e.g. orders_refund
  title: string;
  description: string;     // what it does, when to use it, what it returns, its limits
  scope: Scope;
  risk: Risk;
  input: I;
  output: O;
  /** For tools that change data: a short, human-readable summary of what will happen, shown on the approval card. */
  preview?: (args: z.infer<I>, p: Principal) => Promise<string> | string;
  run: (args: z.infer<I>, p: Principal, ctx: ServerContext) => Promise<z.infer<O>> | z.infer<O>;
};

const approvalField = { approval_token: z.string().optional().describe("Leave empty on the first call. The reply holds a preview and a token; after the person approves, call again with the same arguments plus this token.") };

export function defineTool<I extends z.ZodObject, O extends z.ZodObject>(spec: ToolSpec<I, O>) {
  return spec;
}

export function register(server: McpServer, spec: ToolSpec<z.ZodObject, z.ZodObject>) {
  const needsApproval = spec.risk !== "read";
  const input = needsApproval ? spec.input.extend(approvalField) : spec.input;
  server.registerTool(
    spec.name,
    { title: spec.title, description: spec.description, inputSchema: input, outputSchema: spec.output, annotations: { title: spec.title, ...ANNOTATIONS[spec.risk] } },
    async (raw: Record<string, unknown>, ctx: ServerContext) => {
      const started = Date.now();
      const p = principalOf(ctx.http?.authInfo);
      const { approval_token, ...args } = raw as { approval_token?: string };
      const base = { tool: spec.name, userId: p?.userId ?? "anonymous", tenantId: p?.tenantId ?? "-", clientId: p?.clientId ?? "-", kind: spec.risk, args };
      const finish = (outcome: "ok" | "error" | "denied" | "dry_run", code?: string) => {
        audit({ ...base, outcome, ms: Date.now() - started, ...(code ? { code } : {}) });
        if (p) auditLog.push({ at: new Date().toISOString(), tenantId: p.tenantId, userId: p.userId, tool: spec.name, outcome });
      };
      try {
        if (!p) throw new ToolError("forbidden", "You are not signed in.", "Reconnect and sign in again.");
        if (!can(p, spec.scope)) throw new ToolError("forbidden", `Your role cannot use ${spec.name} (needs ${spec.scope}).`, "Tell the person this needs a teammate with more access.");
        if (!allow(`${p.tenantId}:${p.userId}:${spec.risk}`, PER_MINUTE[spec.risk])) throw new ToolError("rate_limited", "Too many calls in the last minute.", "Wait a minute, or combine several requests into one call.");

        if (needsApproval) {
          if (!approval_token) {
            const summary = spec.preview ? await spec.preview(args as never, p) : `${spec.title} with ${JSON.stringify(args)}`;
            const token = issueApproval(p, spec.name, args);
            finish("dry_run");
            const text = `approval_required: Nothing has changed yet. Show this to the person and ask them to approve:\n${summary}\nAfter they approve, call ${spec.name} again with the same arguments and approval_token.`;
            return { isError: true, content: [{ type: "text" as const, text }], structuredContent: { error: { code: "approval_required", message: "A person must approve this change first.", hint: null }, preview: summary, approval_token: token, risk: spec.risk } };
          }
          const verdict = checkApproval(approval_token, p, spec.name, args);
          if (verdict !== "ok") throw new ToolError("approval_required", `The approval token is ${verdict}.`, "Call the tool again without approval_token to get a fresh preview, and ask the person again.");
        }

        const out = await spec.run(args as never, p, ctx);
        let text = JSON.stringify(out);
        if (text.length > MAX_CHARS) {
          throw new ToolError("too_large", `The answer is too large (${text.length} characters).`, "Narrow the filters, lower limit, or use response_format=concise.");
        }
        finish("ok");
        return { content: [{ type: "text" as const, text }], structuredContent: out };
      } catch (e) {
        finish(e instanceof ToolError && e.code === "forbidden" ? "denied" : "error", e instanceof ToolError ? e.code : "internal");
        if (!(e instanceof ToolError)) console.error(`[${spec.name}]`, e);
        return errorResult(e);
      }
    },
  );
}
