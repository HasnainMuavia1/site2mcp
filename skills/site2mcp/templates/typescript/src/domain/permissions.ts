/** Roles and scopes. The MCP server never grants more than the signed-in user already has in the app.
 *  Replace ROLE_SCOPES with a call into your app's own permission check when you embed this server. */
export type Principal = { userId: string; tenantId: string; roles: string[]; scopes: string[]; clientId: string };

const ALL = [
  "account:read", "orders:read", "orders:write", "orders:refund", "customers:read", "customers:write",
  "products:read", "products:write", "invoices:read", "invoices:send", "tickets:read", "tickets:write",
  "reports:read", "audit:read",
] as const;
export type Scope = (typeof ALL)[number];

export const ROLE_SCOPES: Record<string, readonly Scope[]> = {
  owner: ALL,
  manager: ALL.filter((s) => s !== "audit:read" && s !== "orders:refund"),
  support: ["account:read", "orders:read", "customers:read", "products:read", "tickets:read", "tickets:write"],
  finance: ["account:read", "orders:read", "orders:refund", "customers:read", "invoices:read", "invoices:send", "reports:read"],
  viewer: ALL.filter((s) => s.endsWith(":read") && s !== "audit:read"),
};

/** A tool runs only if the user's role allows the scope AND the token was granted that scope (least privilege twice). */
export function can(p: Principal, scope: Scope): boolean {
  const byRole = p.roles.some((r) => ROLE_SCOPES[r]?.includes(scope));
  const byToken = p.scopes.includes(scope) || p.scopes.includes("*");
  return byRole && byToken;
}

export const SCOPES = ALL;
