import { createRemoteJWKSet, jwtVerify } from "jose";
import { OAuthError, OAuthErrorCode, type AuthInfo, type OAuthTokenVerifier } from "@modelcontextprotocol/server";
import type { Principal } from "../domain/permissions.js";

/** Verifies OAuth 2.1 access tokens issued by your authorization server.
 *  - The audience must be this MCP server (RFC 8707 resource indicator). Tokens minted for other APIs are refused.
 *  - The token is never forwarded to other services (no token passthrough).
 *  - Expiry is required. Keep access tokens short-lived (5-15 minutes). */
export function makeVerifier(opts: { issuer?: string; jwksUrl?: string; resource: URL; devTokens: boolean }): OAuthTokenVerifier {
  const jwks = opts.jwksUrl ? createRemoteJWKSet(new URL(opts.jwksUrl)) : null;
  return {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      if (opts.devTokens && token.startsWith("dev-")) return devToken(token, opts.resource);
      if (!jwks || !opts.issuer) throw new OAuthError(OAuthErrorCode.InvalidToken, "Server has no OAuth issuer configured");
      try {
        const { payload } = await jwtVerify(token, jwks, { issuer: opts.issuer, audience: opts.resource.href, algorithms: ["RS256", "ES256", "EdDSA"] });
        const scopes = typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : [];
        return {
          token, clientId: String(payload.client_id ?? payload.azp ?? "unknown"), scopes, expiresAt: payload.exp, resource: opts.resource,
          extra: { userId: String(payload.sub), tenantId: String(payload.tenant_id ?? payload.org_id ?? ""), roles: Array.isArray(payload.roles) ? payload.roles.map(String) : [] },
        };
      } catch {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Access token is invalid or expired");
      }
    },
  };
}

/** Local development only: "dev-<userId>.<role>@<tenant>", e.g. dev-maya.manager@larkfield. Refused when NODE_ENV=production. */
function devToken(token: string, resource: URL): AuthInfo {
  if (process.env.NODE_ENV === "production") throw new OAuthError(OAuthErrorCode.InvalidToken, "Dev tokens are disabled in production");
  const m = /^dev-([a-z0-9_-]+)\.([a-z]+)@([a-z0-9_-]+)$/.exec(token);
  if (!m) throw new OAuthError(OAuthErrorCode.InvalidToken, "Malformed dev token");
  return { token, clientId: "dev", scopes: ["*"], expiresAt: Math.floor(Date.now() / 1000) + 3600, resource, extra: { userId: m[1], roles: [m[2]], tenantId: m[3] } };
}

export function principalOf(auth: AuthInfo | undefined): Principal | null {
  const x = auth?.extra as { userId?: string; tenantId?: string; roles?: string[] } | undefined;
  if (!auth || !x?.userId || !x.tenantId) return null;
  return { userId: x.userId, tenantId: x.tenantId, roles: x.roles ?? [], scopes: auth.scopes, clientId: auth.clientId };
}
