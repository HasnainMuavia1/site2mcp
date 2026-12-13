/** Tool errors the agent can act on: a stable code, a plain message, and a hint for what to do next.
 *  They are returned as MCP tool results with isError, never thrown as protocol errors, so the model sees them. */
export type ToolErrorCode =
  | "not_found" | "forbidden" | "invalid_input" | "conflict" | "rate_limited"
  | "too_large" | "unavailable" | "approval_required" | "internal";

export class ToolError extends Error {
  constructor(public code: ToolErrorCode, message: string, public hint?: string) {
    super(message);
  }
}

export function errorResult(e: unknown) {
  const err = e instanceof ToolError ? e : new ToolError("internal", "Something went wrong running this tool.", "Try again; if it keeps failing, tell the user.");
  const text = `${err.code}: ${err.message}${err.hint ? ` Hint: ${err.hint}` : ""}`;
  return { isError: true as const, content: [{ type: "text" as const, text }], structuredContent: { error: { code: err.code, message: err.message, hint: err.hint ?? null } } };
}
